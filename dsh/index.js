'use strict';

const path = require('path');
const fs = require('fs');
const os = require('os');

const MAX_SEARCH_DEPTH = 64;
// A `.git` entry (directory or worktree/submodule file) marks a repository
// boundary; the upward manifest walk stops at that level.
const REPO_MARKER = '.git';
const RUST_SKILL_NAME = 'rust-engineering-style';
const SKILL_SOURCE = '@dsh/plugin-rust-style-guide';
const DEFAULT_PROMPT_ORDER = 220;
// The hint has two independently controllable parts: whether to inject at all,
// and whether to append the batch toolchain clause. Keep them as constants so
// the Config descriptions and tests reason about the exact trigger text.
const SKILL_HINT = 'Rust skill: load rust-engineering-style per task; after a batch, pick a verification level.';
const TOOLCHAIN_CLAUSE = ' Batch-verify with the project toolchain before reporting done.';
const FALLBACK_DESCRIPTION = 'High-signal Rust engineering practices adapted from the Google Rust Style Guide. Loads progressively for writing, refactoring, reviewing, or debugging Rust code and APIs.';

// Prompt assembly calls findCargoManifest on every model step / refresh. A
// short-lived, bounded cache keeps repeated assemblies cheap; a Map preserves
// insertion order so evicting from the front drops the oldest entry.
const MANIFEST_CACHE_TTL_MS = 5000;
const MANIFEST_CACHE_MAX = 128;
const manifestCache = new Map();

/**
 * Find the nearest Cargo.toml at or above `cwd`.
 *
 * Pure-ish helper: only stats one fixed filename per directory, never walks
 * directory contents, never parses TOML, and never throws.
 *
 * Results are memoized for 5s (max 128 entries) when the real fs is used. The
 * cache key carries the resolved directory AND both walk options, so a
 * boundary-disabled or depth-capped result can never answer a default call.
 * Passing `opts.fs` bypasses the cache entirely so tests stay deterministic.
 *
 * @param {string} cwd starting directory (absolute or relative)
 * @param {{fs?: object, maxDepth?: number, stopAtRepoBoundary?: boolean}} [options]
 *   test seams; maxDepth is capped at 64. stopAtRepoBoundary defaults to true:
 *   a level containing `.git` is checked, then the walk stops there.
 * @returns {string|null} absolute path to the nearest Cargo.toml, or null
 */
function findCargoManifest(cwd, options = {}) {
  if (typeof cwd !== 'string' || cwd.trim() === '') return null;

  const opts = options && typeof options === 'object' ? options : {};
  // An injected fs seam must always exercise the real walk; only the real fs
  // is safe to memoize (the caller may swap a fake between assertions).
  const useCache = !opts.fs;
  const fsApi = opts.fs && typeof opts.fs.statSync === 'function' ? opts.fs : fs;
  const statSync = fsApi.statSync.bind(fsApi);
  // A fake fs seam without existsSync keeps the legacy (no-boundary) walk.
  // The real fs always provides it; `.git` is only existence-checked, never read
  // or traversed. An unreadable marker is treated as absent.
  const existsSync = typeof fsApi.existsSync === 'function'
    ? fsApi.existsSync.bind(fsApi)
    : null;
  const stopAtRepoBoundary = opts.stopAtRepoBoundary !== false;

  let maxDepth = MAX_SEARCH_DEPTH;
  if (Number.isInteger(opts.maxDepth) && opts.maxDepth > 0) {
    maxDepth = Math.min(opts.maxDepth, MAX_SEARCH_DEPTH);
  }

  let current;
  try {
    current = path.resolve(cwd);
  } catch {
    return null;
  }

  // Cache by the resolved starting directory, not by the ancestor reached at
  // the end of the walk, so a nested cwd gets its own entry. The two walk
  // options are part of the key: a boundary-disabled or depth-capped result
  // must never answer a later default call for the same directory.
  const cacheKey = current + '\u0000' + (stopAtRepoBoundary ? 'boundary' : 'no-boundary')
    + '\u0000' + maxDepth;
  if (useCache) {
    const cached = manifestCache.get(cacheKey);
    if (cached && Date.now() - cached.at < MANIFEST_CACHE_TTL_MS) return cached.value;
  }

  const visited = new Set();
  let result = null;

  // The label keeps the cache write on every exit path (found, cycle, root, marker).
  walk: for (let depth = 0; depth < maxDepth; depth += 1) {
    if (visited.has(current)) break walk;
    visited.add(current);

    const manifest = path.join(current, 'Cargo.toml');
    try {
      if (statSync(manifest).isFile()) {
        result = manifest;
        break walk;
      }
    } catch {
      // Missing, unreadable, or permission-denied here: keep walking upward.
    }

    // Repo boundary: this level was already checked, so stop here when it
    // contains a `.git` entry (directory or worktree/submodule file). This
    // prevents an unrelated ancestor manifest from mislabelling a non-Rust
    // directory as a Rust project.
    if (stopAtRepoBoundary && existsSync) {
      let atBoundary = false;
      try {
        atBoundary = existsSync(path.join(current, REPO_MARKER));
      } catch {
        atBoundary = false; // unreadable marker: keep walking, no throw
      }
      if (atBoundary) break walk;
    }

    const parent = path.dirname(current);
    if (!parent || parent === current) break walk; // filesystem root (also UNC share root)
    current = parent;
  }

  if (useCache) {
    // Delete before set so the newest result is last; evicting from the front
    // drops the oldest insertion and keeps the bounded Map ordered by use.
    manifestCache.delete(cacheKey);
    manifestCache.set(cacheKey, { value: result, at: Date.now() });
    while (manifestCache.size > MANIFEST_CACHE_MAX) {
      const oldest = manifestCache.keys().next().value;
      manifestCache.delete(oldest);
    }
  }

  return result;
}

/** Drop all memoized Cargo probe results (for tests and diagnostics). */
findCargoManifest.clearCache = () => {
  manifestCache.clear();
};

/** A logger facade that never throws, even when ctx.logger is absent or broken. */
function makeLogger(ctx) {
  function emit(method, args) {
    try {
      if (ctx && typeof ctx.logger === 'function') {
        const logger = ctx.logger('rust-style-guide');
        if (logger && typeof logger[method] === 'function') {
          logger[method](...args);
          return;
        }
      }
    } catch {
      // logging must never break plugin startup
    }
    try {
      if (typeof console[method] === 'function') console[method](...args);
    } catch {
      /* ignore */
    }
  }

  return {
    info(...args) { emit('info', args); },
    warn(...args) { emit('warn', args); },
  };
}

// One definition of "what a SKILL.md frontmatter block is": the description
// parser and the body stripper must agree, or the registered content could keep
// a delimiter the parser already consumed. Allow spaces/tabs after both `---`
// delimiters and require a line break (or EOF) after the closer, so body text
// cannot pose as a frontmatter end.
const FRONTMATTER_BLOCK = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/**
 * Read the `description` field out of a SKILL.md frontmatter block.
 * Supports single-line values and folded/literal block scalars (`>` / `|`,
 * including indentation and chomping indicators such as `|2` and `>-`).
 *
 * @param {string} markdown full SKILL.md source
 * @returns {string|null} the collapsed description, or null when unavailable
 */
function parseFrontmatterDescription(markdown) {
  if (typeof markdown !== 'string') return null;
  // A UTF-8 BOM is legal in Markdown but would otherwise hide the opening
  // delimiter from the anchored pattern below.
  const source = markdown.replace(/^\uFEFF/, '');
  // A UTF-8 BOM is legal in Markdown but would otherwise hide the opening
  // delimiter from the anchored pattern below.
  const block = FRONTMATTER_BLOCK.exec(source);
  if (!block) return null;

  const body = block[1];
  const key = /^description:[ \t]*(.*)$/m.exec(body);
  if (!key) return null;

  const inline = key[1].trim();
  // YAML block scalar heads may carry an indentation digit and/or a chomping
  // indicator in either order (`|2`, `|-2`, `|+`, `>2-`, ...). Treat all of
  // them as block scalars instead of returning the indicator as the value.
  if (inline && !/^[>|](?:[+-]?\d*|\d*[+-]?)$/.test(inline)) {
    return inline.replace(/^['"]|['"]$/g, '').trim() || null;
  }

  // Folded/literal block scalar: collect the indented lines that follow.
  const collected = [];
  for (const line of body.slice(key.index + key[0].length).split(/\r?\n/)) {
    if (line.trim() === '') {
      collected.push('');
      continue;
    }
    if (!/^\s/.test(line)) break; // the next top-level key ends the block
    collected.push(line.trim());
  }
  const folded = collected.join(' ').replace(/\s+/g, ' ').trim();
  return folded || null;
}

/**
 * Remove the leading YAML frontmatter block, delimiters included.
 *
 * DSH's file-based skill providers strip frontmatter before handing a body to
 * the model (`content: parsed.body.trim()`). Handing over the raw file instead
 * would render `name:`/`description:` as prose on every load and duplicate the
 * metadata that is already registered alongside it.
 *
 * @param {string} markdown full SKILL.md source
 * @returns {string} the body without frontmatter; the input unchanged when no
 *   frontmatter block is present, or when the body is empty
 */
function stripFrontmatter(markdown) {
  if (typeof markdown !== 'string') return markdown;
  const source = markdown.replace(/^\uFEFF/, '');
  const block = FRONTMATTER_BLOCK.exec(source);
  if (!block) return markdown;
  const body = source.slice(block[0].length).trim();
  return body === '' ? markdown : body;
}

/**
 * Best-effort natural version comparison, descending, for profile directory
 * names: numeric chunks compare as numbers so `1.10.0` outranks `1.9.0`.
 * Non-numeric chunks compare lexicographically; equal numbers break ties by
 * chunk length. Not a full semver implementation -- only ordering is needed.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number} negative when a sorts before b, positive when after
 */
function compareVersionsDescending(a, b) {
  const left = String(a).split(/(\d+)/);
  const right = String(b).split(/(\d+)/);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const x = left[i];
    const y = right[i];
    if (x === undefined) return 1;
    if (y === undefined) return -1;
    if (x === y) continue;
    const xNumeric = /^\d+$/.test(x);
    const yNumeric = /^\d+$/.test(y);
    if (xNumeric && yNumeric) {
      const byValue = Number(y) - Number(x);
      if (byValue !== 0) return byValue;
      return y.length - x.length;
    }
    return x < y ? 1 : -1; // descending lexicographic for non-numeric chunks
  }
  return 0;
}

/**
 * Resolve the schema library the host validates plugin config with.
 *
 * A normally installed plugin sits inside the profile's node_modules, so the
 * bare specifier resolves to the same hoisted copy the loader uses. A linked
 * install has no node_modules of its own, so fall back to the profile the host
 * reports via DSH_PROFILE_DIR. Returning null keeps the plugin fully working
 * without a Config schema.
 *
 * @returns {object|null} schemastery-style schema factory, or null
 */
function loadSchemaLibrary() {
  const candidates = ['@deepseek-ai/schemastery'];
  const modules = (dir) => path.join(dir, 'node_modules', '@deepseek-ai', 'schemastery');

  if (process.env.DSH_PROFILE_DIR) candidates.push(modules(process.env.DSH_PROFILE_DIR));

  // The injected hint is best-effort: discover the profile the same way the
  // launcher does, so a linked checkout (no node_modules of its own) still finds
  // the copy the host shares with its other plugins.
  try {
    const profilesRoot = path.join(os.homedir(), '.dsh', 'profiles');
    const preferred = process.env.DSH_PROFILE;
    if (preferred) candidates.push(modules(path.join(profilesRoot, preferred)));
    // readdirSync is lexicographic, which puts `1.9.0` ahead of `1.10.0`.
    // Sort by natural version order (descending) so the newest profile wins.
    const names = fs.readdirSync(profilesRoot).slice();
    names.sort(compareVersionsDescending);
    for (const name of names) {
      candidates.push(modules(path.join(profilesRoot, name)));
    }
  } catch {
    // No profiles tree (e.g. a CI checkout): keep the existing candidates.
  }

  const seen = new Set();
  for (const spec of candidates) {
    if (seen.has(spec)) continue;
    seen.add(spec);
    try {
      const loaded = require(spec);
      const schema = loaded && loaded.default ? loaded.default : loaded;
      // Building Config needs both builders. A copy exposing only `object`
      // would crash at construction time, so reject it at resolution time.
      if (schema && typeof schema.object === 'function' && typeof schema.boolean === 'function') {
        return schema;
      }
    } catch {
      // Not reachable for this install mode; try the next candidate.
    }
  }
  return null;
}

exports.name = 'rust-style-guide';

// Cordis `inject` entries are hard dependencies: only `skills` is required.
// `systemPrompt` is optional and is accessed through ctx.get below.
exports.inject = ['skills'];

// Exposed for node:test; extra exports are ignored by the Cordis plugin loader.
exports.findCargoManifest = findCargoManifest;
exports.parseFrontmatterDescription = parseFrontmatterDescription;
exports.stripFrontmatter = stripFrontmatter;
exports.loadSchemaLibrary = loadSchemaLibrary;

// The loader validates a row's `config` against this schema and Plugin Manager
// renders its form from it. Declared only when a schema library resolves and
// builds cleanly: a schemastery copy can pass the typeof checks yet throw in
// `object()`, and that must never break module loading. Losing the form is a
// safe degradation; failing to require the plugin is not.
const schemaLibrary = loadSchemaLibrary();
if (schemaLibrary) {
  try {
    const configSchema = schemaLibrary.object({
      autoInjectOnRustRepo: schemaLibrary.boolean().default(true)
        .description('Inject the short Rust hint only when a Cargo.toml is found at or above the session cwd; turn this off to suppress the hint entirely.'),
      enforceToolingReminder: schemaLibrary.boolean().default(true)
        .description('Append the batch toolchain-verification clause to the injected hint; turn this off to keep the hint without the clause (no effect when autoInjectOnRustRepo is off).'),
    });
    if (typeof configSchema === 'function') exports.Config = configSchema;
  } catch {
    // Some library builds expose the builders but fail while assembling the
    // schema; keep the plugin loadable, just without a Config form.
    delete exports.Config;
  }
}

/**
 * @param {import('cordis').Context} ctx
 * @param {{ autoInjectOnRustRepo?: boolean, enforceToolingReminder?: boolean }} config
 */
exports.apply = function apply(ctx, config = {}) {
  const logger = makeLogger(ctx);
  const skillDir = path.resolve(__dirname, '../skills/rust-engineering-style');
  const skillFile = path.join(skillDir, 'SKILL.md');

  // 1. Register the progressive-disclosure skill. Tolerate a missing service
  //    and an unreadable SKILL.md (log + skip instead of throwing).
  if (ctx && ctx.skills && typeof ctx.skills.register === 'function') {
    let rawContent;
    try {
      rawContent = fs.readFileSync(skillFile, 'utf8');
    } catch (err) {
      logger.warn('SKILL.md unreadable; skipping skill registration (code:', err && err.code, ')');
      rawContent = null;
    }

    if (typeof rawContent === 'string') {
      // DSH surfaces this `description` as the skill's trigger metadata, so it
      // must come from SKILL.md frontmatter (single source of truth) rather
      // than a short hardcoded string that shrinks the trigger surface.
      const description = parseFrontmatterDescription(rawContent) || FALLBACK_DESCRIPTION;
      // The registered body is the prose only; the frontmatter above is the
      // metadata channel and must not be echoed into the model's context.
      const content = stripFrontmatter(rawContent);
      try {
        ctx.skills.register({
          name: RUST_SKILL_NAME,
          description,
          // Without a directory resource base the Agent cannot discover the
          // six progressive-disclosure reference files under this path.
          resourceBase: { kind: 'directory', path: skillDir },
          path: skillDir,
          source: SKILL_SOURCE,
          content,
        });
        logger.info('Registered Rust engineering skill at:', skillDir);
      } catch (err) {
        logger.warn('Skill registration failed; continuing (code:', err && err.code, ')');
      }
    }
  }

  // 2. Optional, silent system-prompt hint. `autoInjectOnRustRepo` gates the
  //    whole hint; `enforceToolingReminder` only appends the batch clause and
  //    has no effect when the hint itself is disabled.
  const cfg = config && typeof config === 'object' ? config : {};
  if (cfg.autoInjectOnRustRepo === false) return;
  const hint = cfg.enforceToolingReminder === false
    ? SKILL_HINT
    : SKILL_HINT + TOOLCHAIN_CLAUSE;

  let systemPrompt;
  try {
    systemPrompt = ctx && typeof ctx.get === 'function' ? ctx.get('systemPrompt') : undefined;
  } catch {
    systemPrompt = undefined;
  }
  if (!systemPrompt || typeof systemPrompt.context !== 'function') return;

  // context() throws a TypeError on a non-finite order; guard it explicitly.
  let order = DEFAULT_PROMPT_ORDER;
  try {
    if (typeof systemPrompt.getContextOrder === 'function') {
      const candidate = systemPrompt.getContextOrder('PLUGIN_CLIS');
      if (Number.isFinite(candidate)) order = candidate;
    }
  } catch {
    // keep the known-valid fallback order
  }
  if (!Number.isFinite(order)) return;

  try {
    systemPrompt.context({
      name: 'rust-guardrail',
      order,
      interpolate: false,
      text: (promptContext) => {
        try {
          const cwd = promptContext && promptContext.session &&
            promptContext.session.header && promptContext.session.header.cwd;
          if (typeof cwd !== 'string' || cwd.trim() === '') return '';
          return findCargoManifest(cwd) ? hint : '';
        } catch {
          return '';
        }
      },
    });
  } catch (err) {
    logger.warn('System prompt context registration skipped (code:', err && err.code, ')');
  }
};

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
const PROMPT_TEXT = 'Rust skill: load per task; after a batch, pick a verification level.';
const FALLBACK_DESCRIPTION = 'High-signal Rust engineering practices adapted from the Google Rust Style Guide. Loads progressively for writing, refactoring, reviewing, or debugging Rust code and APIs.';

/**
 * Find the nearest Cargo.toml at or above `cwd`.
 *
 * Pure-ish helper: only stats one fixed filename per directory, never walks
 * directory contents, never parses TOML, and never throws.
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

  const visited = new Set();

  // Iterative walk: bounded depth + visited guard, so no deep call stack and no cycles.
  for (let depth = 0; depth < maxDepth; depth += 1) {
    if (visited.has(current)) return null;
    visited.add(current);

    const manifest = path.join(current, 'Cargo.toml');
    try {
      if (statSync(manifest).isFile()) return manifest;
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
      if (atBoundary) break;
    }

    const parent = path.dirname(current);
    if (!parent || parent === current) break; // filesystem root (also UNC share root)
    current = parent;
  }

  return null;
}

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

/**
 * Read the `description` field out of a SKILL.md frontmatter block.
 * Supports single-line values and folded/literal block scalars (`>` / `|`).
 *
 * @param {string} markdown full SKILL.md source
 * @returns {string|null} the collapsed description, or null when unavailable
 */
function parseFrontmatterDescription(markdown) {
  if (typeof markdown !== 'string') return null;
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  if (!block) return null;

  const body = block[1];
  const key = /^description:[ \t]*(.*)$/m.exec(body);
  if (!key) return null;

  const inline = key[1].trim();
  if (inline && !/^[>|][+-]?$/.test(inline)) {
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
    for (const name of fs.readdirSync(profilesRoot)) {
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
      if (schema && typeof schema.object === 'function') return schema;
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

// Exposed for node:test; an extra export is ignored by the Cordis plugin loader.
exports.findCargoManifest = findCargoManifest;
exports.parseFrontmatterDescription = parseFrontmatterDescription;

// The loader validates a row's `config` against this schema and Plugin Manager
// renders its form from it. Declared only when a schema library resolves, so a
// linked checkout without node_modules still loads (just without the form).
const schemaLibrary = loadSchemaLibrary();
if (schemaLibrary) {
  exports.Config = schemaLibrary.object({
    autoInjectOnRustRepo: schemaLibrary.boolean().default(true)
      .description('Inject the short Rust hint only when a Cargo.toml is found at or above the session cwd.'),
    enforceToolingReminder: schemaLibrary.boolean().default(true)
      .description('Allow the short toolchain reminder; both switches must be true for it to appear.'),
  });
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
    let content;
    try {
      content = fs.readFileSync(skillFile, 'utf8');
    } catch (err) {
      logger.warn('SKILL.md unreadable; skipping skill registration (code:', err && err.code, ')');
      content = null;
    }

    if (typeof content === 'string') {
      // DSH surfaces this `description` as the skill's trigger metadata, so it
      // must come from SKILL.md frontmatter (single source of truth) rather
      // than a short hardcoded string that shrinks the trigger surface.
      const description = parseFrontmatterDescription(content) || FALLBACK_DESCRIPTION;
      try {
        ctx.skills.register({
          name: RUST_SKILL_NAME,
          description,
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

  // 2. Optional, silent system-prompt hint. Both config switches keep their
  //    original meaning and default to true.
  const cfg = config && typeof config === 'object' ? config : {};
  if (cfg.autoInjectOnRustRepo === false || cfg.enforceToolingReminder === false) return;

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
          return findCargoManifest(cwd) ? PROMPT_TEXT : '';
        } catch {
          return '';
        }
      },
    });
  } catch (err) {
    logger.warn('System prompt context registration skipped (code:', err && err.code, ')');
  }
};

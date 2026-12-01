'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const plugin = require('../dsh/index.js');

const SKILL_DIR = path.resolve(__dirname, '../skills/rust-engineering-style');
const SKILL_FILE = path.join(SKILL_DIR, 'SKILL.md');
const SKILL_CONTENT = fs.readFileSync(SKILL_FILE, 'utf8');

// FIX-SPEC D2: exact prompt strings. These are known truths from the spec, not
// values read back from the implementation under test.
const SKILL_HINT = 'Rust skill: load rust-engineering-style per task; after a batch, pick a verification level.';
const TOOLCHAIN_CLAUSE = ' Batch-verify with the project toolchain before reporting done.';
const FULL_HINT = SKILL_HINT + TOOLCHAIN_CLAUSE;

const REFERENCE_FILES = [
  'async-and-concurrency.md',
  'errors-and-docs.md',
  'macros-and-codegen.md',
  'ownership-types-and-api.md',
  'testing-performance-and-dependencies.md',
  'unsafe-and-ffi.md',
];
const ASSET_FILES = ['clippy-check.sh', 'module-template.rs'];

function makeCtx(overrides = {}) {
  const registrations = [];
  const contexts = [];
  const logs = [];
  const services = overrides.services || {};

  const ctx = {
    registrations,
    contexts,
    logs,
    logger: (name) => ({
      info: (...args) => logs.push(['info', name, ...args]),
      warn: (...args) => logs.push(['warn', name, ...args]),
    }),
    skills: {
      register: (skill) => {
        registrations.push(skill);
        return { dispose() {} };
      },
    },
    get: (name) => services[name],
  };

  if ('logger' in overrides) ctx.logger = overrides.logger;
  if ('skills' in overrides) ctx.skills = overrides.skills;
  if ('get' in overrides) ctx.get = overrides.get;
  return ctx;
}

// B3: record every getContextOrder argument OUTSIDE the plugin's try/catch.
// An assertion inside the mock used to be swallowed by apply(); here the mock
// only records, and the caller asserts after apply() returns.
function makeSystemPrompt(overrides = {}) {
  const orderArgs = [];
  const base = {
    getContextOrder: () => 220,
    context: () => {},
  };
  Object.assign(base, overrides);
  const delegate = base.getContextOrder;
  base.getContextOrder = typeof delegate === 'function'
    ? (name) => { orderArgs.push(name); return delegate(name); }
    : delegate;
  Object.defineProperty(base, 'orderArgs', { value: orderArgs, enumerable: false });
  return base;
}

function makeTempRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-guide-plugin-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

// Independent oracle for schemastery availability. It must NOT call
// plugin.loadSchemaLibrary(): that is the function under test. Mirroring the
// documented resolution paths with a bare require tells us whether a valid
// schema exists on this machine, so mutating loadSchemaLibrary to always
// return null cannot silently turn the Config tests into skips.
function schemasteryIsReachable() {
  const candidates = ['@deepseek-ai/schemastery'];
  const modules = (dir) => path.join(dir, 'node_modules', '@deepseek-ai', 'schemastery');

  if (process.env.DSH_PROFILE_DIR) candidates.push(modules(process.env.DSH_PROFILE_DIR));
  try {
    const profilesRoot = path.join(os.homedir(), '.dsh', 'profiles');
    if (process.env.DSH_PROFILE) candidates.push(modules(path.join(profilesRoot, process.env.DSH_PROFILE)));
    for (const name of fs.readdirSync(profilesRoot)) {
      candidates.push(modules(path.join(profilesRoot, name)));
    }
  } catch {
    // No profiles tree; keep the bare specifier candidate only.
  }

  for (const spec of candidates) {
    try {
      const loaded = require(spec);
      const schema = loaded && loaded.default ? loaded.default : loaded;
      if (schema && typeof schema.object === 'function' && typeof schema.boolean === 'function') {
        return true;
      }
    } catch {
      // try next candidate
    }
  }
  return false;
}

const SCHEMA_REACHABLE = schemasteryIsReachable();

function clearManifestCache() {
  assert.equal(typeof plugin.findCargoManifest.clearCache, 'function',
    'findCargoManifest.clearCache must be exported (FIX-SPEC D3)');
  plugin.findCargoManifest.clearCache();
}

// Patch console.info / console.warn for the duration of `fn` and restore them
// in a finally block. node:test runs tests in one file serially by default;
// this lock is intentional (no `concurrency` option anywhere in this file).
function withConsolePatched(fn, overrides = {}) {
  const originalInfo = console.info;
  const originalWarn = console.warn;
  const seen = [];
  console.info = overrides.info || ((...args) => seen.push(['info', ...args]));
  console.warn = overrides.warn || ((...args) => seen.push(['warn', ...args]));
  try {
    return fn(seen);
  } finally {
    console.info = originalInfo;
    console.warn = originalWarn;
  }
}

test('module exports keep the Cordis plugin shape', () => {
  assert.equal(plugin.name, 'rust-style-guide');
  assert.equal(typeof plugin.apply, 'function');
  assert.equal(typeof plugin.findCargoManifest, 'function');
  assert.equal(typeof plugin.parseFrontmatterDescription, 'function');
  assert.equal(typeof plugin.loadSchemaLibrary, 'function',
    'loadSchemaLibrary must be exported (FIX-SPEC A1 / B0)');
  assert.equal(typeof plugin.findCargoManifest.clearCache, 'function',
    'findCargoManifest.clearCache must be exported (FIX-SPEC D3)');
  assert.ok(Array.isArray(plugin.inject));
  assert.deepEqual(plugin.inject, ['skills'],
    'skills must be the only hard dependency (extra entries are an undeclared hard dep)');
  assert.ok(!plugin.inject.includes('systemPrompt'), 'systemPrompt must not be a hard dependency');
});

test('normal registration passes a valid SkillRegistration', () => {
  const ctx = makeCtx();
  assert.doesNotThrow(() => plugin.apply(ctx, {}));
  assert.equal(ctx.registrations.length, 1);

  const skill = ctx.registrations[0];
  const allowed = new Set([
    'name', 'description', 'path', 'source', 'content',
    'whenToUse', 'resourceBase', 'metadata', 'invocation', 'provider',
  ]);
  for (const key of Object.keys(skill)) {
    assert.ok(allowed.has(key), `unexpected SkillRegistration field: ${key}`);
  }
  for (const key of ['name', 'description', 'source', 'content']) {
    assert.equal(typeof skill[key], 'string');
    assert.ok(skill[key].length > 0, `${key} must be non-empty`);
  }
  assert.equal(skill.name, 'rust-engineering-style');
  assert.equal(skill.path, SKILL_DIR);
  assert.equal(skill.source, '@dsh/plugin-rust-style-guide');
});

test('SKILL.md body is passed into registration without its frontmatter', () => {
  const ctx = makeCtx();
  plugin.apply(ctx, {});
  const { content } = ctx.registrations[0];

  // DSH's file-based skill providers strip frontmatter; a runtime registration
  // must match that or the model sees `name:`/`description:` as prose.
  assert.ok(!content.startsWith('---'), 'frontmatter delimiters must be stripped from content');
  assert.ok(!content.includes('\nname: rust-engineering-style'), 'frontmatter keys must not reach the body');
  assert.ok(content.startsWith('# Rust Engineering'), 'content must start with the SKILL.md heading');
  // The stripped body is exactly the file minus its frontmatter block.
  const fm = /^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(SKILL_CONTENT);
  assert.ok(fm, 'fixture SKILL.md must have a frontmatter block');
  assert.equal(content, SKILL_CONTENT.slice(fm[0].length).trim());
});

test('stripFrontmatter removes only a leading frontmatter block', () => {
  assert.equal(typeof plugin.stripFrontmatter, 'function',
    'stripFrontmatter must be exported (frontmatter/content contract)');
  assert.equal(plugin.stripFrontmatter('---\nname: x\n---\nbody\n'), 'body');
  assert.equal(plugin.stripFrontmatter('\uFEFF---\r\ndescription: y\r\n---\r\nbody\r\n'), 'body');
  assert.equal(plugin.stripFrontmatter('no frontmatter here'), 'no frontmatter here');
  assert.equal(plugin.stripFrontmatter('---\nname: x\n---\n'), '---\nname: x\n---\n',
    'a frontmatter-only file must fall back to its raw content, never to an empty body');
  assert.equal(plugin.stripFrontmatter(undefined), undefined);
  assert.equal(plugin.stripFrontmatter('body\n---\nname: late\n---\n'),
    'body\n---\nname: late\n---\n', 'a non-leading block is body text, not frontmatter');
});

test('registered description comes from the SKILL.md frontmatter', () => {
  assert.equal(typeof plugin.parseFrontmatterDescription, 'function');
  const ctx = makeCtx();
  plugin.apply(ctx, {});
  const { description } = ctx.registrations[0];

  // B2: assert against known truths from SKILL.md, never against
  // plugin.parseFrontmatterDescription(...) itself (self-justifying assertion).
  assert.ok(description.startsWith('Apply high-signal Rust engineering rules'),
    `description must start with the known frontmatter text, got: ${description.slice(0, 60)}`);
  assert.equal(description.length, 468,
    'description must be exactly the 468-character frontmatter value');
  assert.ok(!description.includes('---'), 'frontmatter delimiters must be stripped');
  for (const term of ['unsafe', 'async', 'Result']) {
    assert.ok(description.toLowerCase().includes(term.toLowerCase()),
      `description should mention ${term}`);
  }
  assert.equal(plugin.parseFrontmatterDescription('no frontmatter here'), null);
  assert.equal(plugin.parseFrontmatterDescription(undefined), null);
});

// B1.1 — explicit skip instead of `if (!Config) return`. When schemastery is
// genuinely unreachable the skip is counted and visible in TAP output.
test('Config schema declares both switches with default true',
  { skip: SCHEMA_REACHABLE ? false : 'schemastery unavailable' }, () => {
    assert.equal(typeof plugin.Config, 'function',
      'Config must be exported when a schema library resolves');
    const defaults = plugin.Config({});
    assert.equal(defaults.autoInjectOnRustRepo, true);
    assert.equal(defaults.enforceToolingReminder, true);
    const overridden = plugin.Config({ autoInjectOnRustRepo: false, enforceToolingReminder: false });
    assert.equal(overridden.autoInjectOnRustRepo, false);
    assert.equal(overridden.enforceToolingReminder, false);
  });

// B1.2 — never skipped. On a machine where schemastery is reachable this MUST
// get a real schema; mutating loadSchemaLibrary to `return null` fails here.
test('schema library resolution degrades to no Config without throwing', () => {
  let schema;
  assert.doesNotThrow(() => { schema = plugin.loadSchemaLibrary(); });
  if (SCHEMA_REACHABLE) {
    assert.ok(schema && typeof schema.object === 'function' && typeof schema.boolean === 'function',
      'loadSchemaLibrary must resolve the reachable schemastery copy (object + boolean factories)');
  } else {
    assert.equal(schema, null, 'unreachable schemastery must degrade to null');
  }

  // Even with no Config at all, apply must still register the skill.
  const ctx = makeCtx();
  assert.doesNotThrow(() => plugin.apply(ctx, {}));
  assert.equal(ctx.registrations.length, 1);
  assert.equal(ctx.registrations[0].name, 'rust-engineering-style');
});

test('skill registration happens whether or not Config is declared', () => {
  const ctx = makeCtx();
  assert.doesNotThrow(() => plugin.apply(ctx, {}));
  assert.equal(ctx.registrations.length, 1);
  assert.equal(ctx.registrations[0].name, 'rust-engineering-style');
});

test('ctx.skills missing does not crash', () => {
  const ctx = makeCtx({ skills: undefined });
  assert.doesNotThrow(() => plugin.apply(ctx, {}));
  assert.equal(ctx.registrations.length, 0);
});

test('systemPrompt missing still registers the skill', () => {
  const ctx = makeCtx({ services: {} });
  assert.doesNotThrow(() => plugin.apply(ctx, {}));
  assert.equal(ctx.registrations.length, 1);
  assert.equal(ctx.contexts.length, 0);
});

test('missing ctx.get (context API) degrades safely', () => {
  const ctx = makeCtx({ get: undefined });
  assert.doesNotThrow(() => plugin.apply(ctx, {}));
  assert.equal(ctx.registrations.length, 1);
  assert.equal(ctx.contexts.length, 0);
});

test('ctx.logger missing does not crash', () => {
  const ctx = makeCtx({ logger: undefined });
  withConsolePatched(() => {
    assert.doesNotThrow(() => plugin.apply(ctx, {}));
  });
  assert.equal(ctx.registrations.length, 1);
});

// B4: the two switches must produce three distinguishable outcomes.
test('two config switches produce three distinct injection outcomes', (t) => {
  assert.equal(SKILL_HINT.length, 91);
  // FIX-SPEC D2 gives the literal string below; its stated length of 64 is a
  // typo (the literal is 63). The lead confirmed 63 / 154 as authoritative.
  assert.equal(TOOLCHAIN_CLAUSE.length, 63);
  assert.equal(FULL_HINT.length, 154);

  const crate = makeTempRoot(t);
  fs.writeFileSync(path.join(crate, 'Cargo.toml'), '[package]\nname = "fixture"\n');

  const cases = [
    [{}, FULL_HINT, 154],
    [{ enforceToolingReminder: false }, SKILL_HINT, 91],
    [{ autoInjectOnRustRepo: false }, '', 0],
  ];

  for (const [config, expectedText, expectedLength] of cases) {
    const contexts = [];
    const systemPrompt = makeSystemPrompt({ context: (c) => contexts.push(c) });
    const ctx = makeCtx({ services: { systemPrompt } });
    assert.doesNotThrow(() => plugin.apply(ctx, config),
      `apply threw for config ${JSON.stringify(config)}`);
    assert.equal(ctx.registrations.length, 1, 'skill must register in every config combination');

    if (config.autoInjectOnRustRepo === false) {
      assert.equal(contexts.length, 0,
        'autoInjectOnRustRepo:false must not call systemPrompt.context at all');
    } else {
      assert.equal(contexts.length, 1,
        `expected one context for config ${JSON.stringify(config)}`);
      const text = contexts[0].text({ session: { header: { cwd: crate } } });
      assert.equal(text, expectedText);
      assert.equal(text.length, expectedLength);
    }
  }
});

// Old name was `config switches off: no prompt context, but skill still
// registered`; renamed because under the new D1 semantics only
// autoInjectOnRustRepo switches off injection (enforceToolingReminder:false
// still injects SKILL_HINT — covered by the B4 matrix above).
test('autoInjectOnRustRepo=false: no prompt context, but skill still registered', () => {
  const contexts = [];
  const systemPrompt = makeSystemPrompt({ context: (c) => contexts.push(c) });
  const ctx = makeCtx({ services: { systemPrompt } });
  assert.doesNotThrow(() => plugin.apply(ctx, { autoInjectOnRustRepo: false }));
  assert.equal(ctx.registrations.length, 1, 'skill should still register');
  assert.equal(contexts.length, 0, 'no prompt context expected');
});

test('invalid config type falls back to defaults (both switches true)', (t) => {
  const crate = makeTempRoot(t);
  fs.writeFileSync(path.join(crate, 'Cargo.toml'), '[package]\nname = "fixture"\n');
  for (const config of [undefined, null, 'not-an-object', 42]) {
    const contexts = [];
    const systemPrompt = makeSystemPrompt({ context: (c) => contexts.push(c) });
    const ctx = makeCtx({ services: { systemPrompt } });
    assert.doesNotThrow(() => plugin.apply(ctx, config));
    assert.equal(ctx.registrations.length, 1);
    assert.equal(contexts.length, 1, `config=${String(config)} should use default true`);
    const text = contexts[0].text({ session: { header: { cwd: crate } } });
    assert.equal(text, FULL_HINT, `config=${String(config)} must use both default switches`);
  }
});

test('prompt context uses getContextOrder("PLUGIN_CLIS") and a finite order', (t) => {
  const crate = makeTempRoot(t);
  fs.writeFileSync(path.join(crate, 'Cargo.toml'), '[package]\nname = "fixture"\n');
  const contexts = [];
  const systemPrompt = makeSystemPrompt({ context: (c) => contexts.push(c) });
  const ctx = makeCtx({ services: { systemPrompt } });
  plugin.apply(ctx, {});

  // B3: assert OUTSIDE the plugin's try/catch. A mock-internal assert used to
  // be swallowed, letting 'WRONG_ORDER' survive mutation testing.
  assert.deepEqual(systemPrompt.orderArgs, ['PLUGIN_CLIS']);

  assert.equal(contexts.length, 1);
  const context = contexts[0];
  assert.equal(context.name, 'rust-guardrail');
  assert.equal(context.order, 220);
  assert.ok(Number.isFinite(context.order));
  assert.equal(context.interpolate, false);
  assert.equal(typeof context.text, 'function');
  const text = context.text({ session: { header: { cwd: crate } } });
  assert.equal(text, FULL_HINT);
  assert.ok(!text.includes('\n'), 'prompt text must be one line');
});

test('non-finite or throwing getContextOrder falls back to a finite order', () => {
  for (const getContextOrder of [() => NaN, () => { throw new Error('boom'); }, undefined]) {
    const contexts = [];
    const systemPrompt = makeSystemPrompt({ getContextOrder, context: (c) => contexts.push(c) });
    const ctx = makeCtx({ services: { systemPrompt } });
    assert.doesNotThrow(() => plugin.apply(ctx, {}));
    assert.equal(contexts.length, 1);
    assert.equal(contexts[0].order, 220, 'fallback order must be the known-valid PLUGIN_CLIS value');
  }
});

test('a throwing systemPrompt.context is caught', () => {
  const systemPrompt = makeSystemPrompt({
    context: () => { throw new Error('cannot register context'); },
  });
  const ctx = makeCtx({ services: { systemPrompt } });
  assert.doesNotThrow(() => plugin.apply(ctx, {}));
  assert.equal(ctx.registrations.length, 1);
  assert.ok(ctx.logs.some((entry) => entry[0] === 'warn'
      && entry.join(' ').includes('System prompt context registration skipped')),
    'a rejected context() must emit a warning, not be silently swallowed');
});

test('text callback is silent without a manifest and concise with one', (t) => {
  const root = makeTempRoot(t);
  const contexts = [];
  const systemPrompt = makeSystemPrompt({ context: (c) => contexts.push(c) });
  const ctx = makeCtx({ services: { systemPrompt } });
  plugin.apply(ctx, {});
  const text = contexts[0].text;

  assert.equal(text(), '');
  assert.equal(text(null), '');
  assert.equal(text({}), '');
  assert.equal(text({ session: { header: { cwd: '' } } }), '');
  assert.equal(text({ session: { header: { cwd: 123 } } }), '');
  assert.equal(text({ session: { header: { cwd: root } } }), '');

  fs.writeFileSync(path.join(root, 'Cargo.toml'), '[package]\n');
  const injected = text({ session: { header: { cwd: path.join(root, 'src') } } });
  assert.equal(injected, FULL_HINT);
  assert.equal(injected.length, 154);
});

test('unreadable SKILL.md logs a warning and skips registration without throwing', () => {
  const original = fs.readFileSync;
  fs.readFileSync = function patched(p, ...rest) {
    if (typeof p === 'string' && p.endsWith(path.join('rust-engineering-style', 'SKILL.md'))) {
      const err = new Error('denied');
      err.code = 'EACCES';
      throw err;
    }
    return original.apply(this, [p, ...rest]);
  };
  try {
    const ctx = makeCtx();
    assert.doesNotThrow(() => plugin.apply(ctx, {}));
    assert.equal(ctx.registrations.length, 0);
    assert.ok(ctx.logs.some((entry) => entry[0] === 'warn' && entry.join(' ').includes('SKILL.md')));
  } finally {
    fs.readFileSync = original;
  }
});

test('logs do not leak environment variables or credentials', () => {
  const secret = 'sentinel-value-12345';
  process.env.DSH_SENTINEL_SECRET = secret;
  const envDump = JSON.stringify(process.env); // full-serialization baseline

  const originalInfo = console.info;
  const originalWarn = console.warn;
  const consoleLogs = [];
  console.info = (...args) => consoleLogs.push(['info', ...args]);
  console.warn = (...args) => consoleLogs.push(['warn', ...args]);

  try {
    // Path A: logs routed through ctx.logger.
    const withLogger = makeCtx();
    plugin.apply(withLogger, {});
    assert.ok(withLogger.logs.length > 0, 'ctx.logger path should emit a log line');

    // Path B: console fallback. Working skills exercise console.info; a
    // throwing register exercises console.warn; both have no ctx.logger.
    plugin.apply(makeCtx({ logger: undefined }), {});
    plugin.apply(makeCtx({
      logger: undefined,
      skills: { register() { throw new Error('registration refused'); } },
    }), {});
    assert.ok(consoleLogs.some((entry) => entry[0] === 'info'),
      'console.info fallback should be used');
    assert.ok(consoleLogs.some((entry) => entry[0] === 'warn'),
      'console.warn fallback should be used');

    const allText = [
      ...withLogger.logs.map((entry) => entry.join(' ')),
      ...consoleLogs.map((entry) => entry.join(' ')),
    ].join('\n');

    assert.ok(!allText.includes(secret), 'sentinel value must not leak into logs');
    assert.ok(!allText.includes(envDump), 'full process.env dump must not leak into logs');
    assert.ok(!allText.includes('DSH_SENTINEL_SECRET'), 'sentinel key must not leak into logs');
  } finally {
    console.info = originalInfo;
    console.warn = originalWarn;
    delete process.env.DSH_SENTINEL_SECRET;
  }
});

// ---- B5: resourceBase ----------------------------------------------------

test('resourceBase is registered and points to a directory containing all skill resources', () => {
  const ctx = makeCtx();
  plugin.apply(ctx, {});
  assert.equal(ctx.registrations.length, 1);
  const reg = ctx.registrations[0];

  assert.deepEqual(reg.resourceBase, { kind: 'directory', path: SKILL_DIR });
  assert.ok(fs.existsSync(reg.resourceBase.path), 'resourceBase.path must exist');
  assert.equal(fs.statSync(reg.resourceBase.path).isDirectory(), true,
    'resourceBase.kind must agree with the on-disk entry type');

  for (const name of REFERENCE_FILES) {
    const file = path.join(reg.resourceBase.path, 'references', name);
    assert.ok(fs.existsSync(file), `missing L3 reference: ${file}`);
  }
  for (const name of ASSET_FILES) {
    const file = path.join(reg.resourceBase.path, 'assets', name);
    assert.ok(fs.existsSync(file), `missing asset: ${file}`);
  }
});

// ---- B6: findCargoManifest cache ----------------------------------------

test('findCargoManifest caches results for the real fs', (t) => {
  const root = makeTempRoot(t);
  const manifest = path.join(root, 'Cargo.toml');
  fs.writeFileSync(manifest, '[package]\nname = "fixture"\n');
  clearManifestCache();

  let stats = 0;
  const original = fs.statSync;
  fs.statSync = function counted(...args) {
    stats += 1;
    return original.apply(this, args);
  };
  try {
    assert.equal(plugin.findCargoManifest(root), manifest);
    assert.equal(plugin.findCargoManifest(root), manifest);
  } finally {
    fs.statSync = original;
  }
  assert.equal(stats, 1, 'the second call must be served from cache (one stat total)');
});

test('findCargoManifest.clearCache invalidates the cache', (t) => {
  const root = makeTempRoot(t);
  const manifest = path.join(root, 'Cargo.toml');
  fs.writeFileSync(manifest, '[package]\nname = "fixture"\n');
  clearManifestCache();

  let stats = 0;
  const original = fs.statSync;
  fs.statSync = function counted(...args) {
    stats += 1;
    return original.apply(this, args);
  };
  try {
    assert.equal(plugin.findCargoManifest(root), manifest);
    assert.equal(plugin.findCargoManifest(root), manifest);
    assert.equal(stats, 1, 'cache is active before clearCache');
    plugin.findCargoManifest.clearCache();
    assert.equal(plugin.findCargoManifest(root), manifest);
  } finally {
    fs.statSync = original;
  }
  assert.equal(stats, 2, 'clearCache must force a fresh stat on the next call');
});

test('findCargoManifest with injected fs bypasses the cache', (t) => {
  const root = makeTempRoot(t);
  const manifest = path.join(root, 'Cargo.toml');
  fs.writeFileSync(manifest, '[package]\nname = "fixture"\n');
  clearManifestCache();

  let stats = 0;
  const fakeFs = {
    statSync(p) {
      stats += 1;
      if (p === manifest) return { isFile: () => true };
      const err = new Error('missing');
      err.code = 'ENOENT';
      throw err;
    },
  };
  assert.equal(plugin.findCargoManifest(root, { fs: fakeFs }), manifest);
  assert.equal(plugin.findCargoManifest(root, { fs: fakeFs }), manifest);
  assert.equal(stats, 2, 'opts.fs must never hit the module-level cache');
});

// The cache key must carry the walk options: a boundary-disabled result used to
// be served to a later default call for the same directory (regression).
test('findCargoManifest cache entries are keyed by the walk options', (t) => {
  const root = makeTempRoot(t);
  const manifest = path.join(root, 'Cargo.toml');
  fs.writeFileSync(manifest, '[package]\nname = "ancestor"\n');
  const repo = path.join(root, 'worktree');
  const sub = path.join(repo, 'src');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.mkdirSync(sub, { recursive: true });
  clearManifestCache();

  // Boundary disabled: the ancestor manifest is reachable through the .git marker.
  assert.equal(plugin.findCargoManifest(sub, { stopAtRepoBoundary: false }), manifest);
  // Same directory, default options: the .git boundary must still win.
  assert.equal(plugin.findCargoManifest(sub), null,
    'a boundary-disabled cached result must not answer a default call');

  // The opposite order must not leak the other way either.
  clearManifestCache();
  assert.equal(plugin.findCargoManifest(sub), null);
  assert.equal(plugin.findCargoManifest(sub, { stopAtRepoBoundary: false }), manifest);
  clearManifestCache();
});

// ---- B7: frontmatter boundary matrix ------------------------------------

test('frontmatter: UTF-8 BOM is tolerated', () => {
  assert.equal(
    plugin.parseFrontmatterDescription('\uFEFF---\ndescription: bom value\n---\nbody'),
    'bom value');
});

test('frontmatter: trailing spaces after the opening delimiter are tolerated', () => {
  assert.equal(
    plugin.parseFrontmatterDescription('--- \t\ndescription: trailing spaces\n---\nbody'),
    'trailing spaces');
});

test('frontmatter: |2 indented block scalar is folded', () => {
  const markdown = '---\ndescription: |2\n  alpha line\n  beta line\n---\nbody';
  assert.equal(plugin.parseFrontmatterDescription(markdown), 'alpha line beta line');
});

test('frontmatter: >- chomped folded block scalar is supported', () => {
  const markdown = '---\ndescription: >-\n  folded one\n  folded two\n---\nbody';
  assert.equal(plugin.parseFrontmatterDescription(markdown), 'folded one folded two');
});

test('frontmatter: CRLF line endings are tolerated', () => {
  assert.equal(
    plugin.parseFrontmatterDescription('---\r\ndescription: crlf value\r\n---\r\nbody'),
    'crlf value');
});

test('frontmatter: inline value containing a colon is preserved', () => {
  assert.equal(
    plugin.parseFrontmatterDescription('---\ndescription: colon: inside value\n---\nbody'),
    'colon: inside value');
});

test('frontmatter: missing frontmatter returns null', () => {
  assert.equal(plugin.parseFrontmatterDescription('no frontmatter here'), null);
  assert.equal(plugin.parseFrontmatterDescription('name: x\ndescription: orphan\n'), null);
  assert.equal(plugin.parseFrontmatterDescription(null), null);
});

test('frontmatter: empty description returns null', () => {
  assert.equal(plugin.parseFrontmatterDescription('---\ndescription:\n---\nbody'), null);
  assert.equal(plugin.parseFrontmatterDescription('---\ndescription: ""\n---\nbody'), null);
  assert.equal(plugin.parseFrontmatterDescription("---\ndescription: ''\n---\nbody"), null);
});

// ---- B8: repeated apply -------------------------------------------------

test('repeated apply on the same ctx registers twice (host deduplicates)', () => {
  const ctx = makeCtx();
  assert.doesNotThrow(() => plugin.apply(ctx, {}));
  assert.doesNotThrow(() => plugin.apply(ctx, {}));
  // FIX-SPEC D5: the real Cordis runtime is first-wins on a duplicate runtime
  // name and warns; it never produces two live entries. The plugin therefore
  // intentionally has NO idempotence guard, and at this fake-ctx level we
  // observe two registration calls. Do not add a guard to make this 1.
  assert.equal(ctx.registrations.length, 2);
});

// ---- Coverage gaps named in TESTS.md ------------------------------------

test('ctx.get throwing is swallowed and the skill still registers', () => {
  const ctx = makeCtx({ get: () => { throw new Error('get failed'); } });
  assert.doesNotThrow(() => plugin.apply(ctx, {}));
  assert.equal(ctx.registrations.length, 1);
  assert.equal(ctx.contexts.length, 0);
});

test('makeLogger: a throwing ctx.logger falls back to console without throwing', () => {
  const ctx = makeCtx({ logger: () => { throw new Error('logger factory failed'); } });
  let seen;
  withConsolePatched((logs) => {
    assert.doesNotThrow(() => plugin.apply(ctx, {}));
    seen = logs;
  });
  assert.equal(ctx.registrations.length, 1);
  assert.ok(seen.some(([level]) => level === 'info'),
    'a throwing ctx.logger must fall through to console.info');
});

test('makeLogger: a logger missing info/warn falls back to console', () => {
  const ctx = makeCtx({ logger: () => ({}) });
  let seen;
  withConsolePatched((logs) => {
    assert.doesNotThrow(() => plugin.apply(ctx, {}));
    seen = logs;
  });
  assert.equal(ctx.registrations.length, 1);
  assert.ok(seen.some(([level]) => level === 'info'),
    'a logger without info() must fall through to console.info');
});

test('makeLogger: a throwing console method does not break apply', () => {
  const ctx = makeCtx({ logger: undefined });
  withConsolePatched(() => {
    assert.doesNotThrow(() => plugin.apply(ctx, {}));
  }, {
    info: () => { throw new Error('console.info refused'); },
    warn: () => { throw new Error('console.warn refused'); },
  });
  assert.equal(ctx.registrations.length, 1);
});

test('findCargoManifest visited set prevents a cyclic directory walk', () => {
  const originalDirname = path.dirname;
  const root = path.parse(process.cwd()).root;
  const a = path.join(root, 'cycle-a');
  const b = path.join(root, 'cycle-b');
  let stats = 0;
  const fakeFs = {
    statSync() {
      stats += 1;
      const err = new Error('missing');
      err.code = 'ENOENT';
      throw err;
    },
  };
  let useA = false;
  // Force parent(a) = b and parent(b) = a. Without the `visited` guard the
  // walk would keep cycling until maxDepth (64) instead of returning after
  // three stats (start + a + b).
  path.dirname = () => { useA = !useA; return useA ? a : b; };
  try {
    assert.equal(plugin.findCargoManifest(path.join(root, 'cycle-start'), { fs: fakeFs }), null);
  } finally {
    path.dirname = originalDirname;
  }
  assert.equal(stats, 3, 'visited guard must break the cycle after three stats');
});

test('findCargoManifest tolerates an existsSync that throws', () => {
  const root = path.parse(process.cwd()).root;
  const project = path.join(root, 'proj-with-broken-boundary');
  const manifest = path.join(project, 'Cargo.toml');
  const fakeFs = {
    statSync(p) {
      if (p === manifest) return { isFile: () => true };
      const err = new Error('missing');
      err.code = 'ENOENT';
      throw err;
    },
    existsSync() { throw new Error('boundary marker unreadable'); },
  };
  assert.equal(plugin.findCargoManifest(path.join(project, 'src'), { fs: fakeFs }), manifest);
});

test('a non-finite resolved order makes the plugin skip context registration', (t) => {
  const crate = makeTempRoot(t);
  fs.writeFileSync(path.join(crate, 'Cargo.toml'), '[package]\nname = "fixture"\n');
  const contexts = [];
  const systemPrompt = makeSystemPrompt({ context: (c) => contexts.push(c) });
  const ctx = makeCtx({ services: { systemPrompt } });

  // Force the final `!Number.isFinite(order)` guard: with isFinite stubbed to
  // false, getContextOrder's candidate is rejected and the order fallback is
  // then rejected too, so context() must never be called.
  const originalIsFinite = Number.isFinite;
  Number.isFinite = () => false;
  try {
    assert.doesNotThrow(() => plugin.apply(ctx, {}));
  } finally {
    Number.isFinite = originalIsFinite;
  }
  assert.equal(ctx.registrations.length, 1);
  assert.equal(contexts.length, 0, 'non-finite order must skip context registration');
});

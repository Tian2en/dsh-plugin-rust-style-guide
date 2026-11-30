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

function makeSystemPrompt(overrides = {}) {
  return Object.assign({
    getContextOrder: (name) => {
      assert.equal(name, 'PLUGIN_CLIS');
      return 220;
    },
    context: (context) => {
      // captured by the caller's ctx when using makeCtx services
    },
  }, overrides);
}

function makeTempRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-guide-plugin-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('module exports keep the Cordis plugin shape', () => {
  assert.equal(plugin.name, 'rust-style-guide');
  assert.equal(typeof plugin.apply, 'function');
  assert.equal(typeof plugin.findCargoManifest, 'function');
  assert.ok(Array.isArray(plugin.inject));
  assert.ok(plugin.inject.includes('skills'));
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

test('SKILL.md file content is passed into registration', () => {
  const ctx = makeCtx();
  plugin.apply(ctx, {});
  assert.equal(ctx.registrations[0].content, SKILL_CONTENT);
});

test('registered description comes from the SKILL.md frontmatter', () => {
  assert.equal(typeof plugin.parseFrontmatterDescription, 'function');
  const ctx = makeCtx();
  plugin.apply(ctx, {});
  const { description } = ctx.registrations[0];

  assert.equal(description, plugin.parseFrontmatterDescription(SKILL_CONTENT));
  assert.ok(description.length > 300,
    `description too short (${description.length}); the trigger surface would shrink`);
  assert.ok(!description.includes('---'), 'frontmatter delimiters must be stripped');
  for (const term of ['unsafe', 'async', 'Result']) {
    assert.ok(description.toLowerCase().includes(term.toLowerCase()),
      `description should mention ${term}`);
  }
  assert.equal(plugin.parseFrontmatterDescription('no frontmatter here'), null);
  assert.equal(plugin.parseFrontmatterDescription(undefined), null);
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
  const originalInfo = console.info;
  console.info = () => {};
  try {
    assert.doesNotThrow(() => plugin.apply(ctx, {}));
  } finally {
    console.info = originalInfo;
  }
  assert.equal(ctx.registrations.length, 1);
});

test('config switches off: no prompt context, but skill still registered', () => {
  for (const key of ['autoInjectOnRustRepo', 'enforceToolingReminder']) {
    const contexts = [];
    const systemPrompt = makeSystemPrompt({ context: (c) => contexts.push(c) });
    const ctx = makeCtx({ services: { systemPrompt } });
    assert.doesNotThrow(() => plugin.apply(ctx, { [key]: false }));
    assert.equal(ctx.registrations.length, 1, `${key}: skill should still register`);
    assert.equal(contexts.length, 0, `${key}: no prompt context expected`);
  }
});

test('invalid config type falls back to defaults (both switches true)', () => {
  for (const config of [undefined, null, 'not-an-object', 42]) {
    const contexts = [];
    const systemPrompt = makeSystemPrompt({ context: (c) => contexts.push(c) });
    const ctx = makeCtx({ services: { systemPrompt } });
    assert.doesNotThrow(() => plugin.apply(ctx, config));
    assert.equal(ctx.registrations.length, 1);
    assert.equal(contexts.length, 1, `config=${String(config)} should use default true`);
  }
});

test('prompt context uses getContextOrder("PLUGIN_CLIS") and a finite order', (t) => {
  const crate = makeTempRoot(t);
  fs.writeFileSync(path.join(crate, 'Cargo.toml'), '[package]\nname = "fixture"\n');
  const contexts = [];
  const systemPrompt = makeSystemPrompt({ context: (c) => contexts.push(c) });
  const ctx = makeCtx({ services: { systemPrompt } });
  plugin.apply(ctx, {});

  assert.equal(contexts.length, 1);
  const context = contexts[0];
  assert.equal(context.name, 'rust-guardrail');
  assert.equal(context.order, 220);
  assert.ok(Number.isFinite(context.order));
  assert.equal(context.interpolate, false);
  assert.equal(typeof context.text, 'function');
  const text = context.text({ session: { header: { cwd: crate } } });
  assert.equal(text, 'Rust skill: load per task; after a batch, pick a verification level.');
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
  assert.equal(injected, 'Rust skill: load per task; after a batch, pick a verification level.');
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
  const secret = 'rs-guide-test-secret-4f9a2c';
  process.env.RS_GUIDE_TEST_SECRET = secret;
  try {
    const ctx = makeCtx();
    plugin.apply(ctx, {});
    assert.ok(!JSON.stringify(ctx.logs).includes(secret));
  } finally {
    delete process.env.RS_GUIDE_TEST_SECRET;
  }
});

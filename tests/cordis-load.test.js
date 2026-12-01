'use strict';

// Real Cordis runtime verification (no fake ctx).
//
// These tests load the ACTUAL @deepseek-ai/cordis runtime shipped inside DSH's
// app.asar and mount dsh/index.js through ctx.plugin(), exercising the real
// inject resolution, apply() timing and fiber disposal lifecycle.
//
// Run with the DSH electron-as-node runtime, e.g.:
//   ELECTRON_RUN_AS_NODE=1 NODE_PATH=<dsh>/node_modules \
//   <DSH_NODE_EXECUTABLE> --test tests/cordis-load.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Resolve the real Cordis runtime. Normal resolution works when NODE_PATH
// points at the DSH asar node_modules; the fallback derives that path from the
// running Electron executable so the test is self-contained.
function loadCordis() {
  try {
    return require('@deepseek-ai/cordis');
  } catch (first) {
    const base = path.join(path.dirname(process.execPath), 'resources', 'app.asar', 'dsh', 'node_modules');
    try {
      return require(path.join(base, '@deepseek-ai', 'cordis'));
    } catch (second) {
      const err = new Error('cannot load real @deepseek-ai/cordis: '
        + String(first && first.message) + ' | ' + String(second && second.message));
      err.code = 'CORDIS_UNAVAILABLE';
      throw err;
    }
  }
}

function cordisPackageJsonPath() {
  try {
    return require.resolve('@deepseek-ai/cordis/package.json');
  } catch {
    const base = path.join(path.dirname(process.execPath), 'resources', 'app.asar', 'dsh', 'node_modules');
    return path.join(base, '@deepseek-ai', 'cordis', 'package.json');
  }
}

// The real runtime only resolves under the DSH electron-as-node runtime (with
// NODE_PATH pointing at the asar node_modules). Under a plain `node --test`
// (local validate.js, CI) the module is absent, so these cases SKIP instead of
// failing; they are still executed for real in the DSH runtime.
let cordis = null;
try {
  cordis = loadCordis();
} catch {
  cordis = null;
}

// CI installs the published runtime and sets this, so a missing host module
// fails the job instead of degrading to four silent skips.
if (!cordis && process.env.DSH_REQUIRE_REAL_CORDIS === '1') {
  throw new Error('DSH_REQUIRE_REAL_CORDIS=1 but @deepseek-ai/cordis did not resolve; '
    + 'install it (npm install --no-save @deepseek-ai/cordis@4) or point NODE_PATH at a DSH install');
}

const CORDIS_SKIP = cordis
  ? false
  : 'real @deepseek-ai/cordis is unavailable in this runtime; install it '
    + '(npm install --no-save @deepseek-ai/cordis@4) or run with '
    + 'ELECTRON_RUN_AS_NODE=1 and NODE_PATH=<dsh>/node_modules';
const Context = cordis ? cordis.Context : class {};
const Service = cordis ? cordis.Service : class {};
const plugin = require('../dsh/index.js');

// FiberState is a const enum and not exported at runtime.
const STATE = { PENDING: 0, LOADING: 1, ACTIVE: 2, FAILED: 3, DISPOSED: 4, UNLOADING: 5 };

// A real Cordis Service occupying the `skills` name that the plugin injects.
class SkillsService extends Service {
  constructor(ctx) {
    super(ctx, 'skills');
    this.registrations = [];
  }
  register(skill) {
    this.registrations.push(skill);
    return { dispose() {} };
  }
}

// Count apply() invocations without touching the plugin source file.
function withApplyCounter() {
  const original = plugin.apply;
  const counter = { calls: 0, ctx: null };
  plugin.apply = function (ctx, config) {
    counter.calls += 1;
    counter.ctx = ctx;
    return original.call(this, ctx, config);
  };
  return {
    counter,
    restore() { plugin.apply = original; },
  };
}

test('real Cordis runtime is loadable and exposes Context / Service', { skip: CORDIS_SKIP }, () => {
  assert.equal(typeof Context, 'function');
  assert.equal(typeof Service, 'function');
  const pkg = JSON.parse(fs.readFileSync(cordisPackageJsonPath(), 'utf8'));
  assert.equal(pkg.name, '@deepseek-ai/cordis');
  assert.match(pkg.version, /^4\./, 'expected cordis v4 runtime');
});

test('real Cordis: skills is a hard inject — without it the fiber stays PENDING and apply never runs', { skip: CORDIS_SKIP }, async () => {
  const root = new Context();
  const probe = withApplyCounter();
  try {
    const fiber = root.plugin(plugin, {});
    await fiber;
    assert.equal(fiber.state, STATE.PENDING);
    assert.equal(probe.counter.calls, 0);
  } finally {
    probe.restore();
    await disposeAll(root);
  }
});

test('real Cordis: plugin loads with a real skills Service; apply runs; systemPrompt absence is non-blocking; description is 468; dispose is clean', { skip: CORDIS_SKIP }, async () => {
  const root = new Context();
  const skillsFiber = root.plugin(SkillsService);
  await skillsFiber;
  assert.equal(skillsFiber.state, STATE.ACTIVE);
  assert.ok(root.get('skills'), 'skills service should be visible on the root context');
  assert.equal(root.get('systemPrompt'), undefined, 'no systemPrompt provided in this scenario');

  const probe = withApplyCounter();
  try {
    const fiber = root.plugin(plugin, {});
    await fiber;
    assert.equal(fiber.state, STATE.ACTIVE);
    assert.equal(probe.counter.calls, 1, 'apply() must be invoked exactly once by real Cordis');
    assert.ok(Context.is(probe.counter.ctx), 'apply() must receive a real Cordis Context');

    const skills = root.get('skills');
    assert.equal(skills.registrations.length, 1);
    const reg = skills.registrations[0];
    assert.equal(reg.name, 'rust-engineering-style');
    assert.equal(reg.source, '@dsh/plugin-rust-style-guide');
    assert.equal(reg.path, path.resolve(__dirname, '../skills/rust-engineering-style'));
    assert.equal(typeof reg.content, 'string');
    assert.ok(reg.content.length > 0);
    assert.ok(!reg.content.startsWith('---'),
      'the registered body must not carry SKILL.md frontmatter');
    assert.equal(typeof reg.description, 'string');
    assert.equal(reg.description.length, 468, 'description must come from SKILL.md frontmatter (468 chars)');

    // systemPrompt stayed absent and did NOT block the plugin.
    assert.equal(root.get('systemPrompt'), undefined);

    await fiber.dispose();
    assert.equal(fiber.state, STATE.DISPOSED);
  } finally {
    probe.restore();
    await disposeAll(root);
  }
});

test('real Cordis: with a real systemPrompt service, context() is called with order 220 and text is empty without Cargo.toml', { skip: CORDIS_SKIP }, async () => {
  const root = new Context();
  const skillsFiber = root.plugin(SkillsService);
  await skillsFiber;

  const contexts = [];
  const orderArgs = [];
  root.provide('systemPrompt', {
    getContextOrder(name) {
      orderArgs.push(name);
      return undefined; // force the plugin's default order of 220
    },
    context(entry) {
      contexts.push(entry);
    },
  });

  const fiber = root.plugin(plugin, {});
  await fiber;
  assert.equal(fiber.state, STATE.ACTIVE);
  assert.equal(contexts.length, 1);
  assert.deepEqual(orderArgs, ['PLUGIN_CLIS']);
  assert.equal(contexts[0].name, 'rust-guardrail');
  assert.equal(contexts[0].order, 220);
  assert.equal(contexts[0].interpolate, false);
  assert.equal(typeof contexts[0].text, 'function');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cordis-rust-guide-'));
  try {
    assert.equal(plugin.findCargoManifest(tmp), null, 'fixture dir must have no Cargo.toml');
    assert.equal(contexts[0].text({ session: { header: { cwd: tmp } } }), '');
    assert.equal(contexts[0].text(undefined), '');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  await fiber.dispose();
  assert.equal(fiber.state, STATE.DISPOSED);
  await disposeAll(root);
});

// Best-effort cleanup of every fiber attached to a root context.
async function disposeAll(root) {
  try {
    for (const runtime of [...root.registry.values()]) {
      for (const fiber of [...runtime.fibers]) {
        await fiber.dispose();
      }
    }
  } catch {
    // cleanup must never mask a test failure
  }
}

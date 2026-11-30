'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { findCargoManifest } = require('../dsh/index.js');

function makeTempRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-guide-detect-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function mkdirs(...parts) {
  const dir = path.join(...parts);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function touchManifest(dir) {
  const manifest = path.join(dir, 'Cargo.toml');
  fs.writeFileSync(manifest, '[package]\nname = "fixture"\n');
  return manifest;
}

function missing() {
  const err = new Error('missing or unreadable');
  err.code = 'ENOENT';
  return err;
}

test('1. cwd is the crate root', (t) => {
  const root = makeTempRoot(t);
  const expected = touchManifest(root);
  assert.equal(findCargoManifest(root), expected);
});

test('2. cwd is a nested subdirectory of the crate', (t) => {
  const root = makeTempRoot(t);
  const expected = touchManifest(root);
  const deep = mkdirs(root, 'src', 'module', 'inner');
  assert.equal(findCargoManifest(deep), expected);
});

test('3. cwd is inside a workspace member directory', (t) => {
  const root = makeTempRoot(t);
  touchManifest(root); // workspace root manifest
  const member = mkdirs(root, 'crates', 'foo');
  const expected = touchManifest(member); // member manifest, nearer than workspace
  const cwd = mkdirs(member, 'src', 'handlers');
  assert.equal(findCargoManifest(cwd), expected);
});

test('4. nested Cargo projects pick the nearest manifest', (t) => {
  const root = makeTempRoot(t);
  touchManifest(root);
  const nested = mkdirs(root, 'sub', 'nested');
  const expected = touchManifest(nested);
  const cwd = mkdirs(nested, 'src');
  assert.equal(findCargoManifest(cwd), expected);
});

test('5. a non-Rust directory returns null', (t) => {
  const root = makeTempRoot(t);
  const plain = mkdirs(root, 'docs', 'notes');
  fs.writeFileSync(path.join(plain, 'README.md'), 'not rust');
  // Use an isolated fake fs so an unrelated ancestor manifest cannot affect the result.
  const fakeFs = { statSync() { throw missing(); } };
  assert.equal(findCargoManifest(plain, { fs: fakeFs }), null);
});

test('6. empty, missing, null, undefined, or nonexistent cwd returns null', (t) => {
  const root = makeTempRoot(t);
  const absent = path.join(root, 'does-not-exist');
  for (const cwd of ['', '   ', null, undefined, absent, 42]) {
    assert.equal(findCargoManifest(cwd), null, `cwd=${String(cwd)}`);
  }
});

test('7. Windows-style paths (backslashes, forward slashes, UNC root)', (t) => {
  if (process.platform !== 'win32') return t.skip('Windows-only path spelling');
  const root = makeTempRoot(t);
  const expected = touchManifest(root);

  const forwardSlashes = root.replace(/\\/g, '/');
  const found = findCargoManifest(forwardSlashes);
  assert.ok(found && found.toLowerCase() === expected.toLowerCase());

  const lowerCase = root.toLowerCase();
  const foundLower = findCargoManifest(lowerCase);
  assert.ok(foundLower && foundLower.toLowerCase() === expected.toLowerCase());

  // UNC share root: fake fs proves the walk stops at the share root.
  const seen = [];
  const fakeFs = {
    statSync(p) {
      seen.push(p);
      throw missing();
    },
  };
  const uncRoot = '\\\\server\\share\\';
  const start = path.win32.join(uncRoot, 'project', 'src');
  assert.equal(findCargoManifest(start, { fs: fakeFs }), null);
  assert.equal(seen[seen.length - 1], path.win32.join(uncRoot, 'Cargo.toml'));
  assert.ok(seen.length < 64);
});

test('8. stops at the filesystem root without looping', () => {
  const seen = [];
  const fakeFs = {
    statSync(p) {
      seen.push(p);
      throw missing();
    },
  };
  const root = path.parse(process.cwd()).root;
  const start = path.join(root, 'a', 'b', 'c');
  assert.equal(findCargoManifest(start, { fs: fakeFs }), null);
  assert.deepEqual(seen, [
    path.join(root, 'a', 'b', 'c', 'Cargo.toml'),
    path.join(root, 'a', 'b', 'Cargo.toml'),
    path.join(root, 'a', 'Cargo.toml'),
    path.join(root, 'Cargo.toml'),
  ]);
});

test('9. upward walk is capped at 64 directories', () => {
  let calls = 0;
  const fakeFs = {
    statSync() {
      calls += 1;
      throw missing();
    },
  };
  const root = path.parse(process.cwd()).root;
  const parts = Array.from({ length: 80 }, (_, i) => `level${i}`);
  assert.equal(findCargoManifest(path.join(root, ...parts), { fs: fakeFs }), null);
  assert.equal(calls, 64);
});

test('10. maxDepth option is clamped to 64', () => {
  let calls = 0;
  const fakeFs = {
    statSync() {
      calls += 1;
      throw missing();
    },
  };
  const root = path.parse(process.cwd()).root;
  assert.equal(findCargoManifest(path.join(root, ...Array.from({ length: 70 }, (_, i) => `d${i}`)), {
    fs: fakeFs,
    maxDepth: 1000,
  }), null);
  assert.equal(calls, 64);
});

test('11. unreadable current level still finds a readable parent manifest', () => {
  const fakeFs = {
    statSync(p) {
      if (p.endsWith(path.join('src', 'Cargo.toml'))) {
        const err = new Error('permission denied');
        err.code = 'EACCES';
        throw err;
      }
      return { isFile: () => true };
    },
  };
  const root = path.parse(process.cwd()).root;
  const result = findCargoManifest(path.join(root, 'project', 'src'), { fs: fakeFs });
  assert.equal(result, path.join(root, 'project', 'Cargo.toml'));
});

test('12. a directory named Cargo.toml is not treated as a manifest', () => {
  const root = path.parse(process.cwd()).root;
  const dirManifest = path.join(root, 'proj', 'Cargo.toml');
  const fakeFs = {
    statSync(p) {
      if (p === dirManifest) return { isFile: () => false };
      if (p === path.join(root, 'Cargo.toml')) return { isFile: () => true };
      throw missing();
    },
  };
  assert.equal(findCargoManifest(path.join(root, 'proj'), { fs: fakeFs }), path.join(root, 'Cargo.toml'));
});

test('13. relative cwd is resolved against process.cwd()', () => {
  const relative = path.join('relative-dir', 'nested');
  const expected = path.join(process.cwd(), relative, 'Cargo.toml');
  const fakeFs = {
    statSync(p) {
      if (p === expected) return { isFile: () => true };
      throw missing();
    },
  };
  assert.equal(findCargoManifest(relative, { fs: fakeFs }), expected);
});

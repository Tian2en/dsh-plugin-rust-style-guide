#!/usr/bin/env node
'use strict';

// Dependency-free validation for the DSH Rust style guide bundle.
// Runs on CI and locally; exits non-zero on the first hard failure.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const failures = [];
const checks = [];

function check(name, fn) {
  try {
    const detail = fn();
    checks.push('PASS  ' + name + (detail ? ' - ' + detail : ''));
  } catch (e) {
    failures.push(name + ': ' + e.message);
    checks.push('FAIL  ' + name + ' - ' + e.message);
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function read(file) { return fs.readFileSync(path.join(root, file), 'utf8'); }
function exists(file) { return fs.existsSync(path.join(root, file)); }

check('package.json parses', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.name === '@dsh/plugin-rust-style-guide', 'unexpected package name: ' + pkg.name);
  assert(pkg.version, 'missing version');
  assert(pkg.main === 'dsh/index.js', 'main must be dsh/index.js');
  assert(pkg.dsh && pkg.dsh.bundle && pkg.dsh.bundle.patch, 'missing dsh.bundle.patch');
  assert(pkg.engines && pkg.engines.dsh, 'missing engines.dsh');
  return pkg.name + '@' + pkg.version;
});

check('cordis.patch.yml structure', () => {
  const patch = read('cordis.patch.yml');
  assert(patch.includes('- insert:'), 'missing insert directive');
  assert(patch.includes("name: '@dsh/plugin-rust-style-guide'"), 'missing plugin row name');
  return 'insert row present';
});

check('dsh/index.js syntax', () => {
  execFileSync(process.execPath, ['--check', path.join(root, 'dsh/index.js')], { stdio: 'pipe' });
  return 'node --check OK';
});

check('dsh/index.js loads', () => {
  const plugin = require(path.join(root, 'dsh/index.js'));
  assert(typeof plugin.apply === 'function', 'apply is not a function');
  assert(Array.isArray(plugin.inject), 'inject must be an array of service names');
  assert(plugin.inject.includes('skills'), 'inject must include skills');
  return 'name=' + plugin.name + ', inject=' + plugin.inject.join(',');
});

check('SKILL.md frontmatter and token budget', () => {
  const skill = read('skills/rust-engineering-style/SKILL.md');
  assert(skill.startsWith('---\n'), 'missing frontmatter');
  const fmEnd = skill.indexOf('\n---\n', 4);
  assert(fmEnd > 0, 'unterminated frontmatter');
  assert(skill.includes('name: rust-engineering-style'), 'missing skill name');
  const chars = skill.length;
  assert(chars < 4800, 'SKILL.md exceeds ~1200 tokens at 4 chars/token: ' + chars);
  return chars + ' chars (~' + Math.round(chars / 4) + ' tokens)';
});

check('skill resources exist', () => {
  const required = [
    'skills/rust-engineering-style/references/unsafe-and-ffi.md',
    'skills/rust-engineering-style/references/crate-and-async.md',
    'skills/rust-engineering-style/assets/module-template.rs',
    'skills/rust-engineering-style/assets/clippy-check.sh'
  ];
  for (const f of required) assert(exists(f), 'missing ' + f);
  return required.length + ' files';
});

check('locale metadata', () => {
  for (const lang of ['en', 'zh']) {
    const file = 'locale/' + lang + '.json';
    assert(exists(file), 'missing ' + file);
    const meta = JSON.parse(read(file)).meta;
    assert(meta && meta.title && meta.description, file + ' missing meta.title/description');
  }
  return 'en + zh';
});

check('icon', () => {
  assert(exists('icon.svg'), 'missing icon.svg');
  const svg = read('icon.svg');
  assert(svg.includes('<svg') && svg.includes('viewBox="0 0 36 36"'), 'bad SVG shape');
  assert(Buffer.byteLength(svg) < 256 * 1024, 'icon exceeds 256 KiB');
  return Buffer.byteLength(svg) + ' bytes';
});

check('manifest files list', () => {
  const files = JSON.parse(read('package.json')).files || [];
  const required = ['cordis.patch.yml', 'dsh/index.js', 'skills/rust-engineering-style', 'locale/*.json', 'icon.svg'];
  for (const f of required) assert(files.includes(f), 'files missing ' + f);
  return files.length + ' entries';
});

console.log(checks.join('\n'));
if (failures.length) {
  console.error('\nValidation failed (' + failures.length + '):');
  process.exit(1);
}
console.log('\nAll checks passed.');

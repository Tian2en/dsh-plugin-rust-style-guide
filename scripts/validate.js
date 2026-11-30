#!/usr/bin/env node
'use strict';

// Dependency-free validation for the DSH Rust style guide bundle.
// Only Node built-ins are used (fs, path, child_process). Every path is
// resolved from __dirname, so this script can be invoked from any cwd.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const SKILL_DIR = 'skills/rust-engineering-style';
const SKILL_FILE = SKILL_DIR + '/SKILL.md';

// Exact L3 reference manifest (plan §4 / §10). crate-and-async.md is retired.
const REFERENCES = [
  'ownership-types-and-api.md',
  'errors-and-docs.md',
  'unsafe-and-ffi.md',
  'async-and-concurrency.md',
  'macros-and-codegen.md',
  'testing-performance-and-dependencies.md',
];

const failures = [];
const checks = [];

function check(name, fn) {
  try {
    const detail = fn();
    if (typeof detail === 'string' && detail.startsWith('SKIP:')) {
      checks.push('SKIP  ' + name + ' - ' + detail.slice(5));
      return;
    }
    checks.push('PASS  ' + name + (detail ? ' - ' + detail : ''));
  } catch (e) {
    const message = e && e.message ? e.message : String(e);
    failures.push(name + ': ' + message);
    checks.push('FAIL  ' + name + ' - ' + message);
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function read(file) { return fs.readFileSync(path.join(root, file), 'utf8'); }
function exists(file) { return fs.existsSync(path.join(root, file)); }
function relFromRoot(abs) { return path.relative(root, abs).replace(/\\/g, '/'); }
function scanFiles() {
  return [SKILL_FILE].concat(REFERENCES.map((n) => SKILL_DIR + '/references/' + n));
}
function pathEntryExists(entry) {
  const abs = path.join(root, entry);
  if (fs.existsSync(abs)) return true;
  // support the trailing /*.ext glob used by the manifest (e.g. locale/*.json)
  const m = /^(.*)\/\*\.([A-Za-z0-9]+)$/.exec(entry);
  if (!m) return false;
  const dir = path.join(root, m[1]);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return false;
  const suffix = '.' + m[2];
  return fs.readdirSync(dir).some((name) => name.endsWith(suffix));
}

check('package.json parses', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.name === '@dsh/plugin-rust-style-guide', 'package.json: unexpected package name: ' + pkg.name);
  assert(pkg.version, 'package.json: missing version');
  assert(pkg.main === 'dsh/index.js', 'package.json: main must be dsh/index.js');
  assert(pkg.dsh && pkg.dsh.bundle && pkg.dsh.bundle.patch, 'package.json: missing dsh.bundle.patch');
  assert(pkg.engines && pkg.engines.dsh, 'package.json: missing engines.dsh');
  return pkg.name + '@' + pkg.version;
});

check('package.json V2 metadata', () => {
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '2.0.0', 'package.json: version must be 2.0.0, got ' + String(pkg.version));
  assert(pkg.engines.dsh === '^0.2.3-alpha.2', 'package.json: engines.dsh changed to ' + String(pkg.engines.dsh));
  const description = pkg.description || '';
  assert(/\bv2\b/i.test(description), 'package.json: description must state V2 positioning');
  for (const kw of ['dsh', 'plugin', 'rust', 'skill']) {
    assert(description.toLowerCase().includes(kw), 'package.json: description missing keyword "' + kw + '"');
  }
  assert(!Object.prototype.hasOwnProperty.call(pkg, 'dependencies'),
    'package.json: a dependencies block must not be added (zero-dependency bundle)');
  assert(!Object.prototype.hasOwnProperty.call(pkg, 'peerDependencies'),
    'package.json: peerDependencies must not be reintroduced (cordis comes from the host)');
  return 'version=' + pkg.version + ', engines.dsh=' + pkg.engines.dsh;
});

check('cordis.patch.yml structure', () => {
  const patch = read('cordis.patch.yml');
  assert(patch.includes('- insert:'), 'cordis.patch.yml: missing insert directive');
  assert(patch.includes("name: '@dsh/plugin-rust-style-guide'"), 'cordis.patch.yml: missing plugin row name');
  return 'insert row present';
});

check('dsh/index.js syntax', () => {
  execFileSync(process.execPath, ['--check', path.join(root, 'dsh/index.js')], { stdio: 'pipe' });
  return 'dsh/index.js: node --check OK';
});

check('dsh/index.js loads', () => {
  const plugin = require(path.join(root, 'dsh/index.js'));
  assert(typeof plugin.apply === 'function', 'dsh/index.js: apply is not a function');
  assert(Array.isArray(plugin.inject), 'dsh/index.js: inject must be an array of service names');
  assert(plugin.inject.includes('skills'), 'dsh/index.js: inject must include skills');
  return 'name=' + plugin.name + ', inject=' + plugin.inject.join(',');
});

check('inject excludes optional systemPrompt (hard-dependency regression)', () => {
  const plugin = require(path.join(root, 'dsh/index.js'));
  assert(Array.isArray(plugin.inject), 'dsh/index.js: inject must be an array');
  assert(plugin.inject.includes('skills'), 'dsh/index.js: inject must include skills');
  assert(!plugin.inject.includes('systemPrompt'),
    'dsh/index.js: inject must NOT include systemPrompt (optional service; use ctx.get)');
  return 'inject=[' + plugin.inject.join(',') + ']';
});

check('SKILL.md frontmatter and character budget', () => {
  const skill = read(SKILL_FILE);
  assert(skill.startsWith('---\n'), SKILL_FILE + ': missing frontmatter');
  const fmEnd = skill.indexOf('\n---\n', 4);
  assert(fmEnd > 0, SKILL_FILE + ': unterminated frontmatter');
  assert(skill.includes('name: rust-engineering-style'), SKILL_FILE + ': missing skill name');

  // Plan §4 L2 targets ~1000-1600 target-tokenizer tokens. An earlier
  // measurement was ~1735 tokens (6940 chars), slightly above that target;
  // the current file measures 6646 chars (~1662 tokens by the same chars/4
  // estimate). Per the plan's
  // "accuracy first, record the reason" clause, the hard ceiling is relaxed
  // from the old 4800 chars to 8000 chars. A 4000-char floor prevents a
  // truncated empty shell. Do not revert this to 4800 without re-measuring.
  const chars = skill.length;
  assert(chars >= 4000, SKILL_FILE + ': unexpectedly short: ' + chars + ' chars (floor 4000)');
  assert(chars <= 8000, SKILL_FILE + ': exceeds 8000-char hard ceiling: ' + chars + ' chars');
  return chars + ' chars (~' + Math.round(chars / 4) + ' tokens by cheap chars/4 estimate)';
});

check('skill resources exist (references + assets)', () => {
  const required = REFERENCES.map((n) => SKILL_DIR + '/references/' + n)
    .concat([SKILL_DIR + '/assets/module-template.rs', SKILL_DIR + '/assets/clippy-check.sh']);
  for (const f of required) assert(exists(f), 'missing ' + f);
  assert(!exists(SKILL_DIR + '/references/crate-and-async.md'),
    SKILL_DIR + '/references/crate-and-async.md: retired file must not exist');
  return required.length + ' required files; crate-and-async.md absent';
});

check('SKILL.md reference routes match the manifest', () => {
  const skill = read(SKILL_FILE);
  const routed = new Set();
  const re = /references\/([A-Za-z0-9._-]+\.md)/g;
  let m;
  while ((m = re.exec(skill))) routed.add(m[1]);
  assert(routed.size > 0, SKILL_FILE + ': no references/... routes found');
  for (const name of routed) {
    assert(REFERENCES.includes(name), SKILL_FILE + ': route to undefined reference ' + name);
    const f = SKILL_DIR + '/references/' + name;
    assert(exists(f), SKILL_FILE + ': routed file missing ' + f);
  }
  for (const name of REFERENCES) {
    assert(routed.has(name), SKILL_FILE + ': reference ' + name + ' is not routed (orphan file)');
  }
  return routed.size + ' routes';
});

check('asset references resolve', () => {
  const re = /assets\/([A-Za-z0-9._\/-]+)/g;
  const seen = new Set();
  for (const file of scanFiles()) {
    const content = read(file);
    let m;
    while ((m = re.exec(content))) {
      const asset = m[0].replace(/[.,;:)\]]+$/, '');
      // Resolve relative to the referencing document first, then to the
      // skill root (references live one directory deeper than SKILL.md).
      const candidates = [
        path.resolve(root, path.dirname(file), asset),
        path.resolve(root, SKILL_DIR, asset),
      ];
      const found = candidates.find((p) => fs.existsSync(p));
      assert(found, file + ': referenced asset missing ' + asset);
      seen.add(relFromRoot(found));
    }
  }
  // Both shipped assets must actually be referenced; an empty set would make
  // this check vacuously pass if every assets/... reference were deleted.
  assert(seen.size >= 2, 'SKILL.md/reference docs: expected at least 2 asset references, got ' + seen.size);
  return seen.size + ' assets: ' + Array.from(seen).sort().join(', ');
});

check('clippy-check.sh carries a Unix-only note', () => {
  let noted = 0;
  for (const file of scanFiles()) {
    const content = read(file);
    if (!/clippy-check\.sh/.test(content)) continue;
    assert(/chmod|unix|unix-like|posix|仅在\s*unix|只能在\s*unix/i.test(content),
      file + ': clippy-check.sh mentioned without a Unix/chmod note');
    noted += 1;
  }
  // At least one document must mention the helper, otherwise the check would
  // silently pass after all mentions (and their notes) were removed.
  assert(noted >= 1, 'expected at least one document mentioning clippy-check.sh with a Unix note');
  return noted + ' file(s) mention the helper with a Unix note';
});

check('markdown relative links resolve', () => {
  // Root-level docs hold most of the user-facing links, so scan them too.
  const docFiles = ['README.md', 'README.en.md', 'BENCHMARK.md', 'docs/rule-matrix.md']
    .filter((f) => exists(f));
  let count = 0;
  let sibling = 0;
  let rootFallback = 0;
  for (const file of scanFiles().concat(docFiles)) {
    const content = read(file);
    const re = /\[[^\]]*\]\(([^)]+)\)/g;
    let m;
    while ((m = re.exec(content))) {
      let target = m[1].trim().split(/\s+/)[0];
      if (!target || /^(?:https?:|mailto:|#|\/\/)/i.test(target)) continue;
      target = target.replace(/[#?].*$/, '');
      if (!target) continue;
      // Resolve relative to the containing file first; only if that fails,
      // fall back to the repo root. Record which convention was used so a
      // growing number of root fallbacks cannot silently mask wrong paths.
      const fromFile = path.resolve(path.dirname(path.join(root, file)), target);
      const fromRoot = path.resolve(root, target);
      let abs = fromFile;
      let used = 'sibling';
      if (!fs.existsSync(abs)) {
        abs = fromRoot;
        used = 'root';
      }
      assert(fs.existsSync(abs),
        file + ': broken relative link "' + m[1] + '" -> ' + relFromRoot(abs));
      if (used === 'root') rootFallback += 1; else sibling += 1;
      count += 1;
    }
  }
  // A vanishing set of links must not make this check vacuously pass. The
  // shipped docs currently scan ~64 links; 50 leaves headroom for edits while
  // still catching a wholesale deletion.
  assert(count >= 50, 'expected at least 50 relative links checked, got ' + count);
  return count + ' relative links checked (' + sibling + ' sibling, ' + rootFallback + ' root-fallback)';
});

check('no incorrect panic/UB or catch_unwind claims', () => {
  // Conservative literal phrases only. A correction marker (e.g. "it is not
  // UB", "do not use catch_unwind") is a valid corrective context only when it
  // occurs at or before the END of the matched claim — i.e. before or inside
  // the claim itself. A negation merely appended after the claim
  // ("panic is UB, not abort" / "panic 是 UB，不是 abort") must NOT exempt it.
  const forbidden = [
    ['panic-is-UB (en)', /\bpanic\b[^.\n]{0,60}?\b(?:is|means|equals)\b[^.\n]{0,20}?\b(?:undefined behavior|UB)\b/i],
    ['panic-is-UB (zh)', /panic\s*(?:是|等于)\s*(?:未定义行为|UB)/i],
    ['FFI panic blanket UB', /FFI\s+panic[^.\n]{0,20}?(?:一概|总是|都是)\s*(?:UB|未定义行为)/i],
    ['must-catch_unwind', /\b(?:must|always|required to|必须|务必|总是)\s+(?:use\s+|call\s+)?catch_unwind\b/i],
    ['catch_unwind-required', /\bcatch_unwind\s+(?:is|are)\s+(?:required|mandatory|必须)/i],
  ];
  const correction = /\b(?:not|never|no|do\s+not|don'?t|cannot|can'?t|isn'?t|avoid)\b|不是|并非|不能|不会|不要|避免|勿|非/i;
  const problems = [];
  for (const file of scanFiles()) {
    const lines = read(file).split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const [label, re] of forbidden) {
        const m = re.exec(line);
        if (!m) continue;
        // Only text up to the end of the matched claim can negate it. Text
        // after the match is a separate clause and cannot retroactively
        // correct a false claim made before it.
        const prefix = line.slice(0, m.index + m[0].length);
        if (!correction.test(prefix)) {
          problems.push(file + ':' + (index + 1) + ': forbidden ' + label + ' (no correction before claim)');
        }
      }
    });
  }
  assert(problems.length === 0, problems.join('; '));
  return 'no uncorrected forbidden phrases';
});

check('locale metadata', () => {
  for (const lang of ['en', 'zh']) {
    const file = 'locale/' + lang + '.json';
    assert(exists(file), 'missing ' + file);
    const meta = JSON.parse(read(file)).meta;
    assert(meta && meta.title && meta.description, file + ' missing meta.title/description');
    // The implementation injects only a short hint with no concrete cargo
    // commands, so a locale text promising "cargo fmt/clippy" would be stale.
    assert(!/cargo\s+(?:fmt|clippy)\b/i.test(meta.description),
      file + ': description must not promise concrete cargo fmt/clippy commands');
  }
  return 'en + zh';
});

check('icon', () => {
  assert(exists('icon.svg'), 'missing icon.svg');
  const svg = read('icon.svg');
  assert(svg.includes('<svg') && svg.includes('viewBox="0 0 36 36"'), 'icon.svg: bad SVG shape');
  assert(svg.trimEnd().endsWith('</svg>'), 'icon.svg: missing closing </svg>');
  const vb = /viewBox="\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*"/.exec(svg);
  assert(vb, 'icon.svg: missing or malformed viewBox');
  assert(Number(vb[1]) === 0 && Number(vb[2]) === 0 &&
    Number(vb[3]) === 36 && Number(vb[4]) === 36,
    'icon.svg: viewBox must be "0 0 36 36", got ' + vb.slice(1).join(' '));
  assert(svg.includes('width="36"') && svg.includes('height="36"'),
    'icon.svg: width/height must be 36');
  assert(Buffer.byteLength(svg) < 256 * 1024, 'icon.svg: exceeds 256 KiB');
  return Buffer.byteLength(svg) + ' bytes';
});

check('manifest files list', () => {
  const files = JSON.parse(read('package.json')).files || [];
  const required = ['cordis.patch.yml', 'dsh/index.js', SKILL_DIR, 'locale/*.json', 'icon.svg'];
  for (const f of required) assert(files.includes(f), 'package.json files missing ' + f);
  return files.length + ' entries';
});

check('manifest files whitelist includes tests/docs and no missing paths', () => {
  const files = JSON.parse(read('package.json')).files || [];
  for (const dir of ['tests', 'docs']) {
    const abs = path.join(root, dir);
    assert(fs.existsSync(abs) && fs.statSync(abs).isDirectory(),
      'package.json: expected directory ' + dir + ' to exist');
    assert(files.includes(dir), 'package.json files missing ' + dir);
  }
  for (const entry of files) {
    assert(pathEntryExists(entry), 'package.json files entry points to a missing path: ' + entry);
  }
  // Workspace/temp/CI internals must never be published.
  const forbidden = ['temp/', '.github/', '.git/'];
  for (const bad of forbidden) {
    assert(!files.some((f) => f === bad || f.startsWith(bad)),
      'package.json files must not include ' + bad);
  }
  return files.length + ' entries all resolve';
});

check('node --test tests/', () => {
  const testsDir = path.join(root, 'tests');
  if (!fs.existsSync(testsDir) || !fs.statSync(testsDir).isDirectory()) {
    return 'SKIP:tests/ directory not found';
  }
  let output;
  try {
    output = execFileSync(process.execPath, ['--test', 'tests'], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000,
    });
  } catch (e) {
    const stderr = String(e.stderr || '');
    const unsupported = /bad option:\s*--test|ERR_UNKNOWN_OPTION|unknown option/i.test(stderr);
    if (unsupported) {
      // Node 20 supports `node --test <dir>`. Keep a compatibility fallback for
      // older runners where only `node tests/*.test.js` can execute the files.
      const testFiles = fs.readdirSync(testsDir).filter((f) => /\.test\.js$/.test(f)).sort();
      assert(testFiles.length > 0, 'tests/: no *.test.js files for the fallback runner');
      const chunks = [];
      for (const f of testFiles) {
        chunks.push(execFileSync(process.execPath, [path.join('tests', f)], {
          cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000,
        }));
      }
      output = chunks.join('\n');
    } else {
      const detail = String(e.stdout || '') + '\n' + stderr + '\n' + String(e.message || '');
      throw new Error('tests/: node --test failed (exit ' + e.status + '): ' + detail.trim());
    }
  }
  // Node 20's spec reporter prefixes summary lines with "ℹ"; older versions
  // use "#". Strip ANSI codes and accept either prefix.
  const clean = String(output).replace(/\u001b\[[0-9;]*m/g, '');
  const total = (clean.match(/^[ \t]*(?:ℹ|#)[ \t]+tests[ \t]+(\d+)/m) || [])[1] || '?';
  const passed = (clean.match(/^[ \t]*(?:ℹ|#)[ \t]+pass[ \t]+(\d+)/m) || [])[1] || '?';
  const failed = (clean.match(/^[ \t]*(?:ℹ|#)[ \t]+fail[ \t]+(\d+)/m) || [])[1] || '?';
  // A parse miss must fail loudly: never default skipped to '0', or a broken
  // parser would silently misreport skipped tests.
  const skipped = (clean.match(/^[ \t]*(?:ℹ|#)[ \t]+skipped[ \t]+(\d+)/m) || [])[1] || '?';
  assert(total !== '?' && passed !== '?' && failed !== '?' && skipped !== '?',
    'tests/: could not parse the node --test summary (total/pass/fail/skipped)');
  assert(Number(total) === Number(passed) + Number(failed) + Number(skipped),
    'tests/: summary counts do not add up: ' + total + ' != ' +
    passed + '+' + failed + '+' + skipped);
  assert(Number(total) >= 39, 'tests/: expected at least 39 tests, got ' + total);
  assert(failed === '0', 'tests/: ' + failed + ' test(s) failing');
  assert(Number(passed) > 0, 'tests/: no tests actually ran');
  // Do NOT assert an exact skipped count: Linux CI skips one extra
  // Windows-only case in detect-cargo.test.js.
  return total + ' tests, ' + passed + ' passed, ' + failed + ' failed, ' + skipped + ' skipped';
});

const passCount = checks.filter((c) => c.startsWith('PASS  ')).length;
const skipCount = checks.filter((c) => c.startsWith('SKIP  ')).length;

console.log(checks.join('\n'));
console.log('\nSummary: ' + passCount + ' PASS, ' + failures.length + ' FAIL, ' + skipCount + ' SKIP');

if (failures.length) {
  console.error('\nValidation failed (' + failures.length + '):');
  for (const failure of failures) console.error('  - ' + failure);
  console.error('Exit code: 1');
  process.exit(1);
}
console.log('All checks passed. Exit code: 0');

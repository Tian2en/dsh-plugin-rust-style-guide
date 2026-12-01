#!/usr/bin/env node
'use strict';

// Dependency-free validation for the DSH Rust style guide bundle.
// Only Node built-ins are used (fs, path, child_process). Every path is
// resolved from __dirname, so this script can be invoked from any cwd.

const fs = require('fs');
const path = require('path');
const { execFileSync, execSync } = require('child_process');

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

// Stream C7: expected test names. EVERY current test is pinned here and each
// name MUST appear verbatim in the output of this run's `node --test tests/`.
// A missing name is a hard FAIL.
//
// Why this exists: before it, replacing every test with an empty
// `test('trivial N', () => {})` body kept the total/pass-only parser green, so
// the whole suite could be hollowed out while every check still reported PASS.
// Pinning every name means a test cannot be deleted, renamed, or replaced
// without failing this gate.
//
// Additions are still allowed (this is a "every pinned name must appear" check,
// not an exact-total check). When you ADD a test, add its name here too;
// otherwise the new test is unprotected by this gate.
const EXPECTED_TEST_NAMES = [
  // cordis-load.test.js (4)
  'real Cordis runtime is loadable and exposes Context / Service',
  'real Cordis: skills is a hard inject — without it the fiber stays PENDING and apply never runs',
  'real Cordis: plugin loads with a real skills Service; apply runs; systemPrompt absence is non-blocking; description is 468; dispose is clean',
  'real Cordis: with a real systemPrompt service, context() is called with order 220 and text is empty without Cargo.toml',
  // detect-cargo.test.js (17)
  '1. cwd is the crate root',
  '2. cwd is a nested subdirectory of the crate',
  '3. cwd is inside a workspace member directory',
  '4. nested Cargo projects pick the nearest manifest',
  '5. a non-Rust directory does not return a manifest from the temp tree',
  '5a. a .git directory stops the upward walk before an ancestor manifest',
  '5b. a .git file also stops the upward walk before an ancestor manifest',
  '5c. .git and Cargo.toml in the same level still return that manifest',
  '5d. stopAtRepoBoundary:false walks past a .git marker',
  '6. empty, missing, null, undefined, or nonexistent cwd returns null',
  '7. Windows-style paths (backslashes, forward slashes, UNC root)',
  '8. stops at the filesystem root without looping',
  '9. upward walk is capped at 64 directories',
  '10. maxDepth option is clamped to 64',
  '11. unreadable current level still finds a readable parent manifest',
  '12. a directory named Cargo.toml is not treated as a manifest',
  '13. relative cwd is resolved against process.cwd()',
  // plugin.test.js (40)
  'module exports keep the Cordis plugin shape',
  'normal registration passes a valid SkillRegistration',
  'SKILL.md body is passed into registration without its frontmatter',
  'stripFrontmatter removes only a leading frontmatter block',
  'registered description comes from the SKILL.md frontmatter',
  'skill registration happens whether or not Config is declared',
  'ctx.skills missing does not crash',
  'systemPrompt missing still registers the skill',
  'missing ctx.get (context API) degrades safely',
  'ctx.logger missing does not crash',
  'invalid config type falls back to defaults (both switches true)',
  'prompt context uses getContextOrder("PLUGIN_CLIS") and a finite order',
  'non-finite or throwing getContextOrder falls back to a finite order',
  'a throwing systemPrompt.context is caught',
  'text callback is silent without a manifest and concise with one',
  'unreadable SKILL.md logs a warning and skips registration without throwing',
  'logs do not leak environment variables or credentials',
  'Config schema declares both switches with default true',
  'schema library resolution degrades to no Config without throwing',
  'two config switches produce three distinct injection outcomes',
  'autoInjectOnRustRepo=false: no prompt context, but skill still registered',
  'resourceBase is registered and points to a directory containing all skill resources',
  'findCargoManifest caches results for the real fs',
  'findCargoManifest.clearCache invalidates the cache',
  'findCargoManifest with injected fs bypasses the cache',
  'findCargoManifest cache entries are keyed by the walk options',
  'frontmatter: UTF-8 BOM is tolerated',
  'frontmatter: trailing spaces after the opening delimiter are tolerated',
  'frontmatter: |2 indented block scalar is folded',
  'frontmatter: >- chomped folded block scalar is supported',
  'frontmatter: CRLF line endings are tolerated',
  'frontmatter: inline value containing a colon is preserved',
  'frontmatter: missing frontmatter returns null',
  'frontmatter: empty description returns null',
  'repeated apply on the same ctx registers twice (host deduplicates)',
  'ctx.get throwing is swallowed and the skill still registers',
  'makeLogger: a throwing ctx.logger falls back to console without throwing',
  'makeLogger: a logger missing info/warn falls back to console',
  'makeLogger: a throwing console method does not break apply',
  'findCargoManifest visited set prevents a cyclic directory walk',
  'findCargoManifest tolerates an existsSync that throws',
  'a non-finite resolved order makes the plugin skip context registration',
];

const failures = [];
const checks = [];
const warnings = [];

// Stream C6: emit a visible WARN whenever the reporter shows skipped tests.
// Called on both the success path and the failed-run path, so CI always sees it.
function noteSkips(text) {
  const m = String(text).replace(/\u001b\[[0-9;]*m/g, '')
    .match(/^[ \t]*(?:ℹ|#)[ \t]+skipped[ \t]+(\d+)/m);
  if (m && Number(m[1]) > 0) {
    // Skips come from three different causes (real-Cordis host, Windows-only
    // path cases, schemastery availability), so name the classes, not one count.
    warnings.push('WARN  ' + m[1] + ' test(s) skipped in this run — real-Cordis host, '
      + 'Windows-only path and schemastery-dependent cases did not execute');
  }
}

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
  // Shape checks, not literals: a patch release or a DSH upgrade must not
  // require a validator edit. V2 positioning is asserted separately below.
  assert(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(pkg.version),
    'package.json: version must be a SemVer string, got ' + String(pkg.version));
  assert(Number(pkg.version.split('.')[0]) >= 2,
    'package.json: version must stay on the V2 line (major >= 2), got ' + String(pkg.version));
  assert(typeof pkg.engines.dsh === 'string'
    && /^\^?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(pkg.engines.dsh),
    'package.json: engines.dsh must be a caret SemVer range, got ' + String(pkg.engines.dsh));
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
  // The same shape the plugin accepts at runtime (BOM and CRLF tolerated): a
  // checkout with autocrlf must not fail CI over line endings alone.
  const frontmatter = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/
    .exec(skill.replace(/^\uFEFF/, ''));
  assert(frontmatter, SKILL_FILE + ': missing or unterminated frontmatter');
  assert(frontmatter[1].includes('name: rust-engineering-style'), SKILL_FILE + ': missing skill name');

  // Plan §4 L2 targets ~1000-1600 target-tokenizer tokens. An earlier
  // measurement was ~1735 tokens (6940 chars); after the usability fixes the
  // current file measures 7532 chars (~1883 tokens by the same chars/4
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

// Line numbers in prose rot as the implementation grows. `docs/rule-matrix.md`
// once cited `dsh/index.js:29-89` / `:14,262-305`; after the file grew from 306
// to 417 lines every one of those references was wrong, and nothing caught it.
// Symbol references (`dsh/index.js#findCargoManifest`) cannot drift.
check('rule matrix cites symbols, not dsh/index.js line numbers', () => {
  const matrix = read('docs/rule-matrix.md');
  const bad = /dsh\/index\.js\s*:\s*\d+/g;
  const hits = [];
  let m;
  while ((m = bad.exec(matrix))) hits.push(m[0]);
  assert(hits.length === 0,
    'docs/rule-matrix.md: replace line-number reference(s) with symbol reference(s): ' + hits.join(', '));
  return 'no dsh/index.js line-number references';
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

// Stream C5.1: exports targets must be real and Node-resolvable. Node >=12
// refuses require.resolve('pkg/package.json') unless ./package.json is
// explicitly exported; DSH bundle consumers likewise need ./cordis.patch.yml.
check('exports subpaths present and resolvable', () => {
  const pkg = JSON.parse(read('package.json'));
  const exp = pkg.exports;
  assert(exp && typeof exp === 'object' && !Array.isArray(exp),
    'package.json: exports must be an object');
  let concrete = 0;
  for (const [subpath, target] of Object.entries(exp)) {
    assert(typeof target === 'string', 'exports["' + subpath + '"] must be a string target');
    if (subpath.includes('*') || target.includes('*')) continue;
    assert(fs.existsSync(path.resolve(root, target)),
      'exports["' + subpath + '"] target does not exist: ' + target);
    concrete += 1;
  }
  // A missing key throws ERR_PACKAGE_PATH_NOT_EXPORTED, so assert both presence
  // and an actual require.resolve from the repo root (paths:[root] reaches this
  // package even when it is not installed into its own node_modules).
  for (const required of ['./package.json', './cordis.patch.yml']) {
    assert(typeof exp[required] === 'string',
      'package.json: exports missing "' + required +
      '" (require.resolve would throw ERR_PACKAGE_PATH_NOT_EXPORTED)');
    const spec = pkg.name + required.slice(1); // "./x" -> "/x"
    let resolved;
    try {
      resolved = require.resolve(spec, { paths: [root] });
    } catch (e) {
      throw new Error('require.resolve(' + spec + ') failed: ' +
        (e && e.code ? e.code + ' ' : '') + String(e && e.message || e).split('\n')[0]);
    }
    assert(path.resolve(resolved) === path.resolve(root, exp[required]),
      'exports["' + required + '"] resolved to ' + resolved +
      ', expected ' + path.resolve(root, exp[required]));
  }
  return concrete + ' concrete targets, ' + Object.keys(exp).length +
    ' entries: ' + Object.keys(exp).join(', ');
});

// Stream C5.2: validate the actual tarball manifest, not just the source tree.
check('npm pack --dry-run artifact integrity', () => {
  let raw;
  try {
    // execSync uses the shell, which is required on Windows where npm is a
    // .cmd shim rather than a directly executable file. The command is a
    // fixed literal, so no user input reaches the shell.
    raw = execSync('npm pack --dry-run --json', {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000,
    });
  } catch (e) {
    const msg = String(e && e.message || e);
    if (/ENOENT|not found|command not found|is not recognized/i.test(msg)) {
      return 'SKIP:npm is not available';
    }
    throw new Error('npm pack --dry-run --json failed: ' + msg);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new Error('npm pack --dry-run --json: invalid JSON: ' + String(e && e.message || e));
  }
  // npm 7+ returns [{ files: [{ path, size, mode }], ... }]; also tolerate a
  // bare array of file entries in case the JSON shape changes.
  const list = Array.isArray(parsed)
    ? (parsed[0] && parsed[0].files ? parsed[0].files : parsed)
    : (parsed && parsed.files ? parsed.files : null);
  assert(Array.isArray(list), 'npm pack --dry-run --json: unexpected output shape (no file list)');
  const names = list.map((f) => String((f && (f.path || f.name)) || '').replace(/\\/g, '/'));

  const required = [
    'package.json', 'LICENSE', 'cordis.patch.yml', 'dsh/index.js', 'icon.svg',
    'locale/en.json', 'locale/zh.json', SKILL_FILE,
  ].concat(REFERENCES.map((n) => SKILL_DIR + '/references/' + n))
   .concat([SKILL_DIR + '/assets/module-template.rs', SKILL_DIR + '/assets/clippy-check.sh']);
  for (const f of required) assert(names.includes(f), 'pack artifact missing required file: ' + f);

  for (const bad of ['.github/', 'temp/', '.git/', 'scripts/', 'node_modules/']) {
    assert(!names.some((n) => n === bad || n.startsWith(bad)),
      'pack artifact must not include ' + bad);
  }
  assert(!names.some((n) => n.endsWith('.tgz')), 'pack artifact must not include any .tgz');
  // Anti-vacuity: a truncated/empty file list must not pass. The shipped bundle
  // currently has 23 files; 23 leaves no room for a wholesale deletion.
  assert(names.length >= 23, 'pack artifact: expected at least 23 files, got ' + names.length);
  return names.length + ' files: all required present, no forbidden entries';
});

// Stream C5.3: release metadata must exist and agree with the git remote.
check('publish metadata present', () => {
  const pkg = JSON.parse(read('package.json'));
  const repo = pkg.repository;
  assert(repo && typeof repo.url === 'string' && repo.type === 'git',
    'package.json: git repository metadata missing');
  assert(repo.url.includes('github.com/Tian2en/dsh-plugin-rust-style-guide'),
    'package.json: repository.url must point at the upstream repo, got ' + repo.url);
  assert(pkg.homepage === 'https://github.com/Tian2en/dsh-plugin-rust-style-guide',
    'package.json: homepage must be the upstream GitHub URL, got ' + String(pkg.homepage));
  assert(pkg.bugs && typeof pkg.bugs.url === 'string' && pkg.bugs.url.endsWith('/issues'),
    'package.json: bugs.url must be the GitHub issues URL');
  assert(typeof pkg.author === 'string' && pkg.author.trim().length > 0,
    'package.json: author must be a non-empty string');
  assert(pkg.engines && typeof pkg.engines.node === 'string' && /^>=?\s*18\b/.test(pkg.engines.node),
    'package.json: engines.node must be >=18, got ' + String(pkg.engines && pkg.engines.node));
  // Compare with git origin when available. If there is no remote (e.g. a
  // source drop), the field-shape assertions above are still enforced.
  let origin = null;
  try {
    origin = execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000,
    }).trim();
  } catch (_) { /* no origin available: shape-only mode */ }
  if (origin) {
    const norm = (s) => String(s).replace(/^git\+/, '').replace(/\.git$/, '')
      .replace(/^git@github\.com:/, 'https://github.com/');
    assert(norm(repo.url) === norm(origin),
      'package.json repository.url (' + norm(repo.url) + ') does not match git origin (' + norm(origin) + ')');
  }
  return 'repository/homepage/bugs/author/engines.node present' +
    (origin ? '; git origin matches' : '; git origin unavailable (shape only)');
});

check('node --test tests/', () => {
  const testsDir = path.join(root, 'tests');
  if (!fs.existsSync(testsDir) || !fs.statSync(testsDir).isDirectory()) {
    return 'SKIP:tests/ directory not found';
  }
  let output;
  // Pass the test files explicitly instead of the directory: `node --test
  // <dir>` is accepted by some Node versions and rejected by others (Node 24
  // tries to require the directory as a module), so the explicit list keeps
  // this gate identical from Node 18 through 26.
  const testFiles = fs.readdirSync(testsDir)
    .filter((f) => /\.test\.js$/.test(f))
    .sort()
    .map((f) => path.join('tests', f));
  assert(testFiles.length > 0, 'tests/: no *.test.js files found');
  try {
    output = execFileSync(process.execPath, ['--test', ...testFiles], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000,
    });
  } catch (e) {
    const stderr = String(e.stderr || '');
    const unsupported = /bad option:\s*--test|ERR_UNKNOWN_OPTION|unknown option/i.test(stderr);
    if (unsupported) {
      // engines.node is >=18 and every supported Node accepts `node --test
      // <dir>`. A runner that cannot is below the declared floor: fail loudly
      // instead of concatenating per-file summaries this parser cannot add up.
      throw new Error('tests/: this Node cannot run `node --test <dir>` '
        + '(requires Node >=18 per engines.node): ' + stderr.trim());
    }
    const detail = String(e.stdout || '') + '\n' + stderr + '\n' + String(e.message || '');
    noteSkips(detail);
    throw new Error('tests/: node --test failed (exit ' + e.status + '): ' + detail.trim());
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

  // Stream C6: make the CI skip visible instead of silent (WARN only; see
  // noteSkips above — also emitted when the test run itself fails).
  noteSkips(clean);
  // Stream C7: every expected name must appear in THIS run's output. This is a
  // subset check (new tests are fine); a wholesale replacement with empty
  // `test('trivial N')` cases removes all expected names and fails here.
  // Placed before the pass/fail-count assertions so a missing name is reported
  // explicitly even when an unrelated test is failing.
  for (const name of EXPECTED_TEST_NAMES) {
    assert(clean.includes(name), 'tests/: expected test name missing from this run: "' + name + '"');
  }

  // Every test name is pinned above, so a deleted test already fails the gate.
  // This floor is defence in depth against a wholesale rewrite of the suite.
  assert(Number(total) >= 63, 'tests/: expected at least 63 tests, got ' + total);
  assert(failed === '0', 'tests/: ' + failed + ' test(s) failing');
  assert(Number(passed) > 0, 'tests/: no tests actually ran');
  // Do NOT assert an exact skipped count: Linux CI skips one extra
  // Windows-only case in detect-cargo.test.js.
  return total + ' tests, ' + passed + ' passed, ' + failed + ' failed, ' + skipped + ' skipped';
});

const passCount = checks.filter((c) => c.startsWith('PASS  ')).length;
const skipCount = checks.filter((c) => c.startsWith('SKIP  ')).length;

if (warnings.length) console.log(warnings.join('\n') + '\n');
console.log(checks.join('\n'));
console.log('\nSummary: ' + passCount + ' PASS, ' + failures.length + ' FAIL, ' + skipCount + ' SKIP');

if (failures.length) {
  console.error('\nValidation failed (' + failures.length + '):');
  for (const failure of failures) console.error('  - ' + failure);
  console.error('Exit code: 1');
  process.exit(1);
}
console.log('All checks passed. Exit code: 0');

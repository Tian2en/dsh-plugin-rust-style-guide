# @dsh/plugin-rust-style-guide (V2)

A **V2 progressive-disclosure Rust engineering style guide plugin** for [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness). It turns publicly available Rust style and safety material into on-demand rules, a routing table, and staged verification instead of stuffing the whole guide into context at once. The plugin registers a `rust-engineering-style` skill with DSH and can optionally inject one short toolchain hint when the workspace is a Rust project.

> **Unofficial statement**: This plugin is **not an official Google plugin and is not produced by Google**. It is a community engineering adaptation, summary, and packaging of **publicly available** material such as the [Google Rust Style Guide](https://google.github.io/styleguide/rustguide.html). Anything that is not verbatim from Google is labelled in the text as a "Plugin Extension" and must not be read as a Google requirement.

[中文说明](README.md)

## Directory structure

Based on the current repository contents (41 files):

```text
dsh-plugin-rust-style-guide/
├── .gitattributes                      # normalizes LF line endings
├── .gitignore
├── .github/
│   └── workflows/
│       └── validate.yml
├── BENCHMARK.md
├── benchmarks/                         # experiment records (not published to npm)
│   └── v2-wasm-snake/                  # V2 experiment #1: playable artifacts + screenshots + raw metrics + independent checks
│       ├── REPORT.md
│       ├── PROMPT.md                   # the verbatim task both groups received
│       ├── ctl/
│       │   └── snake.html              # control artifact; double-click to play
│       ├── exp/
│       │   └── rust-snake.html         # treatment artifact; double-click to play
│       ├── raw/
│       │   ├── blackbox.json
│       │   ├── metrics.json
│       │   └── play.json
│       ├── shots/
│       │   ├── ctl-play.png
│       │   ├── ctl-start.png
│       │   ├── exp-play.png
│       │   └── exp-start.png
│       └── verify/
│           ├── blackbox.js
│           ├── cdp-play.js
│           └── play.js
├── LICENSE
├── README.md
├── README.en.md
├── cordis.patch.yml
├── docs/
│   └── rule-matrix.md                 # maintainer audit matrix; not loaded as a Skill
├── dsh/
│   └── index.js
├── icon.svg
├── locale/
│   ├── en.json
│   └── zh.json
├── package.json
├── scripts/
│   └── validate.js                    # 22 checks (21 static + 1 test gate)
├── skills/
│   └── rust-engineering-style/
│       ├── SKILL.md                   # L1 frontmatter + L2 core rules/routing
│       ├── assets/
│       │   ├── clippy-check.sh
│       │   └── module-template.rs
│       └── references/                # L3, six on-demand documents
│           ├── async-and-concurrency.md
│           ├── errors-and-docs.md
│           ├── macros-and-codegen.md
│           ├── ownership-types-and-api.md
│           ├── testing-performance-and-dependencies.md
│           └── unsafe-and-ffi.md
└── tests/
    ├── cordis-load.test.js
    ├── detect-cargo.test.js
    └── plugin.test.js
```

`docs/rule-matrix.md` is a maintainer audit and traceability matrix; it is **not part of Skill loading and never enters model context**. The three `node:test` files under `tests/` hold 63 cases: on this machine (Windows, schemastery resolvable from the profile) 59 pass, 4 skip (the "real Cordis" cases), 0 fail. The skip count depends on the environment (57 pass / 6 skip in the main CI job, 62 pass / 1 skip in the `host-contract` job); see below. The real-Cordis cases load the plugin through `@deepseek-ai/cordis`: they skip under plain Node and all pass under the DSH runtime or in CI's `host-contract` job.

## Installation

From the workspace directory:

```bash
dsh plugin add ./dsh-plugin-rust-style-guide
```

Or through the DSH Web GUI: **Plugins → Add plugin → select this directory**.

The package declares `dsh.bundle.patch` (see [cordis.patch.yml](cordis.patch.yml)), so it can also be installed with `plugin_manager install_bundle <absolute-dir>`. Availability of that method depends on the current environment and tool permissions.

> **`dsh.skills` in `package.json` was removed in this version**: V2 kept the field, but checking the local DSH 0.2.3-alpha.2 installation tree showed the `DshManifest` type in `dsh-package-manifest` declares only `manifestVersion`/`bundle`/`profile`/`client`, and no code path consuming `manifest.dsh.skills` was found, so the current version does **not** consume it. The old text claimed "92 reads of `manifest.dsh` fields"; an independent recheck using different regular expressions found only 37 or 61, **cannot reproduce 92, and the counting rules differ — left unresolved**, so no concrete count is given here. The core conclusions (`dsh.skills` has no consumer in 0.2.3-alpha.2 and `DshManifest` has only four fields) are unchanged. The field was removed so it cannot be mistaken for the registration source. The only effective path is `ctx.skills.register(...)` in [dsh/index.js](dsh/index.js); `skills/rust-engineering-style` stays in `files` so that path can read `SKILL.md`.

## Sources and priority

When rules conflict, resolve in this order (lower number wins):

1. **Current project's explicit conventions**: `Cargo.toml`, `rust-toolchain.toml` / `rust-toolchain`, `rustfmt.toml` / `.rustfmt.toml`, `clippy.toml`, `deny.toml`, CI, contribution guides, and existing code patterns.
2. **Rust language and safety semantics**: Rust Reference, standard library docs, Rustonomicon (safety and semantics outrank style).
3. **Rust official formatting**: Rust Style Guide / `rustfmt` (layout belongs to tools, not hand reformatting).
4. **Google Rust Style Guide**: the primary style and API design source, subject to its own scope and library/application context.
5. **Rust API Guidelines**: mainly for public library API review, not mechanically applied to every internal function.
6. **Plugin-specific engineering rules**: e.g. verification levels, dependency control, task cancellation, and contextual advice on shadowing/bool parameters; always marked as Plugin Extension, never disguised as Google rules.

Strength labels are **MUST / SHOULD / CONTEXT / AVOID**; use `NEVER` sparingly. L2/L3 text only uses inline tags for source and strength (e.g. `SHOULD · Google`, `AVOID · Plugin Extension`). Metadata for **high-value rules** (risky, binding, or drift-prone clauses) lives in [docs/rule-matrix.md](docs/rule-matrix.md); that matrix covers about 20 rules and is **not a complete index of every clause**, for maintainer audit only and not loaded into the Skill.

## Four layers of progressive disclosure (L1–L4)

> **Token measurement note (important)**: Every token number below comes from "UTF-8 file character count ÷ 4". These are **rough estimates**, **not measurements from the target Tokenizer**. Method: read the file with `node`, take the string `.length` (character count), and divide by 4, e.g.:
> ```bash
> node -e 'const fs=require("fs");const s=fs.readFileSync("skills/rust-engineering-style/SKILL.md","utf8");console.log(s.length, Math.round(s.length/4))'
> ```
> Exact budgets must be re-measured with the target model's Tokenizer; no "~N tokens" figure here may be cited as an exact cost.
>
> **Why chars÷4**: the host DSH 0.2.3-alpha.2 ships `@deepseek-ai/dsh-token-meter`, which uses the very same heuristic — `CHARS_PER_TOKEN = 4` in its `src/estimate.ts`, and its README states "A per-provider exact tokenizer is not decided" and notes that the heuristic underprices CJK text and JSON schemas. So these estimates agree with the host's own estimation basis; both were checked against the local installation tree this round, and **both remain estimates**.

| Layer | Content and meaning | Loaded when | Measured chars | Rough tokens |
|---|---|---|---|---|
| **L1** | The trigger description (`description`) and header in the frontmatter of [SKILL.md](skills/rust-engineering-style/SKILL.md); **the registered name is a code constant**, so editing the frontmatter `name:` does not rename the skill | Always resident | 531 (including frontmatter delimiters) | ~133 (rough) |
| **L2** | The same [SKILL.md](skills/rust-engineering-style/SKILL.md): source priority, library/application split, naming/imports, ownership, signatures, traits, errors, docs, verification principles and routing table | On skill trigger, the whole file | 7931 (whole file; body 7400) | ~1983 (rough) |
| **L3** | Six specialized documents under [references/](skills/rust-engineering-style/references/), each starting with "when to load / when not to load" | On a matching scenario, load the most relevant 1–2 | 3609–6652 per file (see below) | ~902–1663 per file (rough) |
| **L4** | Actual tool-execution layer (`rustfmt` / `clippy` / `cargo check` / `cargo test` / `cargo doc`, plus specialized tools); **not** a long rule injected every time | During verification; a 91- or 154-character hint is injected per configuration only when a `Cargo.toml` is found and injection is enabled (`ctx.get('systemPrompt')`) | Hint 91 or 154 chars (154 by default); tool output is outside the skill's static text budget but still counts toward real context and request cost | hint ~23 or ~39 (~39 by default, rough) |

**On the L2 budget**: the plan suggests ~1000–1600 tokens for L2; the current [SKILL.md](skills/rust-engineering-style/SKILL.md) is 7931 characters, about **1983 tokens (rough)**, above the 1600 target. Per the plan's "accuracy first, record the reason" clause, this is accepted and recorded here: the core rules, the cross-domain routing tie-break and the routing table for all six L3 references must remain complete, so budget was not prioritised over decision-critical information. The 531 characters of L1 frontmatter include the delimiters; the effective metadata is 522 characters. The registered description comes from that frontmatter; if it cannot be parsed the plugin falls back to a fixed string in code (no error, but edits to SKILL.md then no longer reach the trigger description). The default L4 injected text is `Rust skill: load rust-engineering-style per task; after a batch, pick a verification level. Batch-verify with the project toolchain before reporting done.` (154 characters) and **contains no specific cargo command**; with `enforceToolingReminder` off only the first 91 characters are injected, and with `autoInjectOnRustRepo` off nothing is injected (see Configuration).

### L3 reference budgets (all rough estimates)

| Reference | Chars | Rough tokens | Load scenario (matches SKILL.md §10) |
|---|---|---|---|
| [ownership-types-and-api.md](skills/rust-engineering-style/references/ownership-types-and-api.md) | 5528 | ~1382 | Ownership, borrowing, lifetimes, Clone, newtype, traits/generics, `dyn Trait`, derive, public API |
| [errors-and-docs.md](skills/rust-engineering-style/references/errors-and-docs.md) | 4937 | ~1234 | Result, Option, panic, error types, rustdoc |
| [unsafe-and-ffi.md](skills/rust-engineering-style/references/unsafe-and-ffi.md) | 6652 | ~1663 | Raw pointers, unsafe, transmute, FFI, ABI, layout, unwinding |
| [async-and-concurrency.md](skills/rust-engineering-style/references/async-and-concurrency.md) | 5350 | ~1338 | async/await, threads, locks, cancellation, channels, tasks |
| [macros-and-codegen.md](skills/rust-engineering-style/references/macros-and-codegen.md) | 3609 | ~902 | `macro_rules!`, proc macros, build.rs, generated code |
| [testing-performance-and-dependencies.md](skills/rust-engineering-style/references/testing-performance-and-dependencies.md) | 5802 | ~1451 | Tests, integration/property tests, CI, performance, dependencies |

**Skill resource discoverability**: the registration entry now carries `resourceBase: { kind: 'directory', path: <skill directory> }`, so the host's skill resource block exposes the whole skill directory. The Agent can therefore open the six L3 documents under [references/](skills/rust-engineering-style/references/) on demand; previously it received only the `SKILL.md` body at registration time and could not discover those files. This is a real defect fixed in this round and does not change the "load at most the 1–2 most relevant references" rule.

## Triggering and routing

Trigger coverage: writing/refactoring/reviewing/debugging Rust code, designing public APIs, handling `Result`/`Option` and panic, ownership/borrowing/lifetimes/traits, macros, tests, unsafe/FFI, async/concurrency, and Cargo workspaces. After triggering, load according to the routing table in [SKILL.md §10](skills/rust-engineering-style/SKILL.md); the table below matches it:

| Task | Reference loaded |
|---|---|
| Ownership, borrowing, lifetimes, Clone, newtype, traits, generics, `dyn Trait`, derive, public API | `references/ownership-types-and-api.md` |
| Result, Option, panic, error types, rustdoc | `references/errors-and-docs.md` |
| Raw pointers, unsafe, transmute, FFI, ABI, layout, unwinding | `references/unsafe-and-ffi.md` |
| async/await, threads, locks, cancellation, channels, background tasks | `references/async-and-concurrency.md` |
| `macro_rules!`, proc macros, build.rs, generated code | `references/macros-and-codegen.md` |
| Tests, integration/property tests, CI, performance, dependencies | `references/testing-performance-and-dependencies.md` |

Routing principles: inspect the task and involved files before deciding what to load; load at most the 1–2 most relevant references at a time; do not re-read content already in context; do not load macro/FFI/performance material for a simple rename, comment, or one-line fix. Layout and linting belong to `rustfmt` / `clippy`; the skill focuses on semantics, safety and maintainability.

## Configuration

[`exports.apply(ctx, config)`](dsh/index.js) reads two **independent** options, **both defaulting to `true`**:

- `autoInjectOnRustRepo` (default `true`): controls **whether the hint line is injected at all**. When `false`, **no hint text is injected**; the skill is still registered normally. Injection is attempted only when a `Cargo.toml` exists at or above the session cwd; detection uses `findCargoManifest(cwd)`, a bounded upward walk capped at 64 directories that stops at the filesystem root / UNC share root or the nearest `.git` repository boundary (that level itself is still checked).
- `enforceToolingReminder` (default `true`): controls **whether the batch toolchain-verification clause is appended after the hint line**, and only has an effect if the hint line is injected. When `false`, only the 91-character `SKILL_HINT` is injected; when `autoInjectOnRustRepo` is `false`, this option **has no effect**. The current implementation **does not hardcode** `cargo fmt` / `cargo clippy` or other specific commands.

| `autoInjectOnRustRepo` | `enforceToolingReminder` | Injection result (when a `Cargo.toml` is found and `systemPrompt` is available) |
|---|---|---|
| `true` | `true` | 91 + 63 = **154 characters** (hint line + toolchain clause; default) |
| `true` | `false` | **91 characters** (hint line only) |
| `false` | either | **No injection** (the skill is still registered) |

`systemPrompt` is obtained through the optional `ctx.get('systemPrompt')`; `inject` declares only `['skills']`. When the service is missing, an invalid type falls back to defaults, or no manifest is found, injection is silently skipped while skill registration still completes.

The plugin also exports `Config` (defined with the host-shared `@deepseek-ai/schemastery`), so the host applies those defaults when it validates this row's `config` (`Config.listConfigs` reports `status: "schema"` for this entry). **That does not generate a GUI form by itself**: the detail page's config area is the client slot `plugins.item`, which needs a plugin-supplied client half to render; this bundle is host-only, so there is **no visual switch today** — to change the two options, edit this row's `config` in the profile, or use the host's `configEditor` service (`ctx.get('configEditor').edit(entry, fn)`). `Config` is exported only when a schema library resolves: a normal install sits under the profile's `node_modules` and resolves directly, while a local `link:` install falls back to `DSH_PROFILE_DIR` or `~/.dsh/profiles/*/node_modules`. When nothing resolves, `Config` is simply not exported — the plugin works exactly the same, only the host cannot validate those two fields against a schema.

## Supported DSH version and verification

- [package.json](package.json): `version: 2.0.0`, `engines.dsh: ^0.2.3-alpha.2`; cordis is provided by the host and the plugin does not declare it as a peer dependency (no `peerDependencies` field), avoiding misleading warnings on `link:` installs; the target runtime is **DSH 0.2.3-alpha.2**.
- The implementation uses `ctx.skills.register(...)`, `ctx.get('systemPrompt')`, and `systemPrompt.context(...)`; no unverified legacy interface names or events were restored.
- Validation-script coverage ([scripts/validate.js](scripts/validate.js)): **22 checks** (21 static checks plus one `node --test` gate). Besides static checks for syntax, frontmatter/character budget (4000–8000 chars), relative-link count (>=50) and resource existence, it adds three kinds of checks: `exports` subpaths exist and are resolvable with `require.resolve` (including `./package.json` and `./cordis.patch.yml`); `npm pack --dry-run` **artifact integrity** (all required files present, no forbidden entries, file-count floor 23); release metadata present (`author` / `repository` / `homepage` / `bugs` / `engines.node`). Version and engine declarations are checked for shape only (SemVer, major >= 2, caret range for `engines.dsh`), so a patch release or a DSH bump needs no validator edit. It also maintains a **test-name manifest**: every current test name is pinned in the script and must appear verbatim in this run's `node --test tests/` output, so replacing the suite with empty tests cannot stay green.
- Verification performed (results from this run):
  - `node scripts/validate.js` → **22 checks all PASS, 0 FAIL, 0 SKIP, exit code 0** ([scripts/validate.js](scripts/validate.js));
  - `node --test tests/` → **63 cases**, 0 failed; the pass/skip split depends on whether that environment can resolve the host modules ([tests/plugin.test.js](tests/plugin.test.js), [tests/detect-cargo.test.js](tests/detect-cargo.test.js), [tests/cordis-load.test.js](tests/cordis-load.test.js)):
    - **This machine (Windows, schemastery resolvable from the profile)**: 59 passed / 4 skipped (the 4 real-Cordis cases), Node v26.13.1, measured;
    - **Main CI job (Linux, Node 20, no host modules installed)**: 57 passed / 6 skipped (4 Cordis + 1 Windows-only path case + 1 `Config` case that needs schemastery);
    - **host-contract job (Linux, Node 24, cordis and schemastery installed)**: 62 passed / 1 skipped (only the Windows-only path case).
  - `npm pack --dry-run` → **23 files**;
  - Real-Cordis load: `ELECTRON_RUN_AS_NODE=1` + `NODE_PATH=<dsh>/node_modules`, running `--test tests/cordis-load.test.js` with the DSH Electron runtime → **4 passed / 0 skipped / 0 failed, exit code 0**, observing that `apply` really runs, a missing `systemPrompt` does not block loading, and the fiber reaches DISPOSED after `dispose`.
  - These are local checks inside the plugin repository; verification records of the host API contracts against 0.2.3-alpha.2 are in the maintainer audit `temp/v2/AUDIT.md` (outside this repository, not shipped in the package).

**CI coverage (stated honestly)**: [.github/workflows/validate.yml](.github/workflows/validate.yml) has two jobs:

- `validate` (`ubuntu-latest`, Node 20): runs `node scripts/validate.js` and `npm pack --dry-run`. It installs no host modules, so the 4 real-Cordis cases and the 1 `Config` case that needs schemastery are skipped; the validator reports the skip count as a WARN instead of counting them as passes.
- `host-contract` (`ubuntu-latest`, Node 24): installs `@deepseek-ai/cordis@4` and `@deepseek-ai/schemastery@3` from npm and runs the whole suite with `DSH_REQUIRE_REAL_CORDIS=1`. In that mode an unresolvable cordis **fails** the job instead of skipping, so **host-contract regressions are covered by CI**. cordis ships an ESM-only entry point and `require()`ing it needs Node 22.12+, which is why that job uses Node 24.

The same cases can be reproduced locally with the DSH Electron runtime (`ELECTRON_RUN_AS_NODE=1` + `NODE_PATH=<dsh>/node_modules`).

## Verification levels and command examples

Inside the Skill ([SKILL.md §9](skills/rust-engineering-style/SKILL.md)) is the **authoritative wording**: Levels 0–3, with Level 1 keeping its "minimal verification" meaning. [testing-performance-and-dependencies.md](skills/rust-engineering-style/references/testing-performance-and-dependencies.md) adds Level 4 (security / dependency / performance) on the same scale and lists more **candidate** commands for Levels 1–2 (including earlier optional Clippy and `cargo doc`). Where the two differ, SKILL.md §9 is the floor: the extra commands in the specialized reference are optional add-ons, not requirements of that level. Verify a batch, not every file edit.

| Level | Scenario | Actions / candidate commands (floor) |
|---|---|---|
| Level 0 | Docs/comments only (no build by default) | Usually no Cargo run; if public rustdoc changed, consider `cargo doc` (doc tests: see the specialized reference) |
| Level 1 | Local change | After finishing a batch: project format command (e.g. `cargo fmt --check`) plus minimal `cargo check` / unit tests on the affected package |
| Level 2 | Feature delivery / multi-file refactor | Format check plus `cargo check` / `cargo test` on affected packages and Clippy on affected targets |
| Level 3 | Pre-merge / formal delivery | Follow project CI; common candidates: `cargo fmt --all -- --check`, `cargo check --workspace --all-targets`, `cargo test --workspace`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo doc --workspace --no-deps` |
| Level 4 (specialized reference only) | Security / dependency / performance review | Evaluate Miri / fuzz / sanitizers by toolchain suitability; `cargo audit` / `cargo deny`; Criterion / profiling only for a suspected hotspot or explicit request |

**All commands are candidates, not universal defaults**: before running, confirm the project's workspace, MSRV, features, platform, and CI conventions; project-configured commands take priority. Do not assume `--workspace` / `--all-features` or a Nightly toolchain. Never claim a check passed unless it was actually run; report the command, environment, exit status, and items not run.

## When tools are missing

The plugin **never automatically installs** rustup components, Cargo subcommands, or third-party dependencies, and never runs installers on your behalf. When a tool is missing it only explains why and offers optional commands for you to decide, e.g. `rustup component add rustfmt clippy`, `cargo install cargo-audit` (or `cargo install cargo-deny` / `cargo install cargo-criterion`). These are examples only; whether and how to run them is up to you. Ordinary feature work should not incur Level 4 tooling costs.

## Privacy and boundaries

The following statements are based on the actual behaviour of [dsh/index.js](dsh/index.js):

- **No network access**: only Node built-in `fs` / `path` are used for local synchronous reads; there is no HTTP / fetch / network code.
- **No telemetry**: no instrumentation, reporting, or background exfiltration.
- **No credential reads**: no credentials or credential files are read; the only environment variables consulted are `DSH_PROFILE_DIR` and `DSH_PROFILE`, solely to locate the host-shared `@deepseek-ai/schemastery` for exporting the `Config` schema — all other environment variables are ignored; logs do not print environment secrets (covered by a test in [tests/plugin.test.js](tests/plugin.test.js)).
- **No whole-disk scanning**: `findCargoManifest(cwd)` only `stat`s the fixed filename `Cargo.toml` in each ancestor directory and only checks whether `.git` exists there; capped at depth 64 with a `visited` guard, it stops at the filesystem root, the UNC share root, or a repository boundary marked by `.git`; it never walks directory contents, reads `.git` (directory or file), parses TOML, or touches unrelated directories. Results are cached per "directory + walk options" for 5 seconds (max 128 entries), so creating or deleting a `Cargo.toml` may keep the old answer for up to 5 seconds.
- **No automatic tool installation and no edits to your Rust project files**: it never reads or modifies your sources or config. File access is limited to three places: reading its own [SKILL.md](skills/rust-engineering-style/SKILL.md), `stat`ing `Cargo.toml` up the path, and `require`ing the host-shared `@deepseek-ai/schemastery` to export the `Config` schema (which `readdirSync`s the profiles directory once to pick a version).

## Custom rules vs Google text; environment-specific rules

The rules in [SKILL.md](skills/rust-engineering-style/SKILL.md) and the L3 documents fall into two categories:

- **Accurate summaries of Google / official Rust rules**: e.g. "Prefer enum over bool in APIs" applied by library/application context, "Prefer expect over unwrap", derive traits by semantics, structured errors and rustdoc. The text marks them with tags such as `SHOULD · Google` and links the original source.
- **Plugin extensions**: e.g. "avoid shadowing that hides meaning (idiomatic shadowing is fine)", "prefer an enum/options struct for opaque positional booleans", "newtypes for domain IDs / units / invariants", "Levels 0–4 verification", and "dependency control". These are community engineering advice, **not Google text**. Several absolute token figures and rule descriptions from v1 have been retired; see [docs/rule-matrix.md](docs/rule-matrix.md) §5 for traceability.

Google rules tagged `[chrome]` / `[Fuchsia]` are environment-specific to those codebases and are **off by default**, used only as configuration examples for the matching project, never generalised to ordinary Rust projects. FFI semantics follow the Rust Reference: a Rust panic reaching a non-unwinding ABI boundary under `panic=unwind` is a safe abort, **not UB**; `catch_unwind` is not a default FFI template and cannot catch `panic=abort` or arbitrary foreign exceptions.

## Benchmark notes

Results and methodology are in [BENCHMARK.md](BENCHMARK.md). Its experimental results come from a **single v1 controlled experiment with sample size 1** — one observation that **cannot be generalised** into "the skill always improves code or always saves tokens". One V2 controlled experiment has now been run (2026-12-01, **still sample size 1**; see [BENCHMARK.md](BENCHMARK.md) §7 and [benchmarks/v2-wasm-snake/REPORT.md](benchmarks/v2-wasm-snake/REPORT.md)), and a single run is **still not generalisable**. The static-injection breakdown has been re-measured from the current repository files and recomputed with chars÷4 (correcting an old sum error), but it is **not new experimental data**. Code-size differences (e.g. +78%) are **descriptive statistics, not quality gains**, and cache-read tokens are not newly generated model content. All token figures here are likewise chars÷4 rough estimates, not target-Tokenizer measurements. The plugin makes no "token saving" promise; to evaluate it, follow the same-model/same-parameters, repeated-run, scored-by-dimension methodology in [BENCHMARK.md](BENCHMARK.md) §3.

## Platform compatibility

- **Windows / PowerShell**: there is no `chmod`; [clippy-check.sh](skills/rust-engineering-style/assets/clippy-check.sh) is a bash script and is **directly executable on Unix only**. On PowerShell, invoke it through Git Bash / WSL or run the equivalent commands manually. `findCargoManifest` uses `path.resolve` / `path.dirname`, handles drive letters (e.g. `C:\...`), both slash styles, and UNC paths (e.g. `\\server\share\...`), stopping at the share root; Windows path behaviour is covered by tests and all passed on Windows in this run.
- **Git Bash**: uses the Windows Node build, so drive letters / UNC paths follow Windows semantics; you can `chmod +x clippy-check.sh` and run it, or use `bash clippy-check.sh`.
- **WSL**: uses the Linux Node build, whose `path` is POSIX, so `C:\...` and UNC are not treated as Windows paths; use `/mnt/c/...` forms there; `chmod +x` and `bash` both work.
- **Unix / Linux / macOS**: you can `chmod +x skills/rust-engineering-style/assets/clippy-check.sh` and execute it directly; `validate.js` and the tests also run with `node` on these platforms.
- For cross-platform command execution, prefer forms already verified by the project's CI; do not present `chmod +x` as a universal requirement.

## License

MIT (see [LICENSE](LICENSE)).

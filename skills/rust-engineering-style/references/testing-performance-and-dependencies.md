# Testing, CI, Performance and Dependencies

## When to load

- Designing or reviewing tests (unit, integration, doc tests).
- Adding, upgrading, or auditing a dependency.
- Investigating performance, or choosing a verification level.

## When not to load

- Small local edits with an established test setup.
- Tasks with no tests, dependencies, or performance concerns.
- Formatting or naming; use rustfmt and the core rules.

## Test layers

- **SHOULD · Google**: Match placement to scope: unit tests in `src` for local behavior, integration tests in `tests/` for external usage, doc tests for examples.
- **SHOULD · Plugin Extension**: Cover boundaries, error paths, empty input, overflow, state transitions, concurrency races, and regressions; no valueless assertions.
- **CONTEXT · Rust API Guidelines**: Library crates: integration tests against the public API. Application crates: unit and end-to-end tests.

```rust
// bad: trivial assertion
#[test] fn t() { assert_eq!(1 + 1, 2); }
// good: real boundary
#[test] fn empty_input_is_rejected() { assert!(parse("").is_err()); }
```

## Determinism

- **SHOULD · Plugin Extension**: Give randomness, time, network, filesystem, and thread scheduling a controllable substitute or deterministic boundary.
- **AVOID · Plugin Extension**: Do not assert on wall-clock timing or scheduler order; both are flaky.

## Advanced test strategies

- **CONTEXT · Plugin Extension**: For complex state machines or parsers, evaluate property-based or fuzz testing; not mandatory for simple tasks.
- **CONTEXT · Plugin Extension**: Check the existing test stack before adding a framework or harness.
- **CONTEXT · Plugin Extension**: Google test-framework rules tagged `[chrome]` or `[Fuchsia]` apply only to those codebases; not enabled by default.

## CI

- **SHOULD · Plugin Extension**: Follow the repository's workflow, platforms, and MSRV; do not unilaterally change the CI platform matrix or toolchain.

## Performance

- **SHOULD · Plugin Extension**: Do not micro-optimize on intuition; confirm the hotspot first, then optimize with benchmark or profiling evidence.
- **AVOID · Plugin Extension**: Watch unnecessary allocation, deep copies, repeated parsing, over-generalization (code size), and dynamic dispatch overhead; fix only when measured.
- **CONTEXT · Plugin Extension**: Introduce Criterion only when a benchmark is needed.

## Dependencies

- **CONTEXT · Plugin Extension**: No heavyweight runtime or macro framework for a simple feature; check `Cargo.toml` first. Before adding a dependency, state necessity, alternatives, maintenance, license, MSRV, feature flags, and security impact.
- **AVOID · Plugin Extension**: Do not auto-upgrade the dependency tree or edit `Cargo.lock` without an explicit task.
- **CONTEXT · Plugin Extension**: `cargo audit` / `cargo deny` are extra supply-chain checks, not Rust language rules.

## Exceptions

- **CONTEXT · Plugin Extension**: Environment-specific frameworks and CI matrices belong to their own codebase; default to repository conventions.
- **CONTEXT · Plugin Extension**: In tests, `unwrap` / `expect` are acceptable by test intent; production rules are unchanged.

## Verification

All commands below are **candidate commands, not unconditional fixed commands**. Confirm workspace / MSRV / features / platform / CI first; project configuration takes priority. Here `default` means the standard action normally expected at that level, not a default that overrides project settings; project CI and existing configuration always win.

These levels refine [SKILL.md §9](../SKILL.md). Where this list adds work to a level — Clippy already at Level 1, `cargo doc` / doc tests at Level 2 — treat it as an optional add-on: SKILL.md's minimal set is the floor, and the extra commands are worth running only when the change actually touches those surfaces.

- **Level 0 — docs/comments only (default: no build)**: For changed rustdoc blocks or public API docs, consider `cargo doc` and doc tests (candidate).
- **Level 1 — local change (default: minimal check)**: Finish a batch first; `cargo fmt --check` plus minimal `cargo check` / unit tests / Clippy on affected targets (candidate).
- **Level 2 — feature delivery / multi-file refactor (default: targeted)**: Format; `cargo check` / `cargo test` for the affected package; Clippy for affected targets; `cargo doc` and doc tests for new public API (candidate).
- **Level 3 — pre-merge / formal delivery (follow project CI)**: candidate commands:

  ```bash
  cargo fmt --all -- --check
  cargo check --workspace --all-targets
  cargo test --workspace
  cargo clippy --workspace --all-targets -- -D warnings
  cargo doc --workspace --no-deps
  ```

  All candidates; confirm workspace / MSRV / features / platform / CI first; do not assume `--workspace`, `--all-features`, or Nightly.
- **Level 4 — specialized security / dependency / performance review (optional)**: Miri / fuzz / sanitizers for unsafe code; `cargo audit` / `cargo deny` when installed and needed; Criterion / profiling only for a suspected hotspot or explicit request. No auto-install; not for ordinary tasks (candidate).

- **SHOULD · Plugin Extension**: Verify a batch once; do not rerun the full command set after every file edit.
- **SHOULD · Plugin Extension**: On failure read the full error first, fix by location, and report commands, environment, exit status, and items not run.
- **AVOID · Plugin Extension**: Do not add useless `allow` to pass Clippy, or break readable code or API design to satisfy a lint.

## Sources

- [Google Rust Style Guide](https://google.github.io/styleguide/rustguide.html)
- [The Cargo Book](https://doc.rust-lang.org/cargo/)
- [Rust API Guidelines](https://rust-lang.github.io/api-guidelines/)
- [Clippy](https://doc.rust-lang.org/clippy/)

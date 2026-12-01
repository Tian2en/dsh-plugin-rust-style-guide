---
name: rust-engineering-style
description: >
  Apply high-signal Rust engineering rules when writing, refactoring, reviewing, or debugging Rust code;
  designing public APIs and library/application crates; handling Result/Option errors and panic;
  reasoning about Ownership, Borrowing, lifetimes, and Traits; writing macros, tests, unsafe blocks and FFI bindings;
  building async/concurrency code; and working across Cargo workspaces.
  Load only the relevant reference by task; do not read all references for every task.
---

# Rust Engineering & Style Guardrails

Load only task-relevant rules. `rustfmt` owns layout, `clippy` owns linting; do not hand-adjust formatting.

## 1. Source Priority

- **MUST · Plugin Extension**: Project manifest, toolchain, `rustfmt.toml`, `clippy.toml`, CI and code patterns override plugin defaults.
- **MUST · Plugin Extension**: Language and safety semantics outrank style (Rust Reference describes semantics, not style precedence). Absent project conventions, this plugin's own precedence is language/safety > rustfmt/Rust Style Guide > Google Rust Style Guide > Rust API Guidelines > plugin extensions — a plugin choice, not a Google requirement; Google itself puts Google above the Rust Style Guide on conflict (only for projects adopting Google style). CONTEXT rules are decided by library-vs-application and public-API status.
- **SHOULD · Google**: Treat Google style rules as strong defaults for style and API design, subject to their own scope and library/application context; `[chrome]`/`[Fuchsia]`-tagged rules are environment-specific and off by default.

## 2. Library vs Application

- **CONTEXT · Google**: Classify the crate first. Libraries serve external callers: favor flexibility, compatibility and docs. Applications serve one product: favor direct, maintainable code over hypothetical reuse.

## 3. Naming, Imports, Modules

- **SHOULD · Google**: `UpperCamelCase` types, `snake_case` functions/variables/modules, conventional constants; clear domain names.
- **SHOULD · Google**: Follow project import conventions; else one module per `use`, module-qualified free functions, direct type/trait imports.
- **AVOID · Google**: Glob imports, except Google's own cases (`use super::*` in inline modules, `use enum::*`, non-leaf `pub use submodule::*`, C++ namespace merging into a private module); third-party preludes are reviewer discretion, and defining a prelude should be avoided. **AVOID · Plugin Extension**: generated code may be exempt.
- **AVOID · Plugin Extension**: Shadowing that hides meaning or conflates lifetimes/states; idiomatic shadowing (type narrowing, normalization, `Option`/`Result` destructuring) is fine.

## 4. Ownership and Borrowing

- **SHOULD · Google**: Borrow by default; move to transfer ownership or cross lifetimes; add lifetimes only when meaningful.
- **AVOID · Google**: `.clone()` as the first borrow-checker fix; a cheap/deliberate clone may be clearer.
- **SHOULD · Google**: Prefer `&T`, `&str`, `&[T]`, `Option<&T>` over `&String`, `&Vec<T>`, `&Box<T>`, `&Option<T>`; keep rope-like exceptions.
- **CONTEXT · Google**: `Rc`/`Arc` when sharing is in the domain, the graph is complex or cross-thread sharing is needed; else borrow or pass messages.

## 5. Function Signatures

- **CONTEXT · Google + Plugin Extension**: Prefer an enum/options struct over opaque boolean positionals (Google: `enum` over `bool` in APIs); an obvious local `bool` may stay — `process(true, false)` is the problem, not `bool`.
- **SHOULD · Rust API Guidelines**: Library APIs accept flexible refs (`&str`, `&[T]`, `impl AsRef<Path>`) and may use `impl IntoIterator`; application code prefers slice/`Vec`.
- **CONTEXT · Google**: Return `impl Iterator` when it avoids allocation; `Vec` is fine when callers need ownership. **CONTEXT · Plugin Extension**: Respect SemVer/MSRV; `#[non_exhaustive]` only when needed (ref. Google).
- **SHOULD · Google**: Use `new`/`try_new`/`from_foo`/`as_foo`/`to_foo`/`into_foo` and `len()`/`is_empty()` naming.

## 6. Types and Traits

- **CONTEXT · Google**: Derive `Debug`, `Clone`, `Copy`, `PartialEq`, `Eq`, `Hash`, `Ord`, `Default` by semantics, not a checklist — weigh each trait individually; this list is not mandatory in full, omit any without semantic need: `Clone` must not mislead on deep copies, `Copy` needs cheap stable bits, no mechanical `Eq` on floats, meaningful `Default`.
- **SHOULD · Google**: Prefer std traits; define traits only for bounds, `impl Trait`/`dyn Trait` or API extension, not code organization.
- **CONTEXT · Google**: Choose generics vs `dyn Trait` by dispatch, code size and call sites; neither is always better. Keep bounds tight.
- **SHOULD · Google**: Newtypes for domain IDs, units and invariants, not every `u64` or local.

## 7. Errors and Panic

- **SHOULD · Google**: `Option` for absence, `Result` for recoverable failures callers must handle, `panic!` for defects/broken invariants — not ordinary bad input.
- **CONTEXT · Google + Plugin Extension**: Structured library errors implement `std::error::Error` and propagate with `?`; an aggregator like `anyhow` is fine at an application boundary, but only after checking the project's existing convention.
- **AVOID · Google**: Bare `.unwrap()` without justification; prefer `?`, `match`, `if let`, `let-else`, and `expect("reason")` for deliberate invariants (Google prefers `expect`). **CONTEXT · Plugin Extension**: tests may use `unwrap`/`expect` as intent, and errors must not be swallowed merely to chase "zero panic".
- **CONTEXT · Google**: Check arithmetic/bounds for untrusted input and overflow; assertions state the invariant.

## 8. Public API Documentation

- **SHOULD · Rust API Guidelines**: Public items need rustdoc (`///` items, `//!` crate/module): behavior, constraints, returns, errors, panics, safety and boundaries, not a name restatement; add `# Errors`/`# Panics`/`# Safety` where applicable. Keep examples purposeful and compilable; skip trivial ones.

## 9. Verification by Level

Verify a batch, not each file; project CI/configured commands take precedence. Levels are candidates, not defaults; do not claim a check passed unless run.

- **Level 0**: Docs/comments — no build normally; `cargo doc` if public docs changed.
- **Level 1**: Local edit — project format command plus minimal `cargo check`/unit test on affected package.
- **Level 2**: Feature/multi-file — format, `cargo check`/`cargo test` on affected packages, Clippy on affected targets.
- **Level 3**: Workspace/release — follow project CI: workspace `fmt`/`check`/`test`/`clippy`/`doc`.

## 10. Reference Routing

Check task and files first; load at most 1–2 matching references; do not re-read context. When domains overlap, load the reference for the code you will actually change; safety/error rules outrank testing/performance; load the second only if you truly touch a second domain.

| Task | Reference |
|---|---|
| Ownership, borrowing, lifetimes, Clone, newtype, traits, generics, `dyn Trait`, derive, public API | `references/ownership-types-and-api.md` |
| Result, Option, panic, error types, rustdoc | `references/errors-and-docs.md` |
| Raw pointers, unsafe, transmute, FFI, ABI, layout, unwinding | `references/unsafe-and-ffi.md` |
| async/await, threads, locks, cancellation, channels, tasks | `references/async-and-concurrency.md` |
| `macro_rules!`, proc macros, build.rs, generated code | `references/macros-and-codegen.md` |
| Tests, integration/property tests, CI, performance, dependencies | `references/testing-performance-and-dependencies.md` |

Use this L2 for modules/imports/naming; skip specialized docs for trivial edits.

## 11. Assets

- `assets/module-template.rs`: new-module starting point.
- `assets/clippy-check.sh`: Clippy helper, directly executable on Unix-like shells; on Windows run `bash assets/clippy-check.sh` from Git Bash or WSL, or invoke the equivalent cargo command directly.

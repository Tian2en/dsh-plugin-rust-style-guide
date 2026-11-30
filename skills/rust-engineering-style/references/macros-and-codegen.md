# Macros and Code Generation

## When to load

- Adding/reviewing `macro_rules!`, proc macros, `build.rs`, or generated source.
- Choosing between a macro and a plain function, type, trait, or module.
- Debugging macro diagnostics, hygiene, or generated-code failures.

## When not to load

- Code with no macros or code generation.
- Simple renames, comments, or one-line fixes near macro invocations.

## Prefer plain language constructs

- **SHOULD · Google**: Prefer plain functions, types, traits, and modules; then `macro_rules!`; then other code generation; then `proc_macro`.
- **SHOULD · Google**: Use a macro only when a simpler construct above cannot express the repetition.
- **AVOID · Google**: Do not build a language dialect with macros; readers assume less about expanded code.

```rust
// bad
macro_rules! double { ($x:expr) => { $x + $x }; }
// good
fn double(x: i32) -> i32 { x + x }
```

## Declarative macros first

- **SHOULD · Google**: Use `macro_rules!` for simple, local code generation before other codegen.
- **AVOID · Plugin Extension**: Keep expansions free of hidden control flow and implicit behavior; effects should be predictable at the call site.
- **CONTEXT · Google**: Weigh IDE, code-search, and debugging costs; these tools work less well on generated code.

## Diagnostics, hygiene, and public macros

- **SHOULD · Rust Reference · Clippy**: In `macro_rules!`, use `$crate` for paths to the defining crate; a bare `crate` resolves at the call site (`crate_in_macro_def`).
- **SHOULD · Clippy**: Account for mixed-site hygiene: locals/labels resolve at definition, most other names at the call site; proc macros are effectively unhygienic.
- **CONTEXT · Rust API Guidelines**: For public macros, provide doc examples and edge-case tests; internal macros need less, and application code favors simplicity.
- **AVOID · Google**: Keep expansions diagnosable; opaque or nested expansions yield poor errors and debugging.
- **SHOULD · Plugin Extension**: For proc macros, consider compile-fail UI tests (e.g. `trybuild`) to lock error messages — optional, only when errors are meaningful.

## Generated files and formatting

- **CONTEXT · Plugin Extension**: Separate sources from generated artifacts; never hand-edit output. Choose one policy — ignore via `.gitignore` or version explicitly — and state why.
- **AVOID · Plugin Extension**: Use `#[rustfmt::skip]` only for generated code or deliberate alignment, not personal preference.

## Exceptions

- **CONTEXT · Plugin Extension**: Proc macros and `build.rs` are fine with clear benefit (derive boilerplate, compile-time validation); they add compile time and dependencies, so justify them.

## Verification

- `cargo fmt --check` — default; skipped/generated regions are excluded by design.
- `cargo check` / `cargo test` — default after a batch; cover defining crate and expansion sites.
- `cargo expand` / `cargo rustc -Zunpretty=expanded` — optional expansion inspection (extra tooling or Nightly).
- `trybuild` UI tests — optional, for proc-macro diagnostics; only when already adopted.
- Manual review of hygiene, `$crate`, and generated-file policy — default.

## Sources

- [Google Rust Style Guide — Macros](https://google.github.io/styleguide/rustguide.html)
- [The Rust Reference — Macros by Example (hygiene)](https://doc.rust-lang.org/reference/macros-by-example.html#hygiene)
- [Clippy — crate_in_macro_def](https://rust-lang.github.io/rust-clippy/master/index.html#crate_in_macro_def)
- [Rust API Guidelines](https://rust-lang.github.io/api-guidelines/)
- [trybuild](https://github.com/dtolnay/trybuild)

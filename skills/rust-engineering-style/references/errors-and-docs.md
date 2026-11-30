# Errors, Panic, and Documentation

## When to load

- Designing or reviewing error types and propagation in a crate.
- Choosing between `Result`, `Option`, and `panic!`, or auditing `unwrap` / `expect`.
- Writing or reviewing rustdoc, doc sections (`# Errors`, `# Panics`, `# Safety`), or implementation comments.

## When not to load

- Renames or one-line edits that do not touch error paths or docs.
- Tasks limited to ownership, traits, or API signatures: use `ownership-types-and-api.md`.
- Unsafe, raw pointers, FFI, or ABI unwinding: use `unsafe-and-ffi.md`.

## Error types

- **SHOULD · Google**: Do not erase errors into `String`; keep variants and context the caller can distinguish.
- **CONTEXT · Rust API Guidelines**: For a library, keep public error types stable, structured, and implementing `std::error::Error`.
- **CONTEXT · Plugin Extension**: For an application, an aggregator like `anyhow` at the boundary is fine, but first check whether the project already uses one.

```rust
// bad: caller cannot tell why it failed
fn load(p: &Path) -> Result<Data, String> { ... }
// good: distinguishable cases
enum LoadError { NotFound(PathBuf), PermissionDenied(PathBuf), Parse(ParseError) }
```

## Propagation

- **SHOULD · Google**: Propagate with `?`; add context at layer boundaries only when it tells the caller something new.
- **AVOID · Plugin Extension**: Do not swallow errors or add deep branches merely to chase "zero panic"; a wrong result is worse than an explicit failure.

## Option, Result, or panic

- **SHOULD · Google**: `Option` for expected absence, `Result` for recoverable failure the caller must handle, `panic!` for bugs or violated invariants, not ordinary external-input errors.
- **CONTEXT · Google**: Validate external input, files, indexing, and integer arithmetic by real risk; use checked arithmetic where overflow is plausible, not on every addition.

```rust
// bad: user input treated as a bug
let n = s.parse::<u32>().unwrap();
// good: recoverable failure reaches the caller
let n: u32 = s.parse()?;
```

## unwrap and expect

- **AVOID · Google**: Avoid bare `unwrap()` without a reason; prefer `?`, `match`, `if let`, or `let-else`.
- **SHOULD · Google**: When a panic expresses an invariant, use `expect("reason: ...")` stating why it cannot fail.
- **AVOID · Google**: Do not test `is_some()` then `unwrap()`; match once.
- **CONTEXT · Plugin Extension**: Production and test code follow different rules: in tests, `unwrap` / `expect` is acceptable when it reflects test intent.

```rust
// bad
if v.is_some() { return v.unwrap(); }
// good
let Some(v) = v else { return default(); };
```

## Assertions

- **SHOULD · Google**: State the invariant or failure reason, not the expression: `assert!(len > 0, "buffer must not be empty")`.

## rustdoc and comments

- **SHOULD · Google**: `///` for items, `//!` for crate or module docs; plain `//` for implementation comments.
- **SHOULD · Rust API Guidelines**: Document behavior, input constraints, returns, errors, panics, safety, and important boundaries, not the function name.
- **CONTEXT · Rust API Guidelines**: `# Errors` when caller-controllable input can fail, `# Panics` when the function can panic, full `# Safety` for unsafe APIs; higher completeness for public API, complex invariants, concurrency, and FFI.
- **SHOULD · Rust API Guidelines**: Examples show why the item is useful, not how to call it; important examples should compile as doctests, not every trivial function needs one. Prefer `?` over `unwrap` in doctests: a doctest is a documentation example, so teach error handling with `?`; allow `unwrap()` only when the example is about another topic and cannot fail by construction (ordinary tests may use `unwrap`/`expect` by test intent; see `testing-performance-and-dependencies.md`).
- **SHOULD · Google**: Comments explain why, not what the code already says; omit a comment that adds nothing.

## Exceptions

- **CONTEXT · Google**: Panicking in `main`, tests, or setup code is acceptable when failure is unrecoverable; follow the project's boundary convention.

## Verification

- `cargo fmt --check` — default; layout by rustfmt.
- `cargo clippy` — default after a batch of error-handling edits; `unwrap_used` / `expect_used` only if the project already enables them.
- `cargo test` including doctests — default for changed error paths and docs.
- `cargo doc --no-deps` — optional, for public API doc completeness.
- Manual review of error-type stability and `# Errors` / `# Panics` / `# Safety` — default for public API changes.

## Sources

- [Google Rust Style Guide](https://google.github.io/styleguide/rustguide.html)
- [Rust API Guidelines — Documentation](https://rust-lang.github.io/api-guidelines/documentation.html)
- [The Rust Style Guide](https://doc.rust-lang.org/style-guide/)
- [The Rust Programming Language](https://doc.rust-lang.org/book/)
- [Clippy](https://doc.rust-lang.org/clippy/)

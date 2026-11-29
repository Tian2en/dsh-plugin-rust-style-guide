---
name: rust-engineering-style
description: >
  Enforces high-signal, maintainable Rust engineering practices adapted from the Google Rust Style Guide.
  Triggers when writing, refactoring, reviewing, or debugging Rust (.rs) code, designing Rust public APIs,
  handling Result/Option errors, writing unsafe blocks, or building C/C++/Python FFI bindings.
---

# Rust Engineering & Style Guardrails

> **Token Economy Rule**: Never manually adjust indentation, line wrapping, or import sorting. Delegate all layout formatting to `rustfmt` and lint checks to `clippy`. Focus 100% of reasoning tokens on semantics, safety, and maintainability.

## 1. Imports & Module Boundaries (Prevent Ambiguity & Enable Safe Refactoring)
- **No Glob Imports**: Never use `use foo::*;` in production code (allowed only in `mod tests` or explicit `prelude` modules).
- **Module-Qualified Functions**: Import parent modules for free functions (`use std::mem; mem::transmute(...)`), while importing types/traits directly (`use std::collections::HashMap;`).
- **Explicit Visibility**: Prefer `pub(crate)` or `pub(super)` over bare `pub` unless exporting an intentional public library API. Avoid `pub use` re-exports across deep internal hierarchies unless building a flat crate facade.
- **No Shadowing**: Do not shadow outer variables (`let x = ...; let x = ...;`) except for standard type-narrowing/unwrapping (`let Some(x) = x else { ... };`).

## 2. Type-Driven Design & API Signatures
- **Ban Boolean Flags in Signatures**: Never use bare `bool` parameters where call-site meaning is opaque (e.g., `process(true, false)`). Define a two-variant `enum` (`enum CacheMode { UseCache, BypassCache }`).
- **Newtypes for Domain Primitives**: Wrap distinct domain identifiers or units (`struct UserId(u64);`, `struct Millis(u64);`) instead of passing raw `u64`/`String` across API boundaries.
- **Accept Borrowed Slices/Traits**: In function parameters, accept `&str` instead of `&String`, `&[T]` instead of `&Vec<T>`, and `impl AsRef<Path>` for file paths.
- **Implement Standard Traits**: Public data types must derive or implement `Debug`, `Clone` (when cheap/logical), `PartialEq`, `Eq`, and `Default` where meaningful.

## 3. Error Handling & Panic Prevention
- **Zero Bare `.unwrap()` in Production**: Never call `.unwrap()` in non-test code. Propagate errors with `?`, match explicitly, or use `.expect("invariant: <why this cannot fail>")` when an invariant is mathematically/logically guaranteed.
- **Library vs. Application Errors**:
  - Library crates: Define structured enums implementing `std::error::Error` (e.g., via `thiserror`), never erase error variants into `anyhow::Error` or `Box<dyn Error>` in public signatures.
  - Binary/Application crates: Use `anyhow::Result` or contextual error wrappers at boundaries.
- **Checked Arithmetic**: Use `.checked_add()`, `.saturating_sub()`, or explicit bounds checks when indexing slices or handling untrusted numeric inputs.

## 4. Progressive Reference Routing (Load Only When Needed)
When your current task involves any of the following domains, read the corresponding reference file **before** generating code:
- **Writing `unsafe` blocks, raw pointers, `transmute`, or C/C++ FFI**: Read `references/unsafe-and-ffi.md`.
- **Designing `async`/`.await` concurrency, spawning threads, or splitting crates**: Read `references/crate-and-async.md`.
- **Scaffolding a new module or running verification checks**: Use `assets/module-template.rs` and `assets/clippy-check.sh`.

## 5. Mandatory Post-Edit Verification
After creating or modifying any `.rs` file, run:
```bash
cargo fmt --check && cargo clippy --all-targets -- -D warnings
```

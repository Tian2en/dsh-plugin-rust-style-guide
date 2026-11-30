# Unsafe Invariants and FFI Boundaries

## When to load

- Reviewing or writing `unsafe fn`, `unsafe impl`, raw-pointer arithmetic, `transmute`, or `extern` blocks.
- Designing or changing an FFI ABI, including ownership, unwinding, or callback contracts.

## When not to load

- A task confined to safe Rust with no raw pointers or foreign calls.
- Formatting, naming, or documentation-only edits that do not touch an unsafe or ABI surface.

## Justify and contain unsafe

- **SHOULD · Plugin Extension**: Before adding `unsafe`, record why a safe implementation is infeasible or its cost is unacceptable; keep that rationale next to the code.
- **MUST · Rust Reference**: `unsafe` does not exempt code from UB rules; safe callers must not be able to trigger UB through the unsafe code (soundness).
- **SHOULD · Google**: Keep `unsafe` blocks small and wrap raw operations in a safe abstraction that enforces the invariant at its boundary.
- **MUST · Google**: Give every `unsafe` block a `// SAFETY:` comment naming the preconditions and why they hold at that exact site.
- **SHOULD · Rust API Guidelines · Clippy**: Give every public `unsafe fn` and `unsafe trait` a `# Safety` section listing caller and implementer obligations (`missing_safety_doc`).

## Pointer preconditions

- **MUST · Rust Reference**: A non-null pointer is not necessarily valid: before dereferencing, check initialization, alignment, allocation range, lifetime, aliasing, read/write permission, and that the pointee's dynamic size does not exceed `isize::MAX` (relevant for slices/wide pointers); a `null` check alone is insufficient.
- **MUST · Rust Reference**: Do not form a reference or slice from a pointer that is dangling, misaligned, or points to uninitialized bytes; provenance must come from a live allocation.
- **MUST · Rust Reference**: `slice::from_raw_parts(ptr, len)` requires `ptr` non-null and aligned for `T`, `len` initialized elements contiguous in a single allocation, `len * size_of::<T>() <= isize::MAX`, and no active mutable alias during use; `from_raw_parts_mut` adds exclusive write access.
- **AVOID · Clippy**: Avoid `transmute` for integer/byte/pointer conversions; prefer `from_ne_bytes`/`to_ne_bytes`, `ptr.cast`, or checked `as` casts, and assert layout assumptions with `const _: () = assert!(size_of::<A>() == size_of::<B>());`.
- **MUST · Rust Reference**: NEVER transmute a pointer with provenance into an integer in a const context; that is UB.

## FFI boundary contracts

- **MUST · Rustonomicon**: Do not pass Rust-owned layout types (`String`, `Vec<T>`, `&str`, `Result<T, E>`, enums without `#[repr]`) directly across an FFI boundary; use C-compatible scalars, pointers, and `#[repr(C)]`/`#[repr(transparent)]` structs whose field layout both sides agree on.
- **CONTEXT · Rust Reference**: For libraries, treat ABI and struct layout as a public documented contract; for applications, keep the surface minimal but still verify the other side's layout assumptions.
- **MUST · Rustonomicon**: Define who allocates and frees each buffer and with which allocator; release foreign resources in `Drop`, and unregister callbacks before their target is destroyed.
- **SHOULD · Rustonomicon**: Document callback lifetime and thread affinity: an async callback on a foreign thread needs synchronization and must not fire after its Rust object is dropped.
- **SHOULD · Plugin Extension**: Specify error encoding, string encoding (NUL-terminated `CString` vs pointer+length), and version compatibility on both sides; prefer integer status codes or out-parameters over Rust error types.

## ABI and unwinding

- **MUST · Rust Reference**: Distinguish unwinding ABIs (`Rust`, `C-unwind`, any `-unwind`) from non-unwinding ABIs (`C`, `stdcall`, ...); only unwinding ABIs let exceptions cross a boundary.
- **MUST · Rust Reference**: Under `panic=unwind`, a Rust `panic` reaching a non-unwinding boundary aborts the process (destructor execution before the boundary is unspecified); it is not UB.
- **MUST · Rust Reference**: Only a genuine unwind past a frame that forbids unwinding is UB, e.g. a `C-unwind` function imported or transmuted as `C`, or a native exception entering a non-unwinding Rust frame.
- **MUST · Rust Reference**: With `panic=abort`, a panic terminates without unwinding; `catch_unwind` cannot catch it, regardless of ABI.
- **MUST · Rust Reference**: A foreign exception (e.g. C++ `throw`) entering a Rust frame that does not allow unwinding is UB; use `C-unwind` only when both sides agree to let exceptions cross.
- **SHOULD · Google / Rust Reference / Rustonomicon**: Do not use `catch_unwind` as a default FFI template or general try/catch (Google prohibits it in first-party code except as defense in depth, and only when never relied upon for any property); the status-code pattern comes from Rustonomicon and applies only when `panic=unwind` is in effect — this conflicts with Google's "never rely on it" stance, so use it only in projects explicitly adopting the Rustonomicon pattern. Catching a foreign exception with `catch_unwind` has unspecified behavior (abort or opaque `Err`, per Rust Reference) and cannot be relied on.

## Language-specific bindings

- **CONTEXT · Plugin Extension**: Do not stop at a generic C example. For C++, choose `C` vs `C-unwind` per function, hide `std::string`/containers behind a C-compatible shim, and agree on name mangling; for Python, follow the chosen binding (e.g. PyO3) for panic-to-error conversion and GIL/thread rules rather than hand-rolling `extern "C"`.

## Verification

- Rust code: `cargo fmt --check` and `cargo clippy` on affected targets (including `clippy::useless_transmute`, `clippy::transmute_ptr_to_ptr`); Miri for unsafe code when the toolchain supports it — optional, not a default for every task.
- FFI contracts: manual review of header vs Rust declarations plus a targeted cross-language integration test; not a build-by-default step.

## Sources

- [Google Rust Style Guide](https://google.github.io/styleguide/rustguide.html)
- [The Rust Reference – Behavior considered undefined](https://doc.rust-lang.org/reference/behavior-considered-undefined.html)
- [The Rust Reference – Functions and ABI / Unwinding](https://doc.rust-lang.org/reference/items/functions.html)
- [Rustonomicon – FFI and unwinding](https://doc.rust-lang.org/nomicon/ffi.html)
- [std::panic::catch_unwind](https://doc.rust-lang.org/std/panic/fn.catch_unwind.html)
- [Rust API Guidelines — Documentation](https://rust-lang.github.io/api-guidelines/documentation.html)
- [Clippy — missing_safety_doc](https://rust-lang.github.io/rust-clippy/master/index.html#missing_safety_doc)

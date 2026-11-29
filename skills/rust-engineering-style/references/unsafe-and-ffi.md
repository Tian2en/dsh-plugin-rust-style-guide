# Reference: `unsafe` Invariants & Cross-Language FFI Rules

Load this document whenever writing `unsafe` blocks, implementing `unsafe trait`, or exposing/consuming `extern "C"` FFI interfaces.

## 1. Mandatory `// SAFETY:` & `# Safety` Documentation
- **Every `unsafe` block** MUST be preceded by a `// SAFETY:` comment explaining why all preconditions required by the operation hold at that exact call site.
- **Every `unsafe fn` or `unsafe trait`** MUST include a `# Safety` doc section listing every invariant the caller/implementer must uphold.
- **Minimize `unsafe` Scope**: Keep `unsafe { ... }` blocks as small as possible—isolate safe preparation and post-processing outside the block.

## 2. Pointer, Cast & `transmute` Hygiene
- **Ban `std::mem::transmute` for Primitive/Pointer Casts**: Prefer explicit methods (`u32::from_ne_bytes`, `ptr.cast::<T>()`, `as` casts with bounds verification). Only use `transmute` when zero-cost layout reinterpretation has no safe/pointer-cast alternative, and assert sizes via `const _: () = assert!(size_of::<A>() == size_of::<B>());`.
- **Provenance & Alignment**: Never cast misaligned `*const u8` directly to `*const T` (`align_of::<T>() > 1`); use `ptr::read_unaligned`.

## 3. FFI Boundary Contracts (`extern "C"`)
- **Explicit Memory Layout**: All structs/enums crossing FFI boundaries MUST carry `#[repr(C)]` (or `#[repr(transparent)]` for single-field wrappers). Never pass Rust `String`, `Vec<T>`, `&str`, or `Result<T, E>` across `extern "C"`.
- **Zero Unwinding Across FFI**: Panicking across an `extern "C"` boundary is Undefined Behavior (UB). Wrap FFI entry points in `std::panic::catch_unwind` and translate failures into integer status codes or out-pointer errors.
- **Null & Lifetime Validation**: Immediately validate all incoming FFI pointers (`if ptr.is_null() { return ERR_NULL_PTR; }`) before constructing slices (`std::slice::from_raw_parts`).

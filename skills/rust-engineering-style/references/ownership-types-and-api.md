# Ownership, Types, and API Design

## When to load

- Designing signatures, public APIs, ownership/borrowing, or newtype and trait choices.
- Reviewing public API compatibility (SemVer, MSRV, `#[non_exhaustive]`).

## When not to load

- Naming, imports, formatting-only edits; use L2 and `rustfmt`.
- Error/panic/docs, unsafe/FFI, or async work; use the matching reference.

## Borrow, move, clone

- **SHOULD · Google**: Prefer borrowing immutable input; move only when ownership or a longer lifetime is needed.
- **AVOID · Google**: Do not clone as the first borrow-checker fix; simplify borrows first, but a pragmatic clone is fine when they grow complex.
- **CONTEXT · Google**: Distinguish cheap shallow clones, deep copies, `Rc`/`Arc` refcount bumps, and resource handles; weigh performance needs.

```rust
// bad: deep copy to read one field
fn name_len(u: &User) -> usize { u.clone().name.len() }
// good
fn name_len(u: &User) -> usize { u.name.len() }
```

## Flexible parameter types

- **SHOULD · Google**: For immutable input, prefer a reference to the data over a container, smart pointer, or wrapper (`ptr_arg`, `borrowed_box`).

| Use | Instead of |
| --- | --- |
| `&T` | `&Box<T>` |
| `&[T]` | `&Vec<T>` |
| `&str` | `&String` |
| `Option<&T>` | `&Option<T>` |

- **CONTEXT · Google**: Keep this in library APIs; applications may take owned types. Keep `&str`/`&[T]` except non-linear text (Rope/Cord).

## Shared ownership and lifetimes

- **CONTEXT · Google**: Prefer unique ownership, borrowing, and message passing before `Rc`/`Arc`.
- **SHOULD · Google**: Allow `Rc`/`Arc` for real multi-owner domains, complex graphs, or cross-thread sharing (`Arc`); cloning them only bumps a refcount.
- **SHOULD · Google**: Use lifetimes for real relationships only; name type lifetimes descriptively, use `'_` or short names for simple input/output links.

## Newtypes

- **SHOULD · Google**: Prefer a newtype over an alias for distinct semantics, own API, changeable representation, or mix-up risk (`UserId`, `Millis`, `Day`/`Month`/`Year`).
- **AVOID · Plugin Extension**: Do not wrap every `u64`, `String`, or short-lived local; require a unit, ID, permission boundary, invariant, or mix-up risk.

```rust
struct UserId(u64);
struct Millis(u64);
fn schedule(u: UserId, d: Millis) -> (UserId, Millis) { (u, d) }
```

## Function signatures

- **SHOULD · Google**: Prefer a semantic enum or options struct over opaque positional booleans (`process(true, false)`); binding for libraries, applications may keep obvious booleans.
- **AVOID · Plugin Extension**: Do not ban `bool` itself; target unreadable call sites, not the type.

## Library versus application APIs

- **CONTEXT · Google**: Library rules are binding; application rules are strong recommendations — favor simplicity.
- **CONTEXT · Google · Rust API Guidelines**: Library inputs use flexible refs and may take `impl IntoIterator`; applications use `&[T]` or owned `String`/`Vec<T>` when simpler.
- **CONTEXT · Google**: Library returns may use `impl Iterator` to avoid allocation; return `Vec<T>` when callers need ownership/indexing or code builds one. `impl Into<T>` is a library convenience only.

## Naming and compatibility

- **SHOULD · Google**: Use `new`/`try_new` and `from_foo` for constructors. **SHOULD · Rust API Guidelines**: Use `as_`/`to_`/`into_` by convention — `as_` for cheap borrowed-to-borrowed views, `to_` for borrowed-to-owned conversions (often allocating, still `&self`), `into_` for owned-to-owned conversions.
- **SHOULD · Google**: Pair `len()` with `is_empty()`.
- **CONTEXT · Google**: Mark public enums and public-field structs `#[non_exhaustive]` only when they may grow across boundaries; stable ontologies and two-state enums need not be.
- **CONTEXT · Plugin Extension**: Treat public signatures, visibility, trait impls, and fields as SemVer surface; check MSRV before new syntax or APIs.

## Types and traits

- **CONTEXT · Google**: Derive traits by semantics, not a checklist: `Debug`, `Clone` (cheap/logical), `Copy` (bitwise-cheap only), `Default` (meaningful default). Do not add `Eq`/`Ord`/`Hash` to float types: `f32`/`f64` implement `PartialEq`/`PartialOrd`, but NaN breaks reflexivity and total order.
- **SHOULD · Google**: Use std traits (`FromStr`, `From`/`Into`, `Iterator`) over custom equivalents; define a trait only for generic bounds, `impl Trait`/`dyn Trait`, or a genuine extension, otherwise use an inherent impl.
- **CONTEXT · Google**: Choose generics for static dispatch/inlining and `dyn Trait` for heterogeneous values or object-safety/code-size needs; neither is always better.
- **SHOULD · Google · Rust API Guidelines**: Implement `From`/`TryFrom` for infallible/fallible conversions; `Into`/`TryInto` come from blanket impls and should not be implemented directly; pair a key `From` impl with `from_foo`/`new`.
- **AVOID · Google**: Use extension traits sparingly; suffix `Ext` (`ForeignTypeExt`) and prefer the type's owner to define it.

## Verification

- `cargo fmt --check` and `cargo clippy` on affected targets (default; lints: `ptr_arg`, `borrowed_box`, `wrong_self_convention`, `len_without_is_empty`).
- Manual review for API/SemVer/MSRV; `cargo doc` optional for public API changes. No build for docs-only edits.

## Sources

- [Google Rust Style Guide](https://google.github.io/styleguide/rustguide.html)
- [Rust API Guidelines – Naming](https://rust-lang.github.io/api-guidelines/naming.html)
- [Clippy lints](https://rust-lang.github.io/rust-clippy/master/index.html)

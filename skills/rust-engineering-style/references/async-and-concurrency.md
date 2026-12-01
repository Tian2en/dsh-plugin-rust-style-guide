# Async and Concurrency

## When to load

- Writing or reviewing `async fn` / `.await`, threads, locks, atomics, or channels.
- Choosing a synchronization primitive or offloading blocking work.
- Reviewing a background task's lifecycle, cancellation, or shutdown.

## When not to load

- Synchronous, single-threaded work with no shared state or blocking I/O.
- Renames, comments, or one-line fixes that do not change concurrency behavior.
- Formatting, naming, or import-order edits (L2 covers these).

## Start synchronous; add concurrency with a reason

- **CONTEXT · Plugin Extension**: Prefer synchronous code without an I/O-multiplexing or CPU-parallelism need; concurrency adds cancellation and error paths. This is not a ban on `async`.
- **CONTEXT · Plugin Extension**: Match the existing runtime (Tokio, async-std, smol, ...); do not switch runtimes or add one as a side effect.

## Keep blocking work off the executor

- **SHOULD · Plugin Extension**: Do not run long blocking work (`std::thread::sleep`, synchronous I/O, CPU-heavy loops) in an async task; it stalls the executor.
- **SHOULD · Plugin Extension**: Offload to the runtime's blocking pool (e.g. Tokio `spawn_blocking`) or a dedicated thread pool, or use async I/O. `block_in_place` is runtime-specific, not universal.

## Guard lifetime across `.await`

- **SHOULD · Plugin Extension**: Do not hold a synchronous `MutexGuard` / `RwLockReadGuard` / `RwLockWriteGuard` across `.await`. `std::sync` guards are `!Send`, so the future stops being sendable (spawning it fails to compile), and a guard that spans awaited work also blocks the executor thread. Narrow the scope, copy out the data, or use message passing.
- **CONTEXT · Plugin Extension**: A runtime async mutex may be held across `.await` when required, but costs more than a short critical section.
- **SHOULD · Plugin Extension**: Check the `Send` bound of futures given to the executor; use an inner block rather than `drop(guard)` before `.await`.

```rust
// bad: guard spans awaited work
let mut guard = state.lock().unwrap();
let result = fetch().await;
// good: end the critical section first
let snapshot = { state.lock().unwrap().clone() };
let result = fetch(snapshot).await;
```

## Pick the primitive by workload

- **CONTEXT · Plugin Extension**: Choose by critical-section length, contention, ownership, and runtime: atomics for one word, one mutex for a multi-field invariant, `RwLock` only for read-heavy longish reads (not always faster), a bounded channel to pass data between tasks. An owner task plus channel often beats shared state.
- **CONTEXT · Plugin Extension**: Library crates should not own runtime or spawn threads by default; leave runtime ownership to the application. Note: Google's similar rule ("Don't start new threads through the Rust standard library") is tagged `[chrome]` and is off by default.

## Bound background work and define shutdown

- **SHOULD · Plugin Extension**: Give each spawned task a lifecycle: handle owner, error reporting, cancellation, and shutdown join/abort. Accept a detached task only when its lifetime and error handling are explicit.
- **AVOID · Plugin Extension**: Unbounded spawning, channels, or queues turn bursts into resource exhaustion; use bounded queues and worker pools.
- **CONTEXT · Plugin Extension**: Prefer scoped threads or joined handles when work must finish; cancellation tokens suit long-lived services.

## Poison and recovery

- **CONTEXT · Plugin Extension**: A panic while holding a `std::sync::Mutex` / `RwLock` poisons it; `Mutex::lock`, `RwLock::read` and `RwLock::write` return a `LockResult` (`Result`). Decide from the application invariant: propagate when data may be inconsistent, or recover via `PoisonError::into_inner()` only after verifying consistency. Do not silently ignore poisoning. Note: Google's guide says "Never reach inside a poisoned mutex"; the recovery option above is a deliberate Plugin Extension, not Google guidance.

## Crate and module layout context

- **CONTEXT · Plugin Extension**: "Flat module hierarchy" (avoid `a/b/c/d/mod.rs`) is environment-specific, not a universal MUST. Split by domain boundary first, especially across workspace crates, then organize within a crate.
- **SHOULD · Plugin Extension**: New modules follow the project's existing layout. Naming and imports stay in L2.

## Exceptions

- **CONTEXT · Plugin Extension**: `[chrome]` / `[Fuchsia]` thread and async policies apply only to those codebases and are disabled by default.

## Verification

- `cargo fmt --check`; `cargo check` and `cargo test` after a batch of concurrency changes (cover race and shutdown paths) — default.
- `cargo clippy` on affected targets — default.
- Runtime tools (Tokio task dump, `loom`) — optional.
- Manual review of guard lifetimes, `Send` bounds, shutdown, and primitive choice — default.

## Sources

- [Google Rust Style Guide — Concurrency (poison: "never reach inside")](https://google.github.io/styleguide/rustguide.html)
- [Tokio Tutorial — Shared state](https://tokio.rs/tokio/tutorial/shared-state)
- [Tokio — Bridging with sync code](https://tokio.rs/tokio/topics/bridging)
- [std::sync::Mutex — poisoning](https://doc.rust-lang.org/std/sync/struct.Mutex.html)
- [The Rust Programming Language — Fearless Concurrency](https://doc.rust-lang.org/book/ch16-00-concurrency.html)

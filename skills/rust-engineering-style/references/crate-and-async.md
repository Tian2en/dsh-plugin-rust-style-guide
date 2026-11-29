# Reference: Crate Architecture, Dependencies & Concurrency Constraints

Load this document when structuring multi-file crates, adding dependencies, or writing multithreaded / `async` Rust code.

## 1. Crate & Module Granularity
- **Flat Module Hierarchy**: Avoid deeply nested module trees (`a/b/c/d/mod.rs`). Prefer shallow, cohesive modules and split independent domains into separate workspace crates to maximize incremental compilation caching.
- **Dependency Discipline**: Do not introduce heavy procedural-macro or runtime crates for trivial tasks. Check existing `Cargo.toml` dependencies before adding new ones.

## 2. Concurrency & `async` Determinism
- **Explicit Concurrency Justification**: Prefer synchronous, structured data flow unless I/O multiplexing or CPU parallelism is demonstrably required.
- **Never Hold Locks Across `.await`**: Never hold a `std::sync::MutexGuard` or `RwLockGuard` across an `.await` point (causes deadlocks and `!Send` future errors). Scope lock guards tightly or use message passing (`mpsc` channels).
- **Avoid Unbounded Spawning**: Do not spawn detached background tasks (`tokio::spawn` / `std::thread::spawn`) without a clear cancellation/shutdown handle (`JoinHandle`, `CancellationToken`, or scoped threads `std::thread::scope`).
- **No Blocking in Async Executors**: Never call `std::thread::sleep`, synchronous file I/O, or CPU-heavy loops directly inside an `async fn`; offload via `spawn_blocking`.

# Rust 风格指南插件 V2 — 规则审计矩阵（维护者内部文档）

本文件是维护者审计与回溯用的映射文档，不参与 Skill 加载，不进入模型上下文。
只为高风险、强制（MUST）或容易漂移的规则维护完整元数据；普通建议不建记录，避免形式主义与重复元数据。
每条元数据 id 均可在 `skills/rust-engineering-style/` 下的真实文件中找到对应表述，路径与关键词见第 3 节证据索引。
语言约定：中文为说明，`summary` 中的英文摘要与 skill 正文措辞保持一致。

---

## 1. 规划 §7 高风险项：v1 → V2 映射表

覆盖规划文件 `§7 必须修正的现有规则` 的全部 10 项。旧规则的历史原文位置来自 `temp/v2/AUDIT.md` §3；**以当前工作区真实文件为准**（当前 SKILL.md 已是 V2 风格，FFI 语义已写对）。

| # | 旧规则（v1） | V2 规则 | 强度 | 来源 | 所在文件（真实路径） | 简短理由 |
|---|---|---|---|---|---|---|
| 1 | 全局禁止变量遮蔽（No Shadowing / Do not shadow outer variables） | 避免误导性遮蔽；允许类型转换、`Option`/`Result` 解构、输入规范化等 idiomatic 重绑定 | AVOID（带例外） | Plugin Extension（Google 原文无遮蔽禁令） | `skills/rust-engineering-style/SKILL.md:30` | v1 全局绝对化误伤惯用写法；Google 原文无遮蔽禁令，已降级为按语境判断 |
| 2 | 一律禁止 bool 参数（Never use bare bool parameters） | 仅对调用点含义不清的布尔位置参数建议 enum / options struct；语义明显的局部 `bool` 可保留 | CONTEXT | Google + Plugin Extension | `skills/rust-engineering-style/SKILL.md:41`；`skills/rust-engineering-style/references/ownership-types-and-api.md:58-59` | Google 原文是 "Prefer enum over bool in APIs" 且按 library/application 上下文执行；禁止的是 `process(true, false)` 而非 `bool` 类型本身 |
| 3 | 领域数据一律 Newtype（Newtypes for Domain Primitives） | 仅对领域 ID、单位、权限边界、不变量、防类型混用使用；局部简单值不强制 | SHOULD + AVOID | Google + Plugin Extension | `skills/rust-engineering-style/SKILL.md:51`；`skills/rust-engineering-style/references/ownership-types-and-api.md:47-48` | 防止"万物皆 Newtype"的过度抽象；Google 只在有语义差异/独立 API/可换表示/防混用时推荐 |
| 4 | 公共类型默认实现一组 Trait（must derive Debug, Clone, PartialEq, Eq, Default…） | 按类型语义分别判断 `Debug`/`Clone`/`Copy`/`PartialEq`/`Eq`/`Hash`/`Ord`/`Default`；不机械 derive，浮点不机械加 `Eq` | CONTEXT | Google | `skills/rust-engineering-style/SKILL.md:48`；`skills/rust-engineering-style/references/ownership-types-and-api.md:76` | 清单式"凑齐"忽略各 trait 语义前提：`Clone` 外部资源例外、`Copy` 需廉价稳定、`Eq` 要求自反、`Default` 需有意义 |
| 5 | 生产代码绝对零 unwrap（Never call `.unwrap()` in non-test code） | 避免无理由 bare `unwrap()`；优先 `?`/`match`/`if let`/`let-else`；刻意 panic 用 `expect("原因")`；测试按意图处理 | AVOID + SHOULD + CONTEXT | Google + Plugin Extension | `skills/rust-engineering-style/SKILL.md:57`；`skills/rust-engineering-style/references/errors-and-docs.md:47-50` | 区分生产与测试；不为"零 panic"吞错或制造复杂分支；`unwrap_used`/`expect_used` 仅在项目已启用时使用 |
| 6 | FFI panic 一概 UB | 按 Rust Reference 区分 Rust panic / foreign exception / unwind 与 non-unwind ABI / panic strategy：`panic=unwind` 穿越 non-unwinding 边界为 abort（非 UB）；仅真正 unwind 越过禁止 unwinding 的 frame 才是 UB | MUST | Rust Reference | `skills/rust-engineering-style/references/unsafe-and-ffi.md:39-43` | 纠正事实错误；当前文件已写对，保留并复核，不再重写成 UB（AUDIT.md §3 #6 / §4.5） |
| 7 | 所有 FFI 入口都必须 catch_unwind | 仅在需要把 Rust panic 转为状态码（Rustonomicon 模式）、且 `panic=unwind` 生效等前提成立时评估；不能捕获 `panic=abort`，捕获外部异常行为 unspecified（abort 或 opaque Err），不可依赖 | SHOULD | Google / Rust Reference / Rustonomicon | `skills/rust-engineering-style/references/unsafe-and-ffi.md:44` | `catch_unwind` 不是默认 FFI 模板或通用 try/catch；Google 明确 "Don't call `panic::catch_unwind`"，且与"不得依赖其属性"立场冲突 |
| 8 | 每次 `.rs` 编辑都跑完整 Clippy / Workspace 测试 | 批量修改后按分级检查（Skill 正文 L0–L3，专项参考扩展为 L0–L4），优先受影响 package / target；命令为候选而非默认 | SHOULD | Plugin Extension | `skills/rust-engineering-style/SKILL.md:64-71`；`skills/rust-engineering-style/references/testing-performance-and-dependencies.md:60-82` | 四处命令曾不一致、pedantic 被默认化、Token/工具成本失控；项目 CI / 配置优先 |
| 9 | 只查 cwd 下 Cargo.toml | 向父目录有限查找最近 `Cargo.toml`，兼容子目录会话，到根停止并安全降级 | —（实现层，非 skill 规则） | Plugin Extension / 规划 §9.2 | `dsh/index.js#findCargoManifest`（`findCargoManifest` 已实现向上有限查找，含 `.git` 仓库边界、深度上限 64 与防环；旧 `existsSync(cwd)` 逻辑已不存在） | 子目录会话（`workspace/crates/foo/src`）会误判为非 Rust 项目；`skills/` 下无对应规则正文，故只进映射表、不建元数据 id |
| 10 | System Prompt 与 Skill / 脚本指令各自维护 | 统一验证决策源，取消硬编码的冲突命令；System Prompt 只说"技能存在、按需加载、批量修改后分级验证" | —（实现层/流程，非 skill 规则） | Plugin Extension / 规划 §9.3 | `dsh/index.js#SKILL_HINT` 与 `#TOOLCHAIN_CLAUSE`（注入逻辑在 `apply` 内按需调用；默认 154 字符，仅关 `enforceToolingReminder` 时 91 字符；均不含任何具体 cargo 命令）；`skills/rust-engineering-style/SKILL.md:64-71`（分级验证为单一来源） | 多入口命令互相矛盾；属插件实现层整改项，`skills/` 下无独立规则条目，故不建元数据 id |

> 第 9、10 项是插件实现/流程整改项，满足 §7 覆盖要求，但不属于 Skill 规则正文，因此不在第 2 节元数据清单中建 id。

---

## 2. 元数据清单（仅高价值规则，20 条）

字段固定为 `id / strength / source / scope / summary / exceptions / verification`（示例见规划 §3.3）。
每条之前的 `# 证据` 注释给出真实文件路径与关键词；完整索引见第 3 节。强度标签只用 MUST / SHOULD / CONTEXT / AVOID。

```yaml
# 证据: skills/rust-engineering-style/SKILL.md:17 · 关键词: Source Priority / project manifest / CI override
- id: PRI-SOURCE-001
  strength: MUST
  source: Plugin Extension
  scope: [all, project-config]
  summary: "项目 manifest、toolchain、rustfmt.toml、clippy.toml、CI 与既有代码模式优先于插件默认规则 / Project manifest, toolchain, rustfmt.toml, clippy.toml, CI and code patterns override plugin defaults."
  exceptions: []
  verification: [manual-review]

# 证据: skills/rust-engineering-style/SKILL.md:23 · 关键词: Library vs Application / classify the crate first
- id: CON-CRATE-001
  strength: CONTEXT
  source: Google
  scope: [api, library, application]
  summary: "先判断 crate 形态：library 面向外部调用方、重兼容与文档；application 重直接可维护 / Classify the crate first: libraries favor flexibility, compatibility and docs; applications favor direct, maintainable code."
  exceptions: []
  verification: [manual-review]

# 证据: skills/rust-engineering-style/SKILL.md:30 · 关键词: shadowing that hides meaning / type narrowing / destructuring
- id: NAM-SHADOW-001
  strength: AVOID
  source: Plugin Extension (shadowing) / Google (glob imports)
  scope: [naming, imports, modules]
  summary: "避免生产 glob import（Google 规则）与掩盖含义的遮蔽（插件扩展）；Google 允许 `use super::*`（内联模块）、`use enum::*`、非叶模块的 `pub use submodule::*` 与 C++ 命名空间合并，第三方 prelude 由 reviewer 决定且不建议自定义 prelude；生成代码为插件豁免，类型收窄和 Option/Result 解构为例外 / Avoid production glob imports (Google) and shadowing that hides meaning (Plugin Extension); Google permits `use super::*` in inline modules, `use enum::*`, non-leaf `pub use submodule::*` and C++ namespace merging, third-party preludes are reviewer discretion while defining a prelude is discouraged; generated code is a Plugin Extension exemption, type narrowing and Option/Result destructuring are exceptions."
  exceptions: ["idiomatic shadowing: type narrowing, normalization, Option/Result destructuring", "Google: `use super::*` in inline modules, `use enum::*`, non-leaf `pub use submodule::*`, C++ namespace merging", "Plugin Extension: generated code"]
  verification: [manual-review]

# 证据: skills/rust-engineering-style/SKILL.md:41 + references/ownership-types-and-api.md:58-59 · 关键词: opaque positional booleans / process(true, false) / do not ban bool
- id: API-BOOL-001
  strength: CONTEXT（内层 SHOULD + AVOID）
  source: Google / Plugin Extension
  scope: [function-signatures, api]
  summary: "用语义 enum 或 options struct 取代含义不清的位置 bool；语义明显的局部 bool 可保留 / Replace opaque boolean positionals with an enum or options struct; an obvious local bool may stay — process(true, false) is the problem, not bool."
  exceptions: ["obvious local bool in application code"]
  verification: [manual-review]

# 证据: skills/rust-engineering-style/SKILL.md:51 + references/ownership-types-and-api.md:47-48 · 关键词: Newtypes / distinct semantics / do not wrap every u64
- id: API-NEWTYPE-001
  strength: SHOULD
  source: Google / Plugin Extension
  scope: [types, api]
  summary: "Newtype 用于领域 ID、单位、权限边界与不变量、防混用；不要包装每个 u64、String 或短生命周期局部变量 / Newtypes for domain IDs, units, invariants and mix-up risk, not every u64 or short-lived local."
  exceptions: ["short-lived locals", "plain values without distinct semantics"]
  verification: [manual-review]

# 证据: skills/rust-engineering-style/SKILL.md:48 + references/ownership-types-and-api.md:76 · 关键词: Derive traits by semantics, not a checklist / no mechanical Eq on floats
- id: API-DERIVE-001
  strength: CONTEXT
  source: Google
  scope: [types, traits, api]
  summary: "按语义决定 Debug/Clone/Copy/PartialEq/Eq/Hash/Ord/Default 的 derive，而非清单；浮点不机械加 Eq，Copy 需廉价稳定 bits / Derive traits by semantics, not a checklist; do not add Eq to float types; Copy needs cheap stable bits."
  exceptions: ["Clone on external-resource handles", "meaningful Default only"]
  verification: [manual-review]

# 证据: skills/rust-engineering-style/SKILL.md:55 + references/errors-and-docs.md:35 · 关键词: Option for absence / Result for recoverable / panic for bugs
- id: ERR-CHOICE-001
  strength: SHOULD
  source: Google
  scope: [errors, panic]
  summary: "Option 表示预期缺失，Result 表示调用方须处理的可恢复失败，panic! 表示缺陷或违背不变量而非普通输入错误 / Option for expected absence, Result for recoverable failure, panic! for bugs or violated invariants, not ordinary bad input."
  exceptions: ["unrecoverable failure in main, tests or setup code"]
  verification: [manual-review, targeted-test]

# 证据: skills/rust-engineering-style/references/errors-and-docs.md:17-19 · 关键词: Do not erase errors into String / stable structured error / anyhow
- id: ERR-TYPE-001
  strength: CONTEXT
  source: Google / Rust API Guidelines / Plugin Extension
  scope: [errors, library, application]
  summary: "不要把错误擦除成 String；library 保持公开错误类型稳定、结构化并实现 std::error::Error；application 边界可用 anyhow 但先查项目是否已采用 / Do not erase errors into String; keep library errors structured; application boundaries may use an aggregator if already adopted."
  exceptions: ["application boundary aggregator when project already uses one"]
  verification: [manual-review]

# 证据: skills/rust-engineering-style/SKILL.md:57 + references/errors-and-docs.md:47-50 · 关键词: bare unwrap / expect("reason") / production vs test
- id: ERR-UNWRAP-001
  strength: AVOID
  source: Google / Plugin Extension
  scope: [errors, panic, testing]
  summary: "避免无理由 bare unwrap；优先 ?、match、if let、let-else；刻意表达不变量时用 expect(\"reason\")；测试按意图使用 / Avoid bare unwrap without a reason; prefer ?, match, let-else; use expect(\"reason\") for deliberate invariants; tests may use unwrap/expect."
  exceptions: ["test code by test intent", "invariants stated with expect", "unwrap_used/expect_used only if project enables them"]
  verification: [manual-review, targeted-test]

# 证据: skills/rust-engineering-style/SKILL.md:62 + references/errors-and-docs.md:65-68 · 关键词: rustdoc / # Errors / # Panics / # Safety / examples
- id: DOC-RUSTDOC-001
  strength: SHOULD
  source: Rust API Guidelines / Google
  scope: [documentation, public-api]
  summary: "公开项需 rustdoc（/// 项、//! crate/module），说明行为、约束、返回、错误、panic、安全与边界；按需写 # Errors/# Panics/# Safety / Public items need rustdoc covering behavior, constraints, returns, errors, panics, safety and boundaries."
  exceptions: ["trivial functions need no example", "plain // for implementation comments"]
  verification: [manual-review, cargo-doc]

# 证据: skills/rust-engineering-style/references/unsafe-and-ffi.md:16-19 · 关键词: soundness / // SAFETY: / # Safety
- id: UNS-SAFETY-001
  strength: MUST + SHOULD
  source: Rust Reference / Google (// SAFETY:) / Rust API Guidelines · Clippy (# Safety)
  scope: [unsafe, soundness]
  summary: "unsafe 不豁免 UB 规则，安全调用方不得触发 UB；每个 unsafe block 写 // SAFETY: 注释（Google），公开 unsafe fn/trait 写 # Safety 文档（Rust API Guidelines / Clippy missing_safety_doc） / unsafe does not exempt UB rules; every unsafe block needs a // SAFETY: comment and public unsafe items a # Safety section."
  exceptions: []
  verification: [manual-review, miri-optional]

# 证据: skills/rust-engineering-style/references/unsafe-and-ffi.md:23-25 · 关键词: non-null is not valid / from_raw_parts / provenance
- id: UNS-PTR-001
  strength: MUST
  source: Rust Reference
  scope: [unsafe, raw-pointer]
  summary: "非空不等于有效：解引用前检查初始化、对齐、分配范围、生命周期、别名、读写权限，且被指向对象的动态大小不超过 isize::MAX（slice/宽指针约束，见 :25）；null 检查不足 / A non-null pointer is not necessarily valid; check initialization, alignment, range, lifetime, aliasing, permissions and that the pointee's dynamic size does not exceed isize::MAX (slice/wide-pointer constraint)."
  exceptions: []
  verification: [manual-review, targeted-test, miri-optional]

# 证据: skills/rust-engineering-style/references/unsafe-and-ffi.md:26-27 · 关键词: transmute / from_ne_bytes / const provenance UB
- id: UNS-TRANSMUTE-001
  strength: AVOID
  source: Clippy / Rust Reference
  scope: [unsafe, transmute]
  summary: "避免用 transmute 做整数/字节/指针转换，优先 from_ne_bytes/to_ne_bytes、ptr.cast 或受检 as；const 中把有 provenance 的指针转整数是 UB / Avoid transmute; prefer from_ne_bytes/to_ne_bytes or ptr.cast; never transmute a provenance pointer to an integer in const."
  exceptions: ["layout asserted with const assert!(size_of::<A>() == size_of::<B>())"]
  verification: [manual-review, clippy]

# 证据: skills/rust-engineering-style/references/unsafe-and-ffi.md:31-33 · 关键词: no Rust-owned layout across FFI / repr(C) / who frees
- id: FFI-LAYOUT-001
  strength: MUST
  source: Rustonomicon
  scope: [ffi, layout, ownership]
  summary: "不得把 String/Vec<T>/&str/Result 等 Rust 布局类型直接跨 FFI；用 C 兼容标量、指针与双方同意的 #[repr(C)]/[repr(transparent)]，并明确缓冲区分配与释放方 / Do not pass Rust-owned layout types across FFI; use C-compatible types and define ownership and the freeing side."
  exceptions: []
  verification: [manual-review, targeted-test]

# 证据: skills/rust-engineering-style/references/unsafe-and-ffi.md:39-43 · 关键词: unwinding vs non-unwinding ABI / panic=unwind abort / foreign exception UB
- id: FFI-ABI-001
  strength: MUST
  source: Rust Reference
  scope: [ffi, abi, unwinding, panic]
  summary: "区分 unwind 与 non-unwind ABI；panic=unwind 下 Rust panic 抵达 non-unwinding 边界是 abort 而非 UB；只有真正 unwind 越过禁止 unwinding 的 frame 或外部异常进入 non-unwinding Rust frame 才是 UB / Distinguish unwinding ABIs; a Rust panic at a non-unwinding boundary aborts, it is not UB."
  exceptions: []
  verification: [manual-review, targeted-test]

# 证据: skills/rust-engineering-style/references/unsafe-and-ffi.md:44 · 关键词: catch_unwind / Rustonomicon status-code pattern / not a default FFI template / foreign exception unspecified
- id: FFI-CATCH-001
  strength: SHOULD
  source: Google (prohibition) / Rust Reference (semantics) / Rustonomicon (status-code pattern)
  scope: [ffi, panic, catch-unwind]
  summary: "catch_unwind 不是默认 FFI 模板或通用 try/catch（Google 禁止在一方代码中使用，且规定不得依赖其任何属性）；仅当 panic=unwind 生效且确需把 Rust panic 转为状态码时评估（Rustonomicon 模式，与 Google『不得依赖』立场冲突）；捕获外部异常行为 unspecified（abort 或 opaque Err） / Do not use catch_unwind as a default FFI template or general try/catch; the status-code pattern is from Rustonomicon and conflicts with Google's 'never rely on it' stance; catching a foreign exception is unspecified."
  exceptions: ["panic=unwind with explicit status-code conversion need, in projects adopting the Rustonomicon pattern"]
  verification: [manual-review, targeted-test]

# 证据: skills/rust-engineering-style/references/async-and-concurrency.md:27-29 · 关键词: MutexGuard/RwLockGuard across .await / Send bound
- id: ASYNC-LOCK-001
  strength: SHOULD
  source: Plugin Extension
  scope: [async, concurrency, locking]
  summary: "不要让同步 MutexGuard/RwLockGuard 跨越 .await；非 Send guard 使 future 不可发送，Send guard 可能在线程切换后死锁；检查 future 的 Send bound / Do not hold a synchronous MutexGuard/RwLockGuard across .await; check the Send bound of futures."
  exceptions: ["runtime async mutex held across .await when required"]
  verification: [manual-review, targeted-test]

# 证据: skills/rust-engineering-style/references/async-and-concurrency.md:47-48 · 关键词: bounded background work / detached task / unbounded spawning
- id: ASYNC-TASK-001
  strength: SHOULD
  source: Plugin Extension
  scope: [async, background-task, resources]
  summary: "每个 spawned task 有生命周期、错误报告、取消与关闭；接受 detached task 仅当生命周期与错误处理明确；避免无界生成、channel 或队列耗尽资源 / Give each spawned task a lifecycle, error reporting, cancellation and shutdown; avoid unbounded spawning and queues."
  exceptions: ["detached task with explicit lifetime and error handling"]
  verification: [manual-review, targeted-test]

# 证据: skills/rust-engineering-style/SKILL.md:66 + references/testing-performance-and-dependencies.md:60-82 · 关键词: verify a batch (SKILL.md §9 = Levels 0-3) / Levels 0-4 (testing reference only) / candidates not defaults
- id: VER-LEVEL-001
  strength: SHOULD
  source: Plugin Extension
  scope: [verification, ci, tooling]
  summary: "按批次分级验证（Skill 正文 L0–L3，专项参考扩展至 L0–L4），命令为候选而非默认；项目 CI/已配置命令优先，不因每次文件编辑重跑全套；未运行不得声称通过 / Verify a batch by level; commands are candidates, project CI takes precedence, never claim an unrun check passed."
  exceptions: ["Level 4 Miri/audit/deny/Criterion only for specialized reviews or explicit request"]
  verification: [manual-review, report-exit-status]

# 证据: skills/rust-engineering-style/references/testing-performance-and-dependencies.md:51-53 · 关键词: check Cargo.toml first / no auto-upgrade / audit & deny are extra checks
- id: DEP-ADD-001
  strength: CONTEXT
  source: Plugin Extension
  scope: [dependencies, supply-chain, performance]
  summary: "加依赖前说明必要性、替代方案、维护度、许可证、MSRV、feature 与安全影响；不为简单功能引入重型框架；不自动升级依赖树或改 Cargo.lock；audit/deny 是额外供应链检查 / State necessity before adding a dependency; do not auto-upgrade the tree or edit Cargo.lock; audit/deny are extra checks."
  exceptions: ["explicit task to upgrade dependencies or edit Cargo.lock"]
  verification: [manual-review]
```

---

## 3. 元数据 id 证据索引（文件 + 关键词 + 英文规则摘要）

每条 id 对应的真实文件与关键词，英文摘要与 skill 正文措辞一致。路径均相对于插件仓库根目录。

| id | 文件路径 : 行 | 关键词 | 英文规则摘要（与 skill 正文一致） |
|---|---|---|---|
| PRI-SOURCE-001 | `skills/rust-engineering-style/SKILL.md:17` | Source Priority / override | Project manifest, toolchain, CI and code patterns override plugin defaults |
| CON-CRATE-001 | `skills/rust-engineering-style/SKILL.md:23` | Library vs Application | Classify the crate first; libraries favor compatibility, applications favor simplicity |
| NAM-SHADOW-001 | `skills/rust-engineering-style/SKILL.md:30` | shadowing that hides meaning / exceptions | Avoid shadowing that hides meaning; type narrowing and destructuring are exceptions |
| API-BOOL-001 | `skills/rust-engineering-style/SKILL.md:41`；`skills/rust-engineering-style/references/ownership-types-and-api.md:58-59` | opaque positional booleans / do not ban bool | Prefer enum/options over opaque booleans; do not ban bool itself |
| API-NEWTYPE-001 | `skills/rust-engineering-style/SKILL.md:51`；`skills/rust-engineering-style/references/ownership-types-and-api.md:47-48` | Newtypes / not every u64 | Newtypes for distinct semantics; do not wrap every u64 or short-lived local |
| API-DERIVE-001 | `skills/rust-engineering-style/SKILL.md:48`；`skills/rust-engineering-style/references/ownership-types-and-api.md:76` | Derive by semantics / no mechanical Eq on floats | Derive traits by semantics, not a checklist; no mechanical Eq on floats |
| ERR-CHOICE-001 | `skills/rust-engineering-style/SKILL.md:55`；`skills/rust-engineering-style/references/errors-and-docs.md:35` | Option / Result / panic! | Option for absence, Result for recoverable failure, panic! for bugs |
| ERR-TYPE-001 | `skills/rust-engineering-style/references/errors-and-docs.md:17-19` | do not erase into String / structured error | Do not erase errors into String; keep structured, distinguishable errors |
| ERR-UNWRAP-001 | `skills/rust-engineering-style/SKILL.md:57`；`skills/rust-engineering-style/references/errors-and-docs.md:47-50` | bare unwrap / expect("reason") / production vs test | Avoid bare unwrap; use expect("reason"); production and test rules differ |
| DOC-RUSTDOC-001 | `skills/rust-engineering-style/SKILL.md:62`；`skills/rust-engineering-style/references/errors-and-docs.md:65-68` | rustdoc / # Errors / # Panics / # Safety | Public items need rustdoc with behavior, errors, panics, safety and boundaries |
| UNS-SAFETY-001 | `skills/rust-engineering-style/references/unsafe-and-ffi.md:16-19` | soundness / // SAFETY: / # Safety | unsafe does not exempt UB rules; every block needs // SAFETY: |
| UNS-PTR-001 | `skills/rust-engineering-style/references/unsafe-and-ffi.md:23-25` | non-null not valid / from_raw_parts / provenance | A non-null pointer is not necessarily valid; a null check alone is insufficient |
| UNS-TRANSMUTE-001 | `skills/rust-engineering-style/references/unsafe-and-ffi.md:26-27` | transmute / const provenance UB | Avoid transmute; never transmute a provenance pointer to an integer in const |
| FFI-LAYOUT-001 | `skills/rust-engineering-style/references/unsafe-and-ffi.md:31-33` | no Rust-owned layout / repr(C) / who frees | Do not pass Rust-owned layout types across FFI; define ownership and freeing side |
| FFI-ABI-001 | `skills/rust-engineering-style/references/unsafe-and-ffi.md:39-43` | unwind vs non-unwind / panic=unwind abort | A Rust panic at a non-unwinding boundary aborts, it is not UB |
| FFI-CATCH-001 | `skills/rust-engineering-style/references/unsafe-and-ffi.md:44` | catch_unwind / Rustonomicon status-code pattern / not default template | Do not use catch_unwind as a default FFI template or general try/catch; status-code pattern is Rustonomicon |
| ASYNC-LOCK-001 | `skills/rust-engineering-style/references/async-and-concurrency.md:27-29` | Guard across .await / Send bound | Do not hold a sync MutexGuard/RwLockReadGuard/RwLockWriteGuard across .await |
| ASYNC-TASK-001 | `skills/rust-engineering-style/references/async-and-concurrency.md:47-48` | bounded background work / detached task | Bound background work; give each task a lifecycle and shutdown |
| VER-LEVEL-001 | `skills/rust-engineering-style/SKILL.md:66`；`skills/rust-engineering-style/references/testing-performance-and-dependencies.md:60-82` | verify a batch / L0-3 in SKILL, L0-4 in testing ref / candidates | Verify a batch by level; candidates, not defaults; project CI takes precedence |
| DEP-ADD-001 | `skills/rust-engineering-style/references/testing-performance-and-dependencies.md:51-53` | check Cargo.toml / no auto-upgrade / audit & deny | State necessity before adding a dependency; audit/deny are extra checks |

> 上表中的 `SKILL.md` = `skills/rust-engineering-style/SKILL.md`，`references/…` = `skills/rust-engineering-style/references/…`（完整相对路径已在第 2 节各条 `# 证据` 注释中给出）。

---

## 4. 环境专属规则（默认不启用）

带 `[chrome]`、`[Fuchsia]` 等标签或明显依赖特定代码库/运行时的规则，**默认不启用**，只作为特定项目配置示例，不推广到普通 Rust 项目（规划 §3.4 / §6.8 / §6.10）。

| 规则 | 来源 | 所在文件 : 行 | 状态 |
|---|---|---|---|
| `[chrome]` / `[Fuchsia]` 环境专属规则整体 | Google | `skills/rust-engineering-style/SKILL.md:19` | **默认不启用**；仅作特定项目配置示例 |
| `[chrome]` / `[Fuchsia]` 线程与 async 特定策略 | Google | `skills/rust-engineering-style/references/async-and-concurrency.md:62` | **默认不启用**；仅适用于对应代码库 |
| `[chrome]` / `[Fuchsia]` 测试框架要求 | Google | `skills/rust-engineering-style/references/testing-performance-and-dependencies.md:37` | **默认不启用**；先查项目既有测试栈 |
| "Flat module hierarchy" 扁平模块层级 | Plugin Extension（源自 Google `[chrome]` 条目，与 reference 标注一致） | `skills/rust-engineering-style/references/async-and-concurrency.md:57` | 环境专属，**非通用 MUST**；先按领域边界/crate 划分 |
| 特定 Mutex / 运行时 / 测试框架（如 Tokio 专属 `block_in_place`） | Plugin Extension | `skills/rust-engineering-style/references/async-and-concurrency.md:18,23` | 匹配既有运行时，不擅自切换或引入；非默认规则 |

规划原文依据：`DSH_Rust_Style_Guide_V2_Prompt_Plan_Revised.md` §3.4（环境标签）、§6.1（不得把 Google `[chrome]` crate 布局当通用要求）、§6.8、§6.10。

---

## 5. 已废弃的 v1 规则（回溯用）

下表记录 v1 的绝对化/错误表述及其废弃原因，便于回溯"为什么改"。这些规则已在 V2 正文降级、改写或纠正；当前真实文件以第 1、2 节为准。

| # | 废弃的 v1 表述 | 废弃原因 | 当前状态 / 回溯出处 |
|---|---|---|---|
| 1 | No Shadowing：全局禁止遮蔽 | 无官方依据，插件扩展且过度绝对化，误伤 idiomatic shadowing | 降级为 AVOID + 例外；AUDIT.md §3 #1 / §4.1；本表 §1 #1 |
| 2 | Never use bare bool parameters | Google 原文为 "Prefer enum over bool in APIs" 且按上下文施行，`NEVER` 无依据 | 降级为 CONTEXT，只针对含义不清的调用点；AUDIT.md §3 #2 / §4.2 |
| 3 | Newtypes for Domain Primitives：领域值一律包装 | 易被理解为所有领域值都要 Newtype；Google 只在有语义/独立 API/可换表示/防混用时用 | 改为 SHOULD + AVOID；AUDIT.md §3 #3；本表 §1 #3 |
| 4 | 公共类型必须 derive 一组 Trait | 清单式"凑齐"忽略逐 trait 语义前提（外部资源 `Clone`、`Copy` 稳定性、`Eq` 自反、`Default` 有意义） | 改为按语义判断的 CONTEXT；AUDIT.md §3 #4 / §4.3 |
| 5 | Never call `.unwrap()` in non-test code | 绝对化；生产/测试应分开，刻意 panic 用 `expect("原因")`，不为"零 panic"吞错 | 改为 AVOID + SHOULD + CONTEXT；AUDIT.md §3 #5 / §4.4 |
| 6 | FFI 边界的 Rust panic 一概是 UB | 事实错误：Rust Reference 下 `panic=unwind` + non-unwinding 边界是 abort 非 UB；仅真正 unwind 越过禁止 unwinding frame 才 UB | 当前 `skills/rust-engineering-style/references/unsafe-and-ffi.md:39-43` 已写对，保留复核；AUDIT.md §3 #6 / §4.5（规划前提过时） |
| 7 | 所有 FFI 入口必须 `catch_unwind` | 非通用模板；不能捕获 `panic=abort`，捕获外部异常行为 unspecified（abort 或 opaque Err），不可依赖；Google 明确 "Don't call `panic::catch_unwind`" | 改为按需评估的 SHOULD；AUDIT.md §3 #7 / §4.6 |
| 8 | 每次编辑跑全量 Clippy（含 pedantic）/ Workspace 测试 | 四处命令不一致、pedantic 默认化、Token/工具成本失控 | 改为分级验证（Skill 正文 L0–L3、专项参考 L0–L4）、候选命令；AUDIT.md §3 #8 / §5.1 |
| 9 | 仅查 cwd 下的 Cargo.toml | 子目录会话误判为非 Rust 项目 | 需实现向上有限查找；当前 `dsh/index.js#findCargoManifest` 已实现（向上有限查找 + `.git` 仓库边界，已整改）；AUDIT.md §3 #9 |
| 10 | System Prompt / Skill / 脚本指令各自维护 | 多入口命令互相矛盾，违反"单一验证决策源" | 需统一；当前 `dsh/index.js` 已改为按需注入提示（默认 154 字符 / 最低 91 字符）、不含硬编码 cargo 命令（已整改）；AUDIT.md §5.1 / 规划 §7 |
| 11 | "SKILL.md 约 918 tokens / L1 约 88 tokens"（按 4 字符/token 估算） | 实测字符数为 6982（旧状态），规划要求用目标 Tokenizer 实测，不能 chars/4 后宣称精确值 | 数字作废；AUDIT.md §4.7 / §5.4 |
| 12 | "`catch_unwind` 阻止 panic 跨 C 边界"（基准叙述） | 易被误读为通用默认方案 | 措辞待修正；AUDIT.md §4.6（`BENCHMARK.md:37`） |
| 13 | `chmod +x` 作为 Unix 通用要求 | 环境特定；需按 PowerShell / Git Bash / WSL / Unix 分别核对 | 作废通用要求；AUDIT.md §5.7（README 相关叙述） |

---

## 6. 边界与未核实（UNCERTAIN）

- `temp/v2/AUDIT.md` 反映的是较早工作区快照：其中称 `SKILL.md` 为 6982 字符的 v1 风格、存在 `references/crate-and-async.md`。当前真实仓库的 `SKILL.md` 已是 V2 风格（91 行）、`references/` 为 6 份目标文件，`crate-and-async.md` 不在其中。本矩阵的"所在文件"与行号以当前真实文件为准，AUDIT.md 仅作历史回溯。
- `dsh/index.js` 的 Cargo 检测与按需提示已落地（`findCargoManifest`、`SKILL_HINT`/`TOOLCHAIN_CLAUSE` 与 `apply` 内的按需注入均已落地；提示默认 154 字符、最低 91 字符，不含任何具体 cargo 命令）。早期版本以 `dsh/index.js` 的行号引用该实现，因文件增长行号已漂移，现统一改为符号引用。第 1 节 #9/#10 记录的历史待整改项现已整改，证据见上。
- 编写本矩阵时未运行 `git` 与 `scripts/validate.js`（当时受任务约束）；该限制已解除：现在 `node scripts/validate.js` 为 22 项全 PASS、exit 0（其中包含本文件的相对链接解析），`node --test tests/` 为 63 条 / 59 过 / 4 跳过。
- `[chrome]` / `[Fuchsia]` 的具体条目数量取决于 Google 原文的完整程度；第 4 节只列 skill 正文中显式标注或明显环境相关的项。
- 本文件不含任何新增依赖；`exceptions` 中提到的 `miri` / `cargo doc` / `clippy` 均为工具候选而非强制必跑项。

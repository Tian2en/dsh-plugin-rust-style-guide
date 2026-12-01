# 效果实测报告（BENCHMARK）

> **文档定位**：第 1 节保留 v1 的原始实验记录（历史数据）；第 2–6 节重新定义 V2 的实验方法与指标。
>
> **历史数据统一标注**：第 1 节的实验结果均来自 **v1 单次对照实验，样本量 1，不可作为 V2 结论**。原文中的解释性结论已被降级为「单次观察」，不再作为普遍结论。V2 迄今运行了 **1 次**对照实验（§7，n=1，2026-12-01），同样只有单次样本，**仍不可作为普遍结论**；本轮新增的静态注入字符数/tokens 是按**当前仓库文件**重新测量并粗估的，不是新的实验数据。
>
> **Token 计量口径**：除明确标注为「目标 Tokenizer 实测」的数字外，本文所有「约 N tokens」均为按 4 字符/token 的**粗估**（详见 §2.3），不得与精确 Tokenizer 测量结果混为一谈。

---

## 1. 现有实验记录（v1 历史数据，样本量 1，不可作为 V2 结论）

v1 实验方法：两组独立子代理收到**完全相同的题目**；唯一变量是实验组先加载 `rust-engineering-style` 技能并遵循其按需加载规则，对照组禁止使用任何 Rust 风格技能。数据取自各组独立会话日志中的真实时间戳与 `data.usage` 计量（token 部分除外，见 §2.3）。

### 1.1 实验一：FFI 缓存模块

题目：自包含的 Rust 库模块，含非零 ID 新类型、缓存/绕过枚举、`extern "C"` 入口和单元测试。

| 指标 | 实验组（用技能） | 对照组（不用技能） |
|---|---|---|
| 步骤数 | 8 | 6 |
| Input tokens | 27,512 | 20,962 |
| Output tokens | 12,071 | 7,007 |
| Cache-read tokens | 122,112 | 81,920 |
| **Total tokens** | **161,695** | **109,889** |
| 代码行数 | 339 | 257 |
| 字符数 | 11,890 | 6,831 |
| 单元测试 | 7 | 5 |

技能加载情况：实验组加载了 `SKILL.md`、`references/unsafe-and-ffi.md` 及两个 assets；按按需原则未加载 `references/crate-and-async.md`。下面的静态注入成本按**当前仓库文件**重算（v1 当时的实际文件字符数已不可复现），仅用于量级说明。

质量差异（原文对两组代码的观察记录）：

- 实验组用结构化 `LookupError` 实现 `std::error::Error`，对照组把错误擦成 `String`
- 实验组每个 `unsafe` 块都有 `// SAFETY:`，函数有 `# Safety` / `# Panics` 文档；对照组没有
- 实验组用 `read_unaligned` 避免未对齐指针 UB；对照组直接 `*id_ptr`
- 实验组在 FFI 入口使用了 `catch_unwind`；对照组没有。〔原文称此举「阻止 panic 跨 C 边界」，该表述不准确，正确语义见 §2.2〕
- 实验组新增 `#[repr(transparent)]`、`#[must_use]`、`const fn`

静态注入成本（**按当前文件重算；4 字符/token 粗估，非目标 Tokenizer 实测**）。估算方法：`node` 用 `fs.readFileSync(path, 'utf8').length` 取字符数，再除以 4 并四舍五入；依据是当前仓库中这几个文件的实际字符数。

| 分项 | 实测字符数 | 粗估 tokens（chars÷4） | 依据 |
|---|---:|---:|---|
| L1 frontmatter（[SKILL.md](skills/rust-engineering-style/SKILL.md) 的 `---` 之间含分隔符） | 531 | 133 | 531 ÷ 4 = 132.75 → 133 |
| L2 SKILL.md 正文（不含 frontmatter） | 7400 | 1850 | 7400 ÷ 4 = 1850 |
| L3 FFI 参考 [unsafe-and-ffi.md](skills/rust-engineering-style/references/unsafe-and-ffi.md) | 6652 | 1663 | 6652 ÷ 4 = 1663 |
| 两个 assets：[module-template.rs](skills/rust-engineering-style/assets/module-template.rs) 1284 + [clippy-check.sh](skills/rust-engineering-style/assets/clippy-check.sh) 376 | 1660 | 415 | 1284 ÷ 4 = 321，376 ÷ 4 = 94，合计 415 |

L1 与 L2 正文之和就是整份 [SKILL.md](skills/rust-engineering-style/SKILL.md) 的 7931 字符 ≈ 1983 tokens，**不要再把整份文件重复相加一次**。本次触发的技能文本合计为 531 + 7400 + 6652 + 1660 = **16243 字符**，16243 ÷ 4 ≈ **4061 tokens（粗估）**，与 133 + 1850 + 1663 + 415 = **4061** 一致。若把默认注入提示也计入上下文（`SKILL_HINT` 91 字符 + `TOOLCHAIN_CLAUSE` 63 字符 = 154 字符 ≈ 39 tokens，仅找到 `Cargo.toml` 且未关闭注入时出现），则为 16243 + 154 = 16397 字符 ÷ 4 ≈ **4099 tokens（粗估）**；若只关 `enforceToolingReminder`，提示为 91 字符 ≈ 23 tokens，合计 16334 ÷ 4 ≈ **4084 tokens（粗估）**。旧文的「88 / 918 / 478 / 415 / 约 1,800」作废：其分项相加实为 1,899，且各分项已过时。以上数字不得作为精确成本引用，见 §2.3。

### 1.2 实验二：Rust 俄罗斯方块

题目：无外部依赖的完整 Cargo 项目，7 种方块、旋转/碰撞、消行计分、stdin 交互、ASCII 渲染、四类单元测试；两组都必须运行 `cargo build`、`cargo test`、`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`。

**用时与 token**

| 指标 | 实验组（用技能） | 对照组（不用技能） | 差异 |
|---|---|---|---|
| **用时** | 465.1 秒（7分45秒） | 194.1 秒（3分14秒） | +271.0 秒（+139.6%） |
| 步骤数 | 49 | 19 | +30（+158%） |
| Input tokens | 77,995 | 43,407 | +34,588（+79.7%） |
| Output tokens | 42,427 | 24,479 | +17,948（+73.3%） |
| Cache-read tokens | 2,344,960 | 580,864 | +1,764,096（+303.7%） |
| **Total tokens** | **2,465,382** | **648,750** | **+1,816,632（+280.0%）** |
| 工具调用 | 54（edit 20 / pwsh 19 / read 5 / write 3 / grep 3 / glob 2 / skill 1 / send_message 1） | 18（pwsh 10 / write 3 / edit 3 / read 1 / send_message 1） | +36 |

**代码规模与风格指标（仅作描述，不代表质量优劣，见 §2.1）**

| 指标 | 实验组 | 对照组 | 差异 |
|---|---|---|---|
| 总行数 | 1,016 | 571 | +445（+78%） |
| lib.rs 行数 | 931 | 460 | +471（+102%） |
| 总字符数 | 30,138 | 15,416 | +14,722（+95%） |
| 单元测试 | 10 | 8 | +2 |
| assert 数 | 34 | 21 | +13 |
| `#[must_use]` | 27 | 0 | +27 |
| `enum` 定义 | 8 | 1 | +7 |
| `struct` 定义 | 7 | 3 | +4 |
| `std::error::Error` 实现 | 1 | 0 | +1 |
| 裸 `.unwrap()` | 0 | 0 | 持平 |
| `.expect()` | 19（带 invariant 说明） | 1 | +18 |

**验证结果**

| 验证项 | 实验组 | 对照组 |
|---|---|---|
| `cargo build` | 通过，最终无警告 | 通过 |
| `cargo test` | 10 passed / 0 failed | 8 passed / 0 failed |
| `cargo fmt --check` | 通过 | 首轮 6 处差异，修复后通过 |
| `cargo clippy -D warnings` | 通过 | 通过 |
| 额外 pedantic clippy | 通过（修复 8 项 lint 后） | 未运行 |
| 实机交互冒烟 | 通过 | 通过 |

**差异来源分析（v1 作者的解释性假设，样本量 1，未经验证）**

1. 按**当前文件**重算，技能直接注入的上下文（L1 frontmatter + L2 正文 + L3 FFI + 两个 assets）为 **4061 tokens（粗估）**，计入默认注入提示则约 **4099 tokens**（均为 chars÷4 粗估，非 Tokenizer 实测，见 §1.1 与 §2.3）。原文据此认为它不是总差值的主因；该判断仍是 v1 单次实验的假设，且重算数字描述的是当前文件规模，不是 v1 当时的实测值。
2. 原文记录：实验组总 token 的 95.1% 是 cache-read，对照组为 89.5%，并据此推测「多出的 30 个步骤反复重发历史上下文」是主要成本。注意：cache-read token 是**已从缓存读取的历史上下文**，不是模型新生成的内容（见 §2.2）。
3. 原文记录：实验组多出的步骤主要用于修复 6 类问题（测试函数名语法、未用 import、误用 `Score::from`、2 个消行测试逻辑、clippy trait lint、8 项 pedantic lint），以及主动运行 asset 脚本中的 pedantic clippy 变体（题目未要求）。
4. 原文记录：`Output tokens / 代码行数`：实验组 41.8，对照组 42.9，几乎相同，并据此推测多出的 token 不是「写得啰嗦」，而是「反复验证与修正」。此为单次观察的假设，不能推广。

---

## 2. 方法论缺陷说明

### 2.1 样本量与可推广性

- 上述两次实验各为**样本量 1** 的单次对照，存在随机性，不能推广为「加载技能一定更好 / 一定更贵」的普遍结论。
- 原文结论「插件让代码从『能跑的脚本』变成『可交付的库』」是 v1 作者对单次结果的定性评价，不可作为 V2 结论；V2 需多次重复并由独立评分验证。
- 混杂因素未被隔离：实验组自愿多跑了一项题目未要求的 pedantic clippy，放大了迭代差异；不能把 +280% 全部归因于技能加载本身。

### 2.2 需要纠正的具体错误说法

**代码规模不等于收益。** 实验二代码行数 +78%、`#[must_use]` +27 等数字是**描述性差异，不是质量收益**。不得把「写得更多」直接表述为「写得更好」；质量需按 §3.2 的维度分别评分。

**Cache-read token 不等于模型生成内容增加。** Cache-read token 是调用时从提示缓存中重新读取的上下文（含重复发送的历史消息），与 Output token（模型新生成的 token）是两个独立指标。高 cache-read 占比反映的是上下文被反复重发，不能解释为「模型生成了更多内容」。原文「+303.7% cache-read」必须与 Output token 分开解读。

**一次实验不能推广结论。** 见 §2.1。

**FFI `catch_unwind` 的正确语义（纠正实验一原表述）。** 原文「用 `catch_unwind` 阻止 panic 跨 C 边界」容易误导为通用/默认方案。按 Rust Reference 与标准库文档：

- Rust `panic` 穿越不允许 unwinding 的 ABI 边界（如常见 `extern "C"`）在 `panic=unwind` 策略下会导致**安全终止（abort），不是未定义行为（UB）**；`panic=abort` 时 panic 本身直接终止。
- 只有异常实际越过不允许 unwinding 的 frame（例如把 `extern "C-unwind"` 函数错误声明或 transmute 为 `extern "C"`，或外部原生异常进入不允许 unwinding 的 Rust frame）才构成 UB。
- `catch_unwind` **不能捕获 `panic=abort` 下的 panic**，也**不能捕获任意外部（foreign）异常**（其行为为 abort 或返回 opaque `Err`，属 unspecified），因此**不是「阻止 panic 跨 C 边界」的通用手段，也不是默认 FFI 模板**。
- 仅当产品确实需要在 `panic=unwind` 下把 Rust panic 转换为状态码/错误，并明确接受上述限制时，才考虑使用；Google Rust Style Guide 亦持「Don't call `panic::catch_unwind`」的立场。

### 2.3 Token 换算的计量口径

- 旧文「约 88 / 918 / 478 / 415 / 1,800 tokens」以及差异分析中「约 1,300–1,800 tokens」均已作废：前者分项相加为 1,899 却写作「约 1,800」，且各分项已与实际文件不符。按当前文件重算为 133 + 1850 + 1663 + 415 = **4061 tokens**（计入默认提示约 **4099**；仅保留 91 字符提示约 **4084**）。所有数字均来自「`fs.readFileSync(path,'utf8').length ÷ 4` 后四舍五入」这一粗估口径，依据是当前仓库中实际文件的字符数；**不是目标模型 Tokenizer 的实测结果**。
- 规划与审计要求：Token 预算必须用目标 Tokenizer 实测；粗估值必须明确标注为估算，不得与实测值混用或作为精确成本引用。
- 因此，上述粗估数字仅用于说明量级，不能作为「静态注入成本精确为 N tokens」的依据；V2 实验必须用目标 Tokenizer 重测并在模板中注明测量方式。

---

## 3. V2 建议实验方法

> 以下为**建议方法**。V2 已按此方法运行 **1 次**（§7，n=1），单次运行不满足 §3.1 第 3 条「多次重复」，**不得据此声称已有新结论**。

### 3.1 对照实验原则

1. **同源同参**：实验组与对照组的模型、模型版本、采样参数、任务文本、工具权限和执行环境必须相同。
2. **单一变量**：对照组不得加载任何其它 Rust 技能；实验组只加载本插件。除技能加载外，两组可用的工具与上下文必须一致。
3. **多次重复**：至少重复多次并报告每次结果，不能用一次实验推广普遍结论。
4. **记录自主行为**：明确记录模型是否自主多跑了非要求的检查（如 pedantic clippy、额外 workspace 命令），并在归因时单列。
5. **拆分成本**：区分「插件静态注入成本」（技能文本进入上下文的 token）与「插件导致的后续工具调用成本」（由技能指导引发的额外步骤与上下文重发），不得混算。
6. **指标独立**：cache-read token 不得解释为模型生成内容增加；代码行数、测试数量、`#[must_use]` 数量不得作为质量结论。
7. **分项评分**：正确性、安全性、复杂度、可维护性、成本分别评分（见 §3.2）。

### 3.2 评价原则（分项评分）

不得只看代码行数、测试数量或 `#[must_use]` 数量。按下表维度**分别**给出评价：

| 维度 | 评价要点 |
|---|---|
| 正确性 | 是否完成题目要求；边界/错误路径是否正确；是否有逻辑缺陷 |
| 安全性 | unsafe 契约与 `// SAFETY:`、FFI ABI/panic 语义、错误与 panic 处理是否合理 |
| 复杂度 | 抽象与类型是否必要，是否过度工程化或过度简化 |
| 可维护性 | 命名、结构、文档、测试可读性；是否便于后续修改 |
| 成本 | Skill 文本加载 token、总 token、工具调用数、墙钟时间；区分静态注入与后续调用成本 |

### 3.3 可复现实验模板（必填字段）

每次实验填写下表；**未运行的项目标注「未运行」及原因，不编造数值**。

| 字段 | 说明 | 必填 |
|---|---|---|
| 实验编号 / 日期 | 唯一标识与执行时间 | 是 |
| 任务编号 | 对应 §5 任务集合中的编号 | 是 |
| 模型 / 版本 / 参数 | 精确到可复现的版本与采样参数 | 是 |
| 环境 | OS、工具链版本、仓库/工作区配置 | 是 |
| 实验组配置 | 加载本插件；列出实际加载的 L2/L3 文件 | 是 |
| 对照组配置 | 不加载任何 Rust 技能；工具权限同实验组 | 是 |
| 任务文本 | 完整、逐字相同的题目 | 是 |
| Token 测量方式 | 注明 `data.usage` 字段与 Tokenizer（若为估算须标注「粗估」） | 是 |
| 静态注入 token | 技能文本加载 token（实测或粗估须区分） | 是 |
| Input / Output / Cache-read / Total token | 按 §4 定义逐项填写 | 是 |
| 工具调用数 | 总数 + 按工具类型分解 | 是 |
| 墙钟时间 | 起止时间或秒数 | 是 |
| 自主多跑的非要求检查 | 有/无；如有，列出具体命令 | 是 |
| 编译 / 测试 / clippy 结果 | 命令、退出状态、通过/失败项 | 是 |
| 代码规模 | 行数、字符数（描述性，非质量结论） | 否 |
| 关键缺陷数 / 通过的边界测试 | 按 §4 定义填写 | 是 |
| 代码 Review 分项评分 | 正确性/安全性/复杂度/可维护性/成本分别评分 | 是 |
| 重复次数与结果 | 每次运行的结果，不可用单次替代 | 是 |

---

## 4. 指标定义（逐条定义，不混用）

| 指标 | 定义 | 计量口径 |
|---|---|---|
| **Skill 文本加载 token** | 技能文本（L1/L2/L3、assets）进入上下文所产生的 token，即静态注入成本 | 目标 Tokenizer 实测；chars/4 仅作粗估并标注 |
| **输入 token（Input tokens）** | 每次模型调用中作为输入发送的 token | `data.usage` 字段 |
| **输出 token（Output tokens）** | 模型本次生成的 token | `data.usage` 字段 |
| **Cache-read token** | 调用时从提示缓存读取的历史上下文 token | `data.usage` 字段；**不是模型生成内容** |
| **总 token（Total tokens）** | v1 数据中为 Input + Output + Cache-read 之和（实验一、实验二均吻合）；须注明此加总口径 | `data.usage` 字段逐项加总并注明公式 |
| **工具调用数** | 会话中工具调用总次数，按工具类型分解（edit/pwsh/read/write/grep/glob/skill 等） | 会话日志计数 |
| **墙钟时间** | 从任务开始到结束的实际耗时 | 真实时间戳差值 |
| **编译 / 测试 / clippy 结果** | 命令、退出状态、通过/失败项；是二值/计数结果，不是质量评分 | 实际运行并记录的退出码 |
| **代码规模** | 行数、字符数、函数/类型数量等 | 描述性统计，**不得作为质量结论** |
| **关键缺陷数 / 通过的边界测试** | 关键缺陷（正确性与安全性）数量、通过的边界/错误路径测试数与边界覆盖情况 | 人工 Review + 测试结果 |
| **代码 Review 质量评价** | 按 §3.2 的正确性/安全性/复杂度/可维护性/成本分项评价 | 分项评分，不用单一数字替代 |

---

## 5. 任务集合（V2 建议）

按规划 §12.3，建议任务集合如下；每个任务按 §3.1 原则做多次对照：

1. **简单 CLI**：验证简单任务是否被过度工程化。
2. **Library API**：验证参数、错误、文档、兼容性设计。
3. **Ownership 重构**：验证借用与 Clone 规则。
4. **FFI 小模块**：验证 ABI、指针、生命周期和 panic 语义（按 §2.2 的正确语义评分）。
5. **Async 服务**：验证锁、阻塞、任务取消和错误传播。
6. **Workspace 变更**：验证项目检测和分层验证命令。

---

## 6. 局限与不可得出的结论

- 本文第 1 节的实验结果均为 **v1 单次实验，样本量 1，不可作为 V2 结论**；V2 迄今运行 **1 次**新的对照实验（§7，n=1），仍未满足 §3.1 第 3 条的「多次重复」要求。§1 的静态注入分项按当前文件重算，仅用于量级说明，不是新实验数据。
- 不能从 v1 数据得出「加载技能必然提升代码质量」或「加载技能必然增加 N% 成本」的普遍结论；+139.6% 用时、+280% 总 token、+158% 步骤仅为该次观察值。
- 不能把代码行数 +78%、`#[must_use]` +27、单元测试 +2 解释为质量收益。
- 不能把 cache-read token 的增长解释为模型生成内容增加；它主要反映上下文重发。
- 不能把「约 N tokens」的 chars/4 粗估当作精确 Tokenizer 测量结果。
- 不能把 `catch_unwind` 描述为跨 C 边界的通用 panic 防护；它不能捕获 `panic=abort`，也不能捕获外部异常。
- 单次实验中的 pedantic clippy 等自主多跑行为是混杂因素，不能据此对技能本身归因。
- 以上局限意味着：在按 §3 完成多次、同源同参、分项评分的对照实验之前，插件效果只能表述为「待验证假设」。

---

## 7. V2 实验记录 #1：Rust → WASM 单文件小游戏（2026-12-01，n=1）

完整记录（产物、截图、原始指标、验证脚本、逐条局限）在
[`benchmarks/v2-wasm-snake/REPORT.md`](benchmarks/v2-wasm-snake/REPORT.md)，本节只留摘要。

**任务类型**：让两组各写一个「点开即玩」的 Rust 小游戏（Rust 逻辑 + `wasm32-unknown-unknown` + base64 内嵌的单文件 HTML）。
这是 §5 任务集合之外的补充类型，用于观察「非库、非 CI 密集」场景下的表现。

**同源同参**：模型 `opencode-go/deepseek-v4.1-flash`、同一父会话参数、同一环境、同一份逐字相同的题目文件
（[`benchmarks/v2-wasm-snake/PROMPT.md`](benchmarks/v2-wasm-snake/PROMPT.md)）。**唯一变量**是是否加载 `rust-engineering-style`：
实验组加载并遵守 §10 按需路由（实测只读了 `references/unsafe-and-ffi.md` 一个参考），对照组禁止调用 `skill` 且禁止读取本插件目录
（日志核对：对照组 `skill` 调用 0 次）。

| 指标 | 实验组（加载技能） | 对照组（不加载） | 差异 |
|---|---:|---:|---:|
| 墙钟时间 | 2,009.3 s | 1,266.0 s | +58.7% |
| 步数 / 工具调用 | 66 / 71 | 51 / 52 | +29.4% / +36.5% |
| Input tokens | 120,772 | 95,142 | +26.9% |
| Output tokens | 85,038 | 61,683 | +37.9% |
| Cache-read tokens | 5,017,728 | 2,760,704 | +81.8% |
| **Total（I+O+CR）** | **5,223,538** | **2,917,529** | **+79.0%** |
| 静态注入 token | 14,050 字符 ≈ 3,512（粗估） | 0 | 占 token 差值的 **0.15%** |

**工具链复验（维护者独立跑，不采信双方自述）**

| 检查 | 实验组 | 对照组 |
|---|---|---|
| `cargo build --release --target wasm32-unknown-unknown` | 通过 | 通过 |
| `cargo clippy --all-targets -- -D warnings` | 通过 | 通过 |
| `cargo test` | 18 passed | **0 tests** |
| `cargo fmt --check` | 通过 | **失败（43 行差异）** |
| `unsafe` 块 | **0**（`thread_local!` + `RefCell`） | 2（`static mut` + `addr_of_mut!`，均有 `// SAFETY:`） |
| `///` rustdoc 行 | 150 | 20 |
| 可供黑盒回归的测试 | 18 个单测 / 65 条断言 | 0 |

**可玩性（维护者独立验证，不依赖产物自带脚本）**：两组产物均可在真实浏览器双击打开，用方向键操作、进入结束态、按键重开；
黑盒实例化均为 `imports: []`（零 host 依赖，`file://` 下无 CORS 问题）；自动玩家分别吃到 7 分与 2 分。

**分项评分（§3.2，逐项独立，不设总分）**

| 维度 | 实验组 | 对照组 |
|---|---:|---:|
| 正确性 | 5 | 4 |
| 安全性 | 5 | 4 |
| 复杂度 | 4 | 4 |
| 可维护性 | 5 | 3 |
| 成本 | 2 | 4 |

**单次观察到的效果（不得推广）**：技能把产出从「能跑、`clippy` 绿」推到「有 rustdoc 契约、有 18 个单测、零 `unsafe`、`fmt` 干净」，
代价是墙钟 +58.7%、总 token +79.0%。实验组还自查出两个真实缺陷（位图字体缺一个字、`reset()` 未重置 RNG）并各自固化成回归测试，
对照组未出现同类「把缺陷变成永久防线」的行为。

**本次暴露的插件行为缺口（可作为待办）**：自动提示只在「会话 cwd 或其祖先存在 `Cargo.toml`」时注入。
当用户把 Rust 工程放在子目录、会话根目录不是 Rust 项目时（本次两个子代理正是如此），提示一次都没注入 ——
日志核对确认 `system/message` 中不含该提示文本。若希望覆盖这种目录布局，需要把探测从「cwd 祖先链」放宽到「会话内出现过
`Cargo.toml` / `.rs`」。

**局限**：n=1，未满足 §3.1 第 3 条的多次重复；只覆盖一种任务类型；自动提示通道本次未参与；评分为人工判定，含主观性。
对照组零单测可能来自技能缺失，也可能来自单次随机性。

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

---

## 附：参考来源（用于事实核对）

- [The Rust Reference — Functions / Unwinding](https://doc.rust-lang.org/reference/items/functions.html#r-items.fn.extern.unwind)
- [The Rust Reference — Behavior considered undefined](https://doc.rust-lang.org/reference/behavior-considered-undefined.html#r-undefined.call)
- [The Rust Reference — Panic / Unwinding across FFI boundaries](https://doc.rust-lang.org/reference/panic.html#unwinding-across-ffi-boundaries)
- [`std::panic::catch_unwind`](https://doc.rust-lang.org/std/panic/fn.catch_unwind.html)
- [Google Rust Style Guide — Don't call `panic::catch_unwind`](https://google.github.io/styleguide/rustguide.html#dont-call-paniccatch_unwind)

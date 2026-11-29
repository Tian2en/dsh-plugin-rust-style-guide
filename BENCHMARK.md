# 效果实测报告

本报告记录两次同题对照实验，用于回答一个问题：**加载 `rust-engineering-style` 技能后，Agent 写出的 Rust 代码是否更完善，代价是多少 token 和用时。**

实验方法：两组独立子代理收到**完全相同的题目**；唯一变量是实验组先加载本技能并遵循其按需加载规则，对照组禁止使用任何 Rust 风格技能。数据取自各组独立会话日志中的真实时间戳与 `data.usage` 计量，而非估算。

---

## 实验一：FFI 缓存模块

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

技能加载情况：实验组加载了 `SKILL.md`、`references/unsafe-and-ffi.md` 及两个 assets；按按需原则未加载 `references/crate-and-async.md`。

质量差异：

- 实验组用结构化 `LookupError` 实现 `std::error::Error`，对照组把错误擦成 `String`
- 实验组每个 `unsafe` 块都有 `// SAFETY:`，函数有 `# Safety` / `# Panics` 文档；对照组没有
- 实验组用 `read_unaligned` 避免未对齐指针 UB；对照组直接 `*id_ptr`
- 实验组用 `catch_unwind` 阻止 panic 跨 C 边界；对照组没有
- 实验组新增 `#[repr(transparent)]`、`#[must_use]`、`const fn`

静态注入成本（按 4 字符/token 估算）：L1 frontmatter 88 tokens、L2 SKILL.md 918 tokens、L3 FFI 参考 478 tokens、assets 415 tokens。本次触发约 1,800 tokens。

---

## 实验二：Rust 俄罗斯方块

题目：无外部依赖的完整 Cargo 项目，7 种方块、旋转/碰撞、消行计分、stdin 交互、ASCII 渲染、四类单元测试；两组都必须运行 `cargo build`、`cargo test`、`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`。

### 用时与 token

| 指标 | 实验组（用技能） | 对照组（不用技能） | 差异 |
|---|---|---|---|
| **用时** | 465.1 秒（7分45秒） | 194.1 秒（3分14秒） | +271.0 秒（+139.6%） |
| 步骤数 | 49 | 19 | +30（+158%） |
| Input tokens | 77,995 | 43,407 | +34,588（+79.7%） |
| Output tokens | 42,427 | 24,479 | +17,948（+73.3%） |
| Cache-read tokens | 2,344,960 | 580,864 | +1,764,096（+303.7%） |
| **Total tokens** | **2,465,382** | **648,750** | **+1,816,632（+280.0%）** |
| 工具调用 | 54（edit 20 / pwsh 19 / read 5 / write 3 / grep 3 / glob 2 / skill 1 / send_message 1） | 18（pwsh 10 / write 3 / edit 3 / read 1 / send_message 1） | +36 |

### 代码规模与风格指标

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

### 验证结果

| 验证项 | 实验组 | 对照组 |
|---|---|---|
| `cargo build` | 通过，最终无警告 | 通过 |
| `cargo test` | 10 passed / 0 failed | 8 passed / 0 failed |
| `cargo fmt --check` | 通过 | 首轮 6 处差异，修复后通过 |
| `cargo clippy -D warnings` | 通过 | 通过 |
| 额外 pedantic clippy | 通过（修复 8 项 lint 后） | 未运行 |
| 实机交互冒烟 | 通过 | 通过 |

### 差异来源分析

1. 技能直接注入的上下文只有约 1,300–1,800 tokens，不是总差值的主因。
2. 实验组总 token 的 95.1% 是 cache-read，对照组为 89.5%——多出的 30 个步骤反复重发历史上下文才是主要成本。
3. 实验组多出的步骤主要用于：修复 6 类问题（测试函数名语法、未用 import、误用 `Score::from`、2 个消行测试逻辑、clippy trait lint、8 项 pedantic lint），以及主动运行 asset 脚本中的 pedantic clippy 变体（题目未要求）。
4. Output tokens / 代码行数：实验组 41.8，对照组 42.9，几乎相同——多出的 token 不是"写得啰嗦"，而是"反复验证与修正"。

---

## 结论

- 插件没有让代码从"不能玩"变成"能玩"，而是让代码从"能跑的脚本"变成"可交付的库"：类型安全、结构化错误、显式状态机、可复现随机源、防御性数值运算。
- 代价是本轮实验中用时 +139.6%、总 token +280%、步骤 +158%。
- 混杂因素：单次对照存在随机性；实验组自愿多跑了一项 pedantic clippy，放大了迭代差异。不能把 +280% 全部归因于技能加载本身。

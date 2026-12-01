# V2 实验记录 #1：Rust → WASM 单文件小游戏（2026-12-01）

> **定位**：这是 [BENCHMARK.md](../../BENCHMARK.md) §3「V2 建议实验方法」的**第一次实际运行**。
> 样本量 **n=1**，只覆盖「小游戏 + wasm C ABI」一类任务，**不构成任何普遍结论**。
> 方法学口径（同源同参、单一变量、拆分成本、分项评分、禁止把行数当质量、cache-read 不等于模型生成量）
> 全部沿用该文件 §3.1 / §3.2 / §4，本记录不另立标准。

---

## 1. 实验参数（对应 §3.3 必填字段）

| 字段 | 内容 |
|---|---|
| 实验编号 / 日期 | `v2-wasm-snake-01` / 2026-12-01（10:53–11:48 +08:00） |
| 任务编号 | 自定任务类型：**可玩产物 + wasm C ABI**（§5 任务集合之外的补充类型） |
| 模型 / 版本 / 参数 | `opencode-go/deepseek-v4.1-flash`，两组同一会话参数（同一父会话继承而来，无显式覆盖） |
| 环境 | Windows；cargo 1.100.1 / rustc 1.100.1 / `wasm32-unknown-unknown` / Node 26；无网络依赖、无 wasm-bindgen |
| 实验组配置 | 动手前调用 `skill` 加载 `rust-engineering-style`，遵守其 §10 按需路由；实际加载：`SKILL.md` + [references/unsafe-and-ffi.md](../../skills/rust-engineering-style/references/unsafe-and-ffi.md)（**仅 1 个**参考） |
| 对照组配置 | 禁止调用 `skill`、禁止读取本插件目录与任何 Rust 规范资料；工具权限与实验组完全相同 |
| 任务文本 | [PROMPT.md](PROMPT.md)，两组各自独立读取**同一份文件**，逐字相同 |
| Token 测量方式 | 各自子会话日志 `data.usage` 的 `inputTokens` / `outputTokens` / `cacheReadTokens` 逐步求和；`total = input + output + cacheRead`。静态注入为 chars÷4 粗估，**非目标 Tokenizer 实测** |
| 静态注入 token | `SKILL.md` 正文 7,398 字符 + 1 个参考 6,652 字符 = **14,050 字符 ≈ 3,512 tokens（粗估）** |
| Input / Output / Cache-read / Total | 实验组 120,772 / 85,038 / 5,017,728 / **5,223,538**；对照组 95,142 / 61,683 / 2,760,704 / **2,917,529** |
| 工具调用数 | 实验组 71（pwsh 27、edit 20、write 10、read 5、read_image 2、skill 1、grep 1、present 1、任务板 4）；对照组 52（pwsh 20、write 12、edit 9、read 1、read_image 6、任务板 4） |
| 墙钟时间 | 实验组 2,009.3 s；对照组 1,266.0 s |
| 自主多跑的非要求检查 | **有**。实验组额外跑了 `cargo fmt --check`、`clippy --all-targets`、`cargo test`、wasm target 的 clippy、页面 DOM-stub 冒烟与真实帧导出检查；对照组只跑了自己写的黑盒/页面脚本，**未跑 `fmt`**。这是混杂因素，归因时单列 |
| 编译 / 测试 / clippy | 见 §5（由维护者独立复跑，不采信两组自述） |
| 代码规模 | 实验组 `lib.rs` 1,060 行；对照组 740 行（描述性统计，**不是质量结论**） |
| 关键缺陷 / 边界测试 | 实验组自查出 2 个真实缺陷（位图字体缺 `V` 字形、`reset()` 未重置 RNG）并各补一条回归测试；对照组自查未见缺陷报告。黑盒验证见 §3 |
| 分项评分 | 见 §6 |
| 重复次数 | **1 次**。§3.1 要求「多次重复」，本记录**仅一次，不满足该要求** |

---

## 2. 产物

| | 实验组 | 对照组 |
|---|---|---|
| 单文件游戏（双击即玩） | [exp/rust-snake.html](exp/rust-snake.html) 35,932 B | [ctl/snake.html](ctl/snake.html) 42,120 B |
| 内嵌 wasm | 23,027 B | 27,352 B |
| 内联 JS（去空行） | 79 行 | 75 行 |
| 棋盘 | 24×24 | 20×15 |
| 源码 | 1,060 行 `lib.rs` + 18 个单测 | 740 行 `lib.rs`，0 个单测 |

两组的 JS 都只做实例化 / 按键转发 / `putImageData`，**游戏规则全在 Rust 里**，题目核心约束都守住了。

![实验组开局](shots/exp-start.png)
![对照组开局](shots/ctl-start.png)
![实验组结束态](shots/exp-play.png)
![对照组结束态](shots/ctl-play.png)

截图由维护者用 Chrome DevTools Protocol 真实派发方向键后抓取（[verify/cdp-play.js](verify/cdp-play.js)），不是产物自带的图。

---

## 3. 维护者的独立验证（不采信两组自述）

| 验证项 | 实验组 | 对照组 |
|---|---|---|
| 黑盒实例化（[verify/blackbox.js](verify/blackbox.js)） | `imports: []`，17 页内存，帧缓冲 626,688 B | `imports: []`，21 页内存，帧缓冲 307,200 B |
| 40 次 tick 期间出现过的不同帧数 | 13 | 多次（见 [raw/blackbox.json](raw/blackbox.json)） |
| 自动玩家（[verify/play.js](verify/play.js)）：吃分 | 7 个 | 2 个（每个 +10） |
| 自动玩家：会结束 | 第 106 tick 结束 | 第 26 tick 结束 |
| 自动玩家：能重开 | `phase=0, score=0, len=3` | `phase=0, score=0, len=3` |
| 加速曲线 | 150ms → 120ms | 130ms → 124ms |
| 真实浏览器 + 真实按键 | 通过（打到 GAME OVER） | 通过（打到 GAME OVER） |

原始输出：[raw/play.json](raw/play.json)、[raw/blackbox.json](raw/blackbox.json)、[raw/metrics.json](raw/metrics.json)。

> 对照组 `tick(dt_ms)` 是时间驱动的，第一次驱动时没喂 `dt` 导致「蛇不动」——这是验证脚本的坑，不是产物缺陷，已在脚本里注明。

---

## 4. 成本（§4 口径，逐项独立）

| 指标 | 实验组 | 对照组 | 差异 |
|---|---:|---:|---:|
| 墙钟时间 | 2,009.3 s | 1,266.0 s | **+58.7%** |
| 步数 | 66 | 51 | +29.4% |
| 工具调用 | 71 | 52 | +36.5% |
| Input tokens | 120,772 | 95,142 | +26.9% |
| Output tokens | 85,038 | 61,683 | +37.9% |
| Cache-read tokens | 5,017,728 | 2,760,704 | +81.8% |
| **Total** | **5,223,538** | **2,917,529** | **+79.0%** |

三点必须分开读：

- **静态注入只占差值的 0.15%**（3,512 / 2,306,009）。成本差不是「技能文本变大」造成的，而是技能指导引发的**后续行为**（多写测试、多跑验证）。
- **Cache-read +81.8% 不是模型生成量增加**。模型真正新生成的是 Output，只差 +37.9%。
- **`Output / 代码行`**：实验组 80.2，对照组 83.4，几乎相同 —— 多出来的 token 不是「写得啰嗦」。

---

## 5. 工具链复验（维护者在提交前亲自跑）

| 检查 | 实验组 | 对照组 |
|---|---|---|
| `cargo build --release --target wasm32-unknown-unknown` | 通过 | 通过 |
| `cargo clippy --all-targets -- -D warnings` | 通过 | 通过 |
| `cargo test` | **18 passed / 0 failed** | **0 tests** |
| `cargo fmt --check` | **通过** | **失败**（43 行差异） |
| `#[allow(clippy::…)]` 逃生舱 | 0 | 0 |
| `unsafe` 块 | **0**（`thread_local!` + `RefCell`） | 2（`static mut` + `addr_of_mut!`，均有 `// SAFETY:`） |
| `///` rustdoc 行 / crate `//!` 行 | 150 / 21 | 20 / 8 |
| `#![warn(missing_docs)]` | 有 | 无 |
| 断言数 | 65 | 0 |

---

## 6. 分项评分（§3.2 维度，逐项独立，1–5）

| 维度 | 实验组 | 对照组 | 依据 |
|---|---:|---:|---|
| 正确性 | 5 | 4 | 双方产物都真能玩、都正确结束与重开；实验组另有确定性 RNG、最高分记录，且界面缺陷被自查发现后固化成回归测试；对照组成品也正确，但仓库内没有可回归的证据 |
| 安全性 | 5 | 4 | 实验组零 `unsafe`，ABI 明确不跨边界传 Rust 自有布局类型；对照组 2 处 `static mut` + 裸指针，虽有 `// SAFETY:` 且单线程 wasm 下成立，但仍是需要人肉维护的契约 |
| 复杂度 | 4 | 4 | 两者都克制：实验组用枚举表达方向/阶段而非 `bool` 位置参数，对照组用纯函数 + 全局状态；均未见为抽象而抽象 |
| 可维护性 | 5 | 3 | 150 vs 20 行 rustdoc、crate 级 ABI 契约 vs「详见 README」、18 个测试 vs 0、`fmt` 干净 vs 43 行差异 |
| 成本 | 2 | 4 | +58.7% 时间、+79.0% token；两者都远超「一个贪吃蛇」的必要投入，但实验组多花的成本**换到了可指认的产出**（测试、文档、零 `unsafe`） |

**合计不设总分**：五个维度不可加权抵消（§3.2 明确要求分别评价）。

---

## 7. 归因（可指认到条款 → 代码）

| 条款 | 落到代码的事实 |
|---|---|
| §8 公共 API 需 rustdoc（行为/返回/边界） | 每个导出都有 `///`，crate 级 `//!` 写 ABI 总则，并开 `#![warn(missing_docs)]` |
| §9 按级别验证 | 主动跑到 Level 2–3（`fmt` + `clippy --all-targets` + `test` + wasm target）；对照组未跑 `fmt` |
| §10 按需路由（最多 1–2 个参考） | 实测只读 `unsafe-and-ffi.md` 一个，未通读 6 份 reference |
| §4 不要用 `.clone()` 兜借用检查 | `E0502` 冲突时改索引 + `.copied()`，未克隆整条蛇 |
| §7 用 `expect`、测试里才 `unwrap` | 生产路径零 `unwrap`；5 处 `unwrap` 全在测试内 |
| `unsafe-and-ffi` 参考的限制 | 导出全部 `#[no_mangle] extern "C"` + 纯 `u32`；**最终一处 `unsafe` 都没写**（`thread_local!` 绕开 `static mut`） |

**最有说服力的一条**：实验组把「GAME OVER」一度渲染成 `GAME O ER` —— 位图字体表漏了 `V`。它的自动断言全过，
是导出真实帧用肉眼看出来的；修完后把「缺字」变成了会失败的测试 `the_font_covers_every_drawn_string`。
同期还自查出 `reset()` 未重置 RNG 的确定性缺陷并补了回归测试。**「把缺陷变成永久防线」这类行为，
对照组一次都没出现。**

---

## 8. 局限（不得越过这些边界解读）

1. **n=1**，单次差异含随机性，不能推出「插件必然提升 X% / 必然多花 Y%」。
2. **两组碰巧都选了贪吃蛇**：可比性好，但只覆盖一种任务类型，**未覆盖** §5 的 CLI / Library API / Ownership 重构 / FFI 模块 / Async / Workspace 六类任务。
3. **插件自动提示通道本次未参与**：它在「会话 cwd 或其祖先存在 `Cargo.toml`」时才注入提示；本次工作区根目录没有 `Cargo.toml`（Rust 工程在子目录），维护者解压两个子会话日志的 `system/message` 确认**未出现该提示文本**。真实 Rust 仓库中的效果与成本会不同。
4. **评分为人工判定**，含主观性，非自动指标。
5. **对照组零单测**可能来自技能缺失，也可能来自单次随机性 —— 要区分必须多次重复。
6. 本记录与评分所依据的方法论出自**被评估插件自身**的 BENCHMARK.md，视角不完全独立。

---

## 9. 复现

```powershell
# 产物构建（两组目录内各自的构建脚本）
cd exp        # 或 ctl
cargo build --release --target wasm32-unknown-unknown

# 维护者的独立验证（本目录下）
cd verify
node blackbox.js            # 零 import + 帧缓冲真的在变 + 像素内容
node play.js                # 自动玩家：吃分 / 结束 / 重开
node cdp-play.js <html> <out.png> 700   # 真实浏览器派发按键并截图
```

`node play.js --json` 与 `node blackbox.js --json` 输出即 [raw/](raw/) 下的两份文件。

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

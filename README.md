# @dsh/plugin-rust-style-guide（V2）

面向 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 **V2 渐进式披露 Rust 工程规范插件**：把公开的 Rust 风格与安全资料整理成按需加载的条款、路由表与分级验证，而不是把整份规范一次性塞进上下文。插件向 DSH 注册一个 `rust-engineering-style` 技能；在 Rust 项目中可选择性地注入一句极简工具链提醒。

> **非官方声明**：本插件**不是 Google 官方插件，也不是 Google 出品**。它只是社区对 [Google Rust Style Guide](https://google.github.io/styleguide/rustguide.html) 等**公开资料**的工程化整理、摘要与封装。所有非 Google 原文的条款均在正文中标注为「插件扩展（Plugin Extension）」，不得当作 Google 要求。

[English version](README.en.md)

## 目录结构

以仓库当前内容为准（41 个文件）：

```text
dsh-plugin-rust-style-guide/
├── .gitattributes                      # 统一 LF 行尾，避免 CRLF 检出差异
├── .gitignore
├── .github/
│   └── workflows/
│       └── validate.yml
├── BENCHMARK.md
├── benchmarks/                         # 实验记录（不随 npm 包发布）
│   └── v2-wasm-snake/                  # V2 实验 #1：可玩产物 + 截图 + 原始指标 + 独立验证脚本
│       ├── REPORT.md
│       ├── PROMPT.md                   # 两组逐字相同的题目
│       ├── ctl/
│       │   └── snake.html              # 对照组产物，双击即玩
│       ├── exp/
│       │   └── rust-snake.html         # 实验组产物，双击即玩
│       ├── raw/
│       │   ├── blackbox.json
│       │   ├── metrics.json
│       │   └── play.json
│       ├── shots/
│       │   ├── ctl-play.png
│       │   ├── ctl-start.png
│       │   ├── exp-play.png
│       │   └── exp-start.png
│       └── verify/
│           ├── blackbox.js
│           ├── cdp-play.js
│           └── play.js
├── LICENSE
├── README.md
├── README.en.md
├── cordis.patch.yml
├── docs/
│   └── rule-matrix.md                 # 维护者审计矩阵，不参与 Skill 加载
├── dsh/
│   └── index.js
├── icon.svg
├── locale/
│   ├── en.json
│   └── zh.json
├── package.json
├── scripts/
│   └── validate.js                    # 22 项检查（21 项静态 + 1 项测试门禁）
├── skills/
│   └── rust-engineering-style/
│       ├── SKILL.md                   # L1 frontmatter + L2 核心规则/路由
│       ├── assets/
│       │   ├── clippy-check.sh
│       │   └── module-template.rs
│       └── references/                # L3，六份按需加载
│           ├── async-and-concurrency.md
│           ├── errors-and-docs.md
│           ├── macros-and-codegen.md
│           ├── ownership-types-and-api.md
│           ├── testing-performance-and-dependencies.md
│           └── unsafe-and-ffi.md
└── tests/
    ├── cordis-load.test.js
    ├── detect-cargo.test.js
    └── plugin.test.js
```

`docs/rule-matrix.md` 是维护者审计与回溯用的规则矩阵，**不参与 Skill 加载，不进入模型上下文**。`tests/` 下三个 `node:test` 文件共 63 条用例：本机（Windows，profile 内可解析 schemastery）59 通过、4 跳过（真实 Cordis 用例）、0 失败；跳过数随环境而变（主 CI job 为 57 过 / 6 跳过，host-contract job 为 62 过 / 1 跳过），详见下节。真实 Cordis 用例通过 `@deepseek-ai/cordis` 装载插件：普通 Node 下自动跳过，在 DSH 运行时或 CI 的 `host-contract` job 中全部通过。

## 安装

在工作区目录执行：

```bash
dsh plugin add ./dsh-plugin-rust-style-guide
```

也可以在 DSH Web GUI 中操作：**插件 → 添加插件 → 选择本目录**。

本包声明了 `dsh.bundle.patch`（见 [cordis.patch.yml](cordis.patch.yml)），因此也可通过 `plugin_manager install_bundle <绝对目录路径>` 安装。该方法是否可用取决于当前环境与工具权限。

> **`package.json` 的 `dsh.skills` 已在本版本删除**：V2 曾保留该字段，但核查确认当前 DSH 0.2.3-alpha.2 **不消费**它——`dsh-package-manifest` 的 `DshManifest` 类型只声明 `manifestVersion`/`bundle`/`profile`/`client`，复核未发现任何消费 `manifest.dsh.skills` 的代码路径。旧文称「92 处 `manifest.dsh` 字段读取」：独立复核采用不同正则只得到 37 或 61 处，**无法复现 92，计数口径不同、未定论**，因此此处不再给出具体计数；核心结论（`dsh.skills` 在 0.2.3-alpha.2 中无任何消费点、`DshManifest` 只有四个字段）不变。为避免被误当作注册依据，该字段已移除。唯一生效的注册路径是 [dsh/index.js](dsh/index.js) 中的 `ctx.skills.register(...)`；`files` 里的 `skills/rust-engineering-style` 仍随包发布，供该路径读取 `SKILL.md`。

## 参考来源与优先级

规则冲突时按下列顺序裁决（数字越小优先级越高）：

1. **当前项目的明确约定**：`Cargo.toml`、`rust-toolchain.toml` / `rust-toolchain`、`rustfmt.toml` / `.rustfmt.toml`、`clippy.toml`、`deny.toml`、CI、贡献指南与既有代码模式。
2. **Rust 语言与安全语义**：Rust Reference、标准库文档、Rustonomicon（安全与语义优先于风格）。
3. **Rust 官方格式规范**：Rust Style Guide / `rustfmt`（排版交给工具，不手工重排）。
4. **Google Rust Style Guide**：主要风格与 API 设计来源，但受其自身适用范围与 library/application 语境约束。
5. **Rust API Guidelines**：主要用于公共库 API 评审，不机械套用到每个内部函数。
6. **插件自定义工程规则**：如验证分级、依赖控制、任务取消、遮蔽/bool 参数的语境化建议；一律标注为插件扩展，不得伪装成 Google 原文。

规则强度标签统一为 **MUST / SHOULD / CONTEXT / AVOID**，谨慎使用 `NEVER`。L2/L3 正文只以内联标签标注来源与强度（例如 `SHOULD · Google`、`AVOID · Plugin Extension`）；**高价值规则**（高风险、强制项或易漂移的条款）的元数据放在 [docs/rule-matrix.md](docs/rule-matrix.md)，该矩阵只覆盖约 20 条规则，**不是全部条款的完整索引**，仅供维护者审计，不进入 Skill 加载。

## 四层渐进式披露（L1–L4）

> **Token 计量口径（重要）**：下表的 tokens 全部由「UTF-8 文件字符数 ÷ 4」得到，是**粗估**，**不是目标 Tokenizer 实测**。测量方法：用 `node` 读取文件并取字符串 `.length`（字符数），再除以 4，例如：
> ```bash
> node -e 'const fs=require("fs");const s=fs.readFileSync("skills/rust-engineering-style/SKILL.md","utf8");console.log(s.length, Math.round(s.length/4))'
> ```
> 精确预算必须用目标模型的 Tokenizer 重测；本文所有「约 N tokens」均不得当作精确成本引用。
>
> **为什么用 chars÷4**：宿主 DSH 0.2.3-alpha.2 自带的 `@deepseek-ai/dsh-token-meter` 用的就是同一口径——其 `src/estimate.ts` 中 `CHARS_PER_TOKEN = 4`，README 明确写「A per-provider exact tokenizer is not decided」（未决定引入按 provider 的精确 tokenizer），并注明该启发式会低估 CJK 文本与 JSON schema。因此本文的估算与宿主自身的估算口径一致；本轮已在本机安装树核查确认，但两者**都仍是估算**。

| 层 | 内容与含义 | 加载时机 | 实测字符数 | 粗估 tokens |
|---|---|---|---|---|
| **L1** | [SKILL.md](skills/rust-engineering-style/SKILL.md) frontmatter 中的触发描述（`description`）与文件头；**注册名由代码常量决定**，改 frontmatter 的 `name:` 不会改变注册名 | 常驻 | 531（含 frontmatter 分隔符） | 约 133（粗估） |
| **L2** | 同一份 [SKILL.md](skills/rust-engineering-style/SKILL.md)：来源优先级、library/application 分类、命名/导入、所有权、签名、Trait、错误、文档、验证原则与路由表 | 触发技能时加载整份文件 | 7931（整文件；其中正文 7400） | 约 1983（粗估） |
| **L3** | [references/](skills/rust-engineering-style/references/) 下六份专项参考，各份开头写明「何时加载 / 何时不加载」 | 命中具体场景时按任务加载最相关的 1–2 份 | 3609–6652 / 份（见下表） | 约 902–1663 / 份（粗估） |
| **L4** | 实际工具执行层（`rustfmt` / `clippy` / `cargo check` / `cargo test` / `cargo doc`，以及专项工具）；**不是**每次灌入上下文的长规则 | 验证阶段执行；仅在找到 `Cargo.toml` 且未关闭注入时按配置注入 91 或 154 字符提示（`ctx.get('systemPrompt')`） | 提示 91 或 154 字符（默认 154）；工具输出不计入技能的静态文本预算，但仍计入实际上下文与调用成本 | 提示约 23 或 39（默认约 39，粗估） |

**关于 L2 预算的说明**：规划建议 L2 约 1000–1600 tokens；当前 [SKILL.md](skills/rust-engineering-style/SKILL.md) 为 7931 字符，约 **1983 tokens（粗估）**，高于 1600 目标。按规划「准确性优先、记录原因」的条款接受并在此记录：原因是核心规则、跨域路由的取舍判据与六份 reference 的路由表需要完整覆盖，避免为了凑预算而删掉决策所需信息。L1 frontmatter 的 531 字符含首尾分隔符，其有效元数据为 522 字符。注册用的 description 取自 frontmatter；若该字段无法解析，会回退到代码内固定文案（不报错，但此时修改 SKILL.md 不会反映到触发描述）。L4 的默认注入文本为 `Rust skill: load rust-engineering-style per task; after a batch, pick a verification level. Batch-verify with the project toolchain before reporting done.`（154 字符），**不含任何具体 cargo 命令**；关闭 `enforceToolingReminder` 时只注入前 91 字符，关闭 `autoInjectOnRustRepo` 时完全不注入（见「配置项」）。

### L3 参考文档逐份预算（全部为粗估）

| Reference | 字符数 | 粗估 tokens | 加载场景（与 SKILL.md §10 一致） |
|---|---|---|---|
| [ownership-types-and-api.md](skills/rust-engineering-style/references/ownership-types-and-api.md) | 5528 | 约 1382 | 所有权、借用、生命周期、Clone、newtype、Trait/泛型、`dyn Trait`、derive、公共 API |
| [errors-and-docs.md](skills/rust-engineering-style/references/errors-and-docs.md) | 4937 | 约 1234 | Result、Option、panic、错误类型、rustdoc |
| [unsafe-and-ffi.md](skills/rust-engineering-style/references/unsafe-and-ffi.md) | 6652 | 约 1663 | 裸指针、unsafe、transmute、FFI、ABI、布局、unwinding |
| [async-and-concurrency.md](skills/rust-engineering-style/references/async-and-concurrency.md) | 5350 | 约 1338 | async/await、线程、锁、取消、channel、任务 |
| [macros-and-codegen.md](skills/rust-engineering-style/references/macros-and-codegen.md) | 3609 | 约 902 | `macro_rules!`、过程宏、build.rs、生成代码 |
| [testing-performance-and-dependencies.md](skills/rust-engineering-style/references/testing-performance-and-dependencies.md) | 5802 | 约 1451 | 测试、集成/属性测试、CI、性能、依赖 |

**技能资源可发现性**：注册项现在带有 `resourceBase: { kind: 'directory', path: <技能目录> }`，宿主的技能资源块会暴露整个技能目录。Agent 因此能按需打开 [references/](skills/rust-engineering-style/references/) 下的 6 份 L3 文档；此前只把 `SKILL.md` 正文交给注册接口，Agent 无法发现这些文件。这是本轮修复的真实缺陷，不改变「每次最多加载最相关的 1–2 份」的按需原则。

## 触发与路由

技能触发条件覆盖：编写/重构/Review/调试 Rust 代码、设计公共 API、处理 `Result`/`Option` 与 panic、所有权/借用/生命周期/Trait、宏、测试、unsafe/FFI、async/并发与 Cargo workspace。触发后按 [SKILL.md §10](skills/rust-engineering-style/SKILL.md) 的路由表加载；下表与该表一致：

| 任务场景 | 加载的 reference |
|---|---|
| 所有权、借用、生命周期、Clone、newtype、trait、泛型、`dyn Trait`、derive、公共 API | `references/ownership-types-and-api.md` |
| Result、Option、panic、错误类型、rustdoc | `references/errors-and-docs.md` |
| 裸指针、unsafe、transmute、FFI、ABI、内存布局、unwinding | `references/unsafe-and-ffi.md` |
| async/await、线程、锁、取消、channel、后台任务 | `references/async-and-concurrency.md` |
| `macro_rules!`、过程宏、build.rs、生成代码 | `references/macros-and-codegen.md` |
| 测试、集成/属性测试、CI、性能、依赖 | `references/testing-performance-and-dependencies.md` |

路由原则：先判断任务与涉及的文件，再决定加载什么；每次最多加载最相关的 1–2 份；已读入上下文的内容不要重复读取；简单改名、注释或单行修复不加载宏/FFI/性能等无关专项文档。排版与 lint 交给 `rustfmt` / `clippy`，技能只聚焦语义、安全与可维护性。

## 配置项

[`exports.apply(ctx, config)`](dsh/index.js) 读取两个**互相独立**的配置项，**默认均为 `true`**：

- `autoInjectOnRustRepo`（默认 `true`）：控制**是否注入提示行**。设为 `false` 时**完全不注入**任何提示文本；技能仍照常注册。只有「会话工作目录（含祖先目录）存在 `Cargo.toml`」时才尝试注入，检测由 `findCargoManifest(cwd)` 完成：有限向上查找，深度上限 64，到文件系统根/UNC 共享根或最近的 `.git` 仓库边界停止（边界层自身仍会检查）。
- `enforceToolingReminder`（默认 `true`）：控制**是否已在提示行后追加工具链验证从句**，仅在提示行已被注入时有效。设为 `false` 时只注入 91 字符的 `SKILL_HINT`；若 `autoInjectOnRustRepo` 为 `false`，本项**不产生任何效果**。当前实现**不硬编码** `cargo fmt` / `cargo clippy` 等具体命令。

| `autoInjectOnRustRepo` | `enforceToolingReminder` | 注入结果（找到 `Cargo.toml` 且 `systemPrompt` 可用时） |
|---|---|---|
| `true` | `true` | 91 + 63 = **154 字符**（提示行 + 工具链从句，默认） |
| `true` | `false` | **91 字符**（仅提示行） |
| `false` | 任意 | **不注入**（技能仍注册） |

`systemPrompt` 通过可选 `ctx.get('systemPrompt')` 获取，`inject` 仅声明 `['skills']`：服务缺失、无效类型回退默认值、或找不到 manifest 时，静默跳过注入，技能注册仍照常完成。

插件同时导出 `Config`（用宿主共享的 `@deepseek-ai/schemastery` 定义），宿主据此在校验该行 `config` 时套用默认值（`Config.listConfigs` 对该条目返回 `status: "schema"`）。**注意这不会自动生成 GUI 表单**：插件详情页的配置区是客户端插槽 `plugins.item`，要由插件自带的 client 端渲染，本插件是纯 Host 插件，因此目前**没有可视化开关**；要改这两项，请编辑 profile 中该行的 `config`，或通过宿主的 `configEditor` 服务（`ctx.get('configEditor').edit(entry, fn)`）。`Config` 只在能解析到 schema 库时才导出：正常安装时插件位于 profile 的 `node_modules` 下可直接命中；本地 `link:` 安装则依次尝试 `DSH_PROFILE_DIR`、`DSH_PROFILE` 指定的 profile，以及 `~/.dsh/profiles/*/node_modules`（按自然版本序取最新）。解析不到时不导出 `Config`，插件功能不受影响，只是宿主无法按 schema 校验这两个字段。

## 支持的 DSH 版本与实测方法

- [package.json](package.json)：`version: 2.0.0`、`engines.dsh: ^0.2.3-alpha.2`；cordis 由宿主提供，插件不声明该 peer 依赖（不设 `peerDependencies` 字段），避免 `link:` 安装时产生误导性警告；目标运行版本为 **DSH 0.2.3-alpha.2**。
- 实现使用 `ctx.skills.register(...)`、`ctx.get('systemPrompt')` 与 `systemPrompt.context(...)`，未恢复未经验证的旧接口名或事件。
- 校验脚本能力（[scripts/validate.js](scripts/validate.js)）：共 **22 项**检查（21 项静态检查 + 1 项 `node --test` 门禁）。除语法、frontmatter/字符预算（4000–8000 字符）、相对链接数（≥50）、资源存在性等静态检查外，还包括三类新增检查：`exports` 子路径存在且可被 `require.resolve` 解析（含 `./package.json` 与 `./cordis.patch.yml`）；`npm pack --dry-run` **产物完整性**（必需文件齐全、禁止项全无、文件数下限 23）；发布元数据存在（`author` / `repository` / `homepage` / `bugs` / `engines.node`）。版本与引擎声明只做形状校验（SemVer、major ≥ 2、`engines.dsh` 为 caret 范围），发补丁版或跟随 DSH 升版不需要改校验脚本。此外还有**测试名清单**：把当前每个测试名钉在脚本里，要求本次 `node --test tests/` 的输出中逐一出现，防止测试被换成空测试后校验仍然全绿。
- 实测方法（本次执行结果）：
  - `node scripts/validate.js` → **22 项检查全部 PASS，0 FAIL，0 SKIP，退出码 0**（[scripts/validate.js](scripts/validate.js)）；
  - `node --test tests/` → **63 条用例**，0 失败；通过/跳过数取决于该环境能否解析到宿主模块，三种情形如下（[tests/plugin.test.js](tests/plugin.test.js)、[tests/detect-cargo.test.js](tests/detect-cargo.test.js)、[tests/cordis-load.test.js](tests/cordis-load.test.js)）：
    - **本机（Windows，profile 内可解析 schemastery）**：59 通过 / 4 跳过（4 条真实 Cordis 用例），Node v26.13.1，已实测；
    - **主 CI job（Linux，Node 20，未安装宿主模块）**：57 通过 / 6 跳过（4 条 Cordis + 1 条 Windows 专属路径 + 1 条依赖 schemastery 的 `Config` 用例）；
    - **host-contract job（Linux，Node 24，已安装 cordis 与 schemastery）**：62 通过 / 1 跳过（仅 Windows 专属路径用例）。
  - `npm pack --dry-run` → **23 个文件**；
  - 真实 Cordis 装载：以 `ELECTRON_RUN_AS_NODE=1` + `NODE_PATH=<dsh>/node_modules` 用 DSH Electron 运行时执行 `--test tests/cordis-load.test.js` → **4 通过 / 0 跳过 / 0 失败，退出码 0**，实测 `apply` 被真实调用、缺 `systemPrompt` 不阻塞加载、`dispose` 后 fiber 进入 DISPOSED。
  - 以上为插件仓库内的本地校验；宿主 API 契约针对 0.2.3-alpha.2 的验证记录见维护者审计报告 `temp/v2/AUDIT.md`（仓库外文件，不随包发布）。

**CI 覆盖（如实说明）**：[.github/workflows/validate.yml](.github/workflows/validate.yml) 有两个 job：

- `validate`（`ubuntu-latest` + Node 20）：运行 `node scripts/validate.js` 与 `npm pack --dry-run`。这一 job 不安装宿主模块，因此 4 条真实 Cordis 用例与 1 条依赖 schemastery 的 `Config` 用例会跳过；校验脚本以 WARN 明示跳过条数，不把它们算作通过。
- `host-contract`（`ubuntu-latest` + Node 24）：从 npm 安装 `@deepseek-ai/cordis@4` 与 `@deepseek-ai/schemastery@3`，并以 `DSH_REQUIRE_REAL_CORDIS=1` 跑全量测试。该环境下 cordis 若解析不到会**直接失败**而不是跳过，所以**宿主契约回归由 CI 覆盖**。cordis 只提供 ESM 入口，`require()` 它需要 Node 22.12+，这是该 job 用 Node 24 的原因。

本机也可用 DSH Electron 运行时（`ELECTRON_RUN_AS_NODE=1` + `NODE_PATH=<dsh>/node_modules`）复现同一组用例。

## 验证分级与命令示例

Skill 内（[SKILL.md §9](skills/rust-engineering-style/SKILL.md)）是**权威口径**：Level 0–3，且 Level 1 保持“最小验证”语义。[testing-performance-and-dependencies.md](skills/rust-engineering-style/references/testing-performance-and-dependencies.md) 在同一分级上补充 Level 4（安全/依赖/性能专项），并把 Level 1–2 的**候选命令**列得更细（含提前可选的 Clippy 与 `cargo doc`）。两者冲突时以 SKILL.md §9 的下限为准：专项参考里的额外命令是可选加项，不是该级别的必需动作。按批次验证，不为每次文件编辑重跑全套命令。

| 级别 | 场景 | 动作 / 候选命令（下限口径） |
|---|---|---|
| Level 0 | 纯文档/注释（默认不构建） | 通常不跑 Cargo；若改了公开 rustdoc，再考虑 `cargo doc`（文档测试见专项参考） |
| Level 1 | 局部改动 | 完成一批后：项目格式命令（如 `cargo fmt --check`）＋受影响 package 的最小 `cargo check` / 单测 |
| Level 2 | 功能交付 / 多文件重构 | 格式检查＋受影响 package 的 `cargo check` / `cargo test`＋受影响目标的 Clippy |
| Level 3 | Workspace 合并前 / 正式交付 | 遵循项目 CI；常见候选：`cargo fmt --all -- --check`、`cargo check --workspace --all-targets`、`cargo test --workspace`、`cargo clippy --workspace --all-targets -- -D warnings`、`cargo doc --workspace --no-deps` |
| Level 4（仅专项参考） | 安全 / 依赖 / 性能专项审查 | 按工具链适用性评估 Miri / fuzz / sanitizer；`cargo audit` / `cargo deny`；Criterion / profiling（仅在有热点或明确要求时） |

**所有命令一律是候选命令，不是通用默认**：运行前必须先确认项目 Workspace、MSRV、feature、平台与 CI 约定；项目已配置的命令优先。不要假定项目支持 `--workspace` / `--all-features` 或 Nightly。未实际运行的检查不得声称通过；报告命令、环境、退出状态与未运行项。

## 工具未安装时的处理

插件**不会自动安装** rustup 组件、Cargo 子命令或第三方依赖，也不会代为执行安装。缺少工具时只说明原因，并给出可选命令由用户决定，例如 `rustup component add rustfmt clippy`、`cargo install cargo-audit`（或 `cargo install cargo-deny` / `cargo install cargo-criterion`）。这些命令仅为示例，是否执行、如何执行由用户自行判断；普通功能修改不引入 Level 4 的工具成本。

## 隐私与边界

以下声明以 [dsh/index.js](dsh/index.js) 的实际行为为准：

- **不联网**：仅使用 Node 内置 `fs` / `path` 做本地同步读取，没有 HTTP / fetch / 网络请求代码。
- **无遥测**：没有任何埋点、上报或后台外传。
- **不读凭据**：不读取凭据或凭据文件；仅读取 `DSH_PROFILE_DIR` 与 `DSH_PROFILE` 两个环境变量，且仅用于定位宿主共用的 `@deepseek-ai/schemastery` 以导出 `Config` schema，其余环境变量一律不读取；日志不打印环境秘密（[tests/plugin.test.js](tests/plugin.test.js) 有覆盖测试）。
- **不原始扫描磁盘**：`findCargoManifest(cwd)` 只对每层目录 `stat` 固定文件名 `Cargo.toml`，并对该目录的 `.git` 仅做存在性判断；深度上限 64、`visited` 防环，到文件系统根、UNC 共享根或含 `.git` 的仓库边界停止；不遍历目录内容、不读取 `.git`（目录或文件）、不解析 TOML、不访问无关目录。结果按「目录 + 遍历选项」缓存 5 秒（上限 128 条），因此新建或删除 `Cargo.toml` 后最多 5 秒内仍可能按旧结果注入。
- **不自动安装工具、不修改用户的 Rust 项目文件**：不读取、不改写用户的源码与配置。文件访问只有三处：读取自身 [SKILL.md](skills/rust-engineering-style/SKILL.md)、逐层 `stat` 的 `Cargo.toml`、以及为导出 `Config` schema 而 `require` 宿主共用的 `@deepseek-ai/schemastery`（会 `readdirSync` 列一次 profile 目录以按版本挑选）。

## 自定义规则 vs Google 原文；环境专属规则

[SKILL.md](skills/rust-engineering-style/SKILL.md) 与 L3 文档中的条款分成两类：

- **Google / Rust 官方规则的准确摘要**：例如「Prefer enum over bool in APIs」（按 library/application 语境施行）、「Prefer expect over unwrap」、按语义 derive trait、结构化错误与 rustdoc 等，正文用 `SHOULD · Google` 等标签标出，并链接原文。
- **插件扩展**：例如「避免掩盖含义的遮蔽（允许 idiomatic shadowing）」「对含义不清的位置 bool 建议 enum/options struct」「newtype 只用于领域 ID / 单位 / 不变量」「L0–L4 验证分级」「依赖控制」等。这些是社区工程化建议，**不是 Google 原文要求**；V1 中若干绝对化 token 数字与规则表述已全部废弃，回溯见 [docs/rule-matrix.md](docs/rule-matrix.md) §5。

Google 原文中带 `[chrome]` / `[Fuchsia]` 标签的规则是特定代码库的环境规则，**默认不启用**，只作为对应项目的配置示例，不推广到普通 Rust 项目。FFI 语义按 Rust Reference 写对：`panic=unwind` 穿越 non-unwinding ABI 边界是安全终止（abort），**不是 UB**；`catch_unwind` 不是默认 FFI 模板，不能捕获 `panic=abort` 或任意外部异常。

## 基准说明

效果数据与实验方法见 [BENCHMARK.md](BENCHMARK.md)。其中的实验结果来自 **v1 单次对照实验、样本量 1**，只是一次观察，**不可推广**为「加载技能必然更好/更省 token」的结论；V2 迄今运行了 1 次对照实验（2026-12-01，**样本量仍为 1**，记录见 [BENCHMARK.md](BENCHMARK.md) §7 与 [benchmarks/v2-wasm-snake/REPORT.md](benchmarks/v2-wasm-snake/REPORT.md)），单次样本**仍不可推广**。静态注入分项已按当前仓库文件重新测量并用 chars÷4 重算（旧文分项相加错误已纠正），但**不是新实验数据**。代码行数差异（如 +78%）是**描述性统计，不是质量收益**，cache-read tokens 也不等于模型新生成内容。本文所有 token 数字同为 chars÷4 粗估，非目标 Tokenizer 实测。插件不承诺「省 token」；若要评估，请按 [BENCHMARK.md](BENCHMARK.md) §3 的同源同参、多次重复、分项评分方法自行实测。

## 平台兼容性

- **Windows / PowerShell**：没有 `chmod`；[clippy-check.sh](skills/rust-engineering-style/assets/clippy-check.sh) 是 bash 脚本，**只能在 Unix 类环境直接可执行**，在 PowerShell 中需经 Git Bash / WSL 调用，或手工执行等价命令。`findCargoManifest` 使用 `path.resolve` / `path.dirname`，能处理盘符（如 `C:\...`）、正反斜杠与 UNC 路径（如 `\\server\share\...`），并在共享根停止；相关 Windows 路径行为有测试覆盖，本次在 Windows 上全部通过。
- **Git Bash**：使用 Windows 版 Node，路径按 Windows 语义处理（盘符 / UNC）；可 `chmod +x clippy-check.sh` 后运行，或用 `bash clippy-check.sh`。
- **WSL**：使用 Linux 版 Node，`path` 是 POSIX 语义，`C:\...` 与 UNC 不会被当作 Windows 路径；在该环境下请用 `/mnt/c/...` 形式，`chmod +x` 与 `bash` 均可用。
- **Unix / Linux / macOS**：可直接 `chmod +x skills/rust-engineering-style/assets/clippy-check.sh` 并执行；`validate.js` 与测试均可在这些平台用 `node` 运行。
- 跨平台运行命令时优先采用项目 CI 已验证的形式；不要把 `chmod +x` 写成所有平台的通用要求。

## 许可证

MIT（见 [LICENSE](LICENSE)）。

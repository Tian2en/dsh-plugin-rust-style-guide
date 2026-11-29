# @dsh/plugin-rust-style-guide

专为 [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness) 打造的**低 Token、渐进式披露** Rust 工程规范插件，提炼自 Google Rust Style Guide 中的高价值工程条款（防重名遮蔽、类型驱动状态建模、消除静默 Panic、防御性 `unsafe` 注释、跨语言 FFI 契约等）。

插件向 DSH 注册一个 `rust-engineering-style` 技能；当工作区是 Rust 项目时，还可选择性地向系统提示词注入一条极简工具链提醒。

[English version](README.en.md)

## 目录结构

```text
dsh-plugin-rust-style-guide/
├── package.json
├── cordis.patch.yml
├── dsh/
│   └── index.js
└── skills/
    └── rust-engineering-style/
        ├── SKILL.md                    # L2 核心规则（约 918 tokens）
        ├── references/
        │   ├── unsafe-and-ffi.md       # L3，按需加载
        │   └── crate-and-async.md      # L3，按需加载
        └── assets/
            ├── module-template.rs
            └── clippy-check.sh
```

## 安装

在工作区目录执行：

```bash
dsh plugin add ./dsh-plugin-rust-style-guide
```

也可以在 DSH Web GUI 中操作：**插件 → 添加插件 → 选择本目录**。

本包声明了 `dsh.bundle.patch` 与 `engines.dsh: ^0.2.3-alpha.2`，因此也可用 `plugin_manager install_bundle <绝对目录路径>` 安装。本机 `dsh` CLI 不在 PATH 时，使用后一种方式。

## 配置项

`exports.apply(ctx, config)` 读取两个配置项，默认均为 `true`：

- `autoInjectOnRustRepo`：当会话工作目录包含 `Cargo.toml` 时，启用上下文注入机制。
- `enforceToolingReminder`：注入 `[Rust Guardrail]` 文本，要求在编辑 `.rs` 文件后运行 `cargo fmt --check` 与 `cargo clippy -- -D warnings`。

只有两项都为真、且 `systemPrompt` 服务可用时，提醒才会真正出现。

## 技能的三层结构

- **L1（约 88 tokens）**：`SKILL.md` frontmatter 中的名称与触发描述，始终常驻。
- **L2（约 918 tokens）**：导入、newtype、API 签名、错误处理等 Must/Never 铁律，以及按需加载的路由表；触发技能时加载。
- **L3**：`unsafe`/FFI 契约与 crate/async 并发约束，仅在触及对应场景时加载。

排版与 lint 布局刻意交给 `rustfmt` 和 `clippy`；技能只聚焦语义、安全性与可维护性。

## DSH 版本适配说明

本实现针对 DSH `0.2.3-alpha.2`。相对原始示例做了两处必要适配：

- 自动注入改用 `ctx.get('systemPrompt')` + `systemPrompt.context(...)`；当前版本不存在 `ctx.context.on('before-prompt')` 与 `session.appendSystemHint`。
- `ctx.skills.register(...)` 补齐了必填的 `name`、`description`、`content` 字段（`content` 从 `SKILL.md` 磁盘读取）。

`clippy-check.sh` 在 Unix 系系统需要 `chmod +x`；Windows 没有 `chmod` 命令。

## 效果实测

一次同题对照实验中，实验组（加载本技能）与对照组（禁用任何 Rust 风格技能）各写一个 Rust 俄罗斯方块：

| 指标 | 实验组 | 对照组 |
|---|---|---|
| 代码行数 | 1,016 | 571（+78%） |
| 单元测试 | 10 | 8 |
| `#[must_use]` | 27 | 0 |
| `enum` 定义 | 8 | 1 |
| 编译/格式/lint | 全部通过（含 pedantic） | 全部通过 |

技能直接注入的上下文约 1,300–1,800 tokens；包括额外验证与返工在内的完整行为链总 token 消耗更高。完整数据见 [BENCHMARK.md](BENCHMARK.md)。

## 许可证

Apache-2.0

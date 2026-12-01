# 任务：用 Rust + WebAssembly 做一个「点开就能玩」的小游戏

> 本文件是两组共用的**任务正文**（逐字相同）。两组的差别只在「实验条件」，不在本文件。

## 目标

用 Rust 实现一个小游戏，编译为 WebAssembly，最终交付**一个单文件 HTML**：在浏览器里
直接打开就能玩，不需要本地服务器、不需要联网、不需要额外安装任何东西。

## 硬性要求

1. **游戏逻辑必须由 Rust 实现。** JS 只允许做三件事：加载/实例化 wasm、把键盘输入转给
   Rust、把 Rust 写出的画面数据画到 canvas。JS 里不得包含游戏规则（移动、碰撞、计分、
   状态机都不许放在 JS）。
2. **构建方式**：`cargo build --release --target wasm32-unknown-unknown`（该 target 已装好）。
   - **不要使用 wasm-bindgen / wasm-pack / wasm-bindgen-cli**：环境里没有它们，也不要去安装。
   - **不要引入任何第三方 crate**：离线环境拉不到依赖，只用 `std`。
   - JS 与 Rust 交换数据的方式固定为：导出 `#[no_mangle] pub extern "C"` 函数，并通过
     线性内存传递数据（例如导出一个 framebuffer 指针 + 宽高，JS 用 `WebAssembly.Memory`
     读出来转成 `ImageData` 画到 canvas）。走别的路会在验证阶段失败。
3. **单文件交付**：把编译出的 `.wasm` 以 **base64 内嵌**进 HTML（`atob` → `Uint8Array` →
   `WebAssembly.instantiate`），交付物必须是一个 `.html` 文件，双击可玩。源文件
   （`Cargo.toml`、`src/*.rs`）同时保留在工程目录里。
4. **可玩性**：自选一个经典小游戏（贪吃蛇／俄罗斯方块／打砖块／2048／扫雷／Flappy 等），
   必须包含：
   - 完整核心玩法：操作输入、碰撞或规则判定、状态更新；
   - 计分或进度显示；
   - 游戏结束判定，并能按键重新开始；
   - 页面上显示操作说明。
5. **必须真的编译并自测**：跑通第 2 条的构建命令；用 Node 或其它方式确认产物能被
   `WebAssembly.instantiate` 加载、导出函数能被调用、画面缓冲区确实发生变化。把实际
   跑过的命令与真实结果写进 README。
6. **README.md** 必须写清：游戏名与玩法、操作键、构建命令、产物路径、验证记录
   （命令 + 实际结果）、以及导出给 JS 的 ABI（函数名、参数含义、内存布局）。
7. **完成后在回复里报告**：游戏名、文件清单、构建与自测结果、过程中遇到的主要问题。

## 环境

- OS：Windows；工作目录见下方「工作目录」。
- 可用：cargo 1.100.1 / rustc 1.100.1 / `wasm32-unknown-unknown` 目标 / Node.js。
- 不可用：联网下载依赖、wasm-bindgen 系列工具、浏览器自动化。

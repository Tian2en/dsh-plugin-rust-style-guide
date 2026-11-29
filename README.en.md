# @dsh/plugin-rust-style-guide

Token-efficient Rust engineering guardrails for [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness), adapted from high-signal parts of the Google Rust Style Guide.

The plugin registers a progressive-disclosure skill (`rust-engineering-style`) and, optionally, injects a short toolchain reminder when the workspace is a Rust project.

[中文说明](README.md)

## Layout

```text
dsh-plugin-rust-style-guide/
├── package.json
├── cordis.patch.yml
├── dsh/
│   └── index.js
└── skills/
    └── rust-engineering-style/
        ├── SKILL.md                    # L2 core rules (~918 tokens)
        ├── references/
        │   ├── unsafe-and-ffi.md       # L3, loaded on demand
        │   └── crate-and-async.md      # L3, loaded on demand
        └── assets/
            ├── module-template.rs
            └── clippy-check.sh
```

## Install (local directory, linked)

```bash
dsh plugin add ./dsh-plugin-rust-style-guide
```

Or through the DSH Web GUI: **Plugins → Add plugin → select this directory**.

The package declares `dsh.bundle.patch` and `engines.dsh: ^0.2.3-alpha.2`, so it can also be installed with `plugin_manager install_bundle <absolute-dir>`.

## Configuration

`exports.apply(ctx, config)` reads two options, both defaulting to `true`:

- `autoInjectOnRustRepo`: when the session working directory contains `Cargo.toml`, enable prompt-context injection.
- `enforceToolingReminder`: inject the `[Rust Guardrail]` text that requires `cargo fmt --check` and `cargo clippy -- -D warnings` after editing `.rs` files.

Both must be true and the `systemPrompt` service must be available for the reminder to appear.

## Skill contents

- L1: name and trigger description in `SKILL.md` frontmatter (~88 tokens, always resident).
- L2: Must/Never rules on imports, newtypes, API signatures, error handling, plus a routing table (~918 tokens when triggered).
- L3: `unsafe`/FFI contracts and crate/async constraints, loaded only when the relevant scenario is hit.

Formatting and lint layout are deliberately left to `rustfmt` and `clippy`; the skill focuses on semantics, safety and maintainability.

## Notes on API compatibility

This implementation targets DSH `0.2.3-alpha.2`. Two adaptations from the original example were required:

- Auto-injection uses `ctx.get('systemPrompt')` + `systemPrompt.context(...)` instead of the non-existent `ctx.context.on('before-prompt')` / `session.appendSystemHint`.
- `ctx.skills.register(...)` supplies the required `name`, `description` and `content` fields (`content` is read from `SKILL.md`).

`clippy-check.sh` needs `chmod +x` on Unix-like systems; Windows has no `chmod`.

## License

Apache-2.0

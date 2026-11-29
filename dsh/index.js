const path = require('path');
const fs = require('fs');

exports.name = 'rust-style-guide';

exports.inject = ['skills', 'systemPrompt'];

/**
 * @param {import('cordis').Context} ctx
 * @param {{ autoInjectOnRustRepo?: boolean, enforceToolingReminder?: boolean }} config
 */
exports.apply = function apply(ctx, config = {}) {
  const logger = ctx.logger ? ctx.logger('rust-style-guide') : console;
  const skillDir = path.resolve(__dirname, '../skills/rust-engineering-style');

  // 1. 向 DSH skills 服务注册渐进式披露技能包
  if (ctx.skills && typeof ctx.skills.register === 'function') {
    ctx.skills.register({
      name: 'rust-engineering-style',
      description: 'Enforces high-signal, maintainable Rust engineering practices adapted from the Google Rust Style Guide. Triggers when writing, refactoring, reviewing, or debugging Rust (.rs) code, designing Rust public APIs, handling Result/Option errors, writing unsafe blocks, or building C/C++/Python FFI bindings.',
      path: skillDir,
      source: '@dsh/plugin-rust-style-guide',
      content: fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8'),
    });
    logger.info('Registered progressive Rust engineering skill at:', skillDir);
  }

  // 2. 可选：当检测到当前工作区包含 Cargo.toml 时，向系统提示词注入极简工具链闭环约束（< 60 tokens）
  const autoInject = config.autoInjectOnRustRepo !== false;
  const enforceTooling = config.enforceToolingReminder !== false;

  const systemPrompt = ctx.get('systemPrompt');
  if (autoInject && enforceTooling && systemPrompt && typeof systemPrompt.context === 'function') {
    systemPrompt.context({
      name: 'rust-guardrail',
      order: systemPrompt.getContextOrder('PLUGIN_CLIS'),
      interpolate: false,
      text: (promptContext) => {
        const session = promptContext?.session;
        const cwd = session?.header?.cwd;
        if (!cwd) return '';
        try {
          if (!require('fs').existsSync(path.join(cwd, 'Cargo.toml'))) return '';
        } catch {
          return '';
        }
        return '[Rust Guardrail] Skill `rust-engineering-style` is active. Do not waste tokens formatting manually; always run `cargo fmt --check` and `cargo clippy -- -D warnings` after editing `.rs` files.';
      },
    });
  }
};

'use strict';
// 独立黑盒验证：从单文件 HTML 里抠出 base64 wasm，自己实例化、驱动、比对帧缓冲。
// 不读 target/，不调用被测方自带的测试脚本。
//
// 用法（在本目录）：node blackbox.js [html ...] [--json]
// 不带参数时默认检查本实验的两份产物。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const HERE = __dirname;
const DEFAULT_TARGETS = [
  path.join(HERE, '..', 'exp', 'rust-snake.html'),
  path.join(HERE, '..', 'ctl', 'snake.html'),
];

function extractWasm(html) {
  const direct = html.match(/atob\(\s*['"`]([A-Za-z0-9+/=\s]{2000,})['"`]\s*\)/);
  if (direct) return Buffer.from(direct[1].replace(/\s+/g, ''), 'base64');
  const blobs = html.match(/[A-Za-z0-9+/]{2000,}={0,2}/g) || [];
  if (!blobs.length) throw new Error('no base64 wasm payload found');
  blobs.sort((a, b) => b.length - a.length);
  return Buffer.from(blobs[0], 'base64');
}

async function instantiate(file) {
  const bytes = extractWasm(fs.readFileSync(file, 'utf8'));
  if (bytes[0] !== 0x00 || bytes[1] !== 0x61 || bytes[2] !== 0x73 || bytes[3] !== 0x6d) {
    throw new Error('extracted bytes are not a wasm module (magic mismatch)');
  }
  const mod = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(mod);
  const inst = await WebAssembly.instantiate(mod, {});
  return { bytes, imports, exports: inst.exports };
}

/** 定位帧缓冲：优先 fb_ptr + fb_len；否则用 fb_ptr + 宽高 × 每像素字节数。 */
function fbBytes(exports) {
  const keys = Object.keys(exports);
  const ptrFn = keys.find((k) => /^(fb|framebuffer|frame)_?ptr$/i.test(k));
  if (!ptrFn) return null;
  const ptr = exports[ptrFn]();
  const lenFn = keys.find((k) => /^(fb|framebuffer|frame)_?len$/i.test(k));
  if (lenFn) return new Uint8Array(exports.memory.buffer, ptr, exports[lenFn]());
  const wFn = keys.find((k) => /^(fb_?)?width$/i.test(k));
  const hFn = keys.find((k) => /^(fb_?)?height$/i.test(k));
  const bFn = keys.find((k) => /bytes_?per_?pixel$/i.test(k));
  if (!wFn || !hFn) return null;
  const bpp = bFn ? exports[bFn]() : 4;
  return new Uint8Array(exports.memory.buffer, ptr, exports[wFn]() * exports[hFn]() * bpp);
}

const hash = (u8) => crypto.createHash('sha256').update(u8).digest('hex').slice(0, 16);

/** 统计颜色分布，用来判断画面是否真有内容（不是一片底色）。 */
function palette(u8) {
  const hist = new Map();
  for (let i = 0; i < u8.length; i += 4) {
    const k = (u8[i] << 16) | (u8[i + 1] << 8) | u8[i + 2];
    hist.set(k, (hist.get(k) || 0) + 1);
  }
  const sorted = [...hist.entries()].sort((a, b) => b[1] - a[1]);
  return {
    colors: sorted.length,
    top: sorted.slice(0, 3).map(([k, c]) => ({ rgb: [(k >>> 16) & 255, (k >>> 8) & 255, k & 255], pixels: c })),
  };
}

async function check(file) {
  const { bytes, imports, exports } = await instantiate(file);
  const fns = Object.keys(exports).filter((n) => typeof exports[n] === 'function');
  const fb = fbBytes(exports);
  const tick = fns.find((n) => /^(game_)?(tick|step|update|frame|run)$/i.test(n));
  const reset = fns.find((n) => /^(game_)?(reset|init|new|new_game|start|restart)$/i.test(n));
  if (reset) exports[reset]();
  const first = fb ? hash(fb) : null;
  const states = new Set([first]);
  if (tick) {
    for (let i = 0; i < 40; i += 1) {
      // ctl 的 tick 是时间驱动的，不喂 dt 就不会动；两种签名都兼容。
      if (exports[tick].length >= 1) exports[tick](exports.step_ms ? exports.step_ms() + 1 : 16);
      else exports[tick]();
      if (fb) states.add(hash(fb));
    }
  }
  return {
    file: path.relative(path.join(HERE, '..'), file).replace(/\\/g, '/'),
    wasmBytes: bytes.length,
    imports: imports.map((i) => i.module + '.' + i.name),
    exports: fns.sort(),
    memoryPages: exports.memory ? exports.memory.buffer.byteLength / 65536 : null,
    framebufferBytes: fb ? fb.length : null,
    firstFrame: first,
    distinctFrames: states.size,
    palette: fb ? palette(fb) : null,
  };
}

(async () => {
  const json = process.argv.includes('--json');
  const explicit = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const targets = explicit.length ? explicit.map((p) => path.resolve(p)) : DEFAULT_TARGETS;
  const out = [];
  for (const t of targets) {
    const r = await check(t);
    out.push(r);
    if (!json) {
      console.log('\n=== ' + r.file);
      console.log(JSON.stringify(r, null, 1));
    }
  }
  if (json) {
    console.log(JSON.stringify({ checkedAt: new Date().toISOString(), modules: out }, null, 2));
  } else {
    const ok = out.every((r) => r.imports.length === 0 && r.distinctFrames > 1 && r.framebufferBytes > 0);
    console.log('\nBLACKBOX (零 import + 帧缓冲真的在变 + 有像素内容): ' + (ok ? 'PASS' : 'CHECK NEEDED'));
  }
})().catch((e) => { console.error('FAILED:', e && e.message); process.exit(1); });

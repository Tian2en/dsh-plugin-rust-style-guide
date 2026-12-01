'use strict';
// 独立「自动玩家」：不依赖两组自带的测试脚本，按各自 README 的 ABI 直接驱动 wasm，
// 验证「能吃分 / 会结束 / 能重开」。全程只用线性内存 + 导出函数，不读 target/。
//
// 用法（在本目录）：node play.js [--json]
const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const FILES = {
  exp: path.join(HERE, '..', 'exp', 'rust-snake.html'),
  ctl: path.join(HERE, '..', 'ctl', 'snake.html'),
};

const OPP = { 0: 2, 2: 0, 1: 3, 3: 1 }; // 0上 1右 2下 3左

/** 贪心寻路：朝食物走，避免 180° 掉头。 */
function greedy(head, food, current) {
  const dx = food[0] - head[0];
  const dy = food[1] - head[1];
  const candidates = [];
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx > 0) candidates.push(1); else if (dx < 0) candidates.push(3);
    if (dy > 0) candidates.push(2); else if (dy < 0) candidates.push(0);
  } else {
    if (dy > 0) candidates.push(2); else if (dy < 0) candidates.push(0);
    if (dx > 0) candidates.push(1); else if (dx < 0) candidates.push(3);
  }
  for (const c of candidates) if (c !== OPP[current]) return c;
  return current;
}

const GAMES = {
  exp: {
    file: FILES.exp,
    init: (e) => e.game_init(),
    tick: (e) => { e.game_tick(); e.game_render(); },
    setDir: (e, d) => e.game_set_direction(d),
    head: (e) => [e.game_head_x(), e.game_head_y()],
    food: (e) => [e.game_food_x(), e.game_food_y()],
    score: (e) => e.game_score(),
    phase: (e) => e.game_phase(), // 0 运行中，1 已结束
    restart: (e) => e.game_key(4),
    len: (e) => e.game_length(),
    speed: (e) => e.game_tick_interval_ms(),
    top: (e) => e.game_top_score(),
  },
  ctl: {
    file: FILES.ctl,
    init: (e) => e.new_game(),
    // ctl 的 tick 是时间驱动的，必须喂 dt_ms，否则累加器不前进（本项目踩过的坑）
    tick: (e) => e.tick(e.step_ms() + 1),
    setDir: (e, d) => e.set_dir(d),
    head: (e) => [e.head_x(), e.head_y()],
    food: (e) => [e.food_x(), e.food_y()],
    score: (e) => e.score(),
    phase: (e) => (e.status() === 1 ? 1 : 0), // status: 0 运行 / 1 结束 / 2 暂停
    restart: (e) => e.key(82), // 'R'
    len: (e) => e.snake_len(),
    speed: (e) => e.step_ms(),
    top: (e) => e.best(),
  },
};

function extractWasm(html) {
  const direct = html.match(/atob\(\s*['"`]([A-Za-z0-9+/=\s]{2000,})['"`]\s*\)/);
  if (direct) return Buffer.from(direct[1].replace(/\s+/g, ''), 'base64');
  const blobs = html.match(/[A-Za-z0-9+/]{2000,}={0,2}/g) || [];
  blobs.sort((a, b) => b.length - a.length);
  if (!blobs.length) throw new Error('no base64 wasm payload found in ' + html);
  return Buffer.from(blobs[0], 'base64');
}

async function main() {
  const json = process.argv.includes('--json');
  const results = {};
  for (const [name, g] of Object.entries(GAMES)) {
    const bytes = extractWasm(fs.readFileSync(g.file, 'utf8'));
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const e = instance.exports;
    g.init(e);
    const start = { score: g.score(e), len: g.len(e), head: g.head(e), stepMs: g.speed(e) };
    let current = 1;
    let ticks = 0;
    let eaten = 0;
    let score = start.score;
    const eatTrace = [];
    for (; ticks < 4000; ticks += 1) {
      if (g.phase(e) === 1) break;
      const d = greedy(g.head(e), g.food(e), current);
      if (d !== current) { g.setDir(e, d); current = d; }
      g.tick(e);
      const s = g.score(e);
      if (s > score) {
        eaten += 1;
        score = s;
        eatTrace.push({ tick: ticks, score: s, len: g.len(e), stepMs: g.speed(e) });
      }
    }
    const endPhase = g.phase(e);
    let restarted = null;
    if (endPhase === 1) { g.restart(e); restarted = { phase: g.phase(e), score: g.score(e), len: g.len(e) }; }
    results[name] = {
      file: path.relative(path.join(HERE, '..'), g.file).replace(/\\/g, '/'),
      wasmBytes: bytes.length, start, eaten, score: score, ticksPlayed: ticks,
      endPhase, restarted, topScore: g.top(e), eatTrace,
    };
    if (!json) {
      console.log('\n=== ' + name);
      console.log(JSON.stringify(results[name], null, 1));
    }
  }
  const ok = Object.values(results).every((r) => r.eaten >= 2 && r.endPhase === 1 && r.restarted && r.restarted.phase === 0);
  if (json) {
    console.log(JSON.stringify({ checkedAt: new Date().toISOString(), playability: ok ? 'PASS' : 'FAIL', results }, null, 2));
  } else {
    console.log('\nPLAYABILITY (吃≥2个 + 会结束 + 能重开): ' + (ok ? 'PASS' : 'CHECK NEEDED'));
  }
  process.exit(ok ? 0 : 1);
}

main().catch((e) => { console.error('FAILED:', e && e.stack); process.exit(1); });

'use strict';
// 用 Chrome DevTools Protocol 打开页面、真的派发按键、抓中间画面——证明「在真浏览器里能操作」。
// 不依赖任何 npm 包：Node 26 自带全局 WebSocket + fetch。
const fs = require('fs');
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');

const CHROME = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333 + Math.floor(Math.random() * 200);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const html = process.argv[2];
  const out = process.argv[3];
  const holdMs = Number(process.argv[4] || 600);
  const profile = path.join(os.tmpdir(), 'cdp-' + Math.random().toString(36).slice(2));
  const child = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--disable-extensions',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--window-size=760,900', 'about:blank',
  ], { stdio: 'ignore' });

  let target = null;
  for (let i = 0; i < 60 && !target; i += 1) {
    await sleep(250);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch { /* not up yet */ }
  }
  if (!target) throw new Error('chrome devtools never came up');

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  let nextId = 1;
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  };
  const send = (method, params = {}) => new Promise((res) => {
    const id = nextId++;
    pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  const url = new URL('file:///' + path.resolve(html).replace(/\\/g, '/')).href;
  await send('Page.navigate', { url });
  await sleep(1500);

  const KEYS = {
    ArrowUp: { code: 'ArrowUp', key: 'ArrowUp', vk: 38 },
    ArrowDown: { code: 'ArrowDown', key: 'ArrowDown', vk: 40 },
    ArrowLeft: { code: 'ArrowLeft', key: 'ArrowLeft', vk: 37 },
    ArrowRight: { code: 'ArrowRight', key: 'ArrowRight', vk: 39 },
  };
  const press = async (name) => {
    const k = KEYS[name];
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk, key: k.key, code: k.code });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk, key: k.key, code: k.code });
  };

  // 先点一下画布拿焦点，再按一串方向键（保证蛇往内圈走、活得久一点）
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 380, y: 450, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 380, y: 450, button: 'left', clickCount: 1 });
  const script = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
  for (let round = 0; round < 3; round += 1) {
    for (const k of script) { await press(k); await sleep(holdMs); }
  }
  await sleep(300);

  // 读页面状态：确认主循环真的在跑
  const probe = await send('Runtime.evaluate', {
    expression: `(() => {
      const c = document.querySelector('canvas');
      const t = document.body.innerText.replace(/\\s+/g,' ').slice(0,200);
      return JSON.stringify({ hasCanvas: !!c, w: c && c.width, h: c && c.height, text: t });
    })()`,
    returnByValue: true,
  });
  console.log('page probe:', probe.result && probe.result.result && probe.result.result.value);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  if (!shot.result || !shot.result.data) throw new Error('no screenshot data');
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', out, fs.statSync(out).size, 'bytes');

  ws.close();
  child.kill();
  await sleep(300);
}

main().then(() => process.exit(0)).catch((e) => { console.error('FAILED:', e && e.message); process.exit(1); });

// Petit pilote CDP sans dépendance : capture d'écrans réels (animations GSAP incluses).
// Usage : node outputs/ui-shot.mjs <baseUrl> <outDir>
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] ?? 'http://localhost:4200';
const OUT = process.argv[3] ?? 'C:/Users/MSI/Desktop/projet spring boot/outputs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTarget(url) {
  const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
  let target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!target) {
    const res = await fetch(`http://127.0.0.1:9222/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
    target = await res.json();
  }
  return target;
}

const target = await getTarget(`${BASE}/login`);
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});

let nextId = 1;
const pending = new Map();
const consoleErrors = [];
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
    return;
  }
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    consoleErrors.push(`[console.${msg.params.type}] ${msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ')}`);
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    consoleErrors.push(`[log] ${msg.params.entry.text} ${msg.params.entry.url ?? ''}`);
  }
};

function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function shoot(name) {
  const res = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  if (res.error) throw new Error(JSON.stringify(res.error));
  writeFileSync(join(OUT, name), Buffer.from(res.result.data, 'base64'));
  console.log(`saved ${name}`);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

await send('Page.navigate', { url: `${BASE}/login` });
await sleep(1500);
await send('Runtime.evaluate', { expression: "localStorage.setItem('ui_theme_mode','light')" });
await send('Page.reload');
await sleep(3500);
await shoot('ui-login-light.png');

await send('Runtime.evaluate', { expression: "localStorage.setItem('ui_theme_mode','dark')" });
await send('Page.reload');
await sleep(3500);
await shoot('ui-login-dark.png');

await send('Runtime.evaluate', { expression: "localStorage.setItem('ui_theme_mode','light')" });
await send('Page.reload');
await sleep(3000);

const mobile = await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: true });
if (!mobile.error) {
  await sleep(1200);
  await shoot('ui-login-mobile.png');
}

console.log(consoleErrors.length ? `CONSOLE ISSUES:\n${consoleErrors.join('\n')}` : 'no console errors/warnings');
ws.close();
process.exit(0);

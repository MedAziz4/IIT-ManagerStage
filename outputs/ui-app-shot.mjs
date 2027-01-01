// Capture la coque authentifiée (navbar haute + gabarits) sans identifiants réels :
// les appels /api/* sont interceptés en CDP et répondent un JSON vide.
// Usage : node outputs/ui-app-shot.mjs <baseUrl> <outDir>
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] ?? 'http://localhost:4200';
const OUT = process.argv[3] ?? 'C:/Users/MSI/Desktop/projet spring boot/outputs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const EMPTY_PAGE = {
  content: [],
  totalElements: 0,
  totalPages: 0,
  number: 0,
  size: 10,
  first: true,
  last: true,
  empty: true,
};
const STATS = { total: 4, planned: 1, inProgress: 2, completed: 1, entreprisesRepresented: 3 };
const COMPANIES = {
  ...EMPTY_PAGE,
  totalElements: 4,
  empty: false,
  content: [
    { id: 1, raisonSociale: 'TechNova', adresse: 'Sfax, Tunisie', secteurActivite: 'Informatique', contactNom: 'Amine Ben Ali', contactEmail: 'amine@technova.tn', contactTelephone: '+216 20 111 111', active: true },
    { id: 2, raisonSociale: 'DataPlus', adresse: 'Tunis, Tunisie', secteurActivite: "Technologies de l'information", contactNom: 'Salma Trabelsi', contactEmail: 'salma@dataplus.tn', contactTelephone: '+216 20 222 222', active: true },
    { id: 3, raisonSociale: 'WebSolutions', adresse: 'Sousse, Tunisie', secteurActivite: 'Développement web', contactNom: 'Youssef Mansour', contactEmail: 'youssef@websolutions.tn', contactTelephone: '', active: false },
    { id: 4, raisonSociale: 'Innovatech', adresse: 'Monastir, Tunisie', secteurActivite: 'Conseil informatique', contactNom: 'Meriem Gharbi', contactEmail: 'meriem@innovatech.tn', contactTelephone: '+216 20 444 444', active: true },
  ],
};
const USERS = {
  ...EMPTY_PAGE,
  totalElements: 3,
  empty: false,
  content: [
    { id: 11, email: 'aziz.prof@iit.tn', nom: 'Essid', prenom: 'Mohamed Aziz', role: 'ENSEIGNANT', active: true, userType: 'TEACHER', department: 'INFORMATIQUE' },
    { id: 12, email: 'salem.etu@iit.tn', nom: 'Salem', prenom: 'Rania', role: 'ETUDIANT', active: true, userType: 'STUDENT', department: 'INFORMATIQUE', matricule: '22100123' },
    { id: 13, email: 'admin@iit.tn', nom: 'Direction', prenom: 'Service PFA', role: 'ADMIN_IT', active: false, userType: 'ADMIN', department: 'ADMINISTRATION' },
  ],
};

const fakeUser = {
  id: 9001,
  email: 'controle.visuel@iit.tn',
  nom: 'Visuel',
  prenom: 'Contrôle',
  role: 'ADMIN_IT',
  active: true,
  userType: 'ADMIN',
  department: 'INFORMATIQUE',
};

const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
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
    pending.get(msg.id)(msg); if (msg.error) console.log("SEND_ERR", JSON.stringify(msg.error));
    pending.delete(msg.id);
    return;
  }
  if (msg.method === 'Fetch.requestPaused') {
    const url = msg.params.request.url;
    if (!url.includes('/api/')) {
      send('Fetch.continueRequest', { requestId: msg.params.requestId });
      return;
    }
    if (msg.params.request.method === 'OPTIONS') {
      send('Fetch.fulfillRequest', {
        requestId: msg.params.requestId,
        responseCode: 204,
        responseHeaders: [
          { name: 'Access-Control-Allow-Origin', value: '*' },
          { name: 'Access-Control-Allow-Methods', value: 'GET, POST, PUT, PATCH, DELETE, OPTIONS' },
          { name: 'Access-Control-Allow-Headers', value: 'authorization, content-type' },
        ],
      });
      return;
    }
    let payload = EMPTY_PAGE;
    if (url.includes('statistique')) payload = STATS;
    else if (url.includes('/entreprises')) payload = COMPANIES;
    else if (url.includes('/users')) payload = USERS;
    send('Fetch.fulfillRequest', {
      requestId: msg.params.requestId,
      responseCode: 200,
      responseHeaders: [
        { name: 'Content-Type', value: 'application/json' },
        { name: 'Access-Control-Allow-Origin', value: '*' },
      ],
      body: Buffer.from(JSON.stringify({ data: payload, message: 'ok' })).toString('base64'),
    });
    return;
  }
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    consoleErrors.push(`[console.${msg.params.type}] ${msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ')}`);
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
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });

await send('Page.navigate', { url: `${BASE}/login` });
await sleep(1200);
await send('Runtime.evaluate', {
  expression: `localStorage.setItem('auth_user', ${JSON.stringify(JSON.stringify(fakeUser))}); localStorage.setItem('auth_token', 'controle-visuel'); localStorage.setItem('ui_theme_mode', 'light');`,
});

for (const [path, name] of [
  ['/stages', 'ui-app-stages.png'],
  ['/entreprises', 'ui-app-entreprises.png'],
  ['/users', 'ui-app-users.png'],
]) {
  await send('Page.navigate', { url: BASE + path });
  await sleep(3000);
  await shoot(name);
}

await send('Runtime.evaluate', { expression: "localStorage.setItem('ui_theme_mode','dark')" });
await send('Page.navigate', { url: `${BASE}/stages` });
await sleep(3000);
await shoot('ui-app-stages-dark.png');
await send('Page.navigate', { url: BASE + '/entreprises' });
await sleep(3000);
await shoot('ui-app-entreprises-dark.png');

await send('Runtime.evaluate', { expression: "localStorage.setItem('ui_theme_mode','light')" });
await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: true });
await send('Page.navigate', { url: BASE + '/stages' });
await sleep(3000);
await shoot('ui-app-mobile.png');
await send('Runtime.evaluate', { expression: "document.querySelector('.navbar-burger')?.click()" });
await sleep(900);
await shoot('ui-app-mobile-menu.png');

await send('Runtime.evaluate', { expression: "localStorage.removeItem('auth_user'); localStorage.removeItem('auth_token');" });
console.log(consoleErrors.length ? `CONSOLE ISSUES:\n${consoleErrors.join('\n')}` : 'no console errors/warnings');
ws.close();
process.exit(0);

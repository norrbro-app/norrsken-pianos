/* Ouvre Norrsken et vérifie qu'il démarre vraiment.
   node test/navigateur.mjs
   Nécessite Playwright : npm install playwright */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.error('Playwright manque. Installe-le, puis relance : npm install playwright');
  process.exit(1);
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  let file = path.join(root, u === '/' ? 'index.html' : u);
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); res.end('absent'); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(buf);
  });
});

await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const port = server.address().port;
const erreurs = [];
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => erreurs.push(e.message));
  page.on('requestfailed', r => erreurs.push('réseau ' + r.url()));
  const bad = [];
  page.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  await page.goto('http://127.0.0.1:' + port + '/', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForFunction(() => document.getElementById('pan')?.innerHTML.length > 200, null, { timeout: 8000 });
  const etat = await page.evaluate(() => ({
    pan: document.getElementById('pan').innerHTML.length,
    texte: document.getElementById('pan').innerText.slice(0, 400),
    lire: typeof Reg?.lire,
    zip: typeof Reg?.zip,
    amorce: typeof Reg?.amorce,
    piano: typeof NordPiano?.lire,
    apercu: typeof NordPiano?.apercu,
    nsmp: typeof NordSample?.decodeNsmp,
    importer: typeof Norrsken?.importer,
    accept: document.getElementById('fn')?.accept || '',
  }));
  console.log(JSON.stringify(etat, null, 2));
  const faut = [];
  if (etat.pan < 200) faut.push('façade vide');
  if (!/Piano|Orgue|ORGAN|MASTER|Tirette/i.test(etat.texte)) faut.push('aucun réglage visible : ' + etat.texte.slice(0, 80));
  for (const k of ['lire', 'zip', 'amorce', 'piano', 'apercu', 'nsmp', 'importer']) if (etat[k] !== 'function') faut.push(k + ' = ' + etat[k]);
  for (const ext of ['.npno', '.nsmp', '.ns4b', '.zip']) if (!etat.accept.includes(ext)) faut.push('import sans ' + ext);
  await page.click('#nav button[data-go="pia"]');
  await page.waitForTimeout(400);
  const piano = await page.locator('#pan').innerText();
  if (!/Piano|queue|droit|Tines/i.test(piano)) faut.push('section Piano vide');
  if (bad.length) faut.push('réponses ' + bad.join(', '));
  if (erreurs.length) faut.push('erreurs ' + erreurs.join(' | '));
  await page.screenshot({ path: path.join(os.tmpdir(), 'norrsken-ok.png') });
  if (faut.length) { console.error(faut.join('\n')); process.exitCode = 1; }
  else console.log('navigateur : Norrsken démarre');
} finally {
  await browser.close();
  server.close();
}

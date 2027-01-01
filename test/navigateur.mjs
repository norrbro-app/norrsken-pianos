/* Ouvre Norrsken et vérifie qu'il démarre vraiment.
   node test/navigateur.mjs
   Nécessite Playwright : npm install playwright */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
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

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json', '.ns4b': 'application/octet-stream' };
let backupZip = null;

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  if (u === '/backup-test.ns4b' && backupZip) {
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(backupZip);
    return;
  }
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
  const u16b = n => Buffer.from([n & 255, (n >> 8) & 255]);
  const u32b = n => Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]);
  const be16 = (b, o, v) => { b[o] = (v >> 8) & 255; b[o + 1] = v & 255; };
  const be32 = (b, o, v) => { b[o] = (v >>> 24) & 255; b[o + 1] = (v >>> 16) & 255; b[o + 2] = (v >>> 8) & 255; b[o + 3] = v & 255; };
  const debut = 0x18, channels = 1, block = 511 * 2, dirEnd = 0x732 + 118, first = Math.ceil((dirEnd + 192) / block) * block - 192, frames = 100;
  const npno = new Uint8Array(debut + first + block + 2);
  npno.set([0x43, 0x42, 0x49, 0x4e], 0); npno.set([0x6e, 0x70, 0x6e, 0x6f], 8);
  const body = npno.subarray(debut); body.set([0x43, 0x4e, 0x53, 0x50], 0);
  be16(body, 4, 0x400); be16(body, 0x61c, 0x400); be16(body, 0x61e, channels); be16(body, 0x620, 1); be16(body, 0x622, 1);
  for (let i = 0; i < 'Test Grand'.length; i++) body[0x1c + i] = 'Test Grand'.charCodeAt(i);
  be32(body, 0x732 + 6, frames); be16(body, 0x732 + 0x0a, 1); body[first] = 0; body[first + 1] = 16;
  const entree = (name, data, method) => {
    const nb = Buffer.from(name), brut = Buffer.from(data), crc = zlib.crc32(brut) >>> 0, comp = method === 8 ? zlib.deflateRawSync(brut) : brut;
    return { nb, crc, method, comp, brut, local: Buffer.concat([u32b(0x04034b50), u16b(20), u16b(0), u16b(method), u16b(0), u16b(0), u32b(crc), u32b(comp.length), u32b(brut.length), u16b(nb.length), u16b(0), nb, comp]) };
  };
  const entries = [entree('samples/Gros.nsmp', Buffer.alloc(5 * 1024 * 1024 + 10, 7), 0), entree('pianos/Test Grand.npno', npno, 0), entree('notes/a.txt', Buffer.from('bonjour-norrsken'), 8)];
  let off = 0; const locals = [], cds = [];
  for (const e of entries) { locals.push(e.local); cds.push(Buffer.concat([u32b(0x02014b50), u16b(20), u16b(20), u16b(0), u16b(e.method), u16b(0), u16b(0), u32b(e.crc), u32b(e.comp.length), u32b(e.brut.length), u16b(e.nb.length), u16b(0), u16b(0), u16b(0), u16b(0), u32b(0), u32b(off), e.nb])); off += e.local.length; }
  const cd = Buffer.concat(cds);
  backupZip = Buffer.concat([...locals, cd, u32b(0x06054b50), u16b(0), u16b(0), u16b(entries.length), u16b(entries.length), u32b(cd.length), u32b(off), u16b(0)]);
  const ouvert = await page.evaluate(async () => {
    const r = await fetch('/backup-test.ns4b');
    const u = new Uint8Array(await r.arrayBuffer());
    const file = new File([u], 'backup-test.ns4b');
    let pas = 0; const orig = Reg.corps;
    Reg.corps = (f, e, p) => orig(f, e, async (o, n) => { pas++; if (p) await p(o, n); });
    Reg.GROS = 100;
    const t0 = performance.now();
    await Norrsken.importer([file]);
    const txt = [...await Reg.zip(file)].find(e => e.name.endsWith('.txt'));
    return {
      pas, ms: Math.round(performance.now() - t0),
      journal: document.getElementById('ouv-j')?.innerText || '',
      etape: document.getElementById('ouv-e')?.textContent || '',
      ouvert: !!document.getElementById('dlg')?.open,
      barre: document.getElementById('ouv-p')?.value,
      amorce: new TextDecoder().decode(await Reg.amorce(file, txt, 4)),
      texte: new TextDecoder().decode(await orig(file, txt)),
    };
  });
  console.log('ouverture', JSON.stringify({ pas: ouvert.pas, ms: ouvert.ms, etape: ouvert.etape, barre: ouvert.barre, amorce: ouvert.amorce, journal: ouvert.journal.split('\n') }));
  if (!ouvert.ouvert) faut.push('le journal d\'ouverture s\'est fermé');
  if (ouvert.pas < 2) faut.push('lecture pas découpée (' + ouvert.pas + ')');
  if (ouvert.ms > 20000) faut.push('ouverture trop longue : ' + ouvert.ms + ' ms');
  if (!/Catalogue/.test(ouvert.journal)) faut.push('journal sans catalogue');
  if (!/Test Grand — piano prêt/.test(ouvert.journal)) faut.push('le piano partiel n\'est pas arrivé au bout');
  if (!/Échec — Gros\.nsmp/.test(ouvert.journal)) faut.push('l\'échec du sample n\'est pas affiché');
  if (/^Démarrage/.test(ouvert.etape)) faut.push('resté au démarrage');
  if (ouvert.amorce !== 'bonj' || ouvert.texte !== 'bonjour-norrsken') faut.push('dégonflage ' + ouvert.amorce + ' / ' + ouvert.texte);
  if (bad.length) faut.push('réponses ' + bad.join(', '));
  if (erreurs.length) faut.push('erreurs ' + erreurs.join(' | '));
  await page.screenshot({ path: path.join(os.tmpdir(), 'norrsken-ok.png') });
  if (faut.length) { console.error(faut.join('\n')); process.exitCode = 1; }
  else console.log('navigateur : Norrsken démarre');
} finally {
  await browser.close();
  server.close();
}

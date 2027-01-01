/* Vérifie que les morceaux se recollent comme dans le navigateur.
   À lancer depuis la racine du site : node test/verifier.mjs
   Échoue si une ligne de base64 est encore coupée par le point-virgule automatique. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const attendu = {
  __R: { chars: 50779, sha: '73c4a8c8d026c58e9f09c5387f273916dd37051de0f60390c5cb7efe5abf5fc8', marques: ['function lire', 'function zip', 'globalThis.Reg', 'amorce', 'morceau', 'PIA'] },
  __A: { chars: 136703, sha: '3f8f08f74f7a81c70933e8846d7f266bc9b4510337dae127a3a76e99648ac57f', marques: ['decoderPiano', 'bibliothequeNord', 'samplesArchive', 'pianoOuvert', 'ouvEtape', 'serviceWorker', 'choisirDossier', 'sonDuDossier', 'norrsken-dossier'] },
};

function echec(m) { console.error('ÉCHEC ' + m); process.exitCode = 1; }

function fichiers(prefix, n) {
  return Array.from({ length: n }, (_, i) => path.join(root, 'z', prefix + String(i).padStart(2, '0') + '.js'));
}

function controleLignes(file) {
  const lines = fs.readFileSync(file, 'utf8').replace(/\n+$/, '').split('\n');
  if (!/^\s*self\.__[RA]=\(self\.__[RA]\|\|""\)\+$/.test(lines[0])) echec(file + ' : entête sans +');
  const suite = lines.slice(1);
  suite.forEach((line, i) => {
    const dernier = i === suite.length - 1;
    if (dernier) {
      if (!line.endsWith('";')) echec(path.basename(file) + ' : dernière ligne non fermée');
    } else if (!line.endsWith('"+')) {
      echec(path.basename(file) + ' ligne ' + (i + 2) + ' : le navigateur couperait cette ligne');
    }
  });
}

function charger(liste, cle) {
  const ctx = { self: {} };
  vm.createContext(ctx);
  for (const file of liste) vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: path.basename(file) });
  const b64 = ctx.self[cle];
  if (typeof b64 !== 'string' || !b64) echec(cle + ' vide');
  return Buffer.from(b64, 'base64').toString('utf8');
}

const lots = [['r', 23, '__R'], ['a', 62, '__A']];
for (const [prefix, n, cle] of lots) {
  const liste = fichiers(prefix, n);
  for (const f of liste) controleLignes(f);
  const src = charger(liste, cle);
  const a = attendu[cle];
  if (src.length !== a.chars) echec(cle + ' : ' + src.length + ' caractères, attendu ' + a.chars);
  const sha = crypto.createHash('sha256').update(src).digest('hex');
  if (sha !== a.sha) echec(cle + ' : empreinte ' + sha);
  for (const m of a.marques) if (!src.includes(m)) echec(cle + ' : manque « ' + m + ' »');
  new vm.Script(src, { filename: cle + '.js' });
  console.log('ok', cle, src.length, sha.slice(0, 12));
}

const g = { console };
vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(root, 'npno.js'), 'utf8'), g, { filename: 'npno.js' });
vm.runInContext(fs.readFileSync(path.join(root, 'nsmp.js'), 'utf8'), g, { filename: 'nsmp.js' });
for (const [nom, fn] of [['NordPiano.lire', g.NordPiano?.lire], ['NordPiano.carte', g.NordPiano?.carte], ['NordPiano.noteAt', g.NordPiano?.noteAt], ['NordPiano.decoder', g.NordPiano?.decoder], ['NordPiano.apercu', g.NordPiano?.apercu], ['NordSample.decodeNsmp', g.NordSample?.decodeNsmp]]) {
  if (typeof fn !== 'function') echec(nom + ' absent');
  else console.log('ok', nom);
}
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
if (!html.includes('z/rd.js?v=20270101g') || !html.includes('z/ad.js?v=20270101g') || !html.includes('z/r22.js?v=20270101g') || !html.includes('z/a61.js?v=20270101g')) echec('index.html ne pointe pas vers les morceaux recollés');
if (html.includes('20261231h')) echec('index.html garde l\'ancienne version en cache');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
if (!sw.includes("const C='norrsken-13'")) echec('le service worker garde l\'ancien cache');
if (!sw.includes('z/r22.js') || !sw.includes('z/a61.js')) echec('le service worker oublie un morceau');

const u16b = n => Buffer.from([n & 255, (n >> 8) & 255]);
const u32b = n => Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]);
const be16 = (b, o, v) => { b[o] = (v >> 8) & 255; b[o + 1] = v & 255; };
const be32 = (b, o, v) => { b[o] = (v >>> 24) & 255; b[o + 1] = (v >>> 16) & 255; b[o + 2] = (v >>> 8) & 255; b[o + 3] = v & 255; };
function pianoSynthetique() {
  const debut = 0x18, channels = 1, block = 511 * 2 * channels, count = 1;
  const dirEnd = 0x732 + count * 118, biased = dirEnd + 192, first = Math.ceil(biased / block) * block - 192, frames = 100;
  const file = new Uint8Array(debut + first + block + 2);
  file.set([0x43, 0x42, 0x49, 0x4e], 0);
  file.set([0x6e, 0x70, 0x6e, 0x6f], 8);
  const body = file.subarray(debut);
  body.set([0x43, 0x4e, 0x53, 0x50], 0);
  be16(body, 4, 0x400); be16(body, 0x61c, 0x400); be16(body, 0x61e, channels); be16(body, 0x620, count); be16(body, 0x622, 1);
  const nom = 'Test Grand';
  for (let i = 0; i < nom.length; i++) body[0x1c + i] = nom.charCodeAt(i);
  be32(body, 0x732 + 6, frames); be16(body, 0x732 + 0x0a, 1);
  body[first] = 0; body[first + 1] = 16;
  return { file, debut, first, frames, block, dirEnd };
}
function entreeZip(name, data, method) {
  const nb = Buffer.from(name), brut = Buffer.from(data), crc = zlib.crc32(brut) >>> 0;
  const comp = method === 8 ? zlib.deflateRawSync(brut) : brut;
  const local = Buffer.concat([u32b(0x04034b50), u16b(20), u16b(0), u16b(method), u16b(0), u16b(0), u32b(crc), u32b(comp.length), u32b(brut.length), u16b(nb.length), u16b(0), nb, comp]);
  return { nb, crc, method, comp, brut, local };
}
function zipFichier(entries) {
  let off = 0; const locals = [], cds = [];
  for (const e of entries) {
    locals.push(e.local);
    cds.push(Buffer.concat([u32b(0x02014b50), u16b(20), u16b(20), u16b(0), u16b(e.method), u16b(0), u16b(0), u32b(e.crc), u32b(e.comp.length), u32b(e.brut.length), u16b(e.nb.length), u16b(0), u16b(0), u16b(0), u16b(0), u32b(0), u32b(off), e.nb]));
    off += e.local.length;
  }
  const cd = Buffer.concat(cds);
  return Buffer.concat([...locals, cd, u32b(0x06054b50), u16b(0), u16b(0), u16b(entries.length), u16b(entries.length), u32b(cd.length), u32b(off), u16b(0)]);
}
function fauxFichier(buf, name) {
  const u = Buffer.from(buf);
  return { name, size: u.length, slice(a, b) { const c = Buffer.from(u.subarray(a, b ?? u.length)); return { arrayBuffer: async () => c.buffer.slice(c.byteOffset, c.byteOffset + c.byteLength) }; } };
}
const piano = pianoSynthetique();
try {
  g.NordPiano.carte(piano.file.subarray(0, piano.debut + 1900));
  echec('une carte incomplète aurait dû demander la suite');
} catch (e) {
  if (e.besoin !== piano.debut + piano.dirEnd) echec('besoin de répertoire : ' + e.besoin);
  else console.log('ok répertoire incomplet signalé');
}
const carte = g.NordPiano.carte(piano.file);
const ou = g.NordPiano.noteAt(carte, carte.strokes[0]);
if (carte.name !== 'Test Grand' || carte.strokes.length !== 1 || ou.off !== piano.debut + piano.first || ou.len !== piano.block) echec('carte ou noteAt incorrect');
const partiel = g.NordPiano.decoder(piano.file.subarray(ou.off, ou.off + ou.len), { ...carte.strokes[0], audioAt: 0 }, carte.channels, 1);
const complet = g.NordPiano.lire(piano.file);
const entier = g.NordPiano.decoder(complet.body, complet.strokes[0], complet.channels, 1);
if (partiel.l.length !== piano.frames || entier.l.length !== piano.frames || partiel.l.some((v, i) => v !== entier.l[i])) echec('la note lue à part ne correspond pas');
else console.log('ok note de piano lue sans le reste du fichier');

const srcR = charger(fichiers('r', 23), '__R');
const regCtx = { console, TextDecoder, TextEncoder, structuredClone, ReadableStream, DecompressionStream };
vm.createContext(regCtx);
vm.runInContext(srcR, regCtx, { filename: 'reglages.js' });
const charge = zipFichier([
  entreeZip('samples/Gros.nsmp', Buffer.alloc(5 * 1024 * 1024 + 10, 7), 0),
  entreeZip('pianos/Test Grand.npno', piano.file, 0),
  entreeZip('notes/a.txt', Buffer.from('bonjour-norrsken'), 8),
]);
const faux = fauxFichier(charge, 'backup.ns4b');
const tout = await regCtx.Reg.zip(faux);
if (tout.length !== 3 || tout.some(e => e.lo == null || e.cs == null)) echec('catalogue zip');
let pas = 0;
const gros = await regCtx.Reg.corps(faux, tout.find(e => e.name.endsWith('.nsmp')), async () => { pas++; });
if (pas < 2 || gros.length !== 5 * 1024 * 1024 + 10 || gros[0] !== 7) echec('lecture par morceaux : ' + pas + ' / ' + gros.length);
else console.log('ok lecture par morceaux', pas);
if (typeof DecompressionStream === 'function') {
  const am = await regCtx.Reg.amorce(faux, tout.find(e => e.name.endsWith('.txt')), 4);
  const txt = await regCtx.Reg.corps(faux, tout.find(e => e.name.endsWith('.txt')));
  if (Buffer.from(am).toString() !== 'bonj' || Buffer.from(txt).toString() !== 'bonjour-norrsken') echec('dégonflage ' + Buffer.from(am) + ' / ' + Buffer.from(txt));
  else console.log('ok entrée compressée, amorce limitée');
} else console.log('pas de DecompressionStream dans ce node : dégonflage vérifié par le navigateur');

if (!process.exitCode) console.log('vérification des sources : tout est bon');

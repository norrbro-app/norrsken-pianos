/* Vérifie que les morceaux se recollent comme dans le navigateur.
   À lancer depuis la racine du site : node test/verifier.mjs
   Échoue si une ligne de base64 est encore coupée par le point-virgule automatique. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const attendu = {
  __R: { chars: 49560, sha: '9f6b8b4ddd03d006f83c7a9be063bb77a63985f3ba8b73d383da13f28fcaadaa', marques: ['function lire', 'function zip', 'globalThis.Reg', 'amorce', 'PIA'] },
  __A: { chars: 122967, sha: 'c5af717824208dc3e3c4d0b047ca1de300a00676c0ad8dd1d36e191a9e68b6d5', marques: ['decoderPiano', 'bibliothequeNord', 'samplesArchive', 'choisirNom', 'serviceWorker'] },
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

const lots = [['r', 22, '__R'], ['a', 55, '__A']];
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
for (const [nom, fn] of [['NordPiano.lire', g.NordPiano?.lire], ['NordPiano.decoder', g.NordPiano?.decoder], ['NordPiano.apercu', g.NordPiano?.apercu], ['NordSample.decodeNsmp', g.NordSample?.decodeNsmp]]) {
  if (typeof fn !== 'function') echec(nom + ' absent');
  else console.log('ok', nom);
}
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
if (!html.includes('z/rd.js?v=20261231h') || !html.includes('z/ad.js?v=20261231h')) echec('index.html ne pointe pas vers les morceaux recollés');
if (html.includes('20261231f')) echec('index.html garde l\'ancienne version en cache');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
if (!sw.includes("const C='norrsken-7'")) echec('le service worker garde l\'ancien cache');
if (!process.exitCode) console.log('vérification des sources : tout est bon');

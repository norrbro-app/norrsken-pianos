/* Pianos Nord (.npno). Décodeur dérivé de drawbar-format, John Moore, BSD 3-Clause.
   https://github.com/jmoo/drawbar — texte complet : LICENCE-drawbar.txt */
(() => {
  const DIRECTORY = 0x732, RECORD = 118, BLOCK_WORDS = 511, OVERLAP = 64, MAX_ORDER = 4, RATE = 35002;
  const BINOM = [[1], [1, 1], [1, 2, 1], [1, 3, 3, 1], [1, 4, 6, 4, 1]];
  const be16 = (b, o) => (b[o] << 8) | b[o + 1];
  const be32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const i16 = (b, o) => { const v = be16(b, o); return v >= 32768 ? v - 65536 : v; };
  const texte = (b, o, n) => {
    let e = o; while (e < o + n && b[e]) e++;
    return String.fromCharCode(...b.subarray(o, e)).trim();
  };
  function ouvrir(file, strict) {
    if (!file || file.length < 0x40 || String.fromCharCode(...file.subarray(0, 4)) !== "CBIN") throw Error("pas un fichier Nord");
    const gen = (file[4] | file[5] << 8 | file[6] << 16 | file[7] << 24) >>> 0;
    if (gen !== 0 && gen !== 1) throw Error("en-tête Nord inconnu");
    const tag = String.fromCharCode(...file.subarray(8, 12)).replace(/[\0 ]+$/g, "");
    if (tag !== "npno") throw Error("pas une bibliothèque piano");
    const debut = gen === 0 ? 0x18 : 0x2c;
    const fin = strict ? file.length - (gen === 0 ? 2 : 0) : file.length;
    if (fin <= debut + 0x40) throw Error("piano trop court");
    return { body: file.subarray(debut, fin), debut };
  }
  /* Répertoire seul : assez pour savoir quelles notes lire, sans tout le fichier. */
  function carteDepuis(body, debut, complet) {
    if (String.fromCharCode(...body.subarray(0, 4)) !== "CNSP") throw Error("flux piano illisible");
    const stream = be16(body, 4), echo = body.length > 0x61e ? be16(body, 0x61c) : -1;
    if (echo !== stream) throw Error("version de piano incohérente");
    const channels = be16(body, 0x61e);
    if (channels !== 1 && channels !== 2) throw Error("piano ni mono ni stéréo");
    const count = be16(body, 0x620);
    const counts = []; let sum = 0;
    for (let i = 0; i < 128; i++) { const n = be16(body, 0x622 + i * 2); counts.push(n); sum += n; }
    if (sum !== count) throw Error("répertoire de piano incohérent");
    const dirAt = DIRECTORY, dirEnd = DIRECTORY + count * RECORD;
    if (body.length < dirEnd) {
      const e = Error("en-tête de piano incomplet");
      e.besoin = debut + dirEnd;
      throw e;
    }
    const block = BLOCK_WORDS * 2 * channels;
    const biased = dirEnd + 192, first = Math.ceil(biased / block) * block - 192;
    const combo = texte(body, 0x1c, 32), cut = combo.indexOf("#");
    const name = (cut < 0 ? combo : combo.slice(0, cut)).trim();
    const variant = cut < 0 ? "" : combo.slice(cut + 1).trim();
    const keyMap = body.subarray(0x8c, 0x8c + 128);
    const gain = body[0x40c] > 127 ? body[0x40c] - 256 : body[0x40c];
    const strokes = []; let at = first;
    for (let note = 0, seen = 0; note < 128; note++) for (let k = 0; k < counts[note]; k++, seen++) {
      const rec = body.subarray(dirAt + seen * RECORD, dirAt + (seen + 1) * RECORD);
      const blocks = be16(rec, 0x0a), bytes = blocks * block;
      if (complet && at + bytes > body.length) throw Error("audio du piano tronqué");
      const seeds = [[0, 0, 0, 0], [0, 0, 0, 0]];
      for (let c = 0; c < 2; c++) for (let i = 0; i < 4; i++) seeds[c][i] = i16(rec, 0x0c + (c * 4 + i) * 2);
      const loopStart = be32(rec, 0x1c), loopLen = be32(rec, 0x20);
      const trim = i16(rec, 0x34);
      strokes.push({
        root: note, bank: rec[4], layer: rec[5], frames: be32(rec, 6), blocks, octets: bytes, seeds, trim,
        threshold: rec[0x74], audioAt: at, loop: loopLen && loopStart + loopLen < 4294967295 ? { start: loopStart, length: loopLen } : null
      });
      at += bytes;
    }
    return { version: stream >= 0x464 ? 6 : 5, channels, name, variant, gain, keyMap, strokes, body: complet ? body : null, bodyStart: debut };
  }
  /* Où lire une note dans le fichier, sans charger le reste du piano. */
  function noteAt(lib, stroke) {
    const off = (lib.bodyStart || 0) + (stroke.audioAt || 0);
    const len = stroke.octets >>> 0;
    return { off, len };
  }
  function carte(file) {
    const { body, debut } = ouvrir(file, false);
    return carteDepuis(body, debut, false);
  }
  function lire(file) {
    const { body, debut } = ouvrir(file, true);
    if (body.length <= DIRECTORY) throw Error("piano trop court");
    return carteDepuis(body, debut, true);
  }
  function apercu(file) {
    if (!file || file.length < 0x40) return null;
    if (String.fromCharCode(...file.subarray(0, 4)) !== "CBIN") return null;
    const gen = (file[4] | file[5] << 8 | file[6] << 16 | file[7] << 24) >>> 0;
    if (gen !== 0 && gen !== 1) return null;
    const tag = String.fromCharCode(...file.subarray(8, 12)).replace(/[\0 ]+$/g, "");
    if (tag !== "npno") return null;
    const debut = gen === 0 ? 0x18 : 0x2c;
    if (file.length < debut + 0x3c) return null;
    const body = file.subarray(debut);
    if (String.fromCharCode(...body.subarray(0, 4)) !== "CNSP") return null;
    const combo = texte(body, 0x1c, 32), cut = combo.indexOf("#");
    return { name: (cut < 0 ? combo : combo.slice(0, cut)).trim(), variant: cut < 0 ? "" : combo.slice(cut + 1).trim() };
  }
  function champ(words, width) {
    while (words.held < width) {
      const at = words.next * 2;
      if (at + 2 > words.raw.length) return null;
      const word = (words.raw[at] << 8) | words.raw[at + 1];
      words.reservoir += word * 2 ** words.held;
      words.held += 16; words.next++;
    }
    const span = 2 ** width, value = words.reservoir % span;
    words.reservoir = Math.floor(words.reservoir / span);
    words.held -= width;
    return value >= span / 2 ? value - span : value;
  }
  function predire(hist, order, residual) {
    let value = residual;
    for (let j = 1; j <= order; j++) {
      const term = BINOM[order][j] * hist[j - 1];
      value = j % 2 ? value + term : value - term;
    }
    hist.copyWithin(1, 0, MAX_ORDER - 1);
    hist[0] = value;
    return value;
  }
  /* Une note : échantillons signés 16 bits, sans le recouvrement entre blocs. */
  function decoder(body, stroke, channels, gain) {
    const ch = channels || 1, blockBytes = BLOCK_WORDS * 2 * ch;
    const audio = body.subarray(stroke.audioAt, stroke.audioAt + stroke.blocks * blockBytes);
    if (audio.length !== stroke.blocks * blockBytes) throw Error("note de piano incomplète");
    const frames = stroke.frames >>> 0;
    const most = stroke.blocks * (Math.floor(8 * (blockBytes - 2) / ch) - OVERLAP);
    if (!frames || frames > most) throw Error("longueur de note impossible");
    const out = [new Int16Array(frames)]; if (ch > 1) out.push(new Int16Array(frames));
    const hist = [0, 1].map(c => {
      const s = stroke.seeds[c], h = new Float64Array(MAX_ORDER);
      for (let j = 0; j < MAX_ORDER; j++) h[j] = s[MAX_ORDER - 1 - j];
      return h;
    });
    const g = gain == null ? 1 : gain;
    let pos = 0, tail = null;
    const bloc = [new Int32Array(9000), new Int32Array(9000)];
    for (let index = 0; index < stroke.blocks; index++) {
      const raw = audio.subarray(index * blockBytes, (index + 1) * blockBytes);
      const word = (raw[0] << 8) | raw[1], width = word & 31, order = (word >> 5) & 7;
      if (width < 1 || width > 16 || order > MAX_ORDER) throw Error("bloc de piano illisible");
      const nfr = Math.floor(8 * (blockBytes - 2) / (width * ch));
      if (nfr < OVERLAP + MAX_ORDER || nfr > bloc[0].length) throw Error("bloc de piano trop court");
      const owned = nfr - OVERLAP;
      const fields = { raw: raw.subarray(2), next: 0, reservoir: 0, held: 0 };
      for (let f = 0; f < nfr; f++) for (let c = 0; c < ch; c++) {
        const residual = champ(fields, width);
        if (residual == null) throw Error("bloc de piano interrompu");
        let v = predire(hist[c], order, residual);
        if (v > 2147483647) v = 2147483647; else if (v < -2147483648) v = -2147483648;
        bloc[c][f] = v;
      }
      if (tail) for (let c = 0; c < ch; c++) for (let f = 0; f < OVERLAP; f++) if (bloc[c][f] !== tail[c][f]) throw Error("enchainement de piano rompu");
      tail = [0, 1].map(c => c < ch ? bloc[c].slice(owned, nfr) : null);
      for (let c = 0; c < ch; c++) {
        const h = hist[c];
        for (let j = 0; j < MAX_ORDER; j++) h[j] = bloc[c][owned - 1 - j];
      }
      const n = Math.min(owned, frames - pos);
      for (let c = 0; c < ch; c++) {
        const dest = out[c];
        for (let f = 0; f < n; f++) {
          let s = bloc[c][f] * g;
          if (s > 32767) s = 32767; else if (s < -32767) s = -32767;
          dest[pos + f] = s | 0;
        }
      }
      pos += n;
    }
    if (pos !== frames) throw Error("la note ne fait pas la longueur annoncée");
    return { l: out[0], r: out[1] || null, sr: RATE };
  }
  globalThis.NordPiano = { lire, carte, noteAt, decoder, apercu, RATE };
})();

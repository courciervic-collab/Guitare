/* Fredonne — moteur musical (sans dépendance, utilisable dans le navigateur et dans Node).
   Chaîne : audio -> hauteurs (YIN) -> notes -> tonalité/tempo -> accords + tablature. */
(function (root, factory) {
  const M = factory();
  if (typeof module === 'object' && module.exports) module.exports = M;
  else root.Music = M;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- 1. Audio -> hauteur par trame (YIN) ----------

  function downsample(x, sr, target) {
    const f = Math.max(1, Math.floor(sr / target));
    if (f === 1) return { data: x, sr };
    const n = Math.floor(x.length / f);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < f; j++) s += x[i * f + j];
      out[i] = s / f;
    }
    return { data: out, sr: sr / f };
  }

  const HOP_SEC = 0.01;

  // Renvoie une hauteur MIDI (flottante) par trame de 10 ms, NaN si pas de note.
  function pitchTrack(samples, sampleRate) {
    const { data: x, sr } = downsample(samples, sampleRate, 16000);
    const W = Math.round(sr * 0.032);
    const hop = Math.round(sr * HOP_SEC);
    const tauMin = Math.max(2, Math.floor(sr / 2200));
    const tauMax = Math.min(Math.ceil(sr / 65), W);
    const nFrames = Math.max(0, Math.floor((x.length - W - tauMax) / hop));
    const midi = new Float32Array(nFrames).fill(NaN);
    const rms = new Float32Array(nFrames);
    const clarity = new Float32Array(nFrames);
    const d = new Float32Array(tauMax + 2);

    for (let fr = 0; fr < nFrames; fr++) {
      const s = fr * hop;
      let e = 0;
      for (let j = 0; j < W; j++) e += x[s + j] * x[s + j];
      rms[fr] = Math.sqrt(e / W);
      if (rms[fr] < 0.002) { clarity[fr] = 1; continue; }

      let cum = 0;
      d[0] = 1;
      for (let tau = 1; tau <= tauMax; tau++) {
        let sum = 0;
        for (let j = 0; j < W; j++) {
          const diff = x[s + j] - x[s + j + tau];
          sum += diff * diff;
        }
        cum += sum;
        d[tau] = cum > 0 ? (sum * tau) / cum : 1;
      }
      let best = -1;
      for (let tau = tauMin; tau < tauMax; tau++) {
        if (d[tau] < 0.15) {
          while (tau + 1 < tauMax && d[tau + 1] < d[tau]) tau++;
          best = tau;
          break;
        }
      }
      if (best < 0) {
        let m = tauMin;
        for (let tau = tauMin; tau < tauMax; tau++) if (d[tau] < d[m]) m = tau;
        best = m;
      }
      clarity[fr] = d[best];
      let t = best;
      if (best > 1 && best < tauMax) {
        const a = d[best - 1], b = d[best], c = d[best + 1];
        const den = a - 2 * b + c;
        if (den > 1e-9) t = best + (a - c) / (2 * den);
      }
      midi[fr] = 69 + 12 * Math.log2(sr / t / 440);
    }

    // Voisement : assez fort (par rapport au reste de la prise) et assez périodique.
    const sorted = Array.from(rms).sort((a, b) => a - b);
    const ref = sorted[Math.floor(sorted.length * 0.95)] || 0;
    const floor = Math.max(0.003, ref * 0.08);
    for (let i = 0; i < nFrames; i++) {
      if (rms[i] < floor || clarity[i] > 0.25) midi[i] = NaN;
    }
    return { midi, rms };
  }

  // ---------- 2. Hauteurs -> notes ----------

  function median(arr) {
    const a = arr.slice().sort((p, q) => p - q);
    return a[a.length >> 1];
  }

  function segmentNotes(track, rms) {
    const n = track.length;
    // Filtre médian (5 trames) pour gommer les sauts isolés.
    const sm = new Float32Array(n).fill(NaN);
    for (let i = 0; i < n; i++) {
      const w = [];
      for (let k = -2; k <= 2; k++) {
        const v = track[i + k];
        if (v === v) w.push(v);
      }
      if (w.length >= 3 && track[i] === track[i]) sm[i] = median(w);
    }
    // Accordage : on chante rarement pile sur le La 440, on recale l'ensemble.
    let sx = 0, sy = 0;
    for (let i = 0; i < n; i++) {
      if (sm[i] === sm[i]) {
        const a = 2 * Math.PI * sm[i];
        sx += Math.cos(a); sy += Math.sin(a);
      }
    }
    const offset = Math.atan2(sy, sx) / (2 * Math.PI);

    const raw = [];
    let cur = null;
    // Une même note répétée (« la la la ») se repère au creux de volume entre deux attaques.
    const pushSplit = (start, end, pitch, again) => {
      let m = -1;
      if (rms) for (let i = start + 6; i < end - 6; i++) if (m < 0 || rms[i] < rms[m]) m = i;
      if (m >= 0) {
        let l = 0, r = 0;
        for (let i = start; i < m; i++) l = Math.max(l, rms[i]);
        for (let i = m; i < end; i++) r = Math.max(r, rms[i]);
        if (rms[m] < 0.45 * Math.min(l, r)) {
          pushSplit(start, m, pitch, again);
          pushSplit(m, end, pitch, true);
          return;
        }
      }
      raw.push({ start, end, pitch, again });
    };
    const close = () => {
      if (cur) pushSplit(cur.start, cur.last + 1, median(cur.vals), false);
      cur = null;
    };
    for (let i = 0; i < n; i++) {
      const p = sm[i] - offset;
      if (p !== p) {
        if (cur && i - cur.last > 6) close();
        continue;
      }
      if (cur && Math.abs(p - cur.mean) < 0.8) {
        cur.vals.push(p);
        cur.mean += (p - cur.mean) / Math.min(cur.vals.length, 12);
        cur.last = i;
      } else {
        close();
        cur = { start: i, last: i, vals: [p], mean: p };
      }
    }
    close();

    const notes = [];
    for (const r of raw) {
      if (r.end - r.start < 7) continue; // < 70 ms : glissando ou bruit
      const m = Math.round(r.pitch);
      const prev = notes[notes.length - 1];
      const start = r.start * HOP_SEC, end = r.end * HOP_SEC;
      if (!r.again && prev && prev.midi === m && start - (prev.start + prev.dur) < 0.05) {
        prev.dur = end - prev.start;
      } else {
        notes.push({ start, dur: end - start, midi: m });
      }
    }
    return notes;
  }

  function analyzeAudio(samples, sampleRate) {
    const t = pitchTrack(samples, sampleRate);
    return segmentNotes(t.midi, t.rms);
  }

  // ---------- 3. Tempo et tonalité ----------

  function estimateTempo(notes) {
    if (notes.length < 4) return 90;
    const t0 = notes[0].start;
    let best = 90, bestScore = -Infinity;
    for (let bpm = 56; bpm <= 160; bpm += 1) {
      const beat = 60 / bpm;
      let score = 0;
      for (const nt of notes) {
        const b = (nt.start - t0) / beat;
        const eBeat = Math.abs(b - Math.round(b));
        const eHalf = Math.abs(b * 2 - Math.round(b * 2)) / 2;
        // Une attaque sur le temps compte plus qu'une attaque sur la croche.
        score += Math.max(1 - eBeat * 6, 0.6 * (1 - eHalf * 12), 0) * Math.min(nt.dur, 1);
      }
      const prior = Math.exp(-Math.pow(Math.log2(bpm / 96), 2) / 0.5);
      score *= 0.6 + 0.4 * prior;
      if (score > bestScore) { bestScore = score; best = bpm; }
    }
    return best;
  }

  const KS_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const KS_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

  function corr(a, b) {
    let ma = 0, mb = 0;
    for (let i = 0; i < 12; i++) { ma += a[i] / 12; mb += b[i] / 12; }
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < 12; i++) {
      num += (a[i] - ma) * (b[i] - mb);
      da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2;
    }
    return da && db ? num / Math.sqrt(da * db) : 0;
  }

  function detectKey(notes) {
    const h = new Array(12).fill(0);
    for (const nt of notes) h[((nt.midi % 12) + 12) % 12] += nt.dur;
    const last = notes.length ? notes[notes.length - 1].midi % 12 : -1;
    let best = { tonic: 0, mode: 'maj' }, bestScore = -Infinity;
    for (let t = 0; t < 12; t++) {
      for (const mode of ['maj', 'min']) {
        const prof = mode === 'maj' ? KS_MAJ : KS_MIN;
        const rot = h.map((_, i) => h[(i + t) % 12]);
        let s = corr(rot, prof);
        if (last === t) s += 0.1; // une mélodie finit souvent sur la tonique
        if (s > bestScore) { bestScore = s; best = { tonic: t, mode }; }
      }
    }
    return best;
  }

  // ---------- 4. Noms ----------

  const SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const FR_SHARP = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
  const FR_FLAT = ['Do', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Sol♭', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];

  const QUALITIES = {
    maj: { iv: [0, 4, 7], suffix: '', fr: 'majeur' },
    min: { iv: [0, 3, 7], suffix: 'm', fr: 'mineur' },
    7: { iv: [0, 4, 7, 10], suffix: '7', fr: 'septième' },
    maj7: { iv: [0, 4, 7, 11], suffix: 'maj7', fr: 'majeur 7' },
    m7: { iv: [0, 3, 7, 10], suffix: 'm7', fr: 'mineur 7' },
    m7b5: { iv: [0, 3, 6, 10], suffix: 'm7♭5', fr: 'demi-diminué' },
    dim: { iv: [0, 3, 6], suffix: 'dim', fr: 'diminué' },
  };

  const mod12 = (v) => ((v % 12) + 12) % 12;

  function useFlats(key) {
    return key.mode === 'maj'
      ? [5, 10, 3, 8, 1].includes(key.tonic)
      : [2, 7, 0, 5, 10, 3].includes(key.tonic);
  }
  function noteName(pc, flats, french) {
    const t = french ? (flats ? FR_FLAT : FR_SHARP) : (flats ? FLAT : SHARP);
    return t[mod12(pc)];
  }
  function chordName(root, q, flats) {
    return noteName(root, flats, false) + QUALITIES[q].suffix;
  }
  function chordNameFr(root, q, flats) {
    return noteName(root, flats, true) + ' ' + QUALITIES[q].fr;
  }
  function keyName(key) {
    return noteName(key.tonic, useFlats(key), true) + (key.mode === 'maj' ? ' majeur' : ' mineur');
  }

  // ---------- 5. Harmonisation ----------

  // [degré en demi-tons depuis la tonique, qualité, a priori]
  const CANDIDATES = {
    maj: {
      debutant: [[0, 'maj', 0.15], [5, 'maj', 0.08], [7, 'maj', 0.08], [9, 'min', 0.04]],
      intermediaire: [[0, 'maj', 0.15], [5, 'maj', 0.08], [7, 'maj', 0.08], [9, 'min', 0.04],
        [2, 'min', 0], [4, 'min', -0.03], [7, '7', 0.02], [10, 'maj', -0.12]],
      avance: [[0, 'maj7', 0.13], [0, 'maj', 0.1], [2, 'm7', 0.02], [4, 'm7', 0], [5, 'maj7', 0.08],
        [7, '7', 0.08], [9, 'm7', 0.04], [11, 'm7b5', -0.08], [2, '7', -0.15], [4, '7', -0.15],
        [9, '7', -0.15], [10, 'maj', -0.12], [5, 'min', -0.12]],
    },
    min: {
      debutant: [[0, 'min', 0.15], [5, 'min', 0.08], [7, 'maj', 0.06], [8, 'maj', 0.05],
        [10, 'maj', 0.05], [3, 'maj', 0.04]],
      intermediaire: [[0, 'min', 0.15], [5, 'min', 0.08], [7, 'maj', 0.06], [8, 'maj', 0.05],
        [10, 'maj', 0.05], [3, 'maj', 0.04], [7, 'min', 0], [7, '7', 0.02], [2, 'dim', -0.15]],
      avance: [[0, 'm7', 0.13], [0, 'min', 0.1], [2, 'm7b5', -0.02], [3, 'maj7', 0.04], [5, 'm7', 0.08],
        [7, '7', 0.08], [7, 'm7', 0], [8, 'maj7', 0.05], [10, '7', 0.04], [1, 'maj', -0.15]],
    },
  };
  const SCALE = {
    maj: [0, 2, 4, 5, 7, 9, 11],
    min: [0, 2, 3, 5, 7, 8, 10, 11],
  };
  const TONE_FIT = [1, 1, 0.9, 0.8];

  function transition(a, b) {
    if (a.deg === b.deg && a.q === b.q) return 0;
    const up = mod12(b.deg - a.deg);
    const secondary = a.prior <= -0.15 && a.q === '7';
    if (secondary) return up === 5 ? 0.3 : -0.2;
    if (up === 5) return 0.12; // quinte descendante : V->I, ii->V…
    if (a.deg === 5 && b.deg === 7) return 0.06;
    return 0;
  }

  function songGrid(notes, bpm, beats) {
    const beatSec = 60 / bpm;
    const t0 = notes[0].start;
    const last = notes[notes.length - 1];
    const endBeat = (last.start + last.dur - t0) / beatSec;
    const bars = Math.max(1, Math.ceil((endBeat - 0.3) / beats));
    return { beatSec, t0, bars };
  }

  function harmonize(notes, opts) {
    const { bpm, beats, key, level } = opts;
    const { beatSec, t0, bars } = songGrid(notes, bpm, beats);
    const segBeats = beats === 4 ? 2 : beats; // en 4/4, un changement possible à la demi-mesure
    const stay = { debutant: 0.45, intermediaire: 0.3, avance: 0.15 }[level];
    const nSeg = (bars * beats) / segBeats;
    const cands = CANDIDATES[key.mode][level].map(([deg, q, prior]) => ({
      deg, q, prior, root: mod12(key.tonic + deg),
    }));
    const scale = SCALE[key.mode].map((d) => mod12(key.tonic + d));

    const weights = [];
    for (let i = 0; i < nSeg; i++) weights.push(new Array(12).fill(0));
    for (const nt of notes) {
      const nb = (nt.start - t0) / beatSec;
      const ne = nb + nt.dur / beatSec;
      for (let i = Math.max(0, Math.floor(nb / segBeats)); i < nSeg && i * segBeats < ne; i++) {
        const a = i * segBeats;
        const ov = Math.min(ne, a + segBeats) - Math.max(nb, a);
        if (ov > 0) weights[i][mod12(nt.midi)] += ov * (Math.abs(nb - a) < 0.3 ? 1.5 : 1);
      }
    }

    const emit = weights.map((w, i) => {
      const total = w.reduce((s, v) => s + v, 0);
      return cands.map((c) => {
        let s = c.prior;
        if (total > 0) {
          let acc = 0;
          for (let pc = 0; pc < 12; pc++) {
            if (!w[pc]) continue;
            const idx = QUALITIES[c.q].iv.indexOf(mod12(pc - c.root));
            acc += w[pc] * (idx >= 0 ? TONE_FIT[idx] : scale.includes(pc) ? -0.4 : -0.9);
          }
          s += acc / total;
        }
        if (c.deg === 0 && i === 0) s += 0.1;
        if (c.deg === 0 && i === nSeg - 1) s += 0.15;
        return s;
      });
    });
    const empty = weights.map((w) => !w.some((v) => v > 0));
    const perBar = beats / segBeats;

    // Viterbi : meilleure suite d'accords.
    const C = cands.length;
    let score = emit[0].slice();
    const back = [];
    for (let i = 1; i < nSeg; i++) {
      const next = new Array(C), bp = new Array(C);
      for (let c = 0; c < C; c++) {
        let bs = -Infinity, bi = 0;
        for (let p = 0; p < C; p++) {
          let s = score[p] + transition(cands[p], cands[c]);
          if (p === c && (empty[i] || i % perBar !== 0)) s += empty[i] ? 0.5 : stay;
          if (s > bs) { bs = s; bi = p; }
        }
        next[c] = bs + emit[i][c];
        bp[c] = bi;
      }
      back.push(bp);
      score = next;
    }
    let c = score.indexOf(Math.max(...score));
    const path = new Array(nSeg);
    for (let i = nSeg - 1; i >= 0; i--) {
      path[i] = c;
      if (i > 0) c = back[i - 1][c];
    }
    return path.map((ci, i) => ({
      bar: Math.floor((i * segBeats) / beats),
      beat: (i * segBeats) % beats,
      root: cands[ci].root,
      q: cands[ci].q,
    }));
  }

  // ---------- 6. Formes d'accords et capodastre ----------

  const OPEN_STRINGS = [40, 45, 50, 55, 59, 64]; // Mi La Ré Sol Si Mi
  const parseShape = (s) => s.split('').map((ch) => (ch === 'x' ? -1 : parseInt(ch, 16)));

  const OPEN_SHAPES = {
    '0:maj': ['x32010', 0], '2:maj': ['xx0232', 0], '4:maj': ['022100', 0], '7:maj': ['320003', 0],
    '9:maj': ['x02220', 0], '9:min': ['x02210', 0], '4:min': ['022000', 0], '2:min': ['xx0231', 0],
    '0:7': ['x32310', 0.5], '2:7': ['xx0212', 0.5], '4:7': ['020100', 0.5], '7:7': ['320001', 0.5],
    '9:7': ['x02020', 0.5], '11:7': ['x21202', 0.8],
    '0:maj7': ['x32000', 0.5], '2:maj7': ['xx0222', 0.5], '4:maj7': ['021100', 0.5],
    '5:maj7': ['xx3210', 0.5], '7:maj7': ['320002', 0.5], '9:maj7': ['x02120', 0.5],
    '9:m7': ['x02010', 0.5], '4:m7': ['022030', 0.5], '2:m7': ['xx0211', 0.5],
    '11:m7b5': ['x2323x', 1], '9:m7b5': ['x0101x', 1], '9:dim': ['x0121x', 1],
  };
  const E_FORMS = { maj: '022100', min: '022000', 7: '020100', maj7: '021100', m7: '020000' };
  const A_FORMS = { maj: 'x02220', min: 'x02210', 7: 'x02020', maj7: 'x02120', m7: 'x02010',
    m7b5: 'x0101x', dim: 'x0121x' };

  // Forme (cases relatives au sillet ou au capo) pour un accord donné.
  function chordShape(pc, q, level) {
    pc = mod12(pc);
    if (pc === 5 && q === 'maj' && level === 'debutant') {
      return { frets: parseShape('xx3211'), barre: 0, difficulty: 1.5 };
    }
    const open = OPEN_SHAPES[pc + ':' + q];
    if (open) return { frets: parseShape(open[0]), barre: 0, difficulty: open[1] };
    const fe = mod12(pc - 4) || 12, fa = mod12(pc - 9) || 12;
    const useE = E_FORMS[q] && (fe <= fa || !A_FORMS[q]);
    const f = useE ? fe : fa;
    const base = parseShape(useE ? E_FORMS[q] : A_FORMS[q]);
    return { frets: base.map((v) => (v < 0 ? -1 : v + f)), barre: f, difficulty: 3 + f * 0.05 };
  }

  function suggestCapo(chords, level) {
    const uniq = new Map();
    for (const c of chords) uniq.set(c.root + ':' + c.q, c);
    let best = 0, bestCost = Infinity;
    for (let capo = 0; capo <= 7; capo++) {
      let cost = capo * 0.15;
      for (const c of uniq.values()) cost += chordShape(c.root - capo, c.q, level).difficulty;
      if (cost < bestCost - 1e-9) { bestCost = cost; best = capo; }
    }
    return best;
  }

  // ---------- 7. Mélodie -> tablature ----------

  const MAX_FRET = { debutant: 5, intermediaire: 9, avance: 12 };

  function arrangeMelody(notes, opts) {
    const { bpm, beats, level, capo } = opts;
    const { beatSec, t0, bars } = songGrid(notes, bpm, beats);
    const step = level === 'debutant' ? 2 : 1; // en doubles croches
    const maxSlot = bars * beats * 4 - step;

    let q = [];
    for (const nt of notes) {
      const durBeats = nt.dur / beatSec;
      if (level === 'debutant' && durBeats < 0.3) continue; // ornements
      const slot = Math.min(maxSlot, Math.round(((nt.start - t0) / beatSec) * 4 / step) * step);
      const len = Math.max(step, Math.round((durBeats * 4) / step) * step);
      const prev = q[q.length - 1];
      if (prev && prev.slot === slot) {
        if (len > prev.len) { prev.len = len; prev.midi = nt.midi; }
      } else q.push({ slot, len, midi: nt.midi });
    }
    q.forEach((n, i) => {
      const next = q[i + 1];
      n.len = Math.min(n.len, (next ? next.slot : maxSlot + step) - n.slot);
    });
    if (!q.length) return [];

    // Transposition d'octave pour tomber dans le registre de la guitare.
    const strings = OPEN_STRINGS.map((s) => s + capo);
    const lo = strings[0], hi = strings[5] + MAX_FRET[level];
    const mean = q.reduce((s, n) => s + n.midi, 0) / q.length;
    const target = strings[3] + 3;
    let shift = 0, bestCost = Infinity;
    for (let k = -4; k <= 4; k++) {
      const out = q.filter((n) => n.midi + 12 * k < lo || n.midi + 12 * k > hi).length;
      const cost = out * 100 + Math.abs(mean + 12 * k - target);
      if (cost < bestCost) { bestCost = cost; shift = k; }
    }
    for (const n of q) {
      n.midi += 12 * shift;
      while (n.midi < lo) n.midi += 12;
      while (n.midi > hi) n.midi -= 12;
    }

    // Doigté : programmation dynamique pour limiter les déplacements de main.
    const fretCost = level === 'debutant' ? 1 : 0.3;
    const options = q.map((n) => {
      const o = [];
      for (let s = 0; s < 6; s++) {
        const f = n.midi - strings[s];
        if (f >= 0 && f <= MAX_FRET[level]) o.push({ s, f });
      }
      return o;
    });
    let prevCost = options[0].map((o) => o.f * fretCost);
    const backs = [];
    for (let i = 1; i < q.length; i++) {
      const cost = [], bp = [];
      options[i].forEach((o, j) => {
        let b = Infinity, bi = 0;
        options[i - 1].forEach((p, k) => {
          const move = o.f === 0 || p.f === 0 ? 0.5 : Math.abs(o.f - p.f);
          const c = prevCost[k] + move + 0.3 * Math.abs(o.s - p.s);
          if (c < b) { b = c; bi = k; }
        });
        cost[j] = b + o.f * fretCost;
        bp[j] = bi;
      });
      backs.push(bp);
      prevCost = cost;
    }
    let j = prevCost.indexOf(Math.min(...prevCost));
    for (let i = q.length - 1; i >= 0; i--) {
      q[i].string = options[i][j].s;
      q[i].fret = options[i][j].f;
      if (i > 0) j = backs[i - 1][j];
    }
    return q;
  }

  // ---------- 8. Arrangement complet ----------

  function arrange(notes, settings) {
    const beats = settings.beats || 4;
    const bpm = settings.bpm || estimateTempo(notes);
    const key = settings.key && settings.key !== 'auto' ? settings.key : detectKey(notes);
    const chords = harmonize(notes, { bpm, beats, key, level: settings.levelChords });
    const capoSuggested = suggestCapo(chords, settings.levelChords);
    const capo = settings.capo == null ? capoSuggested : settings.capo;
    const melody = arrangeMelody(notes, { bpm, beats, level: settings.levelMelody, capo });
    const { bars: nBars } = songGrid(notes, bpm, beats);

    const flats = useFlats(key);
    const shapeFlats = useFlats({ tonic: mod12(key.tonic - capo), mode: key.mode });
    const describe = (c) => {
      const shape = chordShape(c.root - capo, c.q, settings.levelChords);
      return Object.assign({}, c, {
        id: c.root + ':' + c.q,
        name: chordName(c.root, c.q, flats),
        nameFr: chordNameFr(c.root, c.q, flats),
        shapeName: chordName(c.root - capo, c.q, shapeFlats),
        shape,
        midi: shape.frets.map((f, s) => (f < 0 ? null : OPEN_STRINGS[s] + capo + f)).filter((m) => m != null),
      });
    };

    const bars = [];
    for (let b = 0; b < nBars; b++) bars.push({ chords: [], notes: [] });
    let prev = null;
    const used = new Map();
    for (const c of chords) {
      const d = describe(c);
      used.set(d.id, d);
      // Dans une même mesure, on n'affiche pas deux fois le même accord.
      if (c.beat === 0 || d.id !== prev) bars[c.bar].chords.push(d);
      prev = d.id;
    }
    const perBar = beats * 4;
    for (const n of melody) {
      bars[Math.floor(n.slot / perBar)].notes.push(Object.assign({}, n, {
        pos: n.slot % perBar,
        name: noteName(n.midi, flats, true),
      }));
    }
    return { key, bpm, beats, capo, capoSuggested, bars, chordsUsed: Array.from(used.values()), flats };
  }

  // ---------- 9. Voix de synthèse (exemple et tests) ----------

  function synthVoice(spec, bpm, sr) {
    const beat = 60 / bpm;
    const total = spec.reduce((s, n) => s + n.beats, 0) * beat + 0.6;
    const out = new Float32Array(Math.ceil(total * sr));
    let t = 0.3, phase = 0;
    for (const n of spec) {
      const dur = n.beats * beat;
      if (n.midi != null) {
        const f0 = 440 * Math.pow(2, (n.midi - 69) / 12);
        const len = Math.floor((dur - 0.05) * sr), start = Math.floor(t * sr);
        for (let i = 0; i < len; i++) {
          const tt = i / sr;
          const f = f0 * (1 + 0.006 * Math.sin(2 * Math.PI * 5.5 * tt));
          phase += (2 * Math.PI * f) / sr;
          const env = Math.min(1, tt / 0.03, (len - i) / (0.04 * sr));
          out[start + i] = 0.3 * env * (Math.sin(phase) + 0.45 * Math.sin(2 * phase) +
            0.25 * Math.sin(3 * phase) + 0.1 * Math.sin(4 * phase));
        }
      }
      t += dur;
    }
    return out;
  }

  return {
    analyzeAudio, pitchTrack, segmentNotes, estimateTempo, detectKey, harmonize, arrangeMelody,
    arrange, chordShape, suggestCapo, synthVoice, keyName, noteName, useFlats,
    OPEN_STRINGS, QUALITIES,
  };
});

// Tests du moteur musical : node test/music.test.js
const assert = require('assert');
const M = require('../music.js');

const SR = 44100;
// « Au clair de la lune » en Do, 100 bpm.
const tune = [
  [60, 1], [60, 1], [60, 1], [62, 1], [64, 2], [62, 2],
  [60, 1], [64, 1], [62, 1], [62, 1], [60, 4],
].map(([midi, beats]) => ({ midi, beats }));

function run(shift, detune) {
  const spec = tune.map((n) => ({ midi: n.midi + shift + (detune || 0), beats: n.beats }));
  const notes = M.analyzeAudio(M.synthVoice(spec, 100, SR), SR);
  return notes;
}

// 1. Transcription exacte, même chantée 30 cents trop haut.
for (const detune of [0, 0.3]) {
  const notes = run(0, detune);
  assert.deepStrictEqual(notes.map((n) => n.midi), tune.map((n) => n.midi), 'notes (detune ' + detune + ')');
}

// 2. Tonalité, tempo, accords.
const notes = run(0);
const key = M.detectKey(notes);
assert.deepStrictEqual(key, { tonic: 0, mode: 'maj' });
const bpm = M.estimateTempo(notes);
assert.ok(Math.abs(bpm - 100) <= 4, 'tempo ' + bpm);

const base = { bpm: 100, beats: 4, key: 'auto', capo: 0 };
const deb = M.arrange(notes, { ...base, levelChords: 'debutant', levelMelody: 'debutant' });
assert.strictEqual(deb.bars.length, 4);
assert.deepStrictEqual(deb.bars.map((b) => b.chords.map((c) => c.name).join(' ')), ['C', 'C G', 'C G', 'C']);
assert.strictEqual(deb.bars[0].chords[0].name, 'C');
assert.strictEqual(deb.bars[3].chords[0].name, 'C');
assert.ok(deb.chordsUsed.some((c) => c.name === 'G'), 'accord de Sol attendu');
assert.ok(deb.chordsUsed.every((c) => ['C', 'F', 'G', 'Am'].includes(c.name)));
assert.strictEqual(deb.bars.reduce((s, b) => s + b.notes.length, 0), tune.length);
assert.ok(deb.bars.every((b) => b.notes.every((n) => n.fret <= 5)));

const av = M.arrange(notes, { ...base, levelChords: 'avance', levelMelody: 'avance' });
assert.ok(av.chordsUsed.some((c) => /7/.test(c.name)), 'accords enrichis attendus');

// 3. Capo : en Mi♭, les formes ouvertes demandent un capo.
const eb = run(3);
const arrEb = M.arrange(eb, { bpm: 100, beats: 4, key: 'auto', levelChords: 'debutant', levelMelody: 'debutant' });
assert.deepStrictEqual(arrEb.key, { tonic: 3, mode: 'maj' });
assert.ok(arrEb.capo > 0, 'capo suggéré');
assert.ok(arrEb.chordsUsed.every((c) => c.shape.barre === 0), 'formes ouvertes avec capo');
// La forme jouée + le capo redonnent bien l'accord réel.
for (const c of arrEb.chordsUsed) {
  const pcs = new Set(c.midi.map((m) => m % 12));
  for (const iv of M.QUALITIES[c.q].iv) if (iv !== 7) assert.ok(pcs.has((c.root + iv) % 12), c.name);
}
// Tablature : corde + case + capo = note.
for (const b of arrEb.bars) for (const n of b.notes) {
  assert.strictEqual(M.OPEN_STRINGS[n.string] + arrEb.capo + n.fret, n.midi);
}

// 4. Toutes les formes d'accords sonnent juste.
for (let pc = 0; pc < 12; pc++) for (const q of Object.keys(M.QUALITIES)) {
  const sh = M.chordShape(pc, q, 'avance');
  const pcs = new Set(sh.frets.map((f, s) => (f < 0 ? null : (M.OPEN_STRINGS[s] + f) % 12)).filter((v) => v != null));
  const want = new Set(M.QUALITIES[q].iv.map((iv) => (pc + iv) % 12));
  // Aucune fausse note ; seule la quinte juste peut être omise (ex. Do7 ouvert).
  for (const v of pcs) assert.ok(want.has(v), pc + ':' + q);
  for (const v of want) if (v !== (pc + 7) % 12) assert.ok(pcs.has(v), pc + ':' + q);
}

console.log('OK', { bpm, debutant: deb.bars.map((b) => b.chords.map((c) => c.name).join(' ')), avance: av.bars.map((b) => b.chords.map((c) => c.name).join(' ')), capoEb: arrEb.capo, formesEb: arrEb.chordsUsed.map((c) => c.shapeName) });

/* Fredonne — interface : enregistrement, réglages, affichage, lecture, sauvegarde. */
(function () {
  'use strict';
  const M = window.Music;
  const $ = (id) => document.getElementById(id);
  const MAX_SECONDS = 90;
  const STORE = 'fredonne.creations.v1';

  const state = {
    notes: null,
    voice: null, // { samples, sr } de la dernière prise
    settings: { levelChords: 'debutant', levelMelody: 'debutant', capo: null, key: 'auto', bpm: 90, beats: 4 },
    arr: null,
  };

  // ---------- Audio ----------
  let ctx = null;
  function audio() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function setStatus(text, error) {
    $('status').textContent = text;
    $('status').classList.toggle('error', !!error);
  }

  // ---------- Enregistrement ----------
  let rec = null;
  async function startRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus("Le micro n'est pas accessible ici. Ouvre la page en https, ou importe un fichier audio.", true);
      return;
    }
    stopPlayback();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (e) {
      setStatus("Micro refusé. Autorise le micro pour ce site dans ton navigateur, puis réessaie.", true);
      return;
    }
    const ac = audio();
    const source = ac.createMediaStreamSource(stream);
    const proc = ac.createScriptProcessor(4096, 1, 1);
    const mute = ac.createGain();
    mute.gain.value = 0;
    const chunks = [];
    const started = ac.currentTime;
    proc.onaudioprocess = (ev) => {
      const d = ev.inputBuffer.getChannelData(0);
      chunks.push(new Float32Array(d));
      let e = 0;
      for (let i = 0; i < d.length; i++) e += d[i] * d[i];
      $('meter-fill').style.width = Math.min(100, Math.sqrt(e / d.length) * 500) + '%';
      const sec = ac.currentTime - started;
      $('rec-label').textContent = 'Arrêter · ' + sec.toFixed(0) + ' s';
      if (sec >= MAX_SECONDS) stopRecording();
    };
    source.connect(proc);
    proc.connect(mute);
    mute.connect(ac.destination);
    rec = { stream, source, proc, mute, chunks, sr: ac.sampleRate };
    $('rec').setAttribute('aria-pressed', 'true');
    setStatus('Je t\'écoute… chantonne à un tempo régulier.');
  }

  function stopRecording() {
    if (!rec) return;
    const r = rec;
    rec = null;
    r.proc.onaudioprocess = null;
    r.source.disconnect(); r.proc.disconnect(); r.mute.disconnect();
    r.stream.getTracks().forEach((t) => t.stop());
    $('rec').setAttribute('aria-pressed', 'false');
    $('rec-label').textContent = 'Enregistrer';
    $('meter-fill').style.width = '0';
    const total = r.chunks.reduce((s, c) => s + c.length, 0);
    const samples = new Float32Array(total);
    let o = 0;
    for (const c of r.chunks) { samples.set(c, o); o += c.length; }
    analyze(samples, r.sr, '');
  }

  // ---------- Analyse ----------
  function analyze(samples, sr, name) {
    $('rec').disabled = true;
    setStatus('Analyse de ta mélodie…');
    setTimeout(() => {
      let notes = [];
      try { notes = M.analyzeAudio(samples, sr); } catch (e) { console.error(e); }
      $('rec').disabled = false;
      if (notes.length < 3) {
        setStatus("Je n'ai pas reconnu de mélodie. Rapproche-toi du micro, chante sur « la la la » ou siffle, dans un endroit calme.", true);
        return;
      }
      state.notes = notes;
      state.voice = { samples, sr };
      Object.assign(state.settings, { bpm: M.estimateTempo(notes), key: 'auto', capo: null });
      $('name').value = name;
      setStatus(notes.length + ' notes reconnues. Ajuste le niveau, le capo ou le tempo ci-dessous.');
      render();
      $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  }

  // ---------- Dessin SVG ----------
  const NS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, text) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }

  function chordDiagram(chord, capo) {
    const { frets, barre } = chord.shape;
    const svg = el('svg', { viewBox: '0 0 92 104', role: 'img', 'aria-label': 'Doigté de ' + chord.shapeName });
    const X = (s) => 16 + s * 12.4, Y = (k) => 24 + k * 18;
    const played = frets.filter((f) => f > 0);
    const base = played.length && Math.max(...played) > 4 ? Math.min(...played) : 1;
    for (let k = 0; k <= 4; k++) svg.append(el('line', { x1: X(0), x2: X(5), y1: Y(k), y2: Y(k), class: 's-bar' }));
    for (let s = 0; s < 6; s++) svg.append(el('line', { x1: X(s), x2: X(s), y1: Y(0), y2: Y(4), class: 's-line' }));
    if (base === 1) svg.append(el('line', { x1: X(0) - (capo ? 3 : 0), x2: X(5) + (capo ? 3 : 0), y1: Y(0) - 1, y2: Y(0) - 1, class: capo ? 's-capo' : 's-nut' }));
    else svg.append(el('text', { x: 1, y: Y(0) + 13, class: 'basefret' }, String(base)));
    if (barre) {
      const first = frets.findIndex((f) => f === barre);
      const y = Y(barre - base) + 9;
      svg.append(el('line', { x1: X(first), x2: X(5), y1: y, y2: y, class: 'barre' }));
    }
    frets.forEach((f, s) => {
      if (f <= 0) svg.append(el('text', { x: X(s), y: 15, class: 'mark' }, f < 0 ? '×' : '○'));
      else if (f !== barre) svg.append(el('circle', { cx: X(s), cy: Y(f - base) + 9, r: 5, class: 'dot' }));
    });
    return svg;
  }

  function barSvg(bar, arr, showNames) {
    const W = 232, pad = 12, top = 38, gap = 11;
    const slotW = (W - 2 * pad) / (arr.beats * 4);
    const svg = el('svg', { viewBox: '0 0 ' + W + ' 112' });
    for (let r = 0; r < 6; r++) svg.append(el('line', { x1: 0, x2: W, y1: top + r * gap, y2: top + r * gap, class: 's-line' }));
    svg.append(el('line', { x1: 0.75, x2: 0.75, y1: top, y2: top + 5 * gap, class: 's-bar' }));
    svg.append(el('line', { x1: W - 0.75, x2: W - 0.75, y1: top, y2: top + 5 * gap, class: 's-bar' }));
    for (const c of bar.chords) {
      svg.append(el('text', { x: pad + c.beat * 4 * slotW - 4, y: 20, class: 'chordlabel' }, c.shapeName));
    }
    for (const n of bar.notes) {
      const x = pad + (n.pos + 0.5) * slotW;
      svg.append(el('text', { x, y: top + (5 - n.string) * gap + 4, class: 'fret' }, String(n.fret)));
      if (showNames) svg.append(el('text', { x, y: 108, class: 'notename' }, n.name));
    }
    return svg;
  }

  // ---------- Rendu ----------
  function capoLabel(c) { return c === 0 ? 'Sans capo' : 'Case ' + c; }

  function render() {
    if (!state.notes) return;
    stopPlayback();
    const s = state.settings;
    const arr = state.arr = M.arrange(state.notes, s);
    $('result').hidden = false;

    document.querySelectorAll('.seg').forEach((seg) => {
      seg.querySelectorAll('button').forEach((b) => {
        b.setAttribute('aria-checked', String(b.dataset.v === s[seg.dataset.setting]));
      });
    });
    $('capo-val').textContent = capoLabel(arr.capo) + (s.capo == null ? ' (conseillé)' : '');
    $('capo-auto').hidden = s.capo == null || s.capo === arr.capoSuggested;
    $('key').value = s.key === 'auto' ? 'auto' : s.key.tonic + ':' + s.key.mode;
    $('key').options[0].textContent = 'Auto (' + (s.key === 'auto' ? M.keyName(arr.key) : 'détecter') + ')';
    if (document.activeElement !== $('bpm')) $('bpm').value = s.bpm;
    $('beats').value = s.beats;
    $('play-rec').disabled = !state.voice;
    $('summary').textContent = 'Tonalité : ' + M.keyName(arr.key) + ' · ' + arr.bpm + ' bpm · ' +
      arr.bars.length + ' mesure' + (arr.bars.length > 1 ? 's' : '');

    $('capo-note').textContent = arr.capo
      ? 'Capo en case ' + arr.capo + ' : joue les formes dessinées ci-dessous. Le nom en petit est l\'accord que tu entends réellement.'
      : 'Sans capo : les accords se jouent tels quels.' +
        (arr.capoSuggested ? ' Avec un capo en case ' + arr.capoSuggested + ', les formes seraient plus simples.' : '');
    $('tab-capo').textContent = arr.capo ? ', comptées à partir du capo' : '';

    const chords = $('chords');
    chords.textContent = '';
    for (const c of arr.chordsUsed) {
      const d = document.createElement('div');
      d.className = 'chord';
      const strong = document.createElement('strong');
      strong.textContent = c.shapeName;
      const small = document.createElement('small');
      small.textContent = arr.capo ? 'sonne ' + c.name : c.nameFr;
      d.append(strong, chordDiagram(c, arr.capo), small);
      chords.append(d);
    }

    const bars = $('bars');
    bars.textContent = '';
    arr.bars.forEach((b) => {
      const d = document.createElement('div');
      d.className = 'bar';
      d.append(barSvg(b, arr, s.levelMelody === 'debutant'));
      bars.append(d);
    });
  }

  // ---------- Lecture ----------
  let playing = null;
  function stopPlayback() {
    if (!playing) return;
    playing.nodes.forEach((n) => { try { n.stop(); } catch (e) { /* déjà arrêté */ } });
    playing.timers.forEach(clearTimeout);
    document.querySelectorAll('.bar.playing').forEach((b) => b.classList.remove('playing'));
    playing = null;
    $('play').textContent = '▶ Écouter l\'arrangement';
    $('play-rec').textContent = 'Réécouter ma voix';
  }

  function pluck(ac, out, midi, t, dur, vol) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle';
    o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
    playing.nodes.push(o);
  }

  function playArrangement() {
    const arr = state.arr;
    const ac = audio();
    playing = { nodes: [], timers: [] };
    const beat = 60 / arr.bpm, barSec = beat * arr.beats, t0 = ac.currentTime + 0.1;
    const barEls = document.querySelectorAll('#bars .bar');
    let current = null;
    arr.bars.forEach((bar, i) => {
      const bt = t0 + i * barSec;
      const strums = bar.chords.map((c) => ({ c, beat: c.beat }));
      if (!strums.length || strums[0].beat > 0) { if (current) strums.unshift({ c: current, beat: 0 }); }
      strums.forEach((st, k) => {
        const end = k + 1 < strums.length ? strums[k + 1].beat : arr.beats;
        st.c.midi.forEach((m, j) => pluck(ac, ac.destination, m, bt + st.beat * beat + j * 0.018, (end - st.beat) * beat * 1.1, 0.07));
        current = st.c;
      });
      for (const n of bar.notes) {
        pluck(ac, ac.destination, n.midi, bt + n.pos * beat / 4, Math.max(0.35, n.len * beat / 4 * 1.3), 0.3);
      }
      playing.timers.push(setTimeout(() => {
        barEls.forEach((b, j) => b.classList.toggle('playing', j === i));
      }, (bt - ac.currentTime) * 1000));
    });
    playing.timers.push(setTimeout(stopPlayback, (t0 - ac.currentTime + arr.bars.length * barSec + 0.6) * 1000));
    $('play').textContent = '■ Arrêter';
  }

  function playVoice() {
    const ac = audio();
    const { samples, sr } = state.voice;
    const buf = ac.createBuffer(1, samples.length, sr);
    buf.getChannelData(0).set(samples);
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(ac.destination);
    src.start();
    playing = { nodes: [src], timers: [setTimeout(stopPlayback, (samples.length / sr) * 1000 + 100)] };
    $('play-rec').textContent = '■ Arrêter';
  }

  // ---------- Sauvegardes ----------
  function loadSaved() {
    try { return JSON.parse(localStorage.getItem(STORE)) || []; } catch (e) { return []; }
  }
  function storeSaved(list) {
    try { localStorage.setItem(STORE, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  const LEVELS = { debutant: 'débutant', intermediaire: 'intermédiaire', avance: 'avancé' };

  function renderSaved() {
    const list = loadSaved();
    $('saved-section').hidden = !list.length;
    const ul = $('saved');
    ul.textContent = '';
    for (const item of list) {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.className = 's-name';
      name.textContent = item.name;
      const meta = document.createElement('span');
      meta.className = 's-meta';
      meta.textContent = new Date(item.date).toLocaleDateString('fr-FR') + ' · accords ' +
        LEVELS[item.settings.levelChords] + ' · mélodie ' + LEVELS[item.settings.levelMelody] +
        (item.settings.capo ? ' · capo ' + item.settings.capo : '');
      const open = document.createElement('button');
      open.className = 'btn'; open.type = 'button'; open.textContent = 'Ouvrir';
      open.onclick = () => {
        state.notes = item.notes;
        state.voice = null;
        state.settings = Object.assign({}, item.settings);
        $('name').value = item.name;
        render();
        $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      const del = document.createElement('button');
      del.className = 'btn ghost'; del.type = 'button'; del.textContent = 'Supprimer';
      del.onclick = () => {
        if (!confirm('Supprimer « ' + item.name + ' » ?')) return;
        storeSaved(loadSaved().filter((x) => x.id !== item.id));
        renderSaved();
      };
      li.append(name, meta, open, del);
      ul.append(li);
    }
  }

  function save() {
    const list = loadSaved();
    const name = $('name').value.trim() || 'Air du ' + new Date().toLocaleDateString('fr-FR');
    $('name').value = name;
    // On fige le capo affiché, pour retrouver exactement la même partition.
    const settings = Object.assign({}, state.settings, { capo: state.arr.capo });
    list.unshift({ id: Date.now().toString(36), name, date: Date.now(), notes: state.notes, settings });
    const ok = storeSaved(list);
    setStatus(ok ? '« ' + name + ' » est enregistrée dans « Mes créations ».' : "Impossible d'enregistrer : le stockage du navigateur est bloqué ou plein.", !ok);
    renderSaved();
  }

  // ---------- Événements ----------
  function change(patch) {
    Object.assign(state.settings, patch);
    render();
  }

  $('rec').onclick = () => (rec ? stopRecording() : startRecording());

  $('example').onclick = () => {
    stopPlayback();
    // « Au clair de la lune », fredonné en Mi♭ par une voix de synthèse.
    const tune = [[63, 1], [63, 1], [63, 1], [65, 1], [67, 2], [65, 2], [63, 1], [67, 1], [65, 1], [65, 1], [63, 4]];
    const sr = 44100;
    analyze(M.synthVoice(tune.map(([midi, beats]) => ({ midi, beats })), 100, sr), sr, 'Exemple : Au clair de la lune');
  };

  $('file').onchange = async (ev) => {
    const f = ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    stopPlayback();
    setStatus('Lecture du fichier…');
    try {
      const buf = await audio().decodeAudioData(await f.arrayBuffer());
      const data = buf.getChannelData(0).slice(0, buf.sampleRate * MAX_SECONDS);
      analyze(data, buf.sampleRate, f.name.replace(/\.[^.]+$/, ''));
    } catch (e) {
      setStatus("Ce fichier audio n'a pas pu être lu. Essaie un fichier mp3, m4a ou wav.", true);
    }
  };

  document.querySelectorAll('.seg').forEach((seg) => {
    seg.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (b) change({ [seg.dataset.setting]: b.dataset.v });
    });
  });
  $('capo-minus').onclick = () => change({ capo: Math.max(0, state.arr.capo - 1) });
  $('capo-plus').onclick = () => change({ capo: Math.min(9, state.arr.capo + 1) });
  $('capo-auto').onclick = () => change({ capo: null });
  $('key').onchange = (ev) => {
    const v = ev.target.value;
    if (v === 'auto') return change({ key: 'auto' });
    const [t, mode] = v.split(':');
    change({ key: { tonic: +t, mode } });
  };
  $('bpm').onchange = (ev) => {
    const v = Math.round(+ev.target.value);
    change({ bpm: Math.min(200, Math.max(40, v || state.settings.bpm)) });
    ev.target.value = state.settings.bpm;
  };
  $('beats').onchange = (ev) => change({ beats: +ev.target.value });
  $('play').onclick = () => { const was = playing; stopPlayback(); if (!was) playArrangement(); };
  $('play-rec').onclick = () => { const was = playing; stopPlayback(); if (!was) playVoice(); };
  $('save').onclick = save;

  // Liste des tonalités.
  const keySel = $('key');
  keySel.append(new Option('Auto', 'auto'));
  for (const mode of ['maj', 'min']) {
    for (let t = 0; t < 12; t++) keySel.append(new Option(M.keyName({ tonic: t, mode }), t + ':' + mode));
  }
  renderSaved();

  // Installation sur l'écran d'accueil et usage hors connexion.
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();

// main.js — Strum: the melody plays, the player strums the chords.
//
// A song is cut at every chord change into segments. A segment's melody is
// scheduled on the AudioContext clock only once its chord has been heard, so
// "pausing" is simply not having scheduled the next segment yet: there is no
// transport to stop and nothing to resync.

import { SONGS, SHAPES, OPEN_STRINGS } from './songs.js';
import { openMic, judge, NOTE_NAMES } from './listen.js';

const $ = (id) => document.getElementById(id);
const HOLD_MS = 120; // the chord must stay right this long, so one lucky frame of a fumble is not enough
const NUDGE_MS = 2500; // strumming but not matching this long earns a hint

let ctx, master, bus, readMic = null, micAsked = false, micWhy = '';
let tune, song, gi = 0, state = 'idle', raf = 0;
let segT0 = 0, segB0 = 0, segB1 = 0, spb = 0.6, okSince = 0, wrongSince = 0, doneAt = 0;
let labels = [];
const heard = new Array(12).fill(false);

// ---- songbook ---------------------------------------------------------------

function parse(s) {
  const notes = [], gates = [];
  let beat = 0, chord = null, lo = 127, hi = 0;
  for (const tok of s.tune.split(/\s+/)) {
    if (!tok || tok === '|') continue;
    const m = /^(?:\[(\w+)\])?(r|[A-G]#?\d)(?::([\d.]+))?$/.exec(tok);
    if (!m) throw new Error(`${s.title}: cannot read "${tok}"`);
    if (m[1] && m[1] !== chord) gates.push({ beat, chord: (chord = m[1]) });
    const dur = m[3] ? +m[3] : 1;
    if (m[2] !== 'r') {
      const midi = NOTE_NAMES.indexOf(m[2].slice(0, -1)) + 12 * (+m[2].slice(-1) + 1);
      notes.push({ beat, dur, midi });
      lo = Math.min(lo, midi); hi = Math.max(hi, midi);
    }
    beat += dur;
  }
  return { ...s, notes, gates, beats: beat, lo, hi };
}

const list = $('songs');
for (const s of SONGS) {
  const p = parse(s);
  const chords = [...new Set(p.gates.map((g) => g.chord))];
  const li = document.createElement('li');
  li.innerHTML = `<button class="song" id="song-${s.id}" type="button">
      <span class="song-title">${s.title}</span>
      <span class="chips">${chords.map((c) => `<span class="chip">${c}</span>`).join('')}</span>
      <span class="count">${p.gates.length} chords to play</span>
    </button>`;
  li.firstElementChild.addEventListener('click', () => begin(s));
  list.append(li);
}

// ---- chord diagrams ---------------------------------------------------------

// Low E on the left, as in every songbook. Gradients and the shadow live in
// the hidden <svg> defs in index.html, shared by every diagram on the page.
function diagram(name, withNotes) {
  const { frets, fingers } = SHAPES[name];
  const X = (s) => 22 + s * 24, Y = (f) => 34 + f * 36;
  const played = [...frets].map((f, s) => (f === 'x' ? null : NOTE_NAMES[(OPEN_STRINGS[s] + +f) % 12]));
  let svg = `<svg viewBox="0 0 164 ${withNotes ? 210 : 184}" role="img" aria-label="${name} chord, notes ${played.filter(Boolean).join(' ')}">
    <rect class="board" x="8" y="${Y(0)}" width="148" height="${Y(4) - Y(0)}" rx="3"/>
    <rect class="grain" x="8" y="${Y(0)}" width="148" height="${Y(4) - Y(0)}" rx="3"/>`;
  for (let f = 1; f <= 4; f++) svg += `<rect class="fret" x="8" y="${Y(f) - 1.5}" width="148" height="3"/>`;
  svg += `<rect class="nut" x="6" y="${Y(0) - 6}" width="152" height="8" rx="2"/>`;
  for (let s = 0; s < 6; s++) {
    const w = 3.2 - s * 0.4;
    svg += `<rect class="string ${s < 3 ? 'wound' : 'plain'}" x="${X(s) - w / 2}" y="${Y(0)}" width="${w}" height="${Y(4) - Y(0) + 4}"/>`;
  }
  for (let s = 0; s < 6; s++) {
    const f = frets[s], x = X(s);
    if (f === 'x') svg += `<path class="mute" d="M${x - 5} ${Y(0) - 23}l10 10m0-10-10 10"/>`;
    else if (f === '0') svg += `<circle class="open" cx="${x}" cy="${Y(0) - 18}" r="5.5"/>`;
    else {
      svg += `<circle class="dot" cx="${x}" cy="${Y(+f - 0.5)}" r="10.5"/>
        <text class="finger" x="${x}" y="${Y(+f - 0.5) + 4.5}">${fingers[s]}</text>`;
    }
    if (withNotes && played[s]) {
      svg += `<g class="n" data-pc="${NOTE_NAMES.indexOf(played[s])}">
        <rect x="${x - 11}" y="${Y(4) + 12}" width="22" height="18" rx="9"/>
        <text x="${x}" y="${Y(4) + 25}">${played[s]}</text></g>`;
    }
  }
  return svg + '</svg>';
}

function setCard(chord, next) {
  $('chord-name').textContent = chord;
  $('diagram').innerHTML = diagram(chord, true);
  labels = [...$('diagram').querySelectorAll('.n')];
  $('next').classList.toggle('gone', !next);
  if (next) {
    $('next-name').textContent = next;
    $('next-diagram').innerHTML = diagram(next, false);
  }
}

function paintHeard() {
  for (const el of labels) el.classList.toggle('lit', heard[+el.dataset.pc]);
}

// ---- sound ------------------------------------------------------------------

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
    loadVoice().catch((e) => console.warn('melody voice did not load, the plain synth plays instead:', e));
  }
  ctx.resume();
}

// The melody voice is a vibraphone rendered with raea (tools/audio/melody.tsx):
// SCALE[i] sounds from i × SLOT seconds into audio/melody.m4a, so a note is a
// slice of one decoded file, and a pitch not in SCALE is the nearest one at a
// shifted rate. SCALE and SLOT mirror melody.tsx's.
const SCALE = [62, 64, 66, 67, 69, 71, 72, 74, 76], SLOT = 4.5;
let voice = null;
const onsets = [];

async function loadVoice() {
  const res = await fetch('audio/melody.m4a');
  if (!res.ok) throw new Error(`audio/melody.m4a: ${res.status}`);
  const buf = await ctx.decodeAudioData(await res.arrayBuffer());
  // each note's first sample, not i × SLOT: some decoders keep AAC's priming silence and start the whole file late
  const x = buf.getChannelData(0), sr = buf.sampleRate;
  SCALE.forEach((_, i) => {
    let k = Math.round(i * SLOT * sr);
    const end = Math.min(x.length, Math.round((i + 1) * SLOT * sr));
    while (k < end && Math.abs(x[k]) < 1e-3) k++;
    onsets[i] = k / sr;
  });
  voice = buf;
}

function pluck(midi, t, beats) {
  const end = t + beats * spb, g = ctx.createGain();
  g.connect(bus);
  if (!voice) return synth(midi, t, end, g);
  let i = 0;
  for (let j = 1; j < SCALE.length; j++) if (Math.abs(SCALE[j] - midi) < Math.abs(SCALE[i] - midi)) i = j;
  const src = ctx.createBufferSource();
  src.buffer = voice;
  src.playbackRate.value = 2 ** ((midi - SCALE[i]) / 12);
  // it rings for its written length, then is damped like a bar under the pedal
  g.gain.setValueAtTime(1, t);
  g.gain.setTargetAtTime(0, end, 0.1);
  src.connect(g);
  src.start(t, onsets[i], (i + 1) * SLOT - onsets[i]);
  src.stop(end + 0.8);
}

// The fallback when the file cannot load: a triangle with a quick bloom and a gentle tail.
function synth(midi, t, end, g) {
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.4, t + 0.012);
  g.gain.setTargetAtTime(0.2, t + 0.012, 0.15);
  g.gain.setTargetAtTime(0, end - 0.05, 0.05);
  o.connect(g);
  o.start(t);
  o.stop(end + 0.4);
}

// ---- the round --------------------------------------------------------------

function status(text) {
  if ($('status').textContent !== text) $('status').textContent = text;
}

function progress() {
  $('progress').textContent = `${gi} / ${song.gates.length}`;
}

// The song opens at once and the microphone is asked for from there: the
// permission prompt can sit unanswered for as long as the player likes, and
// a tap that seems to do nothing gets tapped again.
function begin(s) {
  audio();
  const askMic = !readMic && !micAsked;
  if (askMic) { micAsked = true; micWhy = ''; } // before start(), whose first status reads it
  start(s);
  if (!askMic) return;
  openMic(ctx)
    .then((read) => { readMic = read; })
    .catch((e) => {
      console.warn('no microphone, Skip it is:', e);
      // browsers hide the microphone entirely from plain-http pages that are not localhost
      micWhy = !isSecureContext ? 'it needs an https address'
        : e.name === 'NotAllowedError' ? 'it is blocked in the browser settings'
        : e.name === 'NotFoundError' ? 'no microphone was found'
        : 'the microphone could not start';
    })
    .finally(() => { micAsked = false; if (state === 'wait') status(ask()); });
}

function ask() {
  const chord = song.gates[gi].chord;
  const mic = readMic ? 'on' : micAsked ? 'asking' : 'off';
  $('mic').dataset.state = mic;
  $('mic').title = { on: 'Listening', asking: 'Waiting for microphone permission', off: `Not listening: ${micWhy}` }[mic];
  return mic === 'on' ? `Listening: strum ${chord}`
    : mic === 'asking' ? 'Allow the microphone so Strum can hear you'
    : `Not listening (${micWhy}). Play ${chord}, then tap Skip`;
}

function start(s) {
  tune = s;
  song = parse(s);
  spb = 60 / song.bpm;
  gi = 0;
  bus?.disconnect();
  bus = ctx.createGain();
  bus.connect(master);
  $('title').textContent = song.title;
  $('done').hidden = true;
  $('play').classList.remove('over');
  $('start').hidden = true;
  $('play').hidden = false;
  waitGate();
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(frame);
}

function leave() {
  state = 'idle';
  cancelAnimationFrame(raf);
  bus?.disconnect(); // drops every note already scheduled
  $('play').hidden = true;
  $('start').hidden = false;
}

function waitGate() {
  state = 'wait';
  okSince = wrongSince = 0;
  const chord = song.gates[gi].chord;
  setCard(chord, song.gates[gi + 1]?.chord);
  status(ask());
  $('skip').disabled = false;
  progress();
}

function accept() {
  if (state !== 'wait') return;
  const next = song.gates[gi + 1];
  segB0 = song.gates[gi].beat;
  segB1 = next ? next.beat : song.beats;
  segT0 = ctx.currentTime + 0.08;
  for (const n of song.notes) {
    if (n.beat >= segB0 && n.beat < segB1) pluck(n.midi, segT0 + (n.beat - segB0) * spb, n.dur);
  }
  gi++;
  state = 'play';
  heard.fill(false);
  paintHeard();
  const card = $('card');
  card.classList.remove('hit');
  void card.offsetWidth; // restart the animation
  card.classList.add('hit');
  card.style.setProperty('--lvl', 0);
  status(next ? `Keep it ringing, ${next.chord} is next` : 'Last chord, let it ring');
  $('skip').disabled = true;
  progress();
}

function finish() {
  state = 'done';
  doneAt = performance.now();
  status('');
  $('play').classList.add('over');
  $('done').hidden = false;
  $('again').focus();
}

function frame(now) {
  raf = requestAnimationFrame(frame);
  if (state === 'wait' && readMic) {
    const r = readMic();
    const chord = song.gates[gi].chord;
    const ok = judge(r, chord, heard);
    $('card').style.setProperty('--lvl', Math.min(1, r.level / 50));
    paintHeard();
    if (ok) {
      okSince ||= now;
      if (now - okSince >= HOLD_MS) accept();
    } else {
      okSince = 0;
      if (!r.loud) wrongSince = 0;
      else if (!wrongSince) wrongSince = now;
      else if (now - wrongSince > NUDGE_MS) status(`Not ${chord} yet: the dark notes aren't ringing`);
    }
  }
  if (state === 'play' && ctx.currentTime >= segT0 + (segB1 - segB0) * spb) {
    if (gi < song.gates.length) waitGate();
    else finish();
  }
  drawLane(now);
}

// ---- the lane: the tune scrolling past a playhead ----------------------------

const lane = $('lane'), lx = lane.getContext('2d');

// Checked every frame rather than on resize: the end card changes the
// lane's width without the window changing at all.
function sizeLane(w, h) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (lane.width === Math.round(w * dpr) && lane.height === Math.round(h * dpr)) return;
  lane.width = Math.round(w * dpr);
  lane.height = Math.round(h * dpr);
  lx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawLane(now) {
  const w = lane.clientWidth, h = lane.clientHeight;
  sizeLane(w, h);
  lx.clearRect(0, 0, w, h);
  // when the song is over the lane shows all of it at once, a light sweeping across
  const done = state === 'done';
  const beat = done ? 0 : state === 'play' ? segB0 + Math.min(segB1 - segB0, Math.max(0, (ctx.currentTime - segT0) / spb))
    : song.gates[gi].beat;
  const ppb = done ? (w - 32) / song.beats : Math.max(34, Math.min(60, w / 14));
  const head = done ? 16 : w * 0.3;
  const sweep = ((now - doneAt) / 1600 % 1.4) * w;
  const top = 40, bottom = h - 14, span = Math.max(7, song.hi - song.lo);
  const yOf = (midi) => bottom - ((midi - song.lo) / span) * (bottom - top);

  // chord changes: a line down the lane and the chord's name on a tab
  lx.font = '700 14px ui-rounded, system-ui, sans-serif';
  lx.textAlign = 'center';
  for (let i = 0; i < song.gates.length; i++) {
    const g = song.gates[i], x = head + (g.beat - beat) * ppb;
    if (x < -30 || x > w + 30) continue;
    const waiting = state === 'wait' && i === gi;
    const past = i < gi;
    lx.globalAlpha = past ? 0.3 : 1;
    lx.fillStyle = waiting ? `rgba(126, 224, 160, ${0.18 + 0.1 * Math.sin(now / 180)})` : 'rgba(247, 236, 217, 0.08)';
    lx.fillRect(x - 1, 30, 2, h - 30);
    if (done) continue; // too close together for their tabs
    lx.fillStyle = waiting ? '#7ee0a0' : '#f2b45a';
    lx.beginPath();
    lx.roundRect(x - 18, 6, 36, 22, 11);
    lx.fill();
    lx.fillStyle = '#1b120d';
    lx.fillText(g.chord, x, 22);
  }

  // melody notes as glowing pills; the one sounding now is lit
  for (const n of song.notes) {
    const x = head + (n.beat - beat) * ppb, len = n.dur * ppb - 4;
    if (x + len < 0 || x > w) continue;
    const on = done ? Math.abs(x + len / 2 - sweep) < 36 : state === 'play' && beat >= n.beat && beat < n.beat + n.dur;
    lx.globalAlpha = !done && n.beat + n.dur <= beat ? 0.28 : 1;
    lx.shadowBlur = on ? 14 : 0;
    lx.shadowColor = '#ffd58a';
    lx.fillStyle = on ? '#fff1cf' : '#e9a64e';
    lx.beginPath();
    lx.roundRect(x, yOf(n.midi) - 5, len, 10, 5);
    lx.fill();
  }
  lx.shadowBlur = 0;
  lx.globalAlpha = 1;

  if (done) return;
  // playhead
  lx.fillStyle = 'rgba(255, 241, 207, 0.85)';
  lx.fillRect(head - 1, 30, 2, h - 30);
}

// ---- controls ---------------------------------------------------------------

$('skip').addEventListener('click', accept);
$('back').addEventListener('click', leave);
$('to-songs').addEventListener('click', leave);
$('again').addEventListener('click', () => start(tune));
addEventListener('keydown', (e) => {
  if (e.repeat || $('play').hidden) return;
  if (e.code === 'Escape') { e.preventDefault(); leave(); }
  else if (e.code === 'Space' && state === 'wait') { e.preventDefault(); accept(); }
});

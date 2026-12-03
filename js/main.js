// main.js — Strum: the melody plays, the player strums the chords.
//
// A song is cut at every chord change into segments. A segment's melody is
// scheduled on the AudioContext clock only once its chord has been heard, so
// "pausing" is simply not having scheduled the next segment yet: there is no
// transport to stop and nothing to resync.
//
// The tuner (bottom of the file) is its own screen on the same microphone.

import { SONGS, CATEGORIES, SHAPES, OPEN_STRINGS, VOICE, parse } from './songs.js';
import { openMic, judge, NOTE_NAMES } from './listen.js';

const $ = (id) => document.getElementById(id);
const HOLD_MS = 120; // the chord must stay right this long, so one lucky frame of a fumble is not enough
const NUDGE_MS = 2500; // strumming but not matching this long earns a hint

let ctx, master, bus, mic = null, micAsked = false, micWhy = '';
let tune, song, gi = 0, state = 'idle', raf = 0;
let segT0 = 0, segB0 = 0, segB1 = 0, spb = 0.6, okSince = 0, wrongSince = 0, doneAt = 0;
let labels = [];
const heard = new Array(12).fill(false);

// ---- songbook ---------------------------------------------------------------

// One tab and one list per category. Every list sits in the same grid cell
// and only the chosen one is visible, so the shelf is as tall as the longest
// list and switching tabs moves nothing else on the screen.
const tabs = $('tabs'), shelf = $('shelf');
for (const c of CATEGORIES) {
  tabs.insertAdjacentHTML('beforeend', `<button class="tab" type="button" data-cat="${c.id}" aria-pressed="false">${c.title}</button>`);
  shelf.insertAdjacentHTML('beforeend', `<ul class="songs" data-cat="${c.id}" aria-label="${c.title} songs"></ul>`);
}
function pick(cat) {
  for (const el of [...tabs.children, ...shelf.children]) {
    el.classList.toggle('on', el.dataset.cat === cat);
    if (el.matches('.tab')) el.setAttribute('aria-pressed', el.dataset.cat === cat);
  }
}
tabs.addEventListener('click', (e) => e.target.closest('.tab') && pick(e.target.closest('.tab').dataset.cat));
pick(CATEGORIES[0].id);

for (const s of SONGS) {
  const p = parse(s);
  const chords = [...new Set(p.gates.map((g) => g.chord))];
  const li = document.createElement('li');
  li.innerHTML = `<button class="song" id="song-${s.id}" type="button">
      <span class="song-title">${s.title}</span>
      <span class="chips">${chords.map((c) => `<span class="chip">${c}</span>`).join('')}</span>
    </button>`;
  li.firstElementChild.addEventListener('click', () => begin(s));
  shelf.querySelector(`[data-cat="${s.cat}"]`).append(li);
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
// every semitone from VOICE.low, note i sounding from i × VOICE.slot seconds
// into audio/melody.m4a, so a note is a slice of one decoded file. A pitch
// outside the range is the nearest end at a shifted rate.
const SLOT = VOICE.slot, NOTES = VOICE.high - VOICE.low + 1;
let voice = null;
const onsets = [];

async function loadVoice() {
  const res = await fetch('audio/melody.m4a');
  if (!res.ok) throw new Error(`audio/melody.m4a: ${res.status}`);
  const buf = await ctx.decodeAudioData(await res.arrayBuffer());
  // each note's first sample, not i × SLOT: some decoders keep AAC's priming silence and start the whole file late
  const x = buf.getChannelData(0), sr = buf.sampleRate;
  for (let i = 0; i < NOTES; i++) {
    let k = Math.round(i * SLOT * sr);
    const end = Math.min(x.length, Math.round((i + 1) * SLOT * sr));
    while (k < end && Math.abs(x[k]) < 1e-3) k++;
    onsets[i] = k / sr;
  }
  voice = buf;
}

function pluck(midi, t, beats) {
  const end = t + beats * spb, g = ctx.createGain();
  g.connect(bus);
  if (!voice) return synth(midi, t, end, g);
  const i = Math.max(0, Math.min(NOTES - 1, midi - VOICE.low));
  const src = ctx.createBufferSource();
  src.buffer = voice;
  src.playbackRate.value = 2 ** ((midi - VOICE.low - i) / 12);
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

// The song (or the tuner) opens at once and the microphone is asked for from
// there: the permission prompt can sit unanswered for as long as the player
// likes, and a tap that seems to do nothing gets tapped again.
function begin(s) {
  audio();
  wantMic(); // before start(), whose first status reads micAsked
  start(s);
}

function wantMic() {
  if (mic || micAsked) return;
  micAsked = true;
  micWhy = '';
  openMic(ctx)
    .then((m) => { mic = m; })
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

// The badge on a card says whether Strum can hear; returns on, asking or off.
function micBadge(el) {
  const st = mic ? 'on' : micAsked ? 'asking' : 'off';
  if (el.dataset.state !== st) {
    el.dataset.state = st;
    el.title = { on: 'Listening', asking: 'Waiting for microphone permission', off: `Not listening: ${micWhy}` }[st];
  }
  return st;
}

function ask() {
  const chord = song.gates[gi].chord;
  const st = micBadge($('mic'));
  return st === 'on' ? `Listening: strum ${chord}`
    : st === 'asking' ? 'Allow the microphone so Strum can hear you'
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
  if (state === 'wait' && mic) {
    const r = mic.chord();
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
$('tune').addEventListener('click', openTuner);
$('tuner-back').addEventListener('click', closeTuner);
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (!$('tuner').hidden) {
    if (e.code === 'Escape') { e.preventDefault(); closeTuner(); }
    return;
  }
  if ($('play').hidden) return;
  if (e.code === 'Escape') { e.preventDefault(); leave(); }
  else if (e.code === 'Space' && state === 'wait') { e.preventDefault(); accept(); }
});

// ---- the tuner --------------------------------------------------------------
//
// Pluck a string and the needle shows how far it is from the nearest of the
// six open strings (standard tuning: they are a fourth or a third apart, so a
// string up to two semitones off still finds its own). A string held in tune
// for a moment is ticked off; the next one to pluck is named underneath.

const STRING_NAMES = ['low E', 'A', 'D', 'G', 'B', 'high E'];
const IN_TUNE = 5;     // cents either way: closer than most ears can tell inside a chord
const SETTLE_MS = 500; // held in tune this long and the string is ticked off
const SILENT_MS = 350; // no pitch for this long and the needle rests
const DEG = 1.2;       // degrees of needle per cent: ±50 cents is ±60 degrees
const tuned = new Array(6).fill(false);
let tString = 0, tCents = 0, tSince = 0, tHeard = -1e9;

const pegs = $('pegs');
for (let s = 0; s < 6; s++) {
  pegs.insertAdjacentHTML('beforeend', `<li class="peg" aria-label="${STRING_NAMES[s]} string">${s === 5 ? 'e' : NOTE_NAMES[OPEN_STRINGS[s] % 12]}</li>`);
}

// the gauge's face, around the needle's pivot
{
  const at = (deg, r) => [120 + r * Math.sin((deg * Math.PI) / 180), 131 - r * Math.cos((deg * Math.PI) / 180)].map((v) => v.toFixed(2)).join(' ');
  let ticks = '';
  for (let c = -50; c <= 50; c += 5) {
    const inner = c === 0 ? 76 : c % 25 === 0 ? 84 : c % 10 === 0 ? 88 : 93;
    ticks += `<path class="tick${c % 10 === 0 ? ' major' : ''}" d="M${at(c * DEG, 100)}L${at(c * DEG, inner)}"/>`;
  }
  $('ticks').innerHTML = ticks;
  $('zone').setAttribute('d', `M${at(-IN_TUNE * DEG, 106)}A106 106 0 0 1 ${at(IN_TUNE * DEG, 106)}`);
}

function openTuner() {
  audio();
  wantMic();
  tuned.fill(false); // strings drift: every visit starts afresh
  tHeard = -1e9;
  for (const el of pegs.children) el.classList.remove('tuned', 'now');
  $('start').hidden = true;
  $('tuner').hidden = false;
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(tunerFrame);
}

function closeTuner() {
  cancelAnimationFrame(raf);
  $('tuner').hidden = true;
  $('start').hidden = false;
  $('tune').focus();
}

const Cap = (t) => t[0].toUpperCase() + t.slice(1);

function say(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function tunerFrame(now) {
  raf = requestAnimationFrame(tunerFrame);
  const st = micBadge($('t-mic'));
  const hz = mic ? mic.hz() : 0;
  if (hz) {
    const midi = 69 + 12 * Math.log2(hz / 440);
    let s = 0;
    for (let i = 1; i < 6; i++) if (Math.abs(midi - OPEN_STRINGS[i]) < Math.abs(midi - OPEN_STRINGS[s])) s = i;
    const cents = (midi - OPEN_STRINGS[s]) * 100;
    const same = s === tString && now - tHeard < SILENT_MS;
    tCents = same ? tCents + (cents - tCents) * 0.3 : cents; // steadies the needle without lagging a turned peg
    if (!same) tSince = 0;
    tString = s;
    tHeard = now;
    if (Math.abs(tCents) > IN_TUNE) tSince = 0;
    else if (!tSince) tSince = now;
    else if (now - tSince >= SETTLE_MS && !tuned[s]) {
      tuned[s] = true;
      pegs.children[s].classList.add('tuned');
      pegs.children[s].setAttribute('aria-label', `${STRING_NAMES[s]} string, in tune`);
    }
  }
  const live = now - tHeard < SILENT_MS;
  const ok = live && Math.abs(tCents) <= IN_TUNE;
  const next = tuned.indexOf(false);
  const shown = live || next < 0 ? tString : next;
  say($('t-note'), NOTE_NAMES[OPEN_STRINGS[shown] % 12]);
  $('dial').classList.toggle('idle', !live);
  $('needle').setAttribute('transform', `rotate(${live ? Math.max(-50, Math.min(50, tCents)) * DEG : 0} 120 131)`);
  $('t-card').style.setProperty('--lvl', ok ? 1 : 0);
  $('t-card').classList.toggle('ok', ok);
  for (let i = 0; i < 6; i++) pegs.children[i].classList.toggle('now', i === shown && (live || next >= 0));
  const c = Math.round(Math.abs(tCents));
  say($('t-read'), !live ? '' : ok ? 'In tune' : tCents < 0 ? `Too low, tighten · ${c}¢` : `Too high, loosen · ${c}¢`);
  say($('t-status'),
    st === 'asking' ? 'Allow the microphone so Strum can hear you'
      : st === 'off' ? `Not listening (${micWhy})`
      : next < 0 ? 'All six in tune. Pick a song!'
      : live ? (ok ? `${Cap(STRING_NAMES[tString])} string is in tune` : `${Cap(STRING_NAMES[tString])} string: turn its peg slowly while it rings`)
      : `Pluck the ${STRING_NAMES[next]} string`);
}

// ---- updates (sw.js says how they work) --------------------------------------
//
// An update waiting when Strum opens is taken by ../arcade/update-on-open.js.
// One found later (an installed app is often resumed rather than reopened, so
// this also asks whenever it comes back to the foreground) is offered on the
// start screen, and only a tap there reloads: never in the middle of a song.

let swReg = null, updateAsked = false;

function swVersion(worker) {
  return new Promise((resolve) => {
    if (!worker) return resolve(null);
    const ch = new MessageChannel();
    const bail = setTimeout(() => resolve(null), 1500);
    ch.port1.onmessage = (e) => { clearTimeout(bail); resolve(e.data?.version || null); };
    worker.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
  });
}

function offerUpdate() {
  if (swReg?.waiting && navigator.serviceWorker.controller) $('update').hidden = false;
}

$('update').addEventListener('click', () => {
  updateAsked = true;
  $('update').textContent = 'Updating…';
  swReg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
  setTimeout(() => location.reload(), 3000); // controllerchange does not always come (hub §3)
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      swReg = reg;
      reg.update().catch(() => {});
      offerUpdate();
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => { if (w.state === 'installed') offerUpdate(); });
      });
    })
    .catch(() => {}); // offline or unsupported: Strum runs fine without it
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) swReg?.update().catch(() => {});
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updateAsked) location.reload(); });
  swVersion(navigator.serviceWorker.controller).then((v) => { if (v) $('version').textContent = ` Strum ${v}.`; });
}

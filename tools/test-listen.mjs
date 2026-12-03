// test-listen.mjs — does listen.js tell the four chords apart?
//
//   node tools/test-listen.mjs
//
// Synthesises strummed chords (each string with decaying overtones, a little
// out of tune, over noise), windows and transforms them the way an
// AnalyserNode does, and checks judge(): every shape is heard as itself and
// as none of the others, and a single string, a melody note or plain noise
// is heard as no chord at all. Real guitars through real mics are messier;
// this only guards the logic.
//
// Then the tuner's pitch(): each open string, in tune and off by a little or
// a lot, at both common sample rates, must read within a cent and a half,
// and never an octave up when the fundamental is weak.
//
// Then the songbook: every tune reads, every chord it asks for has a shape,
// every song sits in a category that has room for it, and every note is
// inside the melody voice that tools/audio/melody.tsx renders, whose numbers
// must agree with songs.js's VOICE.

import { readFileSync } from 'node:fs';
import { chroma, judge, parseChord, pitch } from '../js/listen.js';
import { SONGS, CATEGORIES, SHAPES, OPEN_STRINGS, VOICE, parse } from '../js/songs.js';

const SR = 48000, N = 16384;
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// levels: per-string gain, in the order of midis (a real strum is uneven)
function spectrum(midis, { noise = 0.001, gain = 1, levels = [] } = {}) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (const [j, midi] of midis.entries()) {
    const f0 = 440 * 2 ** ((midi - 69 + (rnd() - 0.5) * 0.3) / 12); // ±15 cents
    for (let h = 1; h <= 10; h++) {
      const amp = (gain * (levels[j] ?? 1) * (0.5 + rnd())) / h ** 1.2, ph = rnd() * 6.283;
      for (let i = 0; i < N; i++) re[i] += amp * Math.sin((6.283185 * f0 * h * i) / SR + ph);
    }
  }
  for (let i = 0; i < N; i++) {
    re[i] += noise * (rnd() * 2 - 1);
    re[i] *= 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / N) + 0.08 * Math.cos((4 * Math.PI * i) / N); // Blackman, like the analyser
  }
  fft(re, im);
  const db = new Float32Array(N / 2);
  for (let k = 0; k < N / 2; k++) db[k] = 20 * Math.log10(Math.hypot(re[k], im[k]) / N);
  return db;
}

function fft(re, im) {
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < N; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(a * k), wi = Math.sin(a * k);
        const xr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
        const xi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
        re[i + k + len / 2] = re[i + k] - xr; im[i + k + len / 2] = im[i + k] - xi;
        re[i + k] += xr; im[i + k] += xi;
      }
    }
  }
}

const voicing = (name) =>
  [...SHAPES[name].frets].flatMap((f, s) => (f === 'x' ? [] : [OPEN_STRINGS[s] + +f]));

const heard = new Array(12);
const hears = (db, chord) => judge(chroma(db, SR), chord, heard);
const names = Object.keys(SHAPES);
let fails = 0;
const check = (ok, what) => { if (!ok) { fails++; console.log('FAIL', what); } };

for (const played of names) {
  for (let take = 0; take < 3; take++) {
    const db = spectrum(voicing(played), { gain: [1, 0.05, 0.01][take] });
    for (const target of names) {
      if (played === target + '7') continue; // A7 holds all of A: either answer is fair
      check(hears(db, target) === (target === played), `played ${played} (take ${take}), asked for ${target}`);
    }
  }
  // a beginner who misses the lowest string still gets there, unless it was the only root (A7, D7)
  const v = voicing(played);
  const rootStays = v.slice(1).some((m) => m % 12 === v[0] % 12);
  check(hears(spectrum(v.slice(1)), played) === rootStays, `${played} without its lowest string`);
  // thin strings ring quieter than wound ones, and a beginner's top string quieter still:
  // the owner's D on a phone mic heard D and A but never the F# on the high E
  const tapered = v.map((_, j) => 1 - (0.7 * j) / (v.length - 1));
  tapered[tapered.length - 1] = 0.1; // top string 20 dB down
  check(hears(spectrum(v, { levels: tapered }), played), `${played} with a quiet top string`);
  // a single string's overtones (octave, fifth, major third) must not pass for its chord
  for (const midi of v) {
    for (const target of names) check(!hears(spectrum([midi]), target), `single string ${midi} heard as ${target}`);
  }
}
for (const target of names) {
  check(!hears(spectrum([55]), target), `single G3 string heard as ${target}`);
  check(!hears(spectrum([74]), target), `melody D5 heard as ${target}`);
  check(!hears(spectrum([], { noise: 0.05 }), target), `noise heard as ${target}`);
}
const silent = new Float32Array(N / 2).fill(-Infinity);
check(!hears(silent, 'G'), 'digital silence heard as G');

// one plucked string as the microphone hears it: decaying-free partials, slightly random, over noise
function wave(hz, { sr = SR, fundamental = 1, gain = 0.2, noise = 0.002 } = {}) {
  const parts = [];
  for (let h = 1; h <= 10; h++) parts.push([(6.283185307 * hz * h) / sr, (gain * (h === 1 ? fundamental : 1) * (0.5 + rnd())) / h ** 1.2, rnd() * 6.283]);
  const x = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let v = noise * (rnd() * 2 - 1);
    for (const [w, a, ph] of parts) v += a * Math.sin(w * i + ph);
    x[i] = v;
  }
  return x;
}
const centsOff = (got, want) => 1200 * Math.log2(got / want);
for (const sr of [48000, 44100]) {
  for (const midi of OPEN_STRINGS) {
    for (const off of [-45, -12, -3, 0, 4, 30]) {
      const hz = 440 * 2 ** ((midi + off / 100 - 69) / 12), got = pitch(wave(hz, { sr }), sr);
      check(got && Math.abs(centsOff(got, hz)) < 1.5, `string ${midi} ${off} cents at ${sr} read ${got.toFixed(2)} Hz for ${hz.toFixed(2)}`);
    }
  }
}
for (const midi of [40, 45]) { // low strings whose octave drowns the fundamental
  const hz = 440 * 2 ** ((midi - 69) / 12), got = pitch(wave(hz, { fundamental: 0.15 }), SR);
  check(got && Math.abs(centsOff(got, hz)) < 1.5, `string ${midi} with a weak fundamental read ${got.toFixed(2)} Hz for ${hz.toFixed(2)}`);
}
check(pitch(wave(82.41, { gain: 0.0005 }), SR) === 0, 'a string too quiet to tune on still read a pitch');
check(pitch(wave(0, { gain: 0, noise: 0.05 }), SR) === 0, 'noise read as a pitch');
check(pitch(new Float32Array(N), SR) === 0, 'silence read as a pitch');

const score = readFileSync(new URL('./audio/melody.tsx', import.meta.url), 'utf8');
const [, low, high, slot] = /LOW = (\d+), HIGH = (\d+), SLOT = ([\d.]+)/.exec(score) ?? [];
check(+low === VOICE.low && +high === VOICE.high && +slot === VOICE.slot, `melody.tsx renders ${low}-${high} every ${slot}s, songs.js VOICE says otherwise`);
for (const s of SONGS) {
  let song;
  try { song = parse(s); } catch (e) { check(false, e.message); continue; }
  for (const { chord } of song.gates) {
    check(chord in SHAPES, `${s.title}: no shape for ${chord}`);
    try { parseChord(chord); } catch { check(false, `${s.title}: listen.js cannot hear ${chord}`); }
  }
  check(CATEGORIES.some((c) => c.id === s.cat), `${s.title}: no category "${s.cat}"`);
  check(song.lo >= VOICE.low && song.hi <= VOICE.high, `${s.title}: notes ${song.lo}-${song.hi} leave the voice's ${VOICE.low}-${VOICE.high}`);
}

for (const c of CATEGORIES) {
  const n = SONGS.filter((s) => s.cat === c.id).length;
  check(n >= 1 && n <= 8, `${c.title} holds ${n} songs: 1 to 8 fit a sideways phone without scrolling`);
}

console.log(fails ? `${fails} failed` : 'all good');
process.exit(fails ? 1 : 0);

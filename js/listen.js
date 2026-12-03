// listen.js — hearing a strummed chord through the microphone.
//
// The song is paused on a chord it already knows, so this never has to name
// an unknown chord: it only has to answer "is that G?". It folds the
// spectrum's peaks into 12 pitch classes (a chroma vector) and then asks two
// things:
//   1. of the 36 major, minor and dominant seventh chords, is the target the
//      closest match? (a seventh chord may also come out as its own triad)
//   2. is every note of the chord actually there? (A7's G too, so a plain A
//      is not taken for it)
// The second is what stops one plucked G string from passing as a G chord:
// a single string's overtones (octave, fifth, major third) are a major triad.
// So presence is judged only where the strings themselves sound (every
// fretted note of these open chords is under 400 Hz, while the overtone that
// fakes a third is the 5th, two octaves up: low E's is G# at 412 Hz, which
// would make one open string an E chord), and per note by its own
// strongest peak rather than a sum: a chord with two roots and one thin top
// string otherwise buries that string's note under the roots.
//
// pitch() is the tuner's ear: one string's frequency, to a fraction of a cent.
//
// Pure functions up top so tools/test-listen.mjs can feed them synthetic
// spectra and waves in Node; openMic() at the bottom is the only browser part.

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const LO_HZ = 75;     // just under low E (82 Hz)
const HI_HZ = 1400;   // above this it is mostly overtones and pick noise
const PEAK_DB = 20;   // a peak counts this far above the band's median, which is the noise floor
const LOUD_DB = 30;   // and the loudest must stand this far above it, or nobody strummed
const FUND_HZ = 400;  // top of the band where chord tones are looked for: G's high G is 392, low E's 5th overtone 412
const PRESENT_DB = 30; // a chord tone is "heard" this close to the loudest peak in that band; the 400 Hz band, not this, is what keeps single strings out

// Overtones of one plucked string as [semitones above the note, weight]:
// harmonics 1–6 are the note, octave, fifth, two octaves, major third, fifth.
const HARMONICS = [[0, 1], [0, 0.5], [7, 0.33], [0, 0.25], [4, 0.2], [7, 0.17]];

// The chord's pitch classes: root, third, fifth, and the flat seventh of a 7 chord.
export function parseChord(name) {
  const m = /^([A-G]#?)(m?)(7?)$/.exec(name);
  if (!m) throw new Error(`unknown chord ${name}`);
  const root = NOTE_NAMES.indexOf(m[1]);
  return [0, m[2] ? 3 : 4, 7, ...(m[3] ? [10] : [])].map((iv) => (root + iv) % 12);
}

const TEMPLATES = [];
for (const root of NOTE_NAMES) {
  // the sevenths are here because without them D7's C, with its F# quiet, reads as A minor
  for (const q of ['', 'm', '7']) {
    const t = new Float32Array(12);
    for (const pc of parseChord(root + q)) for (const [off, w] of HARMONICS) t[(pc + off) % 12] += w;
    const len = Math.hypot(...t);
    for (let i = 0; i < 12; i++) t[i] /= len;
    TEMPLATES.push({ name: root + q, t });
  }
}

const scratch = new Float32Array(8192);
const result = { ch: new Float32Array(12), tone: new Float32Array(12), level: 0, loud: false };

// db: an AnalyserNode's getFloatFrequencyData. Fills and returns `result`
// (reused every frame): ch is the chroma, tone the strongest peak per pitch
// class under FUND_HZ (dB above the floor, 0 for none), level is dB above
// the noise floor, loud says whether something was played at all.
export function chroma(db, sampleRate) {
  const ch = result.ch, tone = result.tone;
  ch.fill(0);
  tone.fill(0);
  result.level = 0;
  result.loud = false;
  const binHz = sampleRate / (db.length * 2);
  const lo = Math.ceil(LO_HZ / binHz);
  const hi = Math.min(db.length - 2, Math.floor(HI_HZ / binHz));
  const band = scratch.subarray(0, hi - lo + 1);
  band.set(db.subarray(lo, hi + 1));
  band.sort();
  const floor = band[band.length >> 1];
  if (!Number.isFinite(floor)) return result; // a muted or silent input reads -Infinity
  let loudest = floor;
  for (let k = lo; k <= hi; k++) {
    const a = db[k - 1], b = db[k], c = db[k + 1];
    if (b < floor + PEAK_DB || b < a || b <= c) continue;
    if (b > loudest) loudest = b;
    // parabolic interpolation puts the peak between bins: at the low strings
    // a semitone is under two bins wide, so the raw bin can name the wrong note
    const p = (0.5 * (a - c)) / (a - 2 * b + c || 1);
    const hz = (k + p) * binHz;
    const pc = ((Math.round(69 + 12 * Math.log2(hz / 440)) % 12) + 12) % 12;
    ch[pc] += 10 ** ((b - floor) / 20);
    if (hz <= FUND_HZ) tone[pc] = Math.max(tone[pc], b - floor);
  }
  result.level = loudest - floor;
  result.loud = result.level >= LOUD_DB;
  return result;
}

// heard: an array of 12 booleans to fill (which pitch classes are present).
// Returns whether the chroma is the target chord.
export function judge(r, target, heard) {
  heard.fill(false);
  if (!r.loud) return false;
  const ch = r.ch, tone = r.tone;
  let max = 0;
  for (let i = 0; i < 12; i++) max = Math.max(max, tone[i]);
  for (let i = 0; i < 12; i++) heard[i] = tone[i] > 0 && tone[i] >= max - PRESENT_DB;
  if (!parseChord(target).every((pc) => heard[pc])) return false;
  let best = null, bestScore = -1;
  for (const { name, t } of TEMPLATES) {
    let s = 0;
    for (let i = 0; i < 12; i++) s += ch[i] * t[i];
    if (s > bestScore) { bestScore = s; best = name; }
  }
  // a seventh chord whose 7th is weak may match its plain triad best; step 2 has already heard the 7th
  return best === target || best + '7' === target;
}

// ---- pitch, for the tuner -----------------------------------------------------
//
// YIN (de Cheveigné & Kawahara, 2002): the lag at which the wave best matches
// a shifted copy of itself is its period. The spectrum above cannot do this:
// its bins are 2.9 Hz wide and a cent at low E is 0.05 Hz, while a period
// found to a tenth of a sample is well under a cent. The "first dip under the
// cut" rule is what keeps a low string whose octave is louder than its
// fundamental (most low E strings) from reading an octave up.

const YIN_W = 1024;     // samples compared at each lag: more than the longest period looked for
const YIN_LO_HZ = 60;   // a low E tuned well down still reads
const YIN_HI_HZ = 1000;
const YIN_CUT = 0.12;   // the first dip under this is the period; noise does not dip this low
const QUIET = 0.004;    // RMS under this (about -48 dBFS) is nobody plucking: the tuner's level to tune on a real mic
const yin = new Float32Array(Math.ceil(96000 / YIN_LO_HZ) + 2);

// x: the latest samples, oldest first. Returns Hz, or 0 for no clear pitch.
export function pitch(x, sampleRate) {
  const maxTau = Math.min(yin.length - 2, Math.ceil(sampleRate / YIN_LO_HZ));
  const minTau = Math.max(2, Math.floor(sampleRate / YIN_HI_HZ));
  const start = x.length - YIN_W - maxTau - 1; // the newest stretch: what is ringing now
  if (start < 0) return 0;
  let e = 0;
  for (let i = start; i < x.length; i++) e += x[i] * x[i];
  if (!(Math.sqrt(e / (x.length - start)) >= QUIET)) return 0; // also catches NaN
  let sum = 0;
  for (let tau = 1; tau <= maxTau + 1; tau++) {
    let d = 0;
    for (let i = start; i < start + YIN_W; i++) {
      const v = x[i] - x[i + tau];
      d += v * v;
    }
    sum += d;
    yin[tau] = sum > 0 ? (d * tau) / sum : 1; // difference over its running mean
  }
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (yin[tau] >= YIN_CUT) continue;
    while (tau < maxTau && yin[tau + 1] < yin[tau]) tau++; // down to the bottom of the dip
    const a = yin[tau - 1], b = yin[tau], c = yin[tau + 1], den = a - 2 * b + c;
    return sampleRate / (tau + (den > 0 ? (a - c) / (2 * den) : 0)); // between samples, by a parabola
  }
  return 0;
}

// Returns { chord(), hz() }: the chroma and the pitch of the latest ~0.35 s of microphone input.
export async function openMic(ctx) {
  // The browser's voice processing is built to remove exactly what we want
  // to hear: noise suppression eats sustained tones, AGC pumps the floor.
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const an = ctx.createAnalyser();
  an.fftSize = 16384; // ~2.9 Hz bins at 48 kHz; low E and F are 5 Hz apart
  an.smoothingTimeConstant = 0;
  ctx.createMediaStreamSource(stream).connect(an);
  const db = new Float32Array(an.frequencyBinCount), wave = new Float32Array(an.fftSize);
  return {
    chord() {
      an.getFloatFrequencyData(db);
      return chroma(db, ctx.sampleRate);
    },
    hz() {
      an.getFloatTimeDomainData(wave);
      return pitch(wave, ctx.sampleRate);
    },
  };
}

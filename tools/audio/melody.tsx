// melody.tsx — Strum's melody voice: a vibraphone, one note per slot.
//
//   sh tools/audio/build.sh     (renders this to out/melody.wav, then encodes audio/melody.m4a)
//
// The game plays its melody note by note and stops at every chord change, so
// it needs notes rather than a track: SCALE[i] starts at i × SLOT seconds,
// and js/main.js plays a note by slicing its slot out of the one decoded file
// (a pitch not in SCALE is the nearest one, rate-shifted). SCALE and SLOT are
// mirrored there: change both.
//
// The vibraphone is the Versilian library's (CC0, no credit needed): warm,
// with a long ring, and nothing like the guitar the player is holding, so the
// tune and the chords stay two voices.
import { AbsoluteFill, Composition, Mix, registerRoot, staticFile } from "raea";
import * as Tone from "raea/tone";

const SCALE = ["D4", "E4", "F#4", "G4", "A4", "B4", "C5", "D5", "E5"]; // G major, everything the songs need
const SLOT = 4.5; // a held note, its release and the room's tail all end inside one slot
const HOLD = 2.4; // long enough for the longest note in the book (5 beats at 84 bpm rings out in its release)

// VCSL's vibraphone files are named an octave LOW: D4.wav sounds D5 (measured
// 2026-12-03: its energy sits at twice the named pitch, and a vibraphone bar
// has no partial there; the library lists F2-E5 for an instrument that spans
// F3-F6). So each file is mapped to the note it really sounds, its name's
// octave plus one. These six cover the tune: C4 to F5 as sounded.
const urls = Object.fromEntries(
  ["C3", "E3", "G3", "B3", "D4", "F4"].map((n) => [n.replace(/\d/, (o) => String(+o + 1)), staticFile(`sounds/vcsl-vibraphone/${n}.wav`)]),
);
const room = new Tone.Reverb({ decay: 1.2, preDelay: 0.01, wet: 0.16 }).connect(Tone.buses.music);
const vibes = new Tone.Sampler({ urls, release: 0.8 }).connect(room);
SCALE.forEach((n, i) => vibes.triggerAttackRelease(n, HOLD, i * SLOT, 0.8));

function Silent() {
  return <AbsoluteFill style={{ background: "#000" }}><Mix lufs={-16} ceiling={-1} /></AbsoluteFill>;
}

registerRoot(() => (
  <Composition id="melody" component={Silent} width={64} height={64} fps={30} durationInFrames={Math.ceil(SCALE.length * SLOT * 30)} />
));

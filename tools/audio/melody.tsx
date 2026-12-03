// melody.tsx — Strum's melody voice: a vibraphone, one note per slot.
//
//   sh tools/audio/build.sh     (renders this to out/melody.wav, then encodes audio/melody.m4a)
//
// The game plays its melody note by note and stops at every chord change, so
// it needs notes rather than a track: every semitone from LOW to HIGH (MIDI),
// note i starting at i × SLOT seconds, and js/main.js plays a note by slicing
// its slot out of the one decoded file. The three numbers are songs.js's
// VOICE too; tools/test-listen.mjs checks that they agree.
//
// The vibraphone is the Versilian library's (CC0, no credit needed): warm,
// with a long ring, and nothing like the guitar the player is holding, so the
// tune and the chords stay two voices.
import { AbsoluteFill, Composition, Mix, registerRoot, staticFile } from "raea";
import * as Tone from "raea/tone";

const LOW = 60, HIGH = 79, SLOT = 4; // C4 to G5: every note in the songbook
const HOLD = 2.4; // long enough for the book's long notes, which ring out in the release
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// VCSL's vibraphone files are named an octave LOW: D4.wav sounds D5 (measured
// 2026-12-03: its energy sits at twice the named pitch, and a vibraphone bar
// has no partial there; the library lists F2-E5 for an instrument that spans
// F3-F6). So each file is mapped to the note it really sounds, its name's
// octave plus one.
const urls = Object.fromEntries(
  ["F2", "A2", "C3", "E3", "G3", "B3", "D4", "F4", "A4", "C5", "E5"].map((n) => [n.replace(/\d/, (o) => String(+o + 1)), staticFile(`sounds/vcsl-vibraphone/${n}.wav`)]),
);
const room = new Tone.Reverb({ decay: 1.2, preDelay: 0.01, wet: 0.16 }).connect(Tone.buses.music);
const vibes = new Tone.Sampler({ urls, release: 0.8 }).connect(room);
for (let m = LOW; m <= HIGH; m++) vibes.triggerAttackRelease(NAMES[m % 12] + (Math.floor(m / 12) - 1), HOLD, (m - LOW) * SLOT, 0.8);

function Silent() {
  return <AbsoluteFill style={{ background: "#000" }}><Mix lufs={-16} ceiling={-1} /></AbsoluteFill>;
}

registerRoot(() => (
  <Composition id="melody" component={Silent} width={64} height={64} fps={30} durationInFrames={(HIGH - LOW + 1) * SLOT * 30} />
));

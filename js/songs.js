// songs.js — the songbook, the chord shapes it needs, and the melody voice's range.
//
// A tune is a line of tokens: a note (G4, C#5) or a rest (r), with an
// optional length in beats after a colon (D5:2, B4:0.5; the default is 1).
// [G] before a token changes the chord there; the player stops at every
// change and waits to hear it. Bars (|) are only for the reader. A song in
// 6/8 or 3/4 is still counted in quarter notes: a 6/8 bar is 3 beats.
//
// All traditional or long out of copyright, easiest first: each song after
// the first brings a chord or two the ones before it did not. The Norwegian
// ones are the tunes Norwegian children sing them to; the titles are theirs.
// Melodies are written from memory, simplified where a rhythm would only
// get in a beginner's way.

import { NOTE_NAMES } from './listen.js';

export const SONGS = [
  {
    id: 'lamb',
    title: 'Mary Had a Little Lamb',
    bpm: 100,
    tune: `[G]B4 A4 G4 A4 | B4 B4 B4:2 | [D]A4 A4 A4:2 | [G]B4 D5 D5:2 |
           B4 A4 G4 A4 | B4 B4 B4 B4 | [D]A4 A4 B4 A4 | [G]G4:4`,
  },
  {
    id: 'roro',
    title: 'Ro, ro, ro din båt',
    bpm: 110,
    tune: `[D]D4:1.5 D4:1.5 | D4 E4:0.5 F#4:1.5 | F#4 E4:0.5 F#4 G4:0.5 | A4:3 |
           D5:0.5 D5:0.5 D5:0.5 A4:0.5 A4:0.5 A4:0.5 | F#4:0.5 F#4:0.5 F#4:0.5 D4:0.5 D4:0.5 D4:0.5 |
           [A7]A4 G4:0.5 F#4 E4:0.5 | [D]D4:3`,
  },
  {
    id: 'jakob',
    title: 'Fader Jakob',
    bpm: 110,
    tune: `[A]A4 B4 C#5 A4 | A4 B4 C#5 A4 | C#5 D5 E5:2 | C#5 D5 E5:2 |
           E5:0.5 F#5:0.5 E5:0.5 D5:0.5 C#5 A4 | E5:0.5 F#5:0.5 E5:0.5 D5:0.5 C#5 A4 |
           A4 [E]E4 [A]A4:2 | A4 [E]E4 [A]A4:2`,
  },
  {
    id: 'saints',
    title: 'When the Saints',
    bpm: 120,
    tune: `[G]r G4 B4 C5 | D5:4 | r G4 B4 C5 | D5:4 | r G4 B4 C5 | D5:2 B4:2 | G4:2 B4:2 |
           [D]A4:4 | r B4 B4 A4 | [G]G4:3 G4 | B4:2 D5 D5 | [C]C5:3 B4 C5 | [G]D5:2 B4:2 |
           [D]G4:2 A4:2 | [G]G4:4`,
  },
  {
    id: 'edderkopp',
    title: 'Lille Petter Edderkopp',
    bpm: 100,
    tune: `[G]D4:0.5 | G4 G4:0.5 G4 A4:0.5 | B4 B4:0.5 B4:1.5 | A4 G4:0.5 [D7]A4 B4:0.5 | [G]G4:3 |
           B4:1.5 B4 C5:0.5 | D5:3 | [D7]D5 C5:0.5 B4 C5:0.5 | D5:1.5 [G]B4:1.5 |
           G4:1.5 G4 A4:0.5 | B4:3 | B4 A4:0.5 G4 A4:0.5 | B4:1.5 G4:1.5 |
           D4:0.5 D4:0.5 | G4 G4:0.5 G4 A4:0.5 | B4 B4:0.5 B4:1.5 | A4 G4:0.5 [D7]A4 B4:0.5 | [G]G4:3`,
  },
  {
    id: 'twinkle',
    title: 'Twinkle Twinkle Little Star',
    bpm: 100,
    tune: `[G]G4 G4 D5 D5 | [C]E5 E5 [G]D5:2 | [C]C5 C5 [G]B4 B4 | [D]A4 A4 [G]G4:2 |
           D5 D5 [C]C5 C5 | [G]B4 B4 [D]A4:2 | [G]D5 D5 [C]C5 C5 | [G]B4 B4 [D]A4:2 |
           [G]G4 G4 D5 D5 | [C]E5 E5 [G]D5:2 | [C]C5 C5 [G]B4 B4 | [D]A4 A4 [G]G4:2`,
  },
  {
    id: 'grace',
    title: 'Amazing Grace',
    bpm: 84,
    tune: `[G]D4 | G4:2 B4:0.5 G4:0.5 | B4:2 A4 | [C]G4:2 E4 | [G]D4:2 D4 | G4:2 B4:0.5 G4:0.5 |
           [Em]B4:2 A4 | [D]D5:5 B4 | [G]D5:2 B4:0.5 G4:0.5 | B4:2 A4 | [C]G4:2 E4 |
           [G]D4:2 D4 | G4:2 B4:0.5 G4:0.5 | [D]B4:2 A4 | [G]G4:3`,
  },
  {
    id: 'gladejul',
    title: 'Glade jul',
    bpm: 84,
    tune: `[C]G4:1.5 A4:0.5 G4 | E4:3 | G4:1.5 A4:0.5 G4 | E4:3 | [G7]D5:2 D5 | B4:3 | [C]C5:2 C5 | G4:3 |
           [F]A4:2 A4 | C5:1.5 B4:0.5 A4 | [C]G4:1.5 A4:0.5 G4 | E4:3 |
           [F]A4:2 A4 | C5:1.5 B4:0.5 A4 | [C]G4:1.5 A4:0.5 G4 | E4:3 |
           [G7]D5:2 D5 | F5:1.5 D5:0.5 B4 | [C]C5:3 | E5:3 | C5 G4 E4 | [G7]G4:1.5 F4:0.5 D4 | [C]C4:6`,
  },
  {
    id: 'greensleeves',
    title: 'Greensleeves',
    bpm: 100,
    tune: `[Am]A4 | C5:2 D5 | E5:1.5 F5:0.5 E5 | [G]D5:2 B4 | G4:1.5 A4:0.5 B4 | [F]C5:2 A4 |
           [E]A4:1.5 G#4:0.5 A4 | B4:2 G#4 | E4:2 A4 |
           [Am]C5:2 D5 | E5:1.5 F5:0.5 E5 | [G]D5:2 B4 | G4:1.5 A4:0.5 B4 | [Am]C5:1.5 B4:0.5 A4 |
           [E]G#4:1.5 F#4:0.5 G#4 | [Am]A4:6 |
           [C]G5:3 | G5:1.5 F#5:0.5 E5 | [G]D5:2 B4 | G4:1.5 A4:0.5 B4 | [Am]C5:2 A4 |
           [E]A4:1.5 G#4:0.5 A4 | B4:2 G#4 | E4:3 |
           [C]G5:3 | G5:1.5 F#5:0.5 E5 | [G]D5:2 B4 | G4:1.5 A4:0.5 B4 | [Am]C5:1.5 B4:0.5 A4 |
           [E]G#4:1.5 F#4:0.5 G#4 | [Am]A4:6`,
  },
];

// Low E to high E: the fret (x = don't play the string) and the finger on it.
export const SHAPES = {
  G: { frets: '320003', fingers: '210003' },
  C: { frets: 'x32010', fingers: '032010' },
  D: { frets: 'xx0232', fingers: '000132' },
  Em: { frets: '022000', fingers: '023000' },
  A: { frets: 'x02220', fingers: '001230' },
  E: { frets: '022100', fingers: '023100' },
  Am: { frets: 'x02210', fingers: '002310' },
  A7: { frets: 'x02020', fingers: '002030' },
  D7: { frets: 'xx0212', fingers: '000213' },
  G7: { frets: '320001', fingers: '320001' },
  F: { frets: 'xx3211', fingers: '003211' }, // the small F: no barre yet
};

export const OPEN_STRINGS = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4 as MIDI

// The melody voice (tools/audio/melody.tsx renders it): every semitone from
// low to high, one per slot seconds. melody.tsx holds the same three numbers
// and tools/test-listen.mjs checks that they agree and that every song fits.
export const VOICE = { low: 60, high: 79, slot: 4 }; // C4 to G5

// A tune as notes and gates: a gate is a chord change the player must strum.
export function parse(s) {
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

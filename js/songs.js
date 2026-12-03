// songs.js — the songbook and the chord shapes it needs.
//
// A tune is a line of tokens: a note (G4, C#5) or a rest (r), with an
// optional length in beats after a colon (D5:2, B4:0.5; the default is 1).
// [G] before a token changes the chord there; the player stops at every
// change and waits to hear it. Bars (|) are only for the reader.
//
// All four are traditional and in G, so a beginner meets G, C, D and Em
// and nothing harder. Easiest first.

export const SONGS = [
  {
    id: 'lamb',
    title: 'Mary Had a Little Lamb',
    bpm: 100,
    tune: `[G]B4 A4 G4 A4 | B4 B4 B4:2 | [D]A4 A4 A4:2 | [G]B4 D5 D5:2 |
           B4 A4 G4 A4 | B4 B4 B4 B4 | [D]A4 A4 B4 A4 | [G]G4:4`,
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
];

// Low E to high E: the fret (x = don't play the string) and the finger on it.
export const SHAPES = {
  G: { frets: '320003', fingers: '210003' },
  C: { frets: 'x32010', fingers: '032010' },
  D: { frets: 'xx0232', fingers: '000132' },
  Em: { frets: '022000', fingers: '023000' },
};

export const OPEN_STRINGS = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4 as MIDI

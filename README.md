# Strum

A guitar tutor. The melody plays; you play the chords. At every chord change
the song stops, shows the shape, and listens through the microphone until it
hears that chord, then carries on.

Nine songs, easiest first, each bringing a chord or two the ones before it
did not: G, D, A7, A, E, C, D7, Em, G7, the small F, Am. Four are the tunes
Norwegian children sing (Ro, ro, ro din båt; Fader Jakob; Lille Petter
Edderkopp; Glade jul). All traditional or long out of copyright, written
from memory.

**Stage: deployed** (hub CLAUDE.md) at https://gophercloud.games/strum/, and
listed on the front page under "Øv og lær" (practice and learn) rather than in
the arcade: it is a tutor, not a game. English only so far. No service worker
yet, so it needs the network and every visit runs the latest push.

Icons: `python3 tools/make-icons.py` draws them (the motif is in its header).

## How it hears a chord

`js/listen.js` folds the spectrum's peaks (75–1400 Hz, 20 dB over the median
bin, which stands in for the noise floor) into 12 pitch classes, then accepts
the target chord only if (1) it is the best match of the 36 major, minor and
dominant seventh chords, with overtones modelled (a seventh chord may also
match as its own triad), and (2) every note of the chord, a seventh's 7th
included, has a peak under 400 Hz within 30 dB of the loudest one there.
Under 400 Hz is where the strings themselves sound; a single string's
overtones that would fake a chord are above it (low E's G# is 412 Hz).
The match has to hold for 120 ms. The note pills under the diagram light up
for each pitch class it hears, which tells the player which string is
missing.

`node tools/test-listen.mjs` checks this logic against synthetic strums:
each chord is heard as itself and as no other, and a single string, a melody
note, noise or silence is heard as nothing. That guards the logic, not a real
guitar through a real mic; the thresholds at the top of `listen.js` are where
to tune for that.

## The melody's sound

A vibraphone from the Versilian Community Sample Library (CC0, no credit
needed), played by raea: `tools/audio/melody.tsx` is the score, and
`sh tools/audio/build.sh` fetches the samples, renders and writes
`audio/melody.m4a` (the samples and the raw render are git-ignored; the build
makes them again). The file holds every semitone from C4 to G5, one per 4 s
slot, and `js/main.js` plays a note by slicing its slot out of the decoded
file. `VOICE` in `js/songs.js` and the top of `melody.tsx` hold the same
range; the self-check fails when they differ or a song leaves the range. If
the file cannot load, a plain triangle synth plays instead.

VCSL's vibraphone files are named an octave low (D4.wav sounds D5), so the
score maps each to the note it really sounds.

## Songs

`js/songs.js`. A tune is a line of tokens: `G4`, `C#5`, `r` (rest), an
optional `:beats`, and `[Chord]` where the chord changes. A new chord shape
goes in `SHAPES` there; the self-check fails on a song whose chord has no
shape or that `listen.js` cannot hear (major, minor and 7 chords only).

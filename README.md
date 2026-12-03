# Strum

A guitar tutor. The melody plays; you play the chords. At every chord change
the song stops, shows the shape, and listens through the microphone until it
hears that chord, then carries on.

Four traditional songs in G, easiest first, using only G, C, D and Em.

**Stage: in development** (hub CLAUDE.md). Local only: no repo, no service
worker, no manifest, not in the arcade.

## How it hears a chord

`js/listen.js` folds the spectrum's peaks (75–1400 Hz, 20 dB over the median
bin, which stands in for the noise floor) into 12 pitch classes, then accepts
the target chord only if (1) it is the best match of the 24 major and minor
triads, with overtones modelled, and (2) every note of the triad has a peak
under 450 Hz within 30 dB of the loudest one there. Under 450 Hz is where the
strings themselves sound; a single string's overtones that would fake a
triad are above it.
The match has to hold for 120 ms. The note pills under the diagram light up
for each pitch class it hears, which tells the player which string is
missing.

`node tools/test-listen.mjs` checks this logic against synthetic strums:
each chord is heard as itself and as no other, and a single string, a melody
note, noise or silence is heard as nothing. That guards the logic, not a real
guitar through a real mic; the thresholds at the top of `listen.js` are where
to tune for that.

## Songs

`js/songs.js`. A tune is a line of tokens: `G4`, `C#5`, `r` (rest), an
optional `:beats`, and `[Chord]` where the chord changes. A new chord shape
goes in `SHAPES` there.

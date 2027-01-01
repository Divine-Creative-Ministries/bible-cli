# Making the recordings louder

At full volume the Bible was quieter than other apps. The app was already playing it as loud as an app
can, so the recordings had to change. Both voices now come out at the same loudness.

| | Before | After | |
|---|---|---|---|
| Barry Hays | about -19.7 LUFS | -12 | 7 to 8 dB louder |
| David | about -16 | -12 | 4 dB louder |

Ten dB is what most people hear as twice as loud. -12 is about as far as these voices go: past it the
limiter works harder and harder for the last half a dB, and it starts to show in the voice.

## What it does to a chapter

1. Takes 3 dB off the low end and puts 2 dB on the consonants. The low end uses up room, and the
   speaker of a phone or a watch can't play it.
2. Turns the phases of the low end, which can't be heard. A voice's peaks are lopsided, and this evens
   them out, so there's more room above them.
3. Brings loud words a little closer to quiet ones.
4. Turns it all up, and holds the peaks under the top in two steps, a slow one and a quick one.

Nothing moves: each chapter is as long as it was, to the sample, and the words are within 5 thousandths
of a second of where they were. So the verse and word times still fit. It's saved at one even rate, which
also helps a player land on the right second when it jumps.

## Doing it again

Needs `ffmpeg` and Python 3.12 with `numpy scipy`, 17 GB, and about an hour and a half on 12 cores.

```bash
aws s3 sync s3://biblecli-files/audio/hays/ hays/ --region us-east-2
aws s3 sync s3://biblecli-files/audio/david/ david/ --region us-east-2
aws s3 cp s3://biblecli-files/audio/hays-mended/ hays/ --recursive --region us-east-2   # over the muffled ones
python louder.py hays loud/hays
python louder.py david loud/david
```

It can be stopped and started again. `log.jsonl`, beside the new files, has a line for each chapter: how
loud it was and is, its highest peak, how many samples go over the top, and how far the words moved.

Then put `loud/` in both buckets (see `apps/files/README.md`) under a new name, check that all of it is there, set `LOUD` in
`wrangler.jsonc` to that name and deploy. The Apple Watch app counts on every recording being saved at one
even rate, which is what lets it start in the middle of a chapter right away. Books someone saved to their
phone or computer stay as they are until they're removed and saved again. The watch replaces its own.

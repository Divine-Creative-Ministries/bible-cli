# Mending the muffled parts of the BSB recording

In 274 places, 47 minutes out of 86 hours, Barry Hays's recording comes from the publisher with the
top of the sound missing, like a voice on a phone. A verse or two at a time, 184 chapters, most of
them in Isaiah, Jeremiah, Matthew, Luke, Acts, 2 Corinthians and Revelation. Their chapter files and
their whole-book files both have it. The KJV recording has none.

**Why:** they're verses he read again after the BSB's wording changed ("Look" to "Behold", "sealed" to
"placed a seal on"), recorded another way and cut in. The publisher's files from before October 2025 are
clean in the same places, but read the old words, so they can't be used. Checked against older copies in
the Internet Archive: 16 chapters of Revelation, two of Romans, and one each of Galatians and Ephesians. A
better fix would be the publisher's own recordings of those verses, if they're clear.

| | Places | What's missing |
|---|---|---|
| Fades out | 190 | Everything above about 5 kHz |
| Cut off | 84 | Everything above 7.5 kHz |

`mended.json` lists every place, in seconds.

## What we do about it

The words, the timing and the voice below the gap are his. Only the missing top is made:

1. AP-BWE, an openly licensed model for this job, works out the fine detail from what's left below.
2. A small net that learned from 150 healthy chapters of this same reader sets how loud each part
   should be at each moment.
3. The passage gets the tone and loudness of the rest of its chapter, and between words it's kept as
   quiet.

How close it gets, on 14 healthy chapters damaged on purpose and then mended. None of them were
learned from. Average distance from his real voice, by part of the sound:

| | 5-6.5 kHz | 6.5-8 | 8-10 | 10-12.5 | 12.5-15.5 |
|---|---|---|---|---|---|
| Fades out: before | 12 dB | 27 | 32 | 29 | 18 |
| after | 3 dB | 6 | 6 | 5 | 6 |
| Cut off: before | 0 dB | 5 | 33 | 27 | 18 |
| after | 0 dB | 4 | 5 | 5 | 6 |

On the real ones, the mended parts end up within about 2 dB of the healthy parts of the same chapter
on average (it was 28 to 46). `find.py`'s test finds none left, and a speech recognizer hears the same
words before and after.

The whole chapter is saved again as an MP3, since a part can't be swapped inside one. Nothing moves,
so the verse times still fit.

## Doing it again

Needs `ffmpeg`, Python 3.12 with `numpy scipy torch torchaudio matplotlib`, about 5 GB, and
[AP-BWE](https://github.com/yxlu-0102/AP-BWE) (MIT) in the work folder as `AP-BWE-main/`, with its
`12kto48k` and `8kto48k` weights in `ckpt/`.

```bash
export MEND_WORK=/tmp/mend
python listen.py hays $MEND_WORK/hays.txt   # hays.txt: every file name, one a line
python find.py                              # where, and how
python teach.py                             # learn the reader
python score.py                             # the table above
python mend.py                              # writes mended/
python check.py                             # do the mended parts sit like the rest of the chapter?
```

Then put `mended/` in the bucket under a new name, check that all of it is there, set `MENDED` in
`wrangler.jsonc` to that name and deploy. The ones in use are in `audio/hays-mended/`.

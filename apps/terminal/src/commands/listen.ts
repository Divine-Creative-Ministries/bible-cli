import { asReference, isInstalled, PACKS } from '@bible-cli/scripture';
import { fetchPack } from '@bible-cli/scripture/node';
import { VOICES, type VoiceId } from '@bible-cli/scripture/voices';
import { lastHeard, passagePath } from '@bible-cli/study';
import { lookupBook } from '@divine-creative-ministries/bible-core';
import { lastPlace, PACKS_FOLDER, PACKS_URL } from '../home.ts';
import { isLight, say } from '../look/print.ts';
import { run } from '../screen/app.ts';
import { Listen, type Moment } from '../screen/listen.ts';
import { findPlayer, Speaker } from '../sound/speaker.ts';
import { catchUp, keepInStep } from '../step.ts';
import { Problem, read } from './args.ts';
import { onlyWords } from './open.ts';

function voiceNamed(name: string): VoiceId {
  const v = VOICES.find((x) => [x.id, x.translation.toLowerCase()].includes(name.toLowerCase()) || x.name.toLowerCase().includes(name.toLowerCase()));
  if (!v) throw new Problem(`There’s no voice called “${name}”. There’s ${VOICES.map((x) => `${x.id} (${x.credit}, ${x.translation})`).join(' and ')}.`);
  return v.id;
}

/** `bible listen`: on from where you stopped, on any of your devices. `bible listen John 5`: that chapter. */
export async function listen(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { voice: { type: 'string', short: 'v' }, translation: { type: 'string', short: 't' } });
  const said = positionals.join(' ').trim();
  const asked = values.voice ?? values.translation;
  const voice = asked === undefined ? null : voiceNamed(asked);
  await catchUp();
  const [heard, place] = await Promise.all([lastHeard(), lastPlace()]);
  const known = VOICES.find((v) => v.id === heard?.voice)?.id;
  const reader = voice ?? known ?? VOICES.find((v) => v.translation === place?.translation)?.id ?? 'hays';
  /** a chapter you stopped in the middle of goes on from there, and another voice gets to the same verse at another time */
  const goOn = (): Moment => ({ book: heard!.book, chapter: heard!.chapter, voice: reader, ...(reader === known ? { time: heard!.time } : { verse: heard!.verse }) });

  let to: Moment;
  if (!said) to = heard ? goOn() : { book: place?.book ?? 43, chapter: place?.chapter ?? 1, voice: reader };
  else {
    const book = lookupBook(said);
    const at = book ? { book: book.bookNum, chapter: 1, verse: undefined, wrong: null } : asReference(said);
    if (!at) throw new Problem(`There’s no place called “${said}”. Try John, John 3, or John 3:16.`);
    if (at.wrong) throw new Problem(at.wrong);
    to = !at.verse && heard?.book === at.book && (book || heard.chapter === at.chapter) ? goOn() : { book: at.book, chapter: at.chapter, voice: reader, verse: at.verse ?? undefined };
  }

  const { translation } = VOICES.find((v) => v.id === reader)!;
  const elsewhere = `Or hear it in a browser: https://app.biblecli.org${passagePath(translation, to.book, to.chapter)}`;
  if (onlyWords()) throw new Problem(`Listening needs a terminal window, to show the words in. ${elsewhere}`);
  const player = findPlayer();
  if (!player) throw new Problem(`There’s nothing here that plays a recording. With mpv, ffmpeg or mpg123 there will be. ${elsewhere}`);
  if (!isInstalled(translation)) {
    say(`Getting ${PACKS[translation].title} (${PACKS[translation].sizeMB} MB), to follow along in. Only this once.`);
    await fetchPack(translation, PACKS_FOLDER, PACKS_URL);
  }
  const step = keepInStep(() => undefined);
  const view = new Listen(to, new Speaker(player), { changed: step.changed });
  try {
    await run(view, isLight());
  } finally {
    await view.saved;
    await step.end();
  }
}

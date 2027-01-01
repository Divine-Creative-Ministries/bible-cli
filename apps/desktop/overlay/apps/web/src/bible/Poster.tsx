/** Make a poster from the verses you picked: a light, a shape and a typeface, then keep it, copy it or send it. */
import { cursorBox, fanPath } from '@bible-cli/open-light/fan';
import emberHills from '@bible-cli/open-light/art/ember-hills.webp';
import emberSky from '@bible-cli/open-light/art/ember-sky.webp';
import goldHills from '@bible-cli/open-light/art/gold-hills.webp';
import goldSky from '@bible-cli/open-light/art/gold-sky.webp';
import lampHills from '@bible-cli/open-light/art/lamp-hills.webp';
import lampSky from '@bible-cli/open-light/art/lamp-sky.webp';
import morningHills from '@bible-cli/open-light/art/morning-hills.webp';
import morningSky from '@bible-cli/open-light/art/morning-sky.webp';
import nightHills from '@bible-cli/open-light/art/night-hills.webp';
import nightSky from '@bible-cli/open-light/art/night-sky.webp';
import { FACES, fitting, type Light, LOOK_IDS, type LookId, LOOKS, type Measured, partsOf, pictureName, PIXELS, type PosterFace, type Setting, type Shape, SHAPE_NAMES, type ShapeId, shapesFor, SWATCH } from '@bible-cli/open-light/poster';
import type { TranslationId } from '@bible-cli/scripture/packs';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { Btn, Cursor, IconBtn, Over, Seg, Trouble } from './art';
import { canSend, sendWhat } from './clip';
import { desk, says, useDesk } from './desk';
import { pickedName, tell } from './state';

const ART: Record<Light, { sky: string; hills: string }> = {
  night: { sky: nightSky, hills: nightHills },
  ember: { sky: emberSky, hills: emberHills },
  gold: { sky: goldSky, hills: goldHills },
  morning: { sky: morningSky, hills: morningHills },
  lamp: { sky: lampSky, hills: lampHills },
};
const FONTS: Record<PosterFace, { name: string; font: (size: number) => string }> = {
  compass: { name: 'Compass', font: (size) => `500 ${size}px "Compass Sans"` },
  literata: { name: 'Literata', font: (size) => `400 ${size}px Literata` },
};
const PLOT = (size: number) => `400 ${size}px "Plot Mono"`;

const pictures = new Map<string, Promise<HTMLImageElement>>();
function picture(url: string): Promise<HTMLImageElement> {
  let p = pictures.get(url);
  if (!p) {
    const img = new Image();
    img.src = url;
    pictures.set(url, (p = img.decode().then(() => img)));
    // one that didn't come is asked for again the next time
    p.catch(() => pictures.delete(url));
  }
  return p;
}
/** What's needed before anything can be drawn or measured. A canvas doesn't wait for a typeface: it uses another one. */
const typefaces = () => Promise.all([FONTS.compass.font(100), FONTS.literata.font(100), PLOT(100)].map((f) => document.fonts.load(f, 'Aa“—:1')));

/** Safari before 18.4 can't space letters on a canvas. There they're drawn, and measured, as the typeface has them. */
const spaced = (c: CanvasRenderingContext2D, by: number): void => {
  if ('letterSpacing' in c) c.letterSpacing = `${by}px`;
};
/** words are measured this big, so rounding never shows */
const PROBE = 100;
const pen = document.createElement('canvas').getContext('2d')!;
const measures = new Map<string, Measured>();
function measured(face: PosterFace, text: string): Measured {
  const key = `${face}|${text}`;
  let m = measures.get(key);
  if (!m) {
    pen.font = FONTS[face].font(PROBE);
    spaced(pen, PROBE * FACES[face].spacing);
    const wide = (s: string) => pen.measureText(s).width / PROBE;
    const words = text.split(/\s+/).filter(Boolean);
    measures.set(key, (m = { words, widths: words.map(wide), space: wide('n n') - wide('nn') }));
  }
  return m;
}

interface Drawing {
  look: LookId;
  face: PosterFace;
  shape: Shape;
  setting: Setting | null;
  reference: string;
}
/** Draws it as wide as the canvas is. */
async function draw(canvas: HTMLCanvasElement, { look, face, shape, setting, reference }: Drawing, live: () => boolean): Promise<void> {
  const { width } = canvas;
  const at = partsOf(look, face, shape, width, setting);
  const [sky, hills] = at.light ? await Promise.all([picture(ART[at.light].sky), picture(ART[at.light].hills)]) : [];
  // something else was chosen while the pictures were coming
  if (!live()) return;
  canvas.height = Math.round(at.height);
  const c = canvas.getContext('2d')!;
  c.fillStyle = at.ground;
  c.fillRect(0, 0, width, canvas.height);
  if (sky && at.sky) c.drawImage(sky, at.sky.x, at.sky.y, at.sky.width, at.sky.height);
  // on a plain field this small, all 66 pages run together, so it's the ten-ray cut, as the brand asks
  const cut = !setting && !at.light ? 'small' : 'full';
  c.save();
  c.translate(at.fan.x, at.fan.y);
  c.scale(at.fan.width / 300, at.fan.width / 300);
  c.fillStyle = at.fan.ink;
  c.fill(new Path2D(fanPath[cut]));
  c.fillStyle = at.fan.cursor;
  const cur = cursorBox(cut);
  c.fillRect(cur.x, cur.y, cur.width, cur.height);
  c.restore();
  if (hills && at.hills) c.drawImage(hills, at.hills.x, at.hills.y, at.hills.width, at.hills.height);
  if (at.dusk) {
    const dusk = c.createLinearGradient(0, at.dusk.y, 0, canvas.height);
    for (const [share, color] of at.dusk.stops) dusk.addColorStop(share / 100, color);
    c.fillStyle = dusk;
    c.fillRect(0, at.dusk.y, width, canvas.height - at.dusk.y);
  }
  /** a line of words, with the room above and below it shared out the way a page does it */
  const line = (words: string, top: number, tall: number) => {
    const m = c.measureText(words);
    c.fillText(words, width / 2, top + (tall + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
  };
  c.textAlign = 'center';
  if (setting) {
    const { size, lines } = setting;
    const tall = size * at.words.leading;
    c.font = FONTS[face].font(size);
    spaced(c, size * at.words.spacing);
    c.fillStyle = at.words.ink;
    lines.forEach((words, i) => line(words, at.words.y + at.words.height / 2 + (i - lines.length / 2) * tall, tall));
  }
  if (reference) {
    c.font = PLOT(at.ref.size);
    spaced(c, at.ref.spacing);
    c.fillStyle = at.ref.ink;
    line(reference, at.ref.y, at.ref.leading);
  }
}
/** Keeps the canvas as `d` says. `is` has the drawing it's on now, and when it's done. */
function useDrawing(canvas: RefObject<HTMLCanvasElement | null>, d: Drawing | null): { is: RefObject<{ d: Drawing; done: Promise<void> } | null>; failed: boolean } {
  const is = useRef<{ d: Drawing; done: Promise<void> } | null>(null);
  const [failed, setFailed] = useState<Drawing | null>(null);
  useEffect(() => {
    if (!d) return;
    let live = true;
    const done = draw(canvas.current!, d, () => live);
    is.current = { d, done };
    done.catch(() => live && setFailed(d));
    return () => void (live = false);
  }, [d]);
  return { is, failed: !!d && failed === d };
}

function Swatch({ look, tries, on, pick, step }: { look: LookId; tries: number; on: boolean; pick: () => void; step: (by: number, from: HTMLElement) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useMemo<Drawing>(() => ({ look, face: 'compass', shape: SWATCH, setting: null, reference: '' }), [look, tries]);
  // without its picture it's still a button with a name
  useDrawing(canvas, drawing);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={LOOKS[look].name}
      title={LOOKS[look].name}
      tabIndex={on ? 0 : -1}
      onClick={pick}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!by) return;
        e.preventDefault();
        step(by, e.currentTarget);
      }}
    >
      <canvas ref={canvas} width={132} height={132} />
    </button>
  );
}

const NOT_COME = 'The picture behind it didn’t come. Check your connection, and pick it again.';
/** A phone's own shape, or at a computer, the shape most phones are. */
const screenShape = (): number => (canSend() ? Math.max(screen.width, screen.height) / Math.min(screen.width, screen.height) : 19.5 / 9);
/** Asked for once, before there's a picture: can this device send one? */
const canSendPicture = (): boolean => canSend() && !!navigator.canShare?.({ files: [new File([], 'x.png', { type: 'image/png' })] });

export default function PosterOver({ verses, translation, close }: { verses: readonly number[]; translation: TranslationId; close: () => void }) {
  const { now: choices, trouble: missing } = useDesk(async () => (await Promise.all([desk.posterWords(translation, verses), typefaces()]))[0], []);
  const [look, setLook] = useState<LookId>('ember');
  const [face, setFace] = useState<PosterFace>('compass');
  const [shape, setShape] = useState<ShapeId>('post');
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  /** goes up when the pictures should be asked for again */
  const [tries, setTries] = useState(0);
  const sheet = useRef<HTMLCanvasElement>(null);
  const shapes = useMemo(() => shapesFor(screenShape()), []);
  const cut = shapes[shape];
  const chosen = useMemo(() => (choices ? fitting(choices, (text) => measured(face, text), face, cut).chosen : null), [choices, face, cut]);
  const reference = chosen ? `${pickedName(chosen.words.verses)} ${translation}` : '';
  const drawing = useMemo<Drawing | null>(() => (chosen ? { look, face, shape: cut, reference, setting: { lines: chosen.setting.lines, size: chosen.setting.size * PIXELS } } : null), [chosen, look, face, cut, reference, tries]);
  const { is, failed } = useDrawing(sheet, drawing);
  const pick = (id: LookId) => {
    setLook(id);
    setTrouble(null);
    if (failed) setTries(tries + 1);
  };

  /** The picture as it was last asked for, once it's all there: what's behind it can take a moment to come. */
  const made = async (): Promise<File> => {
    let at;
    do {
      at = is.current!;
      await at.done.catch(() => Promise.reject(new Error(NOT_COME)));
    } while (at !== is.current);
    const { reference } = at.d;
    return new Promise((ok, no) => sheet.current!.toBlob((b) => (b ? ok(new File([b], pictureName(reference), { type: 'image/png' })) : no(new Error('That didn’t work. Please try again.'))), 'image/png'));
  };
  const during = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setTrouble(null);
    await work().catch((e) => setTrouble(says(e)));
    setBusy(false);
  };
  const keep = () =>
    during(async () => {
      const picture = await made();
      const url = URL.createObjectURL(picture);
      Object.assign(document.createElement('a'), { href: url, download: picture.name }).click();
      // the browser has it by then
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    });
  const copy = () => during(async () => (await navigator.clipboard.write([new ClipboardItem({ 'image/png': made() })]), tell('Picture copied')));
  const send = () => during(async () => sendWhat({ files: [await made()] }));
  const step = (by: number, from: HTMLElement) => {
    const to = (LOOK_IDS.indexOf(look) + by + LOOK_IDS.length) % LOOK_IDS.length;
    pick(LOOK_IDS[to]!);
    (from.parentElement!.children[to] as HTMLElement).focus();
  };
  return (
    <Over says="Make a poster" close={close} width={820}>
      <div className="b-poster">
        <div className="b-line b-poster-top">
          <h2>Make a poster</h2>
          <IconBtn icon="close" says="Close" onClick={close} />
        </div>
        <div className="b-poster-stage">
          <canvas ref={sheet} width={PIXELS} height={Math.round(PIXELS * cut.tall)} hidden={!drawing} role="img" aria-label={chosen ? `Poster, ${LOOKS[look].name}. ${chosen.words.text} ${reference}` : 'Poster'} />
          {drawing ? null : missing ? <Trouble says={missing} /> : <Cursor blink />}
        </div>
        <div className="b-poster-how">
          <div className="b-poster-looks" role="radiogroup" aria-label="Light">
            {LOOK_IDS.map((id) => (
              <Swatch key={id} look={id} tries={tries} on={id === look} pick={() => pick(id)} step={step} />
            ))}
          </div>
          <Seg says="Shape" of={SHAPE_NAMES} is={shape} pick={setShape} />
          <Seg says="Typeface" of={(['compass', 'literata'] as const).map((value) => ({ value, label: FONTS[value].name }))} is={face} pick={setFace} />
          {chosen && chosen.words.verses.length < verses.length ? (
            <p className="b-note b-soft" role="status">
              Shortened to {pickedName(chosen.words.verses)}, so it can still be read.
            </p>
          ) : null}
          <Trouble says={failed ? NOT_COME : trouble} />
          <div className="b-line b-poster-do">
            {canSendPicture() ? (
              <Btn kind="main" tall icon="share" disabled={busy || failed || !chosen} onClick={() => void send()}>
                Share
              </Btn>
            ) : (
              <>
                <Btn kind="main" tall icon="download" disabled={busy || failed || !chosen} onClick={() => void keep()}>
                  Save picture
                </Btn>
                <Btn tall icon="copy" disabled={busy || failed || !chosen} onClick={() => void copy()}>
                  Copy
                </Btn>
              </>
            )}
          </div>
        </div>
      </div>
    </Over>
  );
}

/**
 * Keeps the home screen widgets up to date. Each one is written only when what
 * it shows has changed: the phone allows a widget so many redraws a day.
 */
import { Appearance, AppState, PixelRatio, Platform } from 'react-native';
import { Asset } from 'expo-asset';
import { Directory, File } from 'expo-file-system';
import { addUserInteractionListener, widgetsDirectory } from 'expo-widgets';
import { dailyVerse } from '@/data/daily';
import { quote } from '@/data/quote';
import { writeTime } from '@/data/readingTime';
import { settings } from '@/data/settings';
import { allHighlights, colorLegend, lastPlanDone, listPlans, setPlanCursor, timeByBook, widgetShelf } from '@/data/user';
import { fanPicture, type FanColors } from '@/lib/fanPicture';
import { passageName } from '@/lib/names';
import { soon, steadily } from '@/lib/steadily';
import { revisions } from '@/lib/store';
import { lengths, yearOf } from '@bible-cli/study';
import { brand } from '@/theme/tokens';
import Agents from '@/widgets/Agents';
import { agentsProps, agentsTimeline, markChoices, marksTimeline, mineChoices, mineDays, mineTimeline, pressed, slotsOf, stoppedAt, todayProps, yearProps } from '@/widgets/build';
import Marks from '@/widgets/Marks';
import Mine from '@/widgets/Mine';
import Reading from '@/widgets/Reading';
import Today from '@/widgets/Today';
import type { DaylightProps, MineDaysProps, MineProps, ReadingProps } from '@/widgets/types';
import Year from '@/widgets/Year';
import { agentsStore } from './agents';
import { linkState } from './gateway';

const IOS = Platform.OS === 'ios';

/** a widget that nobody opens the app for still has a new verse for this long */
const DAYS = 30;

const PICTURES = {
  'mark-day.png': require('../../assets/widget/mark-day.png'),
  'mark-night.png': require('../../assets/widget/mark-night.png'),
  'mark-small-day.png': require('../../assets/widget/mark-small-day.png'),
  'mark-small-night.png': require('../../assets/widget/mark-small-night.png'),
  'night.jpg': require('../../assets/widget/night.jpg'),
  'ember.jpg': require('../../assets/widget/ember.jpg'),
  'morning.jpg': require('../../assets/widget/morning.jpg'),
  'gold.jpg': require('../../assets/widget/gold.jpg'),
  'lamp.jpg': require('../../assets/widget/lamp.jpg'),
};
const BY_DAY = ['morning', 'gold', 'lamp'];
const BY_NIGHT = ['night', 'ember'];

/** Pictures have to sit where the widgets can read them. The folder's name changes when the pictures do. */
async function shelf(): Promise<string> {
  if (Platform.OS !== 'ios' || !widgetsDirectory) return ''; // Android's come with the app
  const dir = new Directory(widgetsDirectory, 'art-1');
  dir.create({ intermediates: true, idempotent: true });
  for (const [name, source] of Object.entries(PICTURES)) {
    const target = new File(dir, name);
    if (target.exists && target.size > 0) continue;
    const asset = await Asset.fromModule(source).downloadAsync();
    if (asset.localUri) await new File(asset.localUri).copy(target);
  }
  return dir.uri.endsWith('/') ? dir.uri : `${dir.uri}/`;
}

export function readingProps(at: { book: number; chapter: number }, place: number | null, marks: string): ReadingProps {
  const { chapter, verse, start } = stoppedAt(at, place);
  return {
    chapter,
    line: verse > 1 ? `Pick up at\u00a0verse\u00a0${verse}` : 'Start with verse 1',
    short: verse > 1 ? `${chapter}:${verse}` : chapter,
    url: `biblecli://read/${start}`,
    listen: `biblecli://read/${start}?to=${start}&listen=1`,
    marks,
  };
}

/** What each widget last showed. Android draws one for light or dark there and then, so there the phone's theme counts too. */
const showing = new Map<string, string>();
function changed(name: string, what: unknown): boolean {
  const key = JSON.stringify([what, IOS ? '' : Appearance.getColorScheme()]);
  if (showing.get(name) === key) return false;
  showing.set(name, key);
  return true;
}

function showPlace(marks: string) {
  const { position, place } = settings.get();
  const props = readingProps(position, place, marks);
  if (changed('Reading', props)) Reading.updateSnapshot(props);
}

async function planVerses(art: string) {
  if (!IOS) return;
  const { translation } = settings.get();
  const today = new Date();
  if (!changed('Daylight', `${translation} ${today.toDateString()}`)) return;
  const entries: Array<{ date: Date; props: DaylightProps }> = [];
  for (let i = 0; i < DAYS; i++) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const { start, end, text } = await dailyVerse(translation, day);
    const n = Math.floor(day.getTime() / 86_400_000);
    entries.push({ date: day, props: { text, ref: passageName(start, end), url: `biblecli://read/${start}?to=${end}`, art, day: BY_DAY[n % BY_DAY.length]!, night: BY_NIGHT[n % BY_NIGHT.length]! } });
  }
  const Daylight = (await import('@/widgets/Daylight')).default;
  Daylight.updateTimeline(entries);
}

// ------------------------------------------------------------ today's reading

/** Moves the plan along by whatever was pressed on the widget, then shows where it stands. */
async function showToday() {
  let was = false;
  if (IOS) {
    const shown = (await Today.getTimeline())[0]?.props;
    const plan = shown?.plan ? (await listPlans()).find((p) => p.id === shown.plan) : undefined;
    const change = shown && plan ? pressed(shown, plan.cursor) : null;
    if (change) await setPlanCursor(shown!.plan, change.cursor, change.last);
    was = !!change;
  }
  const props = todayProps(await listPlans(), await lastPlanDone(), Date.now());
  if (changed('Today', props) || was) Today.updateSnapshot(props);
}

// ------------------------------------------------------------------ your year

const FAN = 540; // dots across: as sharp as the largest of these is ever shown
const BY_DAY_FAN: FanColors = { ink: brand.night, cursor: brand.amber, dim: 0.15, lit: 0.5, bright: 1 };
const BY_NIGHT_FAN: FanColors = { ink: brand.gold, cursor: brand.linen, dim: 0.2, lit: 0.75, bright: 1 };

/** Draws the fan for light and dark, under a name that belongs to these lengths alone, and clears away older ones. */
async function fans(name: string, long: number[], top: number[]): Promise<[string, string]> {
  const dir = new Directory(widgetsDirectory, 'fans');
  dir.create({ intermediates: true, idempotent: true });
  const bright = new Set(top);
  const draw = async (side: string, colors: FanColors) => {
    const file = new File(dir, `${name}-${side}.png`);
    if (!file.exists || !file.size) {
      file.create({ overwrite: true });
      await file.write(fanPicture(long, bright, colors, FAN));
    }
    return file.uri;
  };
  return [await draw('day', BY_DAY_FAN), await draw('night', BY_NIGHT_FAN)];
}

async function showYear() {
  await writeTime();
  const now = new Date();
  const year = now.getFullYear();
  const byBook = await timeByBook(year);
  const y = yearOf(year, byBook);
  // to the hundredth: finer than that can't be seen, and isn't worth a new picture
  const long = lengths(y.seconds).map((l) => Math.round(l * 100) / 100);
  const top = y.top.map((b) => b.book);
  const words = yearProps(year, byBook, '', '');
  if (!changed('Year', [words, long])) return;
  try {
    const name = `${year}-${long.map((l) => Math.round(l * 100).toString(36)).join('')}`.slice(0, 200);
    const [day, night] = await fans(name, long, top);
    const rest = await fans('rest', [], []);
    const props = { ...words, fanDay: day, fanNight: night };
    // on the first of January it starts again, whether or not the app is opened
    if (IOS) Year.updateTimeline([{ date: now, props }, { date: new Date(year + 1, 0, 1), props: yearProps(year + 1, [], ...rest) }]);
    else Year.updateSnapshot(props);
    for (const f of new Directory(widgetsDirectory, 'fans').list()) if (f instanceof File && !f.name.startsWith(name) && !f.name.startsWith('rest-')) f.delete();
  } catch (e) {
    showing.delete('Year');
    throw e;
  }
}

// ------------------------------------------------------------ your highlights

async function showMarks() {
  const { translation } = settings.get();
  const [all, legend] = await Promise.all([allHighlights(), colorLegend()]);
  const now = Date.now();
  const line = await marksTimeline(all, legend, now, (start, end) => quote(translation, start, end));
  if (!changed('Marks', line)) return;
  if (!IOS) return Marks.updateSnapshot(slotsOf(line));
  const choices = markChoices(all, legend).map(({ name, value, subtitle }) => ({ name, value, subtitle }));
  if (changed('Marks choices', choices)) Marks.setConfigurationParameterEnum('show', choices);
  if (line.length) Marks.updateTimeline(line.map(({ at, picks }) => ({ date: new Date(at), props: { picks } })));
  else Marks.updateSnapshot({ picks: {} });
}

// ------------------------------------------------------------- your own widgets

async function showMine() {
  const { translation, homeWidget, position, place } = settings.get();
  const { widgets, standIns } = await widgetShelf();
  const now = Date.now();
  // ticks and uncovered verses live in the widget itself, in the entry it's showing
  const was = IOS ? (await Mine.getTimeline()).findLast((e) => e.date.getTime() <= now)?.props : undefined;
  const line = await mineTimeline(widgets, standIns, now, (at) => quote(translation, at.start, at.end), was ?? null, stoppedAt(position, place));
  if (!IOS) {
    const days = mineDays(line, homeWidget, PixelRatio.getFontScale());
    // Android's own file for this widget takes these, and there's one name for both
    if (changed('Mine', days)) Mine.updateSnapshot({ days } satisfies MineDaysProps as unknown as MineProps);
    return;
  }
  const choices = mineChoices(widgets);
  if (changed('Mine choices', choices)) Mine.setConfigurationParameterEnum('show', choices);
  if (changed('Mine', line)) Mine.updateTimeline(line.map(({ at, props }) => ({ date: new Date(at), props })));
}

// ------------------------------------------------------------- agents at work

export function showAgents() {
  const link = linkState.get().status;
  const { agents, activity, pending, caughtUp } = agentsStore.get();
  // until the gateway answers, what the widget already says is the best there is
  if (link === 'unknown' || (link === 'linked' && !(agents && caughtUp))) return;
  const now = Date.now();
  const props = agentsProps(agents, activity, pending, now);
  if (!changed('Agents', [props.connected, props.waiting, props.rows.map((r) => [r.at, r.says, r.name])])) return;
  if (IOS) Agents.updateTimeline(agentsTimeline(props, now).map((e) => ({ date: new Date(e.at), props: e.props })));
  else Agents.updateSnapshot(props);
}

// ---------------------------------------------------------------- all of them

/** One that can't be written to is only out of date, and gets another try next time. */
const writes = (name: string, work: () => unknown) => steadily(work, () => showing.delete(name));

let started = false;
export function startWidgets(): void {
  if (started || Platform.OS === 'web') return;
  started = true;
  let art = '';
  const place = writes('Reading', () => showPlace(art));
  const verses = writes('Daylight', () => planVerses(art));
  const today = writes('Today', showToday);
  const year = writes('Year', showYear);
  const marks = writes('Marks', showMarks);
  const mine = writes('Mine', showMine);
  const agents = writes('Agents', showAgents);

  // a press while the app was closed has already happened, so the plan catches up before anything else
  today();
  void shelf()
    .catch(() => '')
    .then((dir) => {
      art = dir;
      const now = () => [place, today, marks, mine, verses, agents, year].forEach((f) => f());
      now();
      const later = soon(() => [place, verses, marks, mine].forEach((f) => f()), 2500);
      settings.subscribe(later);
      // you're most likely to see the widgets just after leaving the app
      AppState.addEventListener('change', now);
      Appearance.addChangeListener(now);
    });
  // a widget of your own can show a plan, a highlight or a note
  const [mineLater, marksLater] = [soon(mine, 2500), soon(() => (marks(), mine()), 2500)];
  const later: Record<string, () => void> = { plans: soon(() => (today(), mine()), 600), highlights: marksLater, legend: marksLater, widgets: soon(mine, 600), questions: mineLater, notes: mineLater };
  let seen = revisions.get();
  revisions.subscribe(() => {
    const r = revisions.get();
    for (const [topic, write] of Object.entries(later)) if (r[topic] !== seen[topic]) write();
    seen = r;
  });
  const agentsLater = soon(agents, 1500);
  agentsStore.subscribe(agentsLater);
  linkState.subscribe(agentsLater);
  // pressed on an iPad with the app open beside it
  if (IOS) addUserInteractionListener((e) => e.source === 'Today' && later.plans!());
}

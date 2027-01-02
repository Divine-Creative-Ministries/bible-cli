/**
 * The made-up study in the App Store pictures. It empties a study and fills it again, so give it a copy from a simulator,
 * never somebody's own.
 *
 *   1. In a simulator, open the app once and close it. Its study is Documents/SQLite/user.db, in the folder that
 *      `xcrun simctl get_app_container <device> org.biblecli.app data` names. Copy it out.
 *   2. In the top folder: npx esbuild ./apps/mobile/store/pictures/practice-study.ts --bundle --platform=node --format=esm --external:node:sqlite --outfile=/tmp/study.mjs
 *      node /tmp/study.mjs /tmp/user.db
 *   3. Copy it back, and delete the user.db-wal and user.db-shm beside it. Then `xcrun simctl status_bar <device>
 *      override --time 9:41 --batteryState discharging --batteryLevel 100`.
 */
import * as S from '../../../../packages/study/src/index';
import { nodeHost } from '../../../../packages/study/src/node';
import { BOOKS } from '@divine-creative-ministries/bible-core';
S.setHost(nodeHost(process.argv[2]!));
const db = await S.userDb();
/** how often each book has μένω: `bible freq G3306 --by-book --json` */
const meno = { Matthew: 3, Mark: 2, Luke: 7, John: 40, Acts: 13, Romans: 1, '1 Corinthians': 8, '2 Corinthians': 3, Philippians: 1, '1 Timothy': 1, '2 Timothy': 3, Hebrews: 6, '1 Peter': 2, '1 John': 24, '2 John': 3, Revelation: 1 };
for (const t of ['notes', 'highlights', 'plans', 'questions', 'research', 'folders', 'prayed', 'guides', 'places', 'reading_time', 'reading_events', 'voices', 'voice_parts', 'color_legend']) await db.runAsync(`DELETE FROM ${t}`);
const v = (b: number, c: number, x: number) => b * 1_000_000 + c * 1000 + x;
const at = (b: number, c: number, x: number, y = x) => [{ start: v(b, c, x), end: v(b, c, y) }];
const DAY = 86_400_000, now = Date.now();
// five colors, and what each one is for
const hl = async (ids: number[], c: string) => S.setHighlight(ids, c as never);
await hl([v(43, 1, 5)], 'amber');
await hl([v(43, 1, 14)], 'amber'); await hl([v(43, 1, 12)], 'sage'); await hl([v(43, 1, 29)], 'rose');
await hl([v(43, 15, 4), v(43, 15, 5)], 'amber'); await hl([v(43, 15, 9)], 'rose'); await hl([v(43, 15, 7)], 'sky'); await hl([v(43, 15, 11)], 'sage');
await hl([v(45, 8, 1)], 'rose'); await hl([v(45, 8, 11)], 'amber'); await hl([v(45, 8, 28)], 'sage');
await hl([v(19, 23, 1)], 'amber'); await hl([v(19, 23, 4)], 'sky');
const folder = await S.addFolder('Gospel of John'); const sermons = await S.addFolder('Sundays');
const note = async (type: string, title: string, body_md: string, anchors: unknown[], ago: number, more: object = {}) => {
  const id = await S.saveNote({ type, title, body_md, anchors, agent_visible: true, ...more } as never);
  await db.runAsync('UPDATE notes SET created_at = ?, updated_at = ? WHERE id = ?', now - ago, now - ago, id);
  return id;
};
await note('journal', 'The darkness didn’t win', 'John doesn’t say there is no darkness. He says it has not overcome the Light.\n\nShines is happening now. The rest of the chapter is people walking toward it.', at(43, 1, 5), 2 * 3600_000, { folder });
await note('sermon', 'The vine and the branches', '## What the text says\n- A branch does one thing: it stays.\n- Fruit comes from the vine, not from trying harder.\n\n## For this week\n- Read John 15 out loud each morning.\n- Ask where I’ve been trying to grow on my own.', at(43, 15, 1, 11), 1 * DAY, { folder: sermons });
await note('journal', 'Where are You staying?', 'The first thing anyone asks Jesus in John is where He’s staying. It’s the same word He uses later for remaining in Him.', at(43, 1, 38, 39), 3 * DAY, { folder });
await note('prayer', 'For Ruth’s first week at school', 'That she’d find one good friend.', [], 2 * DAY);
await note('prayer', 'Patience at home', 'To listen before I answer.', at(59, 1, 19), 5 * DAY);
const p1 = await note('prayer', 'Work for Daniel', 'That the right door opens.', [], 20 * DAY);
await S.setAnswered(p1, { on: new Date(now - 4 * DAY).toISOString().slice(0, 10), how: 'He starts on Monday.' });
await S.createQuestion({ text: 'Why does John call Jesus the Word before he says His name?', anchors: at(43, 1, 1) } as never);
await S.createQuestion({ text: 'Who are the other sheep?', anchors: at(43, 10, 16) } as never);
const q = await S.createQuestion({ text: 'Is “remain” in John 15 the same word as “staying” in John 1?', anchors: at(43, 15, 4) } as never);
const by = { kind: 'agent', agent_id: 'ezra', display_name: 'Ezra' };
await S.answerQuestion(q, { body_md: 'Yes. Both are μένω, to stay. In John 1:38 they ask Jesus where He is staying, and in John 15 He asks them to stay in Him.', refs: [...at(43, 1, 38), ...at(43, 15, 4)], by } as never).catch((e) => console.log('answer', e.message));
// the first plan, a few days in
const plan = await S.createPlan({ name: 'John, slowly', scope: 'John', pace: 1, start_date: new Date(now - 6 * DAY).toISOString().slice(0, 10) });
await db.runAsync('UPDATE plans SET cursor = 6, created_at = ?, updated_at = ? WHERE id = ?', now - 6 * DAY, now, plan);
// a report: what it says is looked up, as the real ones are. Verses come first, so nobody takes the AI's words in the picture for the Bible's
const books = Array(66).fill(0); let total = 0;
for (const [name, count] of Object.entries(meno)) { const i = BOOKS.findIndex((x: { name: string }) => x.name === name); if (i < 0) throw Error(name); books[i] = count; total += count; }
const place = (ref: string, b: number, c: number, x: number, y = x) => ({ ref, ...at(b, c, x, y)[0] });
const blocks = [
  { type: 'scripture', heading: 'Where He asks us to stay', at: place('John 15:4–5', 43, 15, 4, 5), translation: 'BSB', mark: ['Remain', 'remain', 'remains'] },
  { type: 'scripture', heading: 'Where they asked Him first', at: place('John 1:38', 43, 1, 38), translation: 'BSB', mark: ['staying'] },
  { type: 'word', heading: 'One word for both', word: { strongs: 'G3306', lemma: 'μένω', translit: 'menō', gloss: 'to stay, abide, remain', total, books }, at: place('John 15:4', 43, 15, 4) },
  { type: 'thread', heading: 'Following it through', items: [{ text: 'They ask, and spend the day with Him.', at: place('John 1:39', 43, 1, 39) }, { text: 'The Spirit comes down and stays.', at: place('John 1:32', 43, 1, 32) }, { text: 'Stay in My word.', at: place('John 8:31', 43, 8, 31) }, { text: 'Stay in My love.', at: place('John 15:9', 43, 15, 9) }] },
  { type: 'questions', items: [{ text: 'What does staying look like on an ordinary day?' }] },
];
const rid = S.ulid();
await db.runAsync('INSERT INTO research (id, title, summary, body_md, anchors, anchor_start, anchor_end, tags, method, question_id, agent_visible, source, created_at, updated_at, blocks) VALUES (?,?,?,?,?,?,?,?,?,?,1,?,?,?,?)',
  rid, 'Staying with Jesus', 'The word John 15 uses for “remain” is there from the first chapter.', 'Staying with Jesus', JSON.stringify(at(43, 15, 4, 11)), v(43, 15, 4), v(43, 15, 11), '["John"]', 'word_study\nread: John 1, John 15', q, JSON.stringify(by), now - 5 * 3600_000, now - 5 * 3600_000, JSON.stringify(blocks));
await S.kvSet('place', v(43, 1, 1)); await S.kvSet('position', { book: 43, chapter: 1 });
for (let d = 0; d < 6; d++) await S.recordRead(43, d + 1, 'BSB', now - d * DAY);
// whose it is, with no picture, and nothing half heard or new to tell
await S.keepProfile({ name: 'Ruth of Moab', photo: null });
for (const key of ['heard', 'update']) await db.runAsync('DELETE FROM kv WHERE key = ?', key);
console.log(JSON.stringify({ report: `biblecli://research/${rid}`, plan: `biblecli://plan/${plan}`, total }));

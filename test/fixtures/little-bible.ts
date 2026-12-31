/**
 * A Bible of a few dozen verses in the real schema, so the commands can be run
 * for real without the downloads. The words are only what each test needs: what
 * matters is how often they come and where, not that they make sentences.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { BOOKS } from '../../src/canon.js';
import { loadDriver } from '../../src/db/driver.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

type Word = [strongs: string, lemma: string, gloss: string, pos?: string];

const AND: Word = ['H9002', 'וְ', 'and', 'conjunction'];
const OBJ: Word = ['H0853', 'אֵת', '<obj.>', 'particle'];
const SAID: Word = ['H0559', 'אָמַר', 'he said', 'verb'];
const GOD: Word = ['H0430G', 'אֱלֹהִים', 'God', 'noun'];
const COVENANT: Word = ['H1285', 'בְּרִית', 'covenant', 'noun'];
const CUT: Word = ['H3772H', 'כָּרַת', 'he made', 'verb'];
const REMEMBER: Word = ['H2142', 'זָכַר', 'he remembered', 'verb'];
const SIN: Word = ['H2403B', 'חַטָּאת', 'sin', 'noun'];
const CHESED: Word = ['H2617A', 'חֶסֶד', 'covenant loyalty', 'noun'];
const SHAME: Word = ['H2617B', 'חֶסֶד', '[is] a shame', 'noun'];
const LINGER: Word = ['H4102', 'מָהַהּ', 'he lingered', 'verb'];
const THE: Word = ['G3588', 'ὁ', 'the', 'article'];
const DIATHEKE: Word = ['G1242', 'διαθήκη', 'covenant', 'noun'];
const BLOOD: Word = ['G0129', 'αἷμα', 'blood', 'noun'];
const PISTIS: Word = ['G4102G', 'πίστις', 'faith,', 'noun'];
const TEN_THOUSAND: Word = ['G9001', 'μύριοι', 'ten thousand', 'adjective'];

const verse = (b: number, c: number, v: number): number => b * 1_000_000 + c * 1000 + v;

/** [verse, English, its words] */
const TEXT: Array<[number, string, Word[]]> = [
  // everywhere: words that share verses with everything and mean nothing by it
  ...Array.from({ length: 30 }, (_, i): [number, string, Word[]] => [verse(1, 1, i + 1), 'And God said it.', [AND, SAID, GOD, OBJ]]),
  ...Array.from({ length: 25 }, (_, i): [number, string, Word[]] => [verse(40, 1, i + 1), 'The book of the generations.', [THE, THE]]),
  ...Array.from({ length: 8 }, (_, i): [number, string, Word[]] => [verse(1, 9, i + 9), 'This is My covenant with you.', i < 2 ? [AND, CUT, OBJ, COVENANT] : [AND, OBJ, COVENANT]]),
  [verse(1, 9, 17), 'I will remember them.', [REMEMBER, OBJ]],
  [verse(1, 8, 1), 'But God remembered Noah.', [AND, REMEMBER, GOD, OBJ]],
  ...Array.from({ length: 5 }, (_, i): [number, string, Word[]] => [verse(3, 4, i + 1), 'It is a sin offering.', [SIN, SIN, OBJ]]),
  [verse(3, 4, 6), 'They have sinned.', [SAID]],
  [verse(2, 16, 1), 'They came to the Desert of Sin.', [['H5512', 'סִין', 'Sin', 'noun']]],
  [verse(1, 19, 16), 'But when he hesitated.', [LINGER]],
  [verse(8, 1, 8), 'May the LORD show you loving devotion.', [CHESED]],
  [verse(8, 2, 20), 'He has not withdrawn His loving devotion.', [CHESED]],
  [verse(20, 14, 34), 'Sin is a disgrace.', [SHAME]],
  [verse(19, 22, 1), 'My God, my God, why have You forsaken me?', [GOD, GOD]],
  ...Array.from({ length: 4 }, (_, i): [number, string, Word[]] => [verse(58, 9, i + 15), 'The mediator of a new covenant.', [THE, DIATHEKE]]),
  ...Array.from({ length: 3 }, (_, i): [number, string, Word[]] => [verse(58, 11, i + 1), 'By faith.', [PISTIS]]),
  [verse(58, 13, 20), 'By the blood of it.', [THE, BLOOD, DIATHEKE]],
  [verse(66, 5, 11), 'Ten thousand times ten thousand.', [TEN_THOUSAND]],
  [verse(40, 27, 46), 'My God, My God, why have You forsaken Me?', [THE]],
  [verse(66, 22, 21), 'The grace of the Lord be with all.', [THE, THE]],
  // Beth-el, which has a row for each half
  [verse(1, 12, 8), 'He moved on to Bethel.', [['H1008G', 'בֵּית־אֵל', 'Beth-', 'noun'], ['H1008G', 'בֵּית־אֵל', 'el', 'noun']]],
  [verse(1, 35, 1), 'Go up to Bethel.', [['H1008G', 'בֵּית־אֵל', 'Beth-', 'noun'], ['H1008G', 'בֵּית־אֵל', 'el', 'noun']]],
];

/** Where the text starts a paragraph. The one from Genesis 1:26 runs on over the chapter line, to 8:1. */
const PARAGRAPHS: Array<[number, 'open' | 'closed' | 'edition']> = [
  [verse(1, 1, 6), 'open'],
  [verse(1, 1, 26), 'closed'],
  [verse(1, 9, 9), 'open'],
  [verse(1, 9, 15), 'closed'],
  [verse(1, 12, 8), 'open'],
  [verse(1, 19, 16), 'open'],
  [verse(1, 35, 1), 'open'],
  [verse(40, 1, 18), 'edition'],
];

const plain = (s: string): string => s.normalize('NFD').replace(/[֑-ׇ̀-ͯ]/g, '').replace(/ς/g, 'σ').toLowerCase().normalize('NFC');

/** `older` leaves out what data-v0.3.0 added to the clause data, and data-v0.4.0 to the text: people who don't download them again won't have it. */
export function makeLittleBible({ older = false } = {}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'little-bible-'));
  const make = (name: string): InstanceType<ReturnType<typeof loadDriver>> => {
    const db = new (loadDriver())(path.join(dir, `bible-${name}.db`));
    db.exec(fs.readFileSync(path.join(ROOT, 'pipeline/schema', `${name}.sql`), 'utf8'));
    return db;
  };
  const source = "INSERT INTO sources VALUES ('test','Test','https://example.org',NULL,'2026-12-30','CC0',NULL,'')";

  const core = make('core');
  core.exec(source);
  const book = core.prepare('INSERT INTO books VALUES (?,?,?,?,?,?)');
  BOOKS.forEach((b, i) => book.run(i + 1, `U${i}`, `O${i}`, b.name, i < 39 ? 'OT' : 'NT', 1));
  core.exec("INSERT INTO translations VALUES ('BSB','Berean','en','test'), ('KJV','King James','en','test')");
  const text = (tr: string, id: number, words: string): void => {
    core.prepare('INSERT INTO verse_texts VALUES (?,?,?,NULL)').run(tr, id, words);
    for (const fts of ['verse_fts', 'verse_fts_stem']) core.prepare(`INSERT INTO ${fts} (text, translation_id, verse_id) VALUES (?,?,?)`).run(words, tr, id);
  };
  for (const [id, english] of TEXT) {
    core.prepare('INSERT INTO verses VALUES (?,?,?,?)').run(id, Math.floor(id / 1_000_000), Math.floor(id / 1000) % 1000, id % 1000);
    text('BSB', id, english);
  }
  text('KJV', verse(8, 1, 8), 'The LORD deal lovingkindness with you.');
  const link = core.prepare('INSERT INTO cross_refs VALUES (?,?,?,?)');
  link.run(verse(40, 27, 46), verse(19, 22, 1), verse(19, 22, 1), 83);
  for (let i = 1; i <= 6; i++) link.run(verse(1, 9, 17), verse(1, 1, i), verse(1, 1, i), i < 3 ? 2 : 10 + i);
  if (older) core.exec('DROP TABLE paragraphs');
  else for (const [id, mark] of PARAGRAPHS) core.prepare('INSERT INTO paragraphs VALUES (?,?)').run(id, mark);
  core.close();

  const study = make('study');
  const word = study.prepare(
    `INSERT INTO words (verse_id, word_num, lang, surface, surface_norm, lemma, lemma_norm, strongs, strongs_num, strongs_suffix, gloss, morph_raw, pos, stem)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  for (const [id, , words] of TEXT) {
    words.forEach(([strongs, lemma, gloss, pos], i) => {
      const name = /^[A-Z]/.test(gloss) && lemma !== GOD[1];
      word.run(id, i + 1, strongs[0], lemma, plain(lemma), lemma, plain(lemma), strongs, Number(strongs.slice(1, 5)), strongs.slice(5) || null, gloss, name ? 'Npl' : 'Ncmsa', pos ?? null, pos === 'verb' ? 'qal' : null);
    });
  }
  // two words in one place, as in Numbers 26:1, where two Hebrew verses are one in English and each counts from 1
  word.run(verse(66, 22, 21), 1, 'G', 'Ἀμήν', 'αμην', 'ἀμήν', 'αμην', 'G0281', 281, null, 'Amen', 'INJ', 'interjection', null);
  // chesed and two of its neighbours, said over two verses of Ruth
  study.prepare('INSERT INTO text_parallels (corpus, a_start, a_end, b_start, b_end, tier, run_len, shared_lemmas, n_verses) VALUES (?,?,?,?,?,?,?,?,?)').run('ot', verse(8, 1, 8), verse(8, 1, 8), verse(8, 2, 20), verse(8, 2, 20), 'allusion', 4, 'עשה חסד עם', 2);
  const entry = study.prepare('INSERT INTO lexicon_entries VALUES (?,?,?,?,?,?,?,?)');
  entry.run('bdb', 'H1285', 1285, 'בְּרִית', 'berit', 'noun', 'covenant', 'covenant');
  entry.run('bdb', 'H2617', 2617, 'חֶסֶד', 'chesed', 'noun', 'goodness, kindness', 'goodness');
  entry.run('bdb', 'H4102', 4102, 'מָהַהּ', null, 'verb', 'linger, tarry', 'linger');
  entry.run('bdb', 'H5512', 5512, 'סִין', 'sin', 'noun', 'Sin', 'a desert');
  entry.run('bdb', 'H2403', 2403, 'חַטָּאת', 'chatat', 'noun', 'sin', 'sin');
  entry.run('bdb', 'H1086', 1086, 'בָּלָה', 'balah', 'verb', 'wear out', 'wear out');
  entry.run('tbesg', 'G4102G', 4102, 'πίστις', 'pistis', 'noun', 'faith', 'faith');
  study.close();

  const lxx = make('lxx');
  lxx.close();

  const syntax = make('syntax');
  const clause = syntax.prepare('INSERT INTO clauses (clause_id, verse_start, verse_end, lang) VALUES (?,?,?,?)');
  const role = syntax.prepare('INSERT INTO clause_roles (clause_id, role, verse_id, word_pos, surface, lemma, lemma_norm, strongs, strongs_num) VALUES (?,?,?,?,?,?,?,?,?)');
  const say = (n: number, id: number, roles: Array<[string, string, string]>): void => {
    clause.run(n, id, id, 'H');
    roles.forEach(([r, strongs, lemma], i) => role.run(n, r, id, i + 1, lemma, lemma, plain(lemma), strongs, Number(strongs.slice(1, 5))));
  };
  say(1, verse(1, 8, 1), [['v', 'H2142', 'זָכַר'], ['s', 'H0430', 'אֱלֹהִים']]);
  say(2, verse(1, 9, 17), [['v', 'H2142', 'זָכַר']]);
  // the trees letter it the other way round from the words table
  say(3, verse(8, 1, 8), [['o', 'H2617', 'חֶסֶד']]);
  say(4, verse(20, 14, 34), [['o', 'H2617a', 'חֶסֶד']]);
  say(5, verse(1, 19, 16), [['v', 'H2142', 'זָכַר']]);
  if (older) syntax.exec('DROP TABLE referents; DROP TABLE septuagint');
  else {
    // "I will remember" (Genesis 9:17) is God, who is named in 8:1, and "them" is the covenant's, to try an object
    const about = syntax.prepare('INSERT INTO referents (clause_id, role, via, verse_id, word_num, part_num, surface, lemma, lemma_norm, strongs, strongs_num, english, at_verse_id, at_word_num) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    about.run(2, 's', 'verb', verse(1, 9, 17), 1, 1, 'אֱלֹהִים', 'אֱלֹהִים', plain('אֱלֹהִים'), 'H0430', 430, 'God', verse(1, 8, 1), 3);
    about.run(2, 'o', 'pronoun', verse(1, 9, 17), 2, 1, 'בְּרִית', 'בְּרִית', plain('בְּרִית'), 'H1285', 1285, 'covenant', verse(1, 9, 16), 3);
    const greek = syntax.prepare('INSERT INTO septuagint (verse_id, word_num, part_num, strongs_num, greek, greek_num) VALUES (?,?,1,?,?,?)');
    for (let i = 0; i < 8; i++) greek.run(verse(1, 9, i + 9), i < 2 ? 4 : 3, 1285, i < 7 ? 'διαθήκην' : 'συνωμόται', i < 7 ? 1242 : null);
    greek.run(verse(1, 9, 9), 2, 3772, 'αἵματι', 129);
  }
  syntax.close();
  return dir;
}

export interface Answer {
  code: number;
  data: any;
  error?: string;
}

/** Runs the command line itself, the way the MCP server does. */
export function ask(dir: string, ...args: string[]): Promise<Answer> {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      ['--import', 'tsx', path.join(ROOT, 'src/cli.ts'), ...args, '--json'],
      { cwd: ROOT, env: { ...process.env, BIBLE_CLI_DATA: dir, BIBLE_CLI_NO_AUTO_DOWNLOAD: '1', BIBLE_TRANSLATION: 'BSB' } },
      (e, stdout, stderr) => {
        const code = e ? Number((e as { code?: number }).code) : 0;
        if (code === 0) resolve({ code, data: JSON.parse(stdout) });
        else {
          const line = stderr.split('\n').find((l) => l.startsWith('{"error"'));
          if (line) resolve({ code, data: undefined, error: (JSON.parse(line) as { error: string }).error });
          else reject(new Error(stderr || stdout));
        }
      },
    );
  });
}

/**
 * Put the Hebrew dictionary forms and entries right inside an EXISTING bible-study.db:
 * the few wrong forms (lemma-fixes.ts), the choice of dictionary articles, and the
 * parallels, which are worked out from the forms.
 * Usage: npx tsx pipeline/rebuild-dictionary.ts
 */
import Database from 'better-sqlite3';
import * as path from 'node:path';
import { LEMMA_FIXES, lemmaFor } from './lemma-fixes.js';
import { DIST, normalizeHebrew } from './lib.js';
import { ingestBdb, stageLexiconPostPass } from './stages/lexicons.js';
import { PARALLELS_DDL, stageParallels, verifyParallels } from './stages/parallels.js';
import { verifyStudy } from './stages/verify.js';

const core = new Database(path.join(DIST, 'bible-core.db'), { readonly: true });
const study = new Database(path.join(DIST, 'bible-study.db'));

const put = study.prepare("UPDATE words SET lemma = ?, lemma_norm = ? WHERE strongs = ? AND lang IN ('H','A') AND lemma = ?");
const spelled = study.prepare("SELECT DISTINCT lemma FROM words WHERE strongs = ? AND lang IN ('H','A') AND lemma IS NOT NULL");
study.transaction(() => {
  for (const { strongs, means } of LEMMA_FIXES) {
    let n = 0;
    for (const { lemma } of spelled.all(strongs) as Array<{ lemma: string }>) {
      const is = lemmaFor(strongs, lemma)!;
      if (is !== lemma) n += put.run(is, normalizeHebrew(is), strongs, lemma).changes;
    }
    console.log(`${strongs} ${means}: ${n} words`);
  }
})();

study.exec("DELETE FROM lexicon_entries WHERE lexicon_id IN ('bdb','affixes','tagged'); DELETE FROM lexicon_fts;");
ingestBdb(study);
stageLexiconPostPass(study);

study.exec('DROP TABLE IF EXISTS text_parallels');
study.exec(PARALLELS_DDL);
stageParallels(study);
verifyParallels(study);
verifyStudy(study, core);
study.exec('PRAGMA optimize');
study.exec('PRAGMA journal_mode = DELETE'); // ship a single file, no WAL sidecars
study.exec('VACUUM');
study.close();
core.close();
console.log('dictionary rebuilt');

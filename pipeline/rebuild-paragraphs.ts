/**
 * Rebuild only the numbering map and the paragraphs inside an EXISTING bible-core.db,
 * and leave the translations and cross-references as they are.
 * Usage: npx tsx pipeline/rebuild-paragraphs.ts
 */
import Database from 'better-sqlite3';
import * as path from 'node:path';
import { SOURCES } from './build.js';
import { DIST } from './lib.js';
import { stageNumbering } from './stages/numbering.js';
import { PARAGRAPHS_DDL, stageParagraphs } from './stages/paragraphs.js';
import { verifyCore } from './stages/verify.js';

const core = new Database(path.join(DIST, 'bible-core.db'));
core.exec('DROP TABLE IF EXISTS paragraphs');
core.exec(PARAGRAPHS_DDL);
core.exec('DELETE FROM versification_map');
stageNumbering(core);
stageParagraphs(core);
const source = SOURCES.find((s) => s.id === 'sblgnt')!;
core
  .prepare('INSERT OR REPLACE INTO sources (source_id, title, url, version, retrieved_at, license, license_url, attribution) VALUES (?,?,?,?,?,?,?,?)')
  .run(source.id, source.title, source.url, null, new Date().toISOString().slice(0, 10), source.license, source.licenseUrl, source.attribution);
verifyCore(core);
core.exec('PRAGMA optimize');
core.exec('PRAGMA journal_mode = DELETE'); // ship a single file, no WAL sidecars
core.exec('VACUUM');
core.close();
console.log('paragraphs rebuilt');

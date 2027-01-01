"""
Makes bible-mobile-helps.db: the study notes, the translators' notes, the
dictionary, what each Greek and Hebrew word means in each verse, and where the
lines of each version start, for a phone.

    python3 -I packages/scripture/tools/helps/make.py apps/mobile/assets/packs/bible-mobile-helps.db

It's the files of packages/study-notes/data, packages/footnotes/data,
packages/dictionary/data, packages/senses/data and packages/scripture/lines as they are, one to a row, so the
code that reads them on a server reads them here too. The study notes and the dictionary are Tyndale House
Publishers', under CC BY-SA 4.0. The one file of theirs with somebody else's in it is
echoes.json, which passages belong together, by the notes and by OpenBible.info. What
a word means where is the United Bible Societies', under CC BY-SA 4.0 too. The
translators' notes are in the public domain, and so are the lines. Nothing of ours goes in here.
"""
import glob
import hashlib
import os
import sqlite3
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PACKAGES = os.path.join(HERE, '..', '..', '..')
BY_SA = 'https://creativecommons.org/licenses/by-sa/4.0/'
SITE = 'https://tyndaleopenresources.com'
FREE = 'The original work by Tyndale House Publishers is available for free at http://www.tyndaleopenresources.com.'
WORKS = {
    'study-notes': ('tyndale-study-notes', 'Tyndale Open Study Notes', '2026-12-28'),
    'dictionary': ('tyndale-dictionary', 'Tyndale Open Bible Dictionary', '2026-12-27'),
}


def main(out):
    if os.path.exists(out):
        os.remove(out)
    db = sqlite3.connect(out)
    db.executescript("""
        CREATE TABLE files (name TEXT PRIMARY KEY, json TEXT NOT NULL) WITHOUT ROWID;
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE sources (source_id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL, version TEXT, retrieved_at TEXT NOT NULL, license TEXT NOT NULL, license_url TEXT, attribution TEXT NOT NULL);
    """)
    for work, folder in [*((w, f'{w}/data') for w in [*WORKS, 'footnotes', 'senses']), ('lines', 'scripture/lines')]:
        for path in sorted(glob.glob(os.path.join(PACKAGES, folder, '*.json'))):
            with open(path, encoding='utf-8') as f:
                db.execute('INSERT INTO files VALUES (?,?)', (f'{work}/{os.path.basename(path)}', f.read().strip()))
    for source, title, day in WORKS.values():
        db.execute('INSERT INTO sources VALUES (?,?,?,?,?,?,?,?)', (source, title, SITE, None, day, 'CC BY-SA 4.0', BY_SA, f'Adapted from {title}. {FREE}'))
    db.execute('INSERT INTO sources VALUES (?,?,?,?,?,?,?,?)', ('openbible-echoes', 'OpenBible.info cross-references', 'https://www.openbible.info/labs/cross-references/', None, '2026-12-28', 'CC BY', 'https://creativecommons.org/licenses/by/4.0/', 'Which echoes readers agree on: cross-references from OpenBible.info, CC BY.'))
    db.execute('INSERT INTO sources VALUES (?,?,?,?,?,?,?,?)', ('translators-notes', 'Translators’ notes', 'https://ebible.org/Scriptures/', None, '2026-12-28', 'Public domain', None, 'The notes of the Berean Standard Bible, the King James Version, the World English Bible and the American Standard Version, and where all but the King James start their lines, from bereanbible.com and ebible.org.'))
    db.executemany('INSERT INTO sources VALUES (?,?,?,?,?,?,?,?)', [
        (f'ubs-{key}', title, 'https://github.com/ubsicap/ubs-open-license', version, '2026-12-28', 'CC BY-SA 4.0', BY_SA, f'What a word means in each verse, adapted from the {title}, {whose}.')
        for key, title, version, whose in [
            ('greek', 'UBS Dictionary of the Greek New Testament', '1.1', '© United Bible Societies 2023, itself adapted from Louw and Nida’s Greek-English Lexicon of the New Testament Based on Semantic Domains, © United Bible Societies 1988, 1989'),
            ('hebrew', 'UBS Dictionary of Biblical Hebrew', '0.9.4', '© United Bible Societies 2026, itself adapted from the Semantic Dictionary of Biblical Hebrew, © United Bible Societies 2000-2026')]])
    db.execute("INSERT INTO meta VALUES ('kind', 'helps')")
    db.commit()
    db.execute('VACUUM')
    db.close()
    with open(out, 'rb') as f:
        whole = f.read()
    print(f"bytes: {len(whole)}, sha256: '{hashlib.sha256(whole).hexdigest()}'")


if __name__ == '__main__':
    main(sys.argv[1])

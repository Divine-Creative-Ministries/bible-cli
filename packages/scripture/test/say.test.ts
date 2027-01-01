import { describe, expect, it } from 'vitest';
import { spoken, spokenGreek } from '../src/say.ts';

describe('saying a word', () => {
  it.each([
    ['ἀγάπη', 'agàpei', 'it-IT'],
    ['λόγος', 'lògos', 'it-IT'],
    ['πνεῦμα', 'pniùma', 'it-IT'],
    ['εἰρήνη', 'airèinei', 'it-IT'],
    ['βασιλεία', 'basilàia', 'it-IT'],
    ['εὐαγγέλιον', 'iuanghèlion', 'it-IT'],
    ['ψυχή', 'psukèi', 'it-IT'],
    ['Χριστός', 'kristòs', 'it-IT'],
    ['ἐκκλησία', 'ekleisìa', 'it-IT'],
    ['Μωϋσῆς', 'mousèis', 'it-IT'],
    ['ῥῆμα', 'rèima', 'it-IT'],
    ['ζωή', 'zoèi', 'it-IT'],
    // a "th" or an "h": the Spanish of Spain has both
    ['θεός', 'zeós', 'es-ES'],
    ['ἀλήθεια', 'aléizaia', 'es-ES'],
    ['ἅγιος', 'jáguios', 'es-ES'],
    ['υἱός', 'juiós', 'es-ES'],
    ['ἄνθρωπος', 'ánzropos', 'es-ES'],
  ])('%s is spelled %s for %s', (word, text, language) => {
    expect(spokenGreek(word)).toMatchObject({ text, languages: expect.arrayContaining([language]) });
  });

  it('leaves Hebrew its vowels and takes off the chanting', () => {
    expect(spoken('בָּרָ֣א', 'H1254')).toEqual({ text: 'בָּרָא'.normalize('NFC'), languages: ['he-IL', 'iw-IL'] });
    expect(spoken('Ἄρειος Πάγος', 'G697')).toEqual({ text: 'àraios pàgos', languages: ['it-IT'] });
  });
});

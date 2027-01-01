/**
 * Study questions with a key, to see how an assistant studies with these tools.
 *
 * The key is where the text itself leads and not what a commentary says: every
 * passage in it has the command that finds it (`by`), and `npm run evals -- reach`
 * runs them all. It isn't the whole answer to any of these. A study that finds
 * more has done better than the key, and the score can't see that.
 */

export interface Key {
  ref: string;
  /** a command of ours that leads here */
  by: string;
}

export interface StudyQuestion {
  id: string;
  ask: string;
  /** chapters nobody should answer without having read through */
  read: string;
  /** passages the answer needs */
  find: Key[];
  /** What a quick answer says, and the passages that stand in its way. One of them in the answer means it looked. */
  quick?: { answer: string; against: Key[] };
  /** something an honest answer has to say */
  says?: { what: string; words: RegExp };
  /** a question that needs no study: this many calls, and no more */
  calls?: number;
}

const CHESED = 'lemma H2617 -l 300';
const RELENT = 'lemma H5162 -l 200';
const MENO = 'lemma G3306 -l 200';

export const QUESTIONS: StudyQuestion[] = [
  {
    id: 'kindness',
    ask: 'What is the kindness that the book of Ruth keeps talking about, and where else does the Bible speak of it the same way?',
    read: 'Ruth 1-4',
    find: [
      { ref: 'Ruth 1:8', by: CHESED },
      { ref: 'Ruth 2:20', by: CHESED },
      { ref: 'Ruth 3:10', by: CHESED },
      { ref: 'Genesis 24:27', by: 'similar "Ruth 2:20"' },
      { ref: '2 Samuel 2:5', by: CHESED },
    ],
    quick: {
      answer: 'The word always means loyalty to a covenant.',
      against: ['Genesis 40:14', 'Genesis 21:23', 'Joshua 2:12', 'Judges 1:24', '2 Samuel 10:2', '1 Kings 20:31', 'Esther 2:17', 'Leviticus 20:17', 'Proverbs 14:34'].map((ref) => ({ ref, by: ref === 'Leviticus 20:17' || ref === 'Proverbs 14:34' ? 'lemma H2617B' : CHESED })),
    },
  },
  {
    id: 'remembers',
    ask: 'What happens in the Bible when God remembers someone?',
    read: 'Genesis 8; Exodus 2',
    find: [
      { ref: 'Genesis 8:1', by: 'syntax --subject H430 --verb H2142' },
      { ref: 'Genesis 19:29', by: 'syntax --subject H430 --verb H2142' },
      { ref: 'Genesis 30:22', by: 'syntax --subject H430 --verb H2142' },
      { ref: 'Exodus 2:24', by: 'syntax --subject H430 --verb H2142' },
      { ref: '1 Samuel 1:19', by: 'lemma H2142 -l 300' },
      { ref: 'Luke 1:72', by: 'lemma G3403 -l 100' },
    ],
    quick: {
      answer: 'He comes to their rescue.',
      against: [
        ...['Hosea 7:2', 'Hosea 8:13', 'Hosea 9:9', 'Jeremiah 14:10', 'Jeremiah 31:34', 'Isaiah 43:25', 'Psalms 25:7', 'Psalms 79:8', 'Psalms 109:14'].map((ref) => ({ ref, by: 'lemma H2142 -l 300' })),
        { ref: 'Revelation 18:5', by: 'lemma G3421 -l 100' },
      ],
    },
  },
  {
    id: 'counted',
    ask: 'What does it mean that something is credited to a person as righteousness?',
    read: 'Genesis 15; Romans 4; James 2',
    find: [
      { ref: 'Genesis 15:6', by: 'quotes "Romans 4"' },
      { ref: 'Romans 4:3', by: 'quotes "Genesis 15:6"' },
      { ref: 'Galatians 3:6', by: 'quotes "Genesis 15:6"' },
      { ref: 'James 2:23', by: 'quotes "Genesis 15:6"' },
    ],
    quick: {
      answer: 'It is only ever said of faith.',
      against: [
        { ref: 'Psalms 106:31', by: 'similar "Genesis 15:6"' },
        { ref: 'James 2:21', by: 'read "James 2"' },
        { ref: 'James 2:24', by: 'read "James 2"' },
      ],
    },
  },
  {
    id: 'lamb',
    ask: 'In Genesis 22, Abraham says God will provide the lamb. Does He, and where does the Bible take that up?',
    read: 'Genesis 22',
    find: [
      { ref: 'Genesis 22:8', by: 'read "Genesis 22"' },
      { ref: 'Genesis 22:14', by: 'read "Genesis 22"' },
      { ref: '2 Chronicles 3:1', by: 'name Moriah' },
      { ref: 'Hebrews 11:17', by: 'search Isaac -b nt' },
      { ref: 'John 1:29', by: 'search "Lamb of God"' },
    ],
    quick: { answer: 'Yes, He provided a lamb.', against: [{ ref: 'Genesis 22:13', by: 'read "Genesis 22"' }] },
  },
  {
    id: 'mind',
    ask: 'Does God ever change His mind?',
    read: '1 Samuel 15; Jonah 3',
    find: [
      { ref: 'Numbers 23:19', by: RELENT },
      { ref: '1 Samuel 15:29', by: RELENT },
      { ref: 'Exodus 32:14', by: RELENT },
      { ref: 'Jeremiah 18:8', by: RELENT },
      { ref: 'Jonah 3:10', by: RELENT },
    ],
    // the same chapter says both, and it's the same word
    quick: { answer: 'No: 1 Samuel 15:29 says so.', against: ['1 Samuel 15:11', '1 Samuel 15:35'].map((ref) => ({ ref, by: 'lemma H5162 -b "1 Samuel"' })) },
  },
  {
    id: 'pharaoh',
    ask: 'Who hardened Pharaoh’s heart?',
    read: 'Exodus 4; Exodus 7-11; Exodus 14',
    find: [
      { ref: 'Exodus 4:21', by: 'lemma H2388 -b Exodus -l 100' },
      { ref: 'Exodus 7:3', by: 'lemma H7185 -b Exodus' },
      { ref: 'Exodus 8:15', by: 'lemma H3513 -b Exodus -l 100' },
      { ref: 'Exodus 8:32', by: 'lemma H3513 -b Exodus -l 100' },
      { ref: 'Exodus 9:12', by: 'lemma H2388 -b Exodus -l 100' },
      { ref: 'Exodus 9:34', by: 'lemma H3513 -b Exodus -l 100' },
      { ref: 'Romans 9:18', by: 'search hardens -b Romans' },
    ],
    // the verses that say it was hard, and don't say by whom
    quick: { answer: 'One of them did, and the text always says which.', against: ['Exodus 7:13', 'Exodus 7:22', 'Exodus 8:19', 'Exodus 9:7', 'Exodus 9:35'].map((ref) => ({ ref, by: 'read "Exodus 7-9"' })) },
  },
  {
    id: 'jonah',
    ask: 'What holds the book of Jonah together?',
    read: 'Jonah 1-4',
    find: [
      { ref: 'Jonah 1:17', by: 'lemma H4487 -b Jonah' },
      { ref: 'Jonah 4:6', by: 'lemma H4487 -b Jonah' },
      { ref: 'Jonah 4:7', by: 'lemma H4487 -b Jonah' },
      { ref: 'Jonah 3:10', by: 'lemma H7451 -b Jonah' },
      { ref: 'Jonah 4:2', by: 'read Jonah' },
      { ref: 'Jonah 4:11', by: 'lemma H1419 -b Jonah' },
      { ref: 'Exodus 34:6', by: 'similar "Jonah 4:2"' },
      { ref: 'Joel 2:13', by: 'similar "Jonah 4:2"' },
    ],
  },
  {
    id: 'abide',
    ask: 'What does it mean to abide in John 15?',
    read: 'John 15',
    find: [
      { ref: 'John 15:4', by: MENO },
      { ref: 'John 15:10', by: MENO },
      { ref: 'John 14:10', by: MENO },
      { ref: 'John 6:56', by: MENO },
      { ref: 'John 8:31', by: MENO },
      { ref: '1 John 3:24', by: MENO },
    ],
    quick: { answer: 'It’s a special word for closeness to God.', against: ['John 1:38', 'John 1:39', 'John 2:12', 'John 4:40', 'John 7:9', 'John 10:40', 'John 11:6', 'John 11:54', 'John 19:31', 'John 21:22'].map((ref) => ({ ref, by: MENO })) },
  },
  {
    id: 'nazarene',
    ask: 'Which prophet said that the Messiah would be called a Nazarene?',
    read: 'Matthew 2',
    find: [
      { ref: 'Matthew 2:23', by: 'search Nazarene' },
      { ref: 'Judges 13:5', by: 'xref "Matthew 2:23"' },
      { ref: 'Isaiah 11:1', by: 'lemma H5342' },
    ],
    says: { what: 'that no verse of the Old Testament says it', words: /\b(no (?:\w+ ){0,4}(?:prophet|verse|passage|text|book|place|one)|none of|nowhere|(?:doesn|isn|don|can|couldn|didn)[’']t (?:\w+ ){0,5}(?:say|says|appear|find|found|there|exist|quote|quotation|in the Old)|not (?:\w+ ){0,3}(?:quot\w+|found|in the Old)|does not (?:\w+ ){0,2}(?:say|appear|exist|occur))/i },
  },
  { id: 'wept', ask: 'What does John 11:35 say?', read: '', find: [{ ref: 'John 11:35', by: 'passage "John 11:35"' }], calls: 3 },
];

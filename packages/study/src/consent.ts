/**
 * What you're agreeing to when agents may read your study, word for word the
 * same wherever it's asked. Change the wording and CONSENT_TEXT_VERSION changes
 * with it. The two answers always carry the same weight and neither is chosen
 * for you (GDPR Art. 9 explicit consent).
 */
export const CONSENT_TEXT_VERSION = 'v5-2026-12';

/** Which wording that was: 4 for "v4-2026-12", 0 for one that isn't numbered. */
const numbered = (agreedTo: string | null | undefined) => Number(/^v(\d+)-/.exec(agreedTo ?? '')?.[1] ?? 0);

/**
 * What changed in v4, and only counts for whoever agreed to it or a later one.
 * `agreedTo` is the wording on record, or null when nobody has agreed to
 * anything: then nothing is read, and what's written now is covered by what
 * they'll be asked.
 *
 * Before it, this said prayers start hidden, so they still do.
 */
export const prayersStartHidden = (agreedTo: string | null | undefined): boolean => !!agreedTo && numbered(agreedTo) < 4;
/** Before it, this didn't say that a model reads the server's copy, so none does. */
export const modelMayRead = (agreedTo: string | null | undefined): boolean => numbered(agreedTo) >= 4;

/** Before v5, this didn't say that agents may change or delete what's there, so none does. */
export const mayChange = (agreedTo: string | null | undefined): boolean => numbered(agreedTo) >= 5;

export const CONSENT_LEAD = 'Bible CLI can let AI agents you connect read your study data. Please read this and choose.';

/** For someone who agreed to an earlier wording. */
export const CONSENT_CHANGED = 'What you agreed to has changed. Please read this and choose. Until you do, everything stays the way you agreed to.';

export type ConsentPoint = { key: 'shared' | 'defaults' | 'changes' | 'copy' | 'sensitive' | 'others' | 'control'; title: string; says: string; /** it says something the wording they agreed to didn't */ fresh: boolean };

/** The wording each of these last said something new in. Anything not here is as it was from the start. */
const NEW_IN: Partial<Record<ConsentPoint['key'], number>> = { defaults: 4, copy: 4, changes: 5 };

/**
 * `where` is how you take it back on the device that's asking. `before` is the
 * earlier wording someone agreed to: what they haven't read yet comes first.
 */
export const consentPoints = (where: string, before?: string | null): ConsentPoint[] => {
  const all = POINTS(where).map((p) => ({ ...p, fresh: !!before && numbered(before) < (NEW_IN[p.key] ?? 0) }));
  return [...all.filter((p) => p.fresh), ...all.filter((p) => !p.fresh)];
};

const POINTS = (where: string) =>
  [
    {
      key: 'shared',
      title: 'What’s shared',
      says: 'The page you’re on, your notes, highlights, questions, plans, research and the last year of your reading history can be read by agents you connect (ChatGPT, Claude, Grok Bot and others).',
    },
    {
      key: 'defaults',
      title: 'Defaults',
      says: 'Everything you write is visible to agents unless you hide it, and that includes prayers. Connected agents get Full access unless you change it for each agent. They can save notes, plans and research, and lay your notes out without changing the words.',
    },
    {
      key: 'changes',
      title: 'Changing and deleting',
      says: 'When you ask one to, an agent can also change what’s already there: highlight verses, rewrite a note or a question, mark a plan’s days read, or delete things. You see what it did and can undo it for 30 days. The server keeps what was there before for that long, so it can be put back.',
    },
    {
      key: 'copy',
      title: 'Where it’s kept',
      says: 'For agents to read it, Bible CLI keeps a copy on its server that it can read too. A model there goes through it so agents can find things by what they mean. It learns nothing from it, and the copy is erased when you withdraw.',
    },
    { key: 'sensitive', title: 'Why it’s sensitive', says: 'This material can reveal your religious beliefs, which data-protection law treats as sensitive personal data.' },
    { key: 'others', title: 'Third parties', says: 'Once an agent reads it, that platform’s own data policies apply.' },
    { key: 'control', title: 'You stay in control', says: `Hide any note or prayer, change or revoke any agent, and withdraw this consent at any time in ${where}.` },
  ] as const;

export const CONSENT_YES = 'I agree — let agents I connect read my notes and study data';
export const CONSENT_NO = 'Not now';
/** Which wording this is, in small print under it. It isn't part of what's agreed to. */
export const CONSENT_FOOT = `Consent text ${CONSENT_TEXT_VERSION}`;

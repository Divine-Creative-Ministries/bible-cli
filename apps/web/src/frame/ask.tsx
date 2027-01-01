/**
 * Asking an AI from a browser. It answers in its own app, so what's here is the
 * way over: your question and the passage it's about, already typed there or
 * ready to paste. One that's connected looks the passage up itself.
 */
import type { Anchor } from '@bible-cli/api-schema';
import { chapterName } from '@bible-cli/scripture/names';
import { PROVIDERS, providerNamed, type Provider } from '@bible-cli/study/providers';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { AppIcon, Btn, IconBtn, Over, Trouble } from '~/bible/art';
import { desk, says, useDesk } from '~/bible/desk';
import { useKeptAnyway, useWriting } from '~/bible/drafts';
import { go, pickAll, pickedName, spans, tell, useRoom } from '~/bible/state';

export interface Asking {
  /** in a talk of its own. Here they all are */
  fresh?: boolean;
  /** already typed for you */
  prompt?: string;
  /** a question from the board, and what it's about */
  about?: { question: string; ref: string; translation: string; verses?: number[] };
}
export const useAsking = create<{ how: Asking | null }>(() => ({ how: null }));
export const useAsk = (): ((how?: Asking) => Promise<void>) => async (how = {}) => useAsking.setState({ how });
/** There's no talk here to put away. */
export const useCloseTalk = (): (() => void) => () => undefined;

/** The ones with a page to go to. */
const APPS = PROVIDERS.filter((p): p is Provider & { chat: { web: string } } => !!p.chat?.web);

/** What's sent. One that's connected reads the passage itself, and anything else gets the words. */
export function message({ ref, translation, question, passage, connected, kept }: { ref: string; translation: string; question: string; passage: string; connected: boolean; kept: boolean }): string {
  const asks = question.trim();
  const opening = kept ? `A question from my Bible CLI Questions board${ref ? ` (on ${ref}, ${translation})` : ''}. Please research it, and ask before saving your answer back to Bible CLI.` : ref ? `Let’s study ${ref} (${translation}).` : '';
  return [opening, asks ? (opening ? `My question: ${asks}` : asks) : '', connected ? 'Use Bible CLI to look it up.' : passage && `\n${passage}`].filter(Boolean).join('\n');
}

export function AskOver() {
  const how = useAsking((s) => s.how);
  return how ? <Asks key={JSON.stringify(how)} {...how} /> : null;
}
function Asks({ prompt, about }: Asking) {
  const shut = () => useAsking.setState({ how: null });
  const { where, picked, spot, translation: onPage } = useRoom.getState();
  const translation = (about?.translation ?? onPage) as typeof onPage;
  const verses = about ? (about.verses ?? []) : where.room === 'bible' ? picked : [];
  // with nothing picked it's about the chapter you're on, unless you've said what it's about
  const whole = !about && !verses.length && where.room === 'bible' && !prompt;
  const ref = about ? about.ref : verses.length ? pickedName(verses) : whole ? chapterName(spot.book, spot.chapter) : '';
  const [question, setQuestion] = useState(prompt ?? '');
  /** the words that go along, and where they are. Null until they're here */
  const [passage, setPassage] = useState<{ words: string; anchors: Anchor[] } | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const { now: agents } = useDesk(async () => ((await desk.account()).signedIn ? desk.agents().catch(() => []) : []), [], ['account']);
  const { now: last } = useDesk(async () => ((await desk.setting('askedIn')) as string | undefined) ?? '', []);
  useEffect(() => {
    const words = async () => {
      if (!whole) {
        const anchors = spans(verses);
        return { anchors, words: (await Promise.all(anchors.map((a) => desk.quote(translation, a.start, a.end)))).join('\n…\n') };
      }
      const all = (await desk.chapter(translation, spot.book, spot.chapter)).verses;
      const end = all.at(-1)!;
      return { anchors: [{ start: all[0]!.verse_id, end: end.bridge_end ?? end.verse_id }], words: all.map((v) => (v.verse ? `${v.verse} ${v.text}` : v.text)).join('\n') };
    };
    words().then(setPassage, (e) => (setPassage({ words: '', anchors: [] }), setTrouble(says(e))));
    // it's about where you were when you asked
  }, []);

  // a question of your own goes on your board, whether you ask it now or not. One from the board is there already
  const own = about || question.trim() === (prompt ?? '').trim() ? '' : question.trim();
  const writing = useWriting();
  useEffect(() => {
    if (own) writing.keep({ kind: 'question', id: null, text: own, anchors: passage?.anchors ?? [] });
    else writing.drop();
  }, [own, passage]);
  const keep = (aloud: boolean) => {
    finished.current = true;
    if (!own) return;
    void desk.ask(own, passage?.anchors ?? []).then(
      (id) => (writing.drop(), aloud && tell('Your question is kept on your board', { room: 'questions', id })),
      (e) => tell(says(e)),
    );
  };
  const finished = useKeptAnyway(() => keep(true));
  const close = () => (keep(true), shut());

  const connected = new Set((agents ?? []).map((a) => providerNamed(a.name)?.id));
  const apps = [...APPS].sort((a, b) => Number(connected.has(b.id)) - Number(connected.has(a.id)) || Number(b.id === last) - Number(a.id === last));
  /** all of it in the click, or the browser won't open the page */
  const send = (app: (typeof APPS)[number]) => {
    const text = message({ ref, translation, question, passage: passage?.words ?? '', connected: connected.has(app.id), kept: !!about });
    const typed = !!app.chat.prefill && text.length <= (app.chat.max ?? 1000);
    void navigator.clipboard.writeText(text).then(
      () => tell(typed ? `It’s in ${app.name}, and copied too` : `Copied. Paste it into ${app.name}`),
      () => tell(typed ? `It’s in ${app.name}` : 'It couldn’t be copied. Your browser may have said no.'),
    );
    window.open(typed ? app.chat.prefill!(text) : app.chat.web, '_blank', 'noopener');
    void desk.keepSetting('askedIn', app.id);
    // so its answer has somewhere to land
    keep(false);
    pickAll([]);
    shut();
  };
  return (
    <Over says="Ask an AI" close={close} width={560}>
      <div className="b-write" style={{ gap: 16 }}>
        <div className="b-line" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <h2>{ref ? `Ask about ${ref}` : 'Ask an AI'}</h2>
          <IconBtn icon="close" says="Close" onClick={close} />
        </div>
        <textarea className="b-field" data-first="" rows={3} style={{ minHeight: 88, fontSize: 16 }} aria-label="Your question" placeholder={ref ? 'What would you like to know? You can also leave this empty.' : 'What would you like to know?'} value={question} onChange={(e) => setQuestion(e.target.value)} />
        <Trouble says={trouble} />
        <div>
          <p className="b-soft b-note" style={{ marginBottom: 10 }}>
            It opens there with {ref ? 'the passage' : 'your question'}, and you press send.
          </p>
          <div className="b-apps web-apps">
            {apps.map((app) => (
              <button key={app.id} type="button" disabled={passage === null || (!ref && !question.trim())} onClick={() => send(app)}>
                <AppIcon name={app.name} size={32} />
                <b>{app.name}</b>
                {connected.has(app.id) ? <small className="b-soft">Connected</small> : null}
              </button>
            ))}
          </div>
        </div>
        {agents && !connected.size ? (
          <p className="b-note b-soft">
            Connect one, and it can look things up in Bible CLI and save what it finds.{' '}
            <button type="button" className="b-link" onClick={() => (close(), go({ room: 'agents', connect: '' }))}>
              Connect an app
            </button>
          </p>
        ) : null}
        <div className="b-line b-foot" style={{ justifyContent: 'space-between' }}>
          <Btn
            small
            icon="copy"
            disabled={passage === null || (!ref && !question.trim())}
            onClick={() => void navigator.clipboard.writeText(message({ ref, translation, question, passage: passage?.words ?? '', connected: false, kept: !!about })).then(() => (tell('Copied'), keep(false), shut()), () => setTrouble('It couldn’t be copied. Your browser may have said no.'))}
          >
            Copy it instead
          </Btn>
        </div>
      </div>
    </Over>
  );
}

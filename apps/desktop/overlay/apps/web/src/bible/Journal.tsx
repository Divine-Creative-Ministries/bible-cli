/** What you've marked and written, and what your agents have saved. */
import { booksIn, folderWith, kindOf, kindsAmong, NOTE_TYPES, type HighlightKey, type Note, type NoteType } from '@bible-cli/api-schema';
import { passageName } from '@bible-cli/scripture/names';
import { foldersInFront, NOTE_LABEL, unmarked } from '@bible-cli/study/noteWords';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { answeredLine, prayedLine } from '@bible-cli/study/prayerWords';
import { type CSSProperties, type ReactNode, useMemo, useState } from 'react';
import { DeletedLink, RecentlyDeleted } from './Changes';
import { ago, Btn, Empty, Fan, Icon, IconBtn, inkOf, Made, Over, Seg, Swatch, Trouble } from './art';
import { useLegend } from './Colors';
import { desk, useDesk, type SavedReport } from './desk';
import { useFolders } from './Folders';
import { Prayers, useToday } from './Prayers';
import { Top } from '~/bible/Room';
import { SpokenMark } from './Spoken';
import { go, lay, openAt, useRoom } from './state';

type Tab = 'highlights' | 'notes' | 'prayers' | 'research' | 'deleted';
const TABS = [
  { value: 'highlights', label: 'Highlights' },
  { value: 'notes', label: 'Notes' },
  { value: 'prayers', label: 'Prayers' },
  { value: 'research', label: 'Research' },
] as const;

export function Journal() {
  const where = useRoom((s) => s.where);
  const tab: Tab = (where.room === 'journal' && where.tab) || 'highlights';
  // one that has been deleted is no place to be, and no place for a new note
  const folder = folderWith(useFolders() ?? [], (where.room === 'journal' && tab === 'notes' && where.folder) || undefined)?.id;
  return (
    <>
      <Top title="Journal">
        <Seg says="What to show" of={TABS} is={tab as (typeof TABS)[number]['value']} pick={(t) => useRoom.setState({ where: { room: 'journal', tab: t } })} />
        <IconBtn icon="pen" says={tab === 'prayers' ? 'New prayer' : 'New note'} onClick={() => lay({ note: tab === 'prayers' ? { type: 'prayer' } : folder ? { folder } : {} })} />
      </Top>
      <div className="b-page b-scroll" tabIndex={-1} key={tab}>
        <div className="b-inner">
          {tab === 'highlights' ? <Highlights /> : tab === 'notes' ? <Notes open={folder} /> : tab === 'prayers' ? <Prayers /> : tab === 'deleted' ? <RecentlyDeleted /> : <Research />}
          {tab === 'notes' || tab === 'prayers' || tab === 'research' ? <DeletedLink /> : null}
        </div>
      </div>
    </>
  );
}

function Highlights() {
  const translation = useRoom((s) => s.translation);
  const [only, setOnly] = useState<HighlightKey | null>(null);
  const { now: all, trouble } = useDesk(() => desk.allHighlights(), [], ['highlights']);
  const legend = useLegend();
  const shown = useMemo(() => (all ?? []).filter((h) => !only || h.color_key === only), [all, only]);
  const { now: texts } = useDesk(async () => new Map((await desk.quotes(translation, shown.slice(0, 400).map((h) => ({ start: h.verse_start, end: h.verse_end })))).map((q) => [`${q.start}-${q.end}`, q.text])), [shown, translation]);
  if (trouble) return <Trouble says={trouble} />;
  if (!all) return null;
  const kinds = kindsAmong(legend, all.map((h) => h.color_key));
  const names = (
    <button type="button" className="b-link" onClick={() => lay('highlights')}>
      Edit your colors
    </button>
  );
  let book = 0;
  return (
    <>
      {all.length ? (
        <div className="b-line" style={{ marginBottom: 8 }}>
          <button type="button" className="b-chip" aria-pressed={!only} data-on={only ? undefined : ''} onClick={() => setOnly(null)}>
            All {all.length}
          </button>
          {kinds.map((l) => (
            <button key={l.key} type="button" className="b-chip" style={{ paddingLeft: 4 }} aria-pressed={only === l.key} data-on={only === l.key ? '' : undefined} onClick={() => setOnly(only === l.key ? null : l.key)}>
              <Swatch kind={l} size={20} /> {l.label} {all.filter((h) => h.color_key === l.key).length}
            </button>
          ))}
          <span style={{ flex: 1 }} />
          {names}
        </div>
      ) : (
        <Empty title="No highlights yet" act={names}>
          Pick a verse in the Bible, then a color. Name your colors (promise, command…) and agents you connect will understand them.
        </Empty>
      )}
      {shown.map((h) => {
        const b = Math.floor(h.verse_start / 1e6);
        const head = b !== book;
        const kind = kindOf(legend, h.color_key);
        book = b;
        return (
          <div key={h.id}>
            {head ? <h3 className="b-section" style={{ marginTop: 22 }}>{byBookNum.get(b)?.name}</h3> : null}
            <button type="button" className="b-card b-mark" style={{ '--mark': inkOf(kind), width: '100%', marginBottom: 8 } as CSSProperties} onClick={() => openAt(h.verse_start, h.verse_end)}>
              <span className="b-line" style={{ gap: 8 }}>
                <span className="b-ref" style={{ flex: 1 }}>
                  {passageName(h.verse_start, h.verse_end)}
                </span>
                <span className="b-note b-soft">
                  {kind.label} · {ago(h.updated_at)}
                </span>
              </span>
              <span className="b-quote b-clamp" style={{ '--lines': 5, marginTop: 6 } as CSSProperties}>
                {texts?.get(`${h.verse_start}-${h.verse_end}`) ?? ' '}
              </span>
            </button>
          </div>
        );
      })}
    </>
  );
}
/** Prayers have a list of their own. They're only here in a folder you put them in. */
function Notes({ open }: { open: string | undefined }) {
  const [picked, setType] = useState<NoteType | null>(null);
  const { now: all, trouble } = useDesk(() => desk.notes(), [], ['notes']);
  const folders = useFolders();
  if (trouble) return <Trouble says={trouble} />;
  if (!all || !folders) return null;
  const folder = folders.find((f) => f.id === open);
  const into = (id: string | undefined) => useRoom.setState({ where: { room: 'journal', tab: 'notes', ...(id ? { folder: id } : null) } });
  const loose = all.filter((n) => n.type !== 'prayer');
  const types = NOTE_TYPES.filter((t) => folder || t !== 'prayer');
  // what was picked in a folder may not be a kind there is out here
  const type = picked && types.includes(picked) ? picked : null;
  const notes = (folder ? all.filter((n) => n.folder?.id === folder.id) : loose).filter((n) => !type || n.type === type);
  const front = foldersInFront(folders, folder?.id ?? null, 10);
  return (
    <>
      {loose.length || folders.length ? (
        <div className="b-line" style={{ marginBottom: 14 }}>
          <button type="button" className="b-chip" aria-pressed={!folder} data-on={folder ? undefined : ''} onClick={() => into(undefined)}>
            All {loose.length}
          </button>
          {front.map((f) => (
            <button key={f.id} type="button" className="b-chip" aria-pressed={f.id === folder?.id} data-on={f.id === folder?.id ? '' : undefined} onClick={() => into(f.id === folder?.id ? undefined : f.id)}>
              {f.name} {f.notes}
            </button>
          ))}
          {front.length < folders.length ? (
            <select className="b-chip" value="" aria-label="All your folders" onChange={(e) => into(e.target.value)}>
              <option value="">More</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          ) : null}
          <button type="button" className="b-chip" onClick={() => lay({ folder: 'new' })}>
            <Icon name="plus" size={13} weight={2.2} /> New folder
          </button>
          <span style={{ flex: 1 }} />
          {folder ? (
            <button type="button" className="b-link" onClick={() => lay({ folder: folder.id })}>
              Edit this folder
            </button>
          ) : null}
          <select className="b-chip" value={type ?? ''} aria-label="Which kind of notes to show" onChange={(e) => setType((e.target.value || null) as NoteType | null)}>
            <option value="">All kinds</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {NOTE_LABEL[t]}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="b-stack">
        {notes.map((n) => (
          <NoteCard key={n.id} note={n} inside={!!folder} />
        ))}
      </div>
      {notes.length ? null : (
        <Empty
          title={type ? `No ${NOTE_LABEL[type].toLowerCase()} notes${folder ? ` in ${folder.name}` : ''}` : folder ? `Nothing in ${folder.name} yet` : 'No notes yet'}
          act={
            <span className="b-line" style={{ justifyContent: 'center' }}>
              <Btn kind="main" icon="pen" onClick={() => lay({ note: folder ? { folder: folder.id } : {} })}>
                Write one
              </Btn>
              {folder && !type && all.length ? <Btn onClick={() => lay({ folder: folder.id })}>Choose from your notes</Btn> : null}
            </span>
          }
        >
          {folder ? null : 'Agents you connect can see your notes unless you hide them.'}
        </Empty>
      )}
    </>
  );
}
/** A note: click it to change it, its passage to go there, the eye to hide it. */
export function NoteCard({ note: n, inside, plain, children }: { note: Note; /** its folder is open around it, so it doesn't say which */ inside?: boolean; /** on a page of one kind, where it goes without saying */ plain?: boolean; /** what goes under it */ children?: ReactNode }) {
  const today = useToday();
  // in a folder a prayer says how it stands. On its own page that's under it, with the buttons
  const prayer = n.type !== 'prayer' || plain ? null : n.answered_on ? answeredLine(n.answered_on, today) : prayedLine(n.prayed, today);
  const folder = inside ? null : n.folder;
  const at = n.anchors[0];
  return (
    <article className="b-card b-notecard">
      <header className="b-line" style={{ gap: 8, minHeight: 32 }}>
        {at ? (
          <button type="button" className="b-link b-ref" onClick={() => openAt(at.start, at.end)}>
            {passageName(at.start, at.end)}
            {n.anchors.length > 1 ? ` +${n.anchors.length - 1}` : ''}
          </button>
        ) : null}
        <span className="b-note b-soft" style={{ flex: 1 }}>
          {plain ? '' : `${NOTE_LABEL[n.type]} · `}
          {ago(n.written_at ?? n.updated_at)}
        </span>
        <IconBtn icon={n.agent_visible ? 'eye' : 'eyeOff'} says={n.agent_visible ? 'Agents can see this. Hide it from them' : 'Hidden from agents. Show it to them'} role="switch" aria-checked={n.agent_visible} onClick={() => void desk.showNote(n.id, !n.agent_visible)} />
      </header>
      <button type="button" className="b-plain" onClick={() => lay({ note: { id: n.id } })}>
        {n.quote ? (
          <span className="b-clamp b-note b-soft" style={{ '--lines': 3, marginBottom: 6 } as CSSProperties}>
            <span className="b-hide">About: </span>“{n.quote.replace(/\n/g, ' ')}”
          </span>
        ) : null}
        {n.title ? <h3>{n.title}</h3> : null}
        <span className="b-clamp" style={{ '--lines': 5, whiteSpace: 'pre-line' } as CSSProperties}>
          {unmarked(n.body_md)}
        </span>
        {n.spoken && !n.body_md ? <SpokenMark note={n.id} /> : null}
      </button>
      {n.source.kind === 'agent' || !n.agent_visible || folder || prayer || (n.spoken && n.body_md) ? (
        <p className="b-line b-note b-soft" style={{ marginTop: 10 }}>
          {n.spoken && n.body_md ? <SpokenMark note={n.id} /> : null}
          <Made by={n.source} words="Saved by" />
          {folder ? (
            <span className="b-line" style={{ gap: 5 }}>
              <Icon name="folder" size={14} /> {folder.name}
            </span>
          ) : null}
          {prayer ? <span>{prayer}</span> : null}
          {n.agent_visible ? null : 'Hidden from agents'}
        </p>
      ) : null}
      {children}
    </article>
  );
}

function Research() {
  const { now: all, trouble } = useDesk(() => desk.reports(), [], ['research']);
  if (trouble) return <Trouble says={trouble} />;
  if (!all) return null;
  if (!all.length)
    return (
      <Empty title="Research from your agents">
        Ask about a passage and have the agent make a report of what it finds. Reports are saved here, beside the verses, with the agent’s name on them.
      </Empty>
    );
  return (
    <div className="b-stack">
      {all.map((r) => (
        <ReportCard key={r.id} report={r} />
      ))}
    </div>
  );
}
export function ReportCard({ report: r }: { report: SavedReport }) {
  const values = useMemo(() => booksIn(r.anchors).map((n) => (n ? 1 : 0)), [r]);
  return (
    <button type="button" className="b-card b-report" onClick={() => go({ room: 'report', id: r.id })}>
      <span style={{ display: 'flex', gap: 14 }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <h3>{r.title}</h3>
          <span className="b-ref b-soft">
            {r.anchors
              .slice(0, 3)
              .map((a) => passageName(a.start, a.end))
              .join(' · ')}
          </span>
        </span>
        {r.blocks ? <Fan values={values} width={76} says="" /> : null}
      </span>
      <span className="b-clamp" style={{ '--lines': 3, marginTop: 6 } as CSSProperties}>
        {r.summary ?? unmarked(r.body_md)}
      </span>
      <span className="b-line b-note b-soft" style={{ marginTop: 10 }}>
        <Made by={r.source} words="Saved by" />
        {ago(r.created_at)}
        {r.agent_visible ? null : (
          <>
            <Icon name="eyeOff" size={14} /> Hidden from agents
          </>
        )}
      </span>
    </button>
  );
}

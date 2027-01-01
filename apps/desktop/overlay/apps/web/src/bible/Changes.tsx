/** What agents changed in your study, with the way back, and what can still be brought back after it was deleted. */
import type { Deletable, EditOp } from '@bible-cli/api-schema';
import { since } from '@bible-cli/study/agentWords';
import { daysLeft, STANDS, whereOf, type EditPlace } from '@bible-cli/study/edits';
import { useState } from 'react';
import { Btn, Empty, Icon, type IconName, Sure, Trouble } from './art';
import { desk, says, useDesk, type Deleted } from './desk';
import { go, lay, openAt, tell } from './state';

const DID: Record<EditOp['do'], IconName> = { highlight: 'pen', mark: 'pen', name_color: 'pen', kind: 'pen', plan: 'plans', note: 'note', question: 'questions', folder: 'folder', delete: 'trash', restore: 'restore' };
const KIND: Record<Deletable, { name: string; icon: IconName }> = { note: { name: 'Note', icon: 'note' }, research: { name: 'Research', icon: 'original' }, question: { name: 'Question', icon: 'questions' }, plan: { name: 'Plan', icon: 'plans' } };

/** To what was changed. */
export function openPlace(to: EditPlace): void {
  if (to.to === 'verses') openAt(to.start, to.end);
  else if (to.to === 'note') lay({ note: { id: to.id } });
  else if (to.to === 'plan') go({ room: 'plans', id: to.id });
  else if (to.to === 'question') go({ room: 'questions', id: to.id });
  else if (to.to === 'folder') go({ room: 'journal', tab: 'notes', folder: to.id });
  else if (to.to === 'research') go({ room: 'report', id: to.id });
  else go({ room: 'journal', tab: to.to === 'deleted' ? 'deleted' : 'highlights' });
}
/** Takes one back, and says how that went. */
export const takeBack = (id: string): Promise<void> =>
  desk.undoChange(id).then(
    (did) => tell(did ? 'Undone' : STANDS),
    (e) => tell(says(e)),
  );

/** The last 30 days of them: every agent's, or one's. */
export function Changed({ only }: { only?: string }) {
  const { now: all, trouble } = useDesk(() => desk.changes(only), [only], ['edits']);
  const [more, setMore] = useState(false);
  if (!all?.length) return <Trouble says={trouble} />;
  return (
    <>
      <div className="b-section">
        <h2>{only ? 'What it changed' : 'What they changed'}</h2>
        <span className="b-soft b-note">You can undo any of these for 30 days</span>
      </div>
      <div className="b-rows">
        {all.slice(0, more ? undefined : 5).map((e) => (
          <div key={e.id} className="b-row" style={{ minHeight: 52, paddingBlock: 8 }}>
            <Icon name={DID[e.op.do] ?? 'pen'} size={18} />
            <button type="button" className="b-plain" style={{ flex: 1, minWidth: 0, textAlign: 'left' }} onClick={() => openPlace(whereOf(e.op))}>
              {e.title}
              <span className="b-note b-soft"> {[only || e.source.kind !== 'agent' ? null : e.source.display_name, since(e.created_at)].filter(Boolean).join(' · ')}</span>
            </button>
            {e.undone ? (
              <span className="b-note b-soft">Undone</span>
            ) : (
              <Btn small aria-label={`Undo: ${e.title}`} onClick={() => void takeBack(e.id)}>
                Undo
              </Btn>
            )}
          </div>
        ))}
        {all.length > 5 && !more ? (
          <button type="button" className="b-row" onClick={() => setMore(true)}>
            Show all {all.length}
          </button>
        ) : null}
      </div>
    </>
  );
}

const useDeleted = () => useDesk(() => desk.deleted(), [], ['notes', 'research', 'questions', 'plans', 'edits']);
/** The way to them, under a list they came from. Only when there's something there. */
export function DeletedLink() {
  const { now: all } = useDeleted();
  return all?.length ? (
    <p style={{ marginTop: 22, textAlign: 'center' }}>
      <button type="button" className="b-link" onClick={() => go({ room: 'journal', tab: 'deleted' })}>
        Recently Deleted
      </button>
    </p>
  ) : null;
}

export function RecentlyDeleted() {
  const { now: all, trouble, again } = useDeleted();
  const [losing, setLosing] = useState<Deleted[] | null>(null);
  const putBack = (d: Deleted) =>
    desk.putBack(d.kind, d.id).then(
      (did) => {
        if (did) tell(`${KIND[d.kind].name} put back`, d.kind === 'note' ? { room: 'journal', tab: 'notes' } : d.kind === 'research' ? { room: 'report', id: d.id } : { room: d.kind === 'plan' ? 'plans' : 'questions', id: d.id });
        again();
      },
      (e) => tell(says(e)),
    );
  if (!all) return <Trouble says={trouble} />;
  if (!all.length) return <Empty title="Nothing here">Notes, reports, questions and plans you delete stay here for 30 days, in case you want them back.</Empty>;
  return (
    <>
      <h1>Recently Deleted</h1>
      <p className="b-soft" style={{ margin: '8px 0 16px' }}>
        Everything here is erased 30 days after it was deleted. Until then you can put it back. Agents can’t read it.
      </p>
      <div className="b-rows">
        {all.map((d) => (
          <div key={`${d.kind}/${d.id}`} className="b-row">
            <Icon name={KIND[d.kind].icon} size={18} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3 className="b-clamp">{d.title}</h3>
              <p className="b-note b-soft">{[d.report ? 'Report' : KIND[d.kind].name, d.by ? `Deleted by ${d.by}` : null, daysLeft(d.left)].filter(Boolean).join(' · ')}</p>
            </div>
            <Btn small aria-label={`Put back ${d.title}`} onClick={() => void putBack(d)}>
              Put back
            </Btn>
            <Btn small aria-label={`Delete ${d.title} for good`} onClick={() => setLosing([d])}>
              Delete for good
            </Btn>
          </div>
        ))}
      </div>
      {all.length > 1 ? (
        <p style={{ marginTop: 18, textAlign: 'center' }}>
          <button type="button" className="b-link" onClick={() => setLosing(all)}>
            Delete all of it for good
          </button>
        </p>
      ) : null}
      {losing ? (
        <Sure title={losing.length === 1 ? 'Delete it for good?' : `Delete all ${losing.length} for good?`} yes="Delete for good" close={() => setLosing(null)} act={() => desk.deleteForGood(losing.map(({ kind, id }) => ({ kind, id })))}>
          {losing.length === 1 ? 'It’s' : 'They’re'} erased from all your devices. This can’t be undone.
        </Sure>
      ) : null}
    </>
  );
}

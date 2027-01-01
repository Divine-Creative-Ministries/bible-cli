/** Folders for your notes: making one, and what one is called and holds. */
import { folderCalled, folderName, folderWith, MAX_FOLDER_NAME, type Note } from '@bible-cli/api-schema';
import { passageName } from '@bible-cli/scripture/names';
import { noteName } from '@bible-cli/study/noteWords';
import { useEffect, useRef, useState } from 'react';
import { ago, Btn, Icon, IconBtn, Over, Sure, Trouble } from './art';
import { desk, says, useDesk, type FolderHere } from './desk';
import { go, lay } from './state';

/** By name. Null until they've been read. */
export const useFolders = (): FolderHere[] | null => useDesk(() => desk.folders(), [], ['notes']).now ?? null;

export function FolderOver({ id }: { id: string | undefined }) {
  const folders = useFolders();
  const folder = folderWith(folders ?? [], id);
  // deleted somewhere else while it's open
  const gone = !!folders && !!id && !folder;
  useEffect(() => void (gone && lay(null)), [gone]);
  if (!folders || gone) return null;
  return folder ? <Edit folder={folder} folders={folders} /> : <New folders={folders} />;
}

/** What it's called: not nothing, and not what another one is called. */
function useName(folders: readonly FolderHere[], was: string, but?: string) {
  const [name, setName] = useState(was);
  const taken = folderName(name) ? folderCalled(folders, name, but) : undefined;
  return { name, setName, problem: taken ? `You have one called ${taken.name}` : null, good: folderName(name) && !taken ? folderName(name) : null };
}
function NameField({ form, first, onEnter, onBlur }: { form: ReturnType<typeof useName>; first?: boolean; onEnter: () => void; onBlur?: () => void }) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <input
        className="b-field"
        {...(first ? { 'data-first': '' } : null)}
        value={form.name}
        maxLength={MAX_FOLDER_NAME}
        placeholder="Sermons, Prayers, Romans…"
        aria-label="Folder name"
        aria-invalid={!!form.problem}
        onChange={(e) => form.setName(e.target.value)}
        onBlur={onBlur}
        onKeyDown={(e) => e.key === 'Enter' && onEnter()}
      />
      <Trouble says={form.problem} />
    </div>
  );
}

function New({ folders }: { folders: readonly FolderHere[] }) {
  const form = useName(folders, '');
  const [trouble, setTrouble] = useState<string | null>(null);
  const making = useRef(false);
  const make = async () => {
    if (!form.good || making.current) return;
    making.current = true;
    try {
      go({ room: 'journal', tab: 'notes', folder: await desk.addFolder(form.good) });
    } catch (e) {
      making.current = false;
      setTrouble(says(e));
    }
  };
  return (
    <Over says="New folder" close={() => lay(null)} width={440}>
      <div className="b-folder">
        <div className="b-line">
          <h2 style={{ flex: 1 }}>New folder</h2>
          <IconBtn icon="close" says="Close" onClick={() => lay(null)} />
        </div>
        <div className="b-line" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
          <NameField form={form} first onEnter={() => void make()} />
          <Btn kind="main" style={{ minHeight: 40 }} disabled={!form.good} onClick={() => void make()}>
            Add folder
          </Btn>
        </div>
        <Trouble says={trouble} />
      </div>
    </Over>
  );
}

function Edit({ folder, folders }: { folder: FolderHere; folders: readonly FolderHere[] }) {
  const form = useName(folders, folder.name, folder.id);
  const [removing, setRemoving] = useState(false);
  // It's renamed as you leave the field or the page, so there's nothing to save, and it never has a name that's half typed.
  /** the name you started from. An agent can rename it while it's open, and only what you've typed goes over that */
  const was = useRef(folder.name);
  const rename = () => {
    if (!form.good || form.good === was.current) return;
    was.current = form.good;
    void desk.renameFolder(folder.id, form.good);
  };
  const { name: typed, setName } = form;
  useEffect(() => {
    if (folder.name !== was.current && typed === was.current) setName(folder.name);
    was.current = folder.name;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder.name]);
  const close = () => (rename(), lay(null));

  const { now: notes, trouble } = useDesk(() => desk.notes(), [], ['notes']);
  /** the ones in it first, as it was when this opened, so a note doesn't jump away as you check it */
  const order = useRef<Map<string, number> | null>(null);
  if (notes && !order.current) order.current = new Map([...notes.filter((n) => n.folder?.id === folder.id), ...notes.filter((n) => n.folder?.id !== folder.id)].map((n, i) => [n.id, i]));
  const at = (n: Note) => order.current?.get(n.id) ?? -1;
  const shown = [...(notes ?? [])].sort((a, b) => at(a) - at(b));
  const n = folder.notes;
  return (
    <Over says="Edit folder" close={close} width={560}>
      <div className="b-folder">
        <div className="b-line">
          <h2 style={{ flex: 1 }}>Edit folder</h2>
          <IconBtn icon="trash" says="Delete folder" onClick={() => setRemoving(true)} />
          <IconBtn icon="close" says="Close" onClick={close} />
        </div>
        <NameField form={form} onEnter={close} onBlur={rename} />
        <p className="b-note b-soft">Agents you connect see its name, unless every note in it is hidden.</p>
        <Trouble says={trouble} />
        {shown.length ? (
          <>
            <h3 className="b-soft" style={{ marginTop: 8 }}>
              {n ? (n === 1 ? '1 note in it' : `${n} notes in it`) : 'Choose the notes that go in it'}
            </h3>
            <div className="b-rows b-scroll b-folder-notes">
              {shown.map((x) => (
                <Line key={x.id} note={x} folder={folder.id} />
              ))}
            </div>
          </>
        ) : null}
      </div>
      {removing ? (
        <Sure
          title={`Delete “${folder.name}”?`}
          yes="Delete folder"
          close={() => setRemoving(false)}
          act={async () => {
            // what's typed in the field isn't its name any more
            was.current = form.good ?? was.current;
            await desk.deleteFolder(folder.id);
            go({ room: 'journal', tab: 'notes' });
          }}
        >
          {n ? `Only the folder goes. ${n === 1 ? 'The note in it stays' : `The ${n} notes in it stay`} in your journal.` : 'There are no notes in it.'}
        </Sure>
      ) : null}
    </Over>
  );
}

/** A note you can check, to put it in, or uncheck, to take it out. */
function Line({ note, folder }: { note: Note; folder: string }) {
  const on = note.folder?.id === folder;
  const anchor = note.anchors[0];
  return (
    <button type="button" role="checkbox" aria-checked={on} className="b-row" onClick={() => void desk.putInFolder(note.id, on ? null : folder)}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block' }}>{noteName(note) || 'A recording'}</span>
        <span className="b-note b-soft">{[anchor && passageName(anchor.start, anchor.end), ago(note.written_at ?? note.updated_at), note.folder && !on ? `in ${note.folder.name}` : null].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="b-check" data-on={on ? '' : undefined}>
        {on ? <Icon name="check" size={14} weight={2.8} /> : null}
      </span>
    </button>
  );
}

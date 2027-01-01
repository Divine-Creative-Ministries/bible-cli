/**
 * Where a note is written, with its headings, bold and lists showing instead of
 * the marks for them. The note itself is Markdown, the same as on the phone.
 */
import { noteDoc, noteMarkdown, type Node as Page } from '@bible-cli/study/noteDoc';
import { saysTheSame } from '@bible-cli/study/noteWords';
import { type Node as PageNode, type Schema, Slice } from '@tiptap/pm/model';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Icon, keys, type IconName } from './art';

const KIT = [StarterKit.configure({ blockquote: false, code: false, codeBlock: false, horizontalRule: false, link: false, underline: false, trailingNode: false })];
/** Everything in it can be shown here without losing a word. */
export const canShow = (md: string): boolean => saysTheSame(md, noteMarkdown(noteDoc(md)));

/** Lines copied from somewhere, with marks in them, come in laid out. */
function pasted(text: string, schema: Schema): Slice {
  const { content } = schema.nodeFromJSON(noteDoc(text));
  // words at either end run on into what's there
  const runs = (n: PageNode | null) => (n?.type.name === 'paragraph' ? 1 : 0);
  return new Slice(content, runs(content.firstChild), runs(content.lastChild));
}
/** The editor takes nothing for "do what you'd have done", which its types don't know. */
const AS_IT_IS = null as unknown as Slice;

interface Writing {
  value: string;
  onChange: (md: string) => void;
  placeholder: string;
  says: string;
}

export function RichNote({ value, onChange, placeholder, says }: Writing) {
  // one that can't be shown without losing words stays as the characters it's written with
  const [rich] = useState(() => canShow(value));
  return rich ? (
    <Rich value={value} onChange={onChange} placeholder={placeholder} says={says} />
  ) : (
    <textarea className="b-bare" data-first="" value={value} placeholder={placeholder} aria-label={says} rows={12} onChange={(e) => onChange(e.target.value)} />
  );
}

function Rich({ value, onChange, placeholder, says }: Writing) {
  /** the note as it was last heard of, from here or from outside. It's only ever changed by writing in it */
  const at = useRef(value);
  const changed = useRef(onChange);
  changed.current = onChange;
  const editor = useEditor({
    extensions: KIT,
    content: noteDoc(value),
    autofocus: 'start',
    editorProps: {
      // the last of these keeps ⌘B for bold: the window has one of its own, for the side of it
      attributes: { class: 'b-prose b-rich', role: 'textbox', 'aria-multiline': 'true', 'aria-label': says, 'data-first': '', spellcheck: 'true', 'data-keybinding-capture': '' },
      // with ⌘ or Ctrl, Return saves
      handleKeyDown: (_, e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey),
      clipboardTextParser: (text, _, plain, view) => (plain || !text.includes('\n') ? AS_IT_IS : pasted(text, view.state.schema)),
    },
    onUpdate: ({ editor: e }) => {
      at.current = noteMarkdown(e.getJSON() as Page);
      changed.current(at.current);
    },
  });
  useEffect(() => {
    if (value === at.current) return;
    at.current = value;
    editor.commands.setContent(noteDoc(value), { emitUpdate: false });
  }, [value, editor]);
  const empty = useEditorState({ editor, selector: ({ editor: e }) => e.isEmpty });
  return (
    <>
      <Format editor={editor} />
      <div className="b-richbox">
        {empty ? (
          <span className="b-soft" aria-hidden="true">
            {placeholder}
          </span>
        ) : null}
        <EditorContent editor={editor} />
      </div>
    </>
  );
}

function Format({ editor }: { editor: Editor }) {
  const now = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      level: e.isActive('heading') ? (e.getAttributes('heading').level as number) : 0,
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      strike: e.isActive('strike'),
      bullets: e.isActive('bulletList'),
      numbers: e.isActive('orderedList'),
    }),
  });
  const on = () => editor.chain().focus();
  const button = (label: string, key: string, active: boolean | null, act: () => void, face: IconName | ReactNode) => (
    <button key={label} type="button" className="b-fmt" aria-label={label} title={key ? `${label} ${keys(key)}` : label} aria-pressed={active ?? undefined} data-on={active ? '' : undefined} onMouseDown={(e) => e.preventDefault()} onClick={act}>
      {typeof face === 'string' ? <Icon name={face as IconName} size={18} /> : face}
    </button>
  );
  return (
    <div className="b-line b-format" role="toolbar" aria-label="How it’s laid out">
      {/* a heading, then a smaller one, then none */}
      {button(now.level === 2 ? 'Heading. Again for a smaller one' : 'Heading', '', now.level > 0, () => (now.level && now.level !== 2 ? on().setParagraph().run() : on().setHeading({ level: now.level ? 3 : 2 }).run()), <b style={{ fontFamily: 'var(--b-head)' }}>H</b>)}
      {button('Bold', 'B', now.bold, () => on().toggleBold().run(), <b>B</b>)}
      {button('Italic', 'I', now.italic, () => on().toggleItalic().run(), <i style={{ fontFamily: 'var(--b-serif)' }}>I</i>)}
      {button('Bullets', '', now.bullets, () => on().toggleBulletList().run(), 'list')}
      {button('Numbered list', '', now.numbers, () => on().toggleOrderedList().run(), 'numbers')}
      {now.bullets || now.numbers ? button('Move in', '', null, () => on().sinkListItem('listItem').run(), 'indent') : null}
      {now.bullets || now.numbers ? button('Move out', '', null, () => on().liftListItem('listItem').run(), 'outdent') : null}
      {button('Cross out', '', now.strike, () => on().toggleStrike().run(), <s>S</s>)}
    </div>
  );
}

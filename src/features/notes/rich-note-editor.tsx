import { Fragment, Slice } from '@tiptap/pm/model';
import { Node, EditorContent, useEditor, useEditorState } from '@tiptap/react';
import type { Editor } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { DocumentNode } from '../../db/models';
import { Button } from '../../shared/ui/controls';
import { Dialog } from '../../shared/ui/dialog';
import { Skeleton } from '../../shared/ui/surfaces';
import {
  normalizeDocument,
  sourceHref,
  paragraphsFromText,
  plainTextOf,
} from './note-document';
import styles from './notes.module.css';

const PdfSource = Node.create({
  name: 'pdfSource',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({
    label: { default: '' },
    itemId: { default: null },
    page: { default: 1 },
    highlightId: { default: null },
  }),
  renderHTML({ node }) {
    const href = sourceHref(node.attrs);
    return href
      ? [
          'a',
          {
            href,
            contenteditable: 'false',
            'data-pdf-source': 'true',
            tabindex: '0',
          },
          String(node.attrs.label),
        ]
      : ['span', { contenteditable: 'false' }, String(node.attrs.label)];
  },
  renderText: ({ node }) => String(node.attrs.label),
});

const extensions = [
  PdfSource,
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    blockquote: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    link: false,
    strike: false,
    underline: false,
    trailingNode: false,
  }),
];

const blocks = [
  { id: 'paragraph', label: 'Text', symbol: '¶' },
  { id: 'heading1', label: 'Heading 1', symbol: 'H1' },
  { id: 'heading2', label: 'Heading 2', symbol: 'H2' },
  { id: 'heading3', label: 'Heading 3', symbol: 'H3' },
  { id: 'bulletList', label: 'Bullet list', symbol: '•' },
  { id: 'orderedList', label: 'Numbered list', symbol: '1.' },
] as const;

type BlockId = (typeof blocks)[number]['id'];

function runBlock(editor: Editor, id: BlockId) {
  const chain = editor.chain().focus();
  if (id === 'paragraph') return chain.setParagraph().run();
  if (id === 'bulletList') return chain.toggleBulletList().run();
  if (id === 'orderedList') return chain.toggleOrderedList().run();
  const level = { heading1: 1, heading2: 2, heading3: 3 }[id] as 1 | 2 | 3;
  return chain.setHeading({ level }).run();
}

function moveFocus(
  event: KeyboardEvent<HTMLElement>,
  selector: string,
  horizontal = false,
) {
  const keys = horizontal
    ? ['ArrowLeft', 'ArrowRight']
    : ['ArrowUp', 'ArrowDown'];
  if (!keys.includes(event.key) && event.key !== 'Home' && event.key !== 'End')
    return;
  const options = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(selector),
  );
  if (!options.length) return;
  const current = options.indexOf(document.activeElement as HTMLButtonElement);
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? options.length - 1
        : (current + (event.key === keys[0] ? -1 : 1) + options.length) %
          options.length;
  event.preventDefault();
  options[next].focus();
}

function Toolbar({
  editor,
  openBlocks,
}: {
  editor: Editor;
  openBlocks: () => void;
}) {
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      bulletList: current.isActive('bulletList'),
      orderedList: current.isActive('orderedList'),
      undo: current.can().undo(),
      redo: current.can().redo(),
    }),
  });
  const [focused, setFocused] = useState('Bold');
  const buttons = [
    {
      label: 'Bold',
      symbol: 'Bold',
      pressed: active.bold,
      shortcut: 'Control+B Meta+B',
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      label: 'Italic',
      symbol: 'Italic',
      pressed: active.italic,
      shortcut: 'Control+I Meta+I',
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      label: 'Bullet list',
      symbol: 'Bullet list',
      pressed: active.bulletList,
      run: () => runBlock(editor, 'bulletList'),
    },
    {
      label: 'Numbered list',
      symbol: 'Numbered list',
      pressed: active.orderedList,
      run: () => runBlock(editor, 'orderedList'),
    },
    {
      label: 'Undo',
      symbol: 'Undo',
      disabled: !active.undo,
      run: () => editor.chain().focus().undo().run(),
    },
    {
      label: 'Redo',
      symbol: 'Redo',
      disabled: !active.redo,
      run: () => editor.chain().focus().redo().run(),
    },
    { label: 'Insert block', symbol: 'Insert block', run: openBlocks },
  ];
  const tabStop =
    buttons.find((button) => button.label === focused && !button.disabled)
      ?.label ?? 'Bold';

  return (
    <div
      className={styles.toolbar}
      role="toolbar"
      aria-label="Note formatting"
      onKeyDown={(event) => moveFocus(event, 'button:not(:disabled)', true)}
    >
      {buttons.map(({ label, symbol, pressed, disabled, shortcut, run }) => (
        <Button
          key={label}
          variant="quiet"
          aria-label={label}
          aria-pressed={pressed}
          aria-keyshortcuts={shortcut}
          aria-haspopup={label === 'Insert block' ? 'dialog' : undefined}
          title={label}
          disabled={disabled}
          tabIndex={label === tabStop ? 0 : -1}
          onFocus={() => setFocused(label)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={run}
        >
          {symbol}
        </Button>
      ))}
    </div>
  );
}

export function RichNoteEditor({
  body,
  onChange,
}: {
  body: DocumentNode;
  onChange: (body: DocumentNode) => void;
}) {
  const [insertOpen, setInsertOpen] = useState(false);
  const firstBlock = useRef<HTMLButtonElement>(null);
  const editor = useEditor({
    extensions,
    content: body,
    immediatelyRender: false,
    injectCSS: false,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-label': 'Note body',
        'aria-multiline': 'true',
      },
      handleKeyDown: (view, event) => {
        const { empty, $from } = view.state.selection;
        if (
          event.key !== '/' ||
          event.isComposing ||
          !empty ||
          $from.parentOffset !== 0
        )
          return false;
        event.preventDefault();
        setInsertOpen(true);
        return true;
      },
      handleDOMEvents: {
        paste: (view, event) => {
          event.preventDefault();
          const plain = event.clipboardData?.getData('text/plain');
          if (!plain) return true;
          const nodes = paragraphsFromText(plain).map((node) =>
            view.state.schema.nodeFromJSON(node),
          );
          view.dispatch(
            view.state.tr
              .replaceSelection(new Slice(Fragment.fromArray(nodes), 1, 1))
              .scrollIntoView(),
          );
          return true;
        },
        drop: (_view, event) => {
          event.preventDefault();
          return true;
        },
      },
    },
    onUpdate: ({ editor: current }) =>
      onChange(normalizeDocument(current.getJSON())),
  });

  useEffect(() => {
    if (
      editor &&
      JSON.stringify(normalizeDocument(editor.getJSON())) !==
        JSON.stringify(normalizeDocument(body))
    ) {
      editor.commands.setContent(body, { emitUpdate: false });
    }
  }, [body, editor]);

  if (!editor) return <Skeleton label="Opening note editor" />;

  const plain = plainTextOf(body);
  const words = plain.trim() ? plain.trim().split(/\s+/).length : 0;
  return (
    <>
      <Toolbar editor={editor} openBlocks={() => setInsertOpen(true)} />
      <div
        className={styles.body}
        data-empty={!plain ? 'true' : undefined}
        onKeyDownCapture={(event) => {
          const target = event.target;
          if (
            event.key !== 'Enter' ||
            !(target instanceof HTMLAnchorElement) ||
            target.dataset.pdfSource !== 'true'
          )
            return;
          // ProseMirror handles Enter as an editing command inside its root.
          event.preventDefault();
          event.stopPropagation();
          target.click();
        }}
      >
        <EditorContent editor={editor} />
      </div>
      <p className={styles.wordCount}>
        {words} {words === 1 ? 'word' : 'words'} ·{' '}
        {words ? 'About ' + Math.ceil(words / 200) + ' min read' : '0 min read'}
      </p>
      <Dialog
        open={insertOpen}
        title="Insert a block"
        initialFocus={firstBlock}
        onClose={() => setInsertOpen(false)}
      >
        <ul
          className={styles.blockList}
          onKeyDown={(event) => moveFocus(event, 'button')}
        >
          {blocks.map(({ id, label, symbol }, index) => (
            <li key={id}>
              <Button
                ref={index === 0 ? firstBlock : undefined}
                variant="quiet"
                onClick={() => {
                  setInsertOpen(false);
                  requestAnimationFrame(() => runBlock(editor, id));
                }}
              >
                <span className={styles.blockSymbol} aria-hidden="true">
                  {symbol}
                </span>
                {label}
              </Button>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}

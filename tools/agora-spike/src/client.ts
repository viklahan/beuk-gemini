// Agora spike client — THROWAWAY. One shared socket, two documents (ch1 in an editor, ch2 headless) multiplexed over it.
import { Editor } from '@tiptap/core';
import { StarterKit } from '@tiptap/starter-kit';
import { Collaboration } from '@tiptap/extension-collaboration';
import { CollaborationCaret } from '@tiptap/extension-collaboration-caret';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import * as Y from 'yjs';
import { holdPositionMigrations, wrapUndoInTransaction, migrationMaps } from './positionMigrations';
import { CaretKeeper, keeperStats } from './caretKeeper';
import { ySyncPluginKey, relativePositionToAbsolutePosition } from '@tiptap/y-tiptap';

const q = new URLSearchParams(location.search);
const user = q.get('user') || 'anon';
const color = q.get('color') || '#19E3E3';
const hold = q.get('hold') === '1';
const keep = q.get('keep') === '1';
const events: string[] = [];
const ev = (s: string) => events.push(`${Math.round(performance.now())} ${s}`);

const socket = new HocuspocusProviderWebsocket({ url: `ws://${location.host}/agora` });

function open(name: string) {
  const doc = new Y.Doc();
  const p = new HocuspocusProvider({
    websocketProvider: socket,
    name,
    document: doc,
    token: 'cookie', // the real credential is the HttpOnly cookie on the upgrade; Hocuspocus needs a non-empty token to run onAuthenticate
    onAuthenticationFailed: ({ reason }) => ev(`authfail ${name} ${reason}`),
    onAuthenticated: () => ev(`auth ${name}`),
    onSynced: () => ev(`synced ${name}`),
  });
  if (!p.isAttached) p.attach();
  return { doc, p };
}

const ch1 = open('book1/ch1');
const ch2 = open('book1/ch2');
let editor: Editor | null = null;

// Beuk's shape: a chapter's body is a Y.XmlFragment inside its section's Y.Map
function sectionFragment(doc: Y.Doc): Y.XmlFragment {
  const secs = doc.getMap<Y.Map<unknown>>('secs');
  let s = secs.get('s1');
  if (!(s instanceof Y.Map)) {
    doc.transact(() => {
      s = new Y.Map();
      s.set('body', new Y.XmlFragment());
      secs.set('s1', s);
    });
    ev('created s1');
  }
  return (s as Y.Map<unknown>).get('body') as Y.XmlFragment;
}

function mount() {
  const fragment = sectionFragment(ch1.doc);
  const held = hold ? holdPositionMigrations(fragment) : null;
  editor = new Editor({
    element: document.getElementById('ed')!,
    extensions: [
      StarterKit.configure({ undoRedo: false }),
      Collaboration.configure({ fragment }),
      CollaborationCaret.configure({ provider: ch1.p, user: { name: user, color } }),
      ...(keep ? [CaretKeeper.configure({ fragment })] : []),
    ],
  });
  if (held) wrapUndoInTransaction(editor, held);
  ev('mounted');
}
ch1.p.on('synced', () => { if (!editor) mount(); });

(window as any).spike = {
  user,
  events,
  ready: () => !!editor,
  ed: () => editor,
  text: () => editor?.getText() ?? null,
  fragText: () => { const s = ch1.doc.getMap('secs').get('s1'); return s instanceof Y.Map ? String(s.get('body')) : null; },
  ch2Text: () => ch2.doc.getText('t').toString(),
  ch2Write: (s: string) => ch2.doc.getText('t').insert(ch2.doc.getText('t').length, s),
  undo: () => editor?.commands.undo(),
  offline: () => socket.disconnect(),
  online: () => socket.connect(),
  unsynced: () => ch1.p.unsyncedChanges,
  status: () => socket.status,
  awareness: () => [...(ch1.p.awareness?.getStates().values() ?? [])].map((s: any) => s.user?.name).filter(Boolean),
  caretLabels: () => [...document.querySelectorAll('.collaboration-carets__label')].map((e) => e.textContent),
  migrationRecords: () => migrationMaps(ch1.doc).reduce((n, m) => n + m.size, 0),
  docBytes: () => Y.encodeStateAsUpdate(ch1.doc).byteLength,
  focusEnd: () => editor?.commands.focus('end'),
  focusStart: () => editor?.commands.focus('start'),
  setCaret: (pos: number) => editor?.commands.setTextSelection(pos),
  bold: () => editor?.chain().focus().toggleBold().run(),
  splitBlock: () => editor?.chain().focus().splitBlock().run(),
  keeper: () => keeperStats,
  // where ANOTHER writer's caret shows on MY screen: their awareness position resolved in my document
  remoteCaret: (name: string) => {
    if (!editor) return null;
    const st = [...(ch1.p.awareness?.getStates().values() ?? [])].find((x: any) => x.user?.name === name) as any;
    if (!st?.cursor?.head) return null;
    const binding = (ySyncPluginKey.getState(editor.state) as any).binding;
    const abs = relativePositionToAbsolutePosition(ch1.doc, binding.type, Y.createRelativePositionFromJSON(st.cursor.head), binding.mapping);
    if (abs === null) return null;
    const d = editor.state.doc;
    return d.textBetween(Math.max(0, abs - 10), abs, '⏎') + '|' + d.textBetween(abs, Math.min(d.content.size, abs + 8), '⏎');
  },
  heading: () => editor?.chain().focus().toggleHeading({ level: 2 }).run(),
};

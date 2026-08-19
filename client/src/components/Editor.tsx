import { useEffect } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import type * as Y from 'yjs'
import type { WebsocketProvider } from 'y-websocket'
import { Toolbar } from './Toolbar'
import type { LocalUser } from '../lib/user'

interface Props {
  ydoc: Y.Doc
  provider: WebsocketProvider
  user: LocalUser
}

/** Y.Doc key holding the document body. The title lives alongside it under 'title'. */
export const CONTENT_FIELD = 'content'

export function Editor({ ydoc, provider, user }: Props) {
  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          // Collaboration ships its own Yjs-aware undo stack. Leaving StarterKit's
          // enabled would let a user undo *other people's* edits.
          undoRedo: false,
          link: {
            openOnClick: false,
            autolink: true,
            // Anyone with the link can edit, so treat pasted URLs as untrusted.
            protocols: ['http', 'https'],
            HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
          },
        }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Placeholder.configure({ placeholder: 'Start writing…' }),
        Collaboration.configure({ document: ydoc, field: CONTENT_FIELD }),
        CollaborationCaret.configure({
          provider,
          // This extension owns the `user` awareness field and overwrites it
          // wholesale, so `id` must be carried here too or the presence list
          // loses it the moment the editor mounts.
          user: { id: user.id, name: user.name, color: user.color },
        }),
      ],
      editorProps: {
        attributes: {
          class:
            'prose prose-slate max-w-none focus:outline-none prose-headings:font-semibold ' +
            'prose-pre:bg-slate-900 prose-pre:text-slate-100 prose-a:text-blue-600',
        },
      },
    },
    // Rebuild only if the document actually changes. Note there is deliberately no
    // `content:` option — the initial content comes from Yjs, and passing one here
    // would re-insert it into the shared doc on every client that joins.
    [ydoc, provider],
  )

  // Keep the caret label current if the user renames themselves; the extension
  // captured `user` at configure() time and will not pick the change up on its own.
  useEffect(() => {
    editor?.commands.updateUser({ id: user.id, name: user.name, color: user.color })
  }, [editor, user.id, user.name, user.color])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        {editor && <Toolbar editor={editor} />}
      </div>

      <div className="flex-1 overflow-y-auto bg-slate-100 px-4 py-8">
        <div className="mx-auto min-h-full w-full max-w-3xl rounded-xl bg-white px-10 py-12 shadow-sm ring-1 ring-slate-200">
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  )
}

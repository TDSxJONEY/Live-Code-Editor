import { useEffect, useRef, useState } from 'react'
import type * as Y from 'yjs'
import { applyTextDiff } from '../lib/ytext'

interface Props {
  ytext: Y.Text
  /** Title from the server, used only until the CRDT has synced. */
  fallback: string
  onTitleChange?: (title: string) => void
}

/**
 * The title is a Y.Text in the same document as the body, so it syncs over the
 * same connection and needs no extra plumbing. A plain <input> is bound to it in
 * both directions.
 */
export function TitleInput({ ytext, fallback, onTitleChange }: Props) {
  const [value, setValue] = useState(() => ytext.toString())
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const sync = () => {
      const next = ytext.toString()
      const input = ref.current

      setValue(next)
      onTitleChange?.(next)

      // A remote insert before our caret would otherwise jump the caret to the end
      // of the field, because React resets selection when it rewrites `value`.
      if (input && document.activeElement === input && input.value !== next) {
        const caret = input.selectionStart ?? next.length
        const delta = next.length - input.value.length
        const at = Math.max(0, Math.min(next.length, caret + (caret > 0 ? delta : 0)))
        requestAnimationFrame(() => input.setSelectionRange(at, at))
      }
    }

    ytext.observe(sync)
    sync()
    return () => ytext.unobserve(sync)
  }, [ytext, onTitleChange])

  return (
    <input
      ref={ref}
      value={value}
      onChange={(e) => {
        const next = e.target.value.slice(0, 300)
        setValue(next)
        applyTextDiff(ytext, next)
      }}
      placeholder={fallback}
      aria-label="Document title"
      className="w-full min-w-0 truncate rounded-md border border-transparent bg-transparent px-2
        py-1 text-sm font-medium text-slate-800 outline-none transition
        hover:border-slate-200 focus:border-blue-500 focus:bg-white
        focus:ring-2 focus:ring-blue-500/20"
    />
  )
}

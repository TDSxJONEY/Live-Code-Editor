import { useEffect, useRef, useState } from 'react'
import { Check, Copy, X } from 'lucide-react'

interface Props {
  url: string
  onClose: () => void
}

export function ShareModal({ url, onClose }: Props) {
  const [copied, setCopied] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.select()
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // Clipboard API needs a secure context; selecting the text lets the user
      // copy manually rather than leaving them with a button that did nothing.
      inputRef.current?.select()
      return
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 id="share-title" className="text-base font-semibold text-slate-900">
              Share document
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Anyone with this link can view and edit.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-m-1 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="mt-5 flex gap-2">
          <input
            ref={inputRef}
            readOnly
            value={url}
            aria-label="Document link"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2
              font-mono text-xs text-slate-700 outline-none focus:border-blue-500"
          />
          <button
            type="button"
            onClick={copy}
            className="flex flex-none items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2
              text-sm font-medium text-white transition hover:bg-blue-700"
          >
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
      </div>
    </div>
  )
}

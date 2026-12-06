import type { NoteType } from '@kioku/core'
import { createNote, deleteNote, getNote, listDecks, updateNote } from '@kioku/data'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { ctx, useLiveData } from '../../data/app-data'
import { messageOf } from '../../data/messages'
import { t } from '../../strings/pt-BR'
import { Button } from '../../ui/button'
import { ConfirmDialog } from '../../ui/dialog'
import { useToast } from '../../ui/toast'
import { CardPreview, cardCount } from './card-preview'
import { applyFormat, type Format, FormatToolbar } from './format-toolbar'
import { getLastDeckId, setLastDeckId } from './last-deck'

type Field = 'front' | 'back'

const fieldClass =
  'min-h-28 w-full rounded-control border border-line bg-surface p-3 font-content text-base text-ink focus-visible:outline-2 focus-visible:outline-focus'
const selectClass =
  'min-h-11 rounded-control border border-line bg-surface px-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-focus'

export function NoteEditor({
  noteId,
  deckId: initialDeckId,
  backToSearch = false,
}: {
  noteId?: string
  deckId?: string
  /** Aberta pela busca: salvar ou apagar volta à busca, com os filtros como estavam. */
  backToSearch?: boolean
}) {
  const navigate = useNavigate()
  const router = useRouter()
  const toast = useToast()
  const decks = useLiveData(listDecks)
  const [type, setType] = useState<NoteType>('basico')
  const [deckId, setDeckId] = useState<string | undefined>(initialDeckId ?? getLastDeckId())
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const [tags, setTags] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [tab, setTab] = useState<'write' | 'preview'>('write')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [loaded, setLoaded] = useState(noteId === undefined)
  const [missing, setMissing] = useState(false)
  const frontRef = useRef<HTMLTextAreaElement>(null)
  const backRef = useRef<HTMLTextAreaElement>(null)
  const activeField = useRef<Field>('front')
  const ids = { type: useId(), deck: useId(), front: useId(), back: useId(), tags: useId() }

  useEffect(() => {
    if (noteId === undefined) return
    let cancelled = false
    void getNote(ctx, noteId).then((n) => {
      if (cancelled) return
      if (!n) {
        setMissing(true)
        return
      }
      setType(n.type)
      setDeckId(n.deckId)
      setFront(n.front)
      setBack(n.back)
      setTags(n.tags.join(' '))
      setLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [noteId])

  // Baralho padrão: ?deck, depois o último usado, depois o primeiro que existir.
  useEffect(() => {
    if (!decks || decks.length === 0) return
    if (deckId === undefined || !decks.some((d) => d.id === deckId)) {
      setDeckId(decks[0]?.id)
    }
  }, [decks, deckId])

  const isCloze = type === 'lacuna'
  const frontLabel = isCloze ? t.editor.text : t.editor.front
  const backLabel = isCloze ? t.editor.extra : t.editor.back
  const count = cardCount(type, front)

  async function save() {
    if (!deckId) return
    const input = { deckId, type, front, back, tags: tags.split(/\s+/).filter(Boolean) }
    try {
      if (noteId) {
        await updateNote(ctx, noteId, input)
        setLastDeckId(deckId)
        if (backToSearch) router.history.back()
        else await navigate({ to: '/baralhos/$deckId', params: { deckId } })
      } else {
        await createNote(ctx, input)
        setLastDeckId(deckId)
        setError(undefined)
        setFront('')
        setBack('')
        setTags('')
        toast(`${t.editor.saved} · ${t.editor.generates(count)}`)
        frontRef.current?.focus()
      }
    } catch (e) {
      // nunca limpa o formulário ao falhar
      setError(messageOf(e))
    }
  }

  function format(f: Format) {
    const field = activeField.current
    const el = (field === 'back' ? backRef : frontRef).current
    if (!el) return
    const value = field === 'back' ? back : front
    const r = applyFormat(value, el.selectionStart, el.selectionEnd, f, front)
    if (field === 'back') setBack(r.value)
    else setFront(r.value)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(r.start, r.end)
    })
  }

  function onKeyDown(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      void save()
    }
  }

  const title = noteId ? t.editor.titleEdit : t.editor.titleNew

  if (missing) {
    return (
      <div className="mx-auto max-w-2xl p-4">
        <h1 className="font-content text-2xl font-semibold">{title}</h1>
        <p className="mt-3">{t.editor.notFound}</p>
        <Link to="/baralhos" className="underline">
          {t.nav.decks}
        </Link>
      </div>
    )
  }

  if (decks && decks.length === 0) {
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-3 p-4">
        <h1 className="font-content text-2xl font-semibold">{title}</h1>
        <p>{t.editor.noDecks}</p>
        <Link to="/baralhos" className="font-medium text-accent underline">
          {t.decks.create}
        </Link>
      </div>
    )
  }

  const writePane = (
    <div className={`flex flex-col gap-4 ${tab === 'write' ? '' : 'hidden md:flex'}`}>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.type} className="text-sm text-ink-muted">
            {t.editor.type}
          </label>
          <select
            id={ids.type}
            className={selectClass}
            value={type}
            onChange={(e) => setType(e.target.value as NoteType)}
          >
            {(['basico', 'ida_e_volta', 'lacuna'] as const).map((k) => (
              <option key={k} value={k}>
                {t.editor.types[k]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.deck} className="text-sm text-ink-muted">
            {t.editor.deck}
          </label>
          <select
            id={ids.deck}
            className={selectClass}
            value={deckId ?? ''}
            onChange={(e) => setDeckId(e.target.value)}
          >
            {(decks ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <FormatToolbar onFormat={format} withCloze={isCloze} />

      <div className="flex flex-col gap-1">
        <label htmlFor={ids.front} className="text-sm text-ink-muted">
          {frontLabel}
        </label>
        <textarea
          id={ids.front}
          ref={frontRef}
          className={fieldClass}
          value={front}
          onChange={(e) => setFront(e.target.value)}
          onFocus={() => {
            activeField.current = 'front'
          }}
          onKeyDown={onKeyDown}
          // biome-ignore lint/a11y/noAutofocus: o editor existe para digitar
          autoFocus
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.back} className="text-sm text-ink-muted">
          {backLabel}
        </label>
        <textarea
          id={ids.back}
          ref={backRef}
          className={fieldClass}
          value={back}
          onChange={(e) => setBack(e.target.value)}
          onFocus={() => {
            activeField.current = 'back'
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.tags} className="text-sm text-ink-muted">
          {t.editor.tags}
        </label>
        <input
          id={ids.tags}
          className={selectClass}
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
    </div>
  )

  function goBack() {
    if (backToSearch) router.history.back()
    else if (deckId) void navigate({ to: '/baralhos/$deckId', params: { deckId } })
    else void navigate({ to: '/baralhos' })
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-content text-2xl font-semibold">{title}</h1>
        {noteId ? (
          <Button variant="secondary" onClick={goBack}>
            {t.editor.backNav}
          </Button>
        ) : null}
      </div>

      <div role="tablist" className="flex gap-2 md:hidden">
        {(['write', 'preview'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`min-h-11 flex-1 rounded-control border border-line px-3 ${tab === k ? 'bg-accent text-accent-ink' : 'bg-surface-raised text-ink'}`}
          >
            {k === 'write' ? t.editor.write : t.editor.preview}
          </button>
        ))}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {loaded ? writePane : <p className="text-ink-muted">{t.common.loading}</p>}
        <div className={`flex flex-col gap-3 ${tab === 'preview' ? '' : 'hidden md:flex'}`}>
          <p className="text-sm text-ink-muted">{t.editor.generates(count)}</p>
          <CardPreview type={type} front={front} back={back} />
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={() => void save()} disabled={!deckId}>
          {t.editor.save}
        </Button>
        {noteId ? (
          <Button variant="danger" onClick={() => setConfirmDelete(true)}>
            {t.editor.delete}
          </Button>
        ) : null}
      </div>

      {noteId ? (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title={t.editor.deleteTitle}
          description={t.editor.deleteBody}
          confirmLabel={t.editor.confirmDelete}
          onConfirm={() => {
            void deleteNote(ctx, noteId).then(() =>
              backToSearch
                ? router.history.back()
                : deckId
                  ? navigate({ to: '/baralhos/$deckId', params: { deckId } })
                  : navigate({ to: '/baralhos' }),
            )
          }}
        />
      ) : null}
    </div>
  )
}

import {
  filterSearchEntries,
  listSearchEntries,
  listSearchTags,
  type SearchStatus,
} from '@kioku/data'
import { Link } from '@tanstack/react-router'
import { useMemo } from 'react'
import { useLiveData } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { TextField } from '../../ui/text-field'

const STATUSES: SearchStatus[] = ['due', 'new', 'learning', 'learned', 'leech']

const selectClass =
  'min-h-11 rounded-control border border-line bg-surface px-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-focus'

function Select({
  label,
  value,
  onChange,
  allLabel,
  options,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  allLabel: string
  options: { value: string; label: string }[]
}) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-ink-muted">
      {label}
      <select className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export const SEARCH_LIMIT = 100

export interface SearchParams {
  q?: string
  deck?: string
  tag?: string
  estado?: SearchStatus
}

export function SearchPage({
  params,
  onChange,
}: {
  params: SearchParams
  onChange: (next: SearchParams) => void
}) {
  const entries = useLiveData(listSearchEntries)
  const query = params.q ?? ''
  const deckId = params.deck ?? ''
  const tag = params.tag ?? ''
  const status = params.estado ?? ''
  // Filtro vazio some da URL; ids que não existem mais deixam de filtrar sem aviso.
  const set = (patch: Partial<Record<keyof SearchParams, string>>) => {
    const next = { ...params, ...patch } as Record<string, string | undefined>
    for (const k of Object.keys(next)) if (!next[k]) delete next[k]
    onChange(next as SearchParams)
  }

  const decks = useMemo(() => {
    const m = new Map<string, string>()
    for (const e of entries ?? []) m.set(e.deckId, e.deckName)
    return [...m].map(([value, label]) => ({ value, label }))
  }, [entries])
  const tags = useMemo(() => listSearchTags(entries ?? []), [entries])
  const hits = useMemo(
    () =>
      filterSearchEntries(entries ?? [], {
        query,
        ...(deckId ? { deckId } : {}),
        ...(tag ? { tag } : {}),
        ...(status ? { status: status as SearchStatus } : {}),
      }),
    [entries, query, deckId, tag, status],
  )

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4">
      <h1 className="font-content text-2xl font-semibold">{t.search.title}</h1>
      {entries === undefined ? (
        <p className="text-ink-muted">{t.common.loading}</p>
      ) : entries.length === 0 ? (
        <p className="rounded-card border border-line bg-surface-raised p-5">{t.search.noNotes}</p>
      ) : (
        <>
          <TextField
            type="search"
            label={t.search.queryLabel}
            value={query}
            onChange={(e) => set({ q: e.target.value })}
          />
          <div className="flex flex-wrap gap-2">
            <Select
              label={t.search.deckLabel}
              value={deckId}
              onChange={(v) => set({ deck: v })}
              allLabel={t.search.allDecks}
              options={decks}
            />
            <Select
              label={t.search.tagLabel}
              value={tag}
              onChange={(v) => set({ tag: v })}
              allLabel={t.search.allTags}
              options={tags.map((x) => ({ value: x, label: x }))}
            />
            <Select
              label={t.search.statusLabel}
              value={status}
              onChange={(v) => set({ estado: v })}
              allLabel={t.search.allStatuses}
              options={STATUSES.map((s) => ({ value: s, label: t.search.status[s] }))}
            />
          </div>
          <p aria-live="polite" className="text-sm text-ink-muted">
            {hits.length === 0
              ? t.search.empty
              : hits.length > SEARCH_LIMIT
                ? t.search.limited(SEARCH_LIMIT, hits.length)
                : t.search.results(hits.length)}
          </p>
          <ul className="flex flex-col gap-2">
            {hits.slice(0, SEARCH_LIMIT).map((e) => (
              <li key={e.noteId}>
                <Link
                  to="/nota/$noteId"
                  params={{ noteId: e.noteId }}
                  search={{ busca: true }}
                  className="flex min-h-14 flex-col justify-center gap-0.5 rounded-card border border-line bg-surface-raised px-3 py-2 focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <span className="line-clamp-2 font-content text-lg">{e.front}</span>
                  <span className="text-sm text-ink-muted">
                    {e.deckName}
                    {e.tags.length > 0 ? ` · ${e.tags.join(' ')}` : ''}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

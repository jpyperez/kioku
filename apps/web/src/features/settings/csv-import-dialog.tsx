import { applyCsvImport, type CsvImportPlan, planCsvImport } from '@kioku/data'
import { useEffect, useId, useState } from 'react'
import { ctx } from '../../data/app-data'
import { messageOf } from '../../data/messages'
import { t } from '../../strings/pt-BR'
import { Button } from '../../ui/button'
import { Dialog } from '../../ui/dialog'
import { readFileBytes } from '../../ui/read-file'
import { TextField } from '../../ui/text-field'
import { useToast } from '../../ui/toast'

type Dup = 'skip' | 'update' | 'create'

export function CsvImportDialog({
  open,
  onOpenChange,
  deckName: initialDeckName,
  onImported,
}: {
  open: boolean
  onOpenChange(open: boolean): void
  /** Chamado depois de importar com sucesso, antes de fechar. */
  onImported?(): void
  /** Baralho que recebe as linhas sem coluna de baralho (ex.: aberto pelo menu do baralho). */
  deckName?: string
}) {
  const toast = useToast()
  const fileId = useId()
  const textId = useId()
  const dupId = useId()
  // Arquivo (bytes, decodificados pelo núcleo) ou texto colado: só um dos dois vale por vez.
  const [bytes, setBytes] = useState<Uint8Array | string | undefined>()
  const [pasted, setPasted] = useState('')
  const [deckName, setDeckName] = useState<string>(
    initialDeckName ?? t.settings.csv.defaultDeckValue,
  )
  const [dup, setDup] = useState<Dup>('skip')
  const [plan, setPlan] = useState<CsvImportPlan | undefined>()
  const [error, setError] = useState<string | undefined>()
  const [done, setDone] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!bytes) return
    let cancelled = false
    setError(undefined)
    planCsvImport(ctx, bytes, { defaultDeckName: deckName, duplicates: dup })
      .then((p) => {
        if (!cancelled) setPlan(p)
      })
      .catch((e) => {
        if (!cancelled) {
          setPlan(undefined)
          setError(messageOf(e))
        }
      })
    return () => {
      cancelled = true
    }
  }, [bytes, deckName, dup])

  async function pick(file: File | undefined) {
    if (!file) return
    setDone(undefined)
    try {
      setBytes(await readFileBytes(file))
      setPasted('')
    } catch {
      setError(t.settings.csv.readError)
    }
  }

  function paste(text: string) {
    setPasted(text)
    setDone(undefined)
    if (text.trim() === '') {
      setBytes(undefined)
      setPlan(undefined)
      setError(undefined)
    } else {
      setBytes(text)
    }
  }

  async function run() {
    if (!plan) return
    setBusy(true)
    try {
      const message = t.settings.csv.done(await applyCsvImport(ctx, plan))
      setDone(message)
      setPlan(undefined)
      setBytes(undefined)
      setPasted('')
      // Terminou: avisa e sai do diálogo (quem abriu decide para onde voltar).
      toast(message)
      onImported?.()
      onOpenChange(false)
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  const count = (a: 'create' | 'update' | 'skip') =>
    plan?.items.filter((i) => i.action === a).length ?? 0
  const actionable = count('create') + count('update') > 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t.settings.csv.title}>
      <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto">
        <div className="flex flex-col gap-1">
          <label htmlFor={fileId} className="text-sm text-ink-muted">
            {t.settings.csv.file}
          </label>
          <input
            id={fileId}
            type="file"
            accept=".csv,.tsv,.txt"
            className="min-h-11 text-sm"
            onChange={(e) => {
              void pick(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={textId} className="text-sm text-ink-muted">
            {t.settings.csv.paste}
          </label>
          <textarea
            id={textId}
            value={pasted}
            onChange={(e) => paste(e.target.value)}
            rows={5}
            spellCheck={false}
            placeholder={t.settings.csv.pastePlaceholder}
            className="rounded-control border border-line bg-surface px-3 py-2 font-mono text-sm text-ink"
          />
          <p className="text-xs text-ink-muted">{t.settings.csv.pasteHint}</p>
        </div>
        <TextField
          label={t.settings.csv.defaultDeck}
          value={deckName}
          onChange={(e) => setDeckName(e.target.value)}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor={dupId} className="text-sm text-ink-muted">
            {t.settings.csv.duplicates}
          </label>
          <select
            id={dupId}
            value={dup}
            onChange={(e) => setDup(e.target.value as Dup)}
            className="min-h-11 rounded-control border border-line bg-surface px-3 text-base text-ink"
          >
            {(['skip', 'update', 'create'] as const).map((k) => (
              <option key={k} value={k}>
                {t.settings.csv.dup[k]}
              </option>
            ))}
          </select>
        </div>

        {plan ? (
          <section className="flex flex-col gap-2">
            <ul className="flex flex-wrap gap-x-4">
              <li>{t.settings.csv.toCreate(count('create'))}</li>
              <li>{t.settings.csv.toUpdate(count('update'))}</li>
              <li>{t.settings.csv.toSkip(count('skip'))}</li>
            </ul>
            {plan.decksToCreate.length > 0 ? (
              <p className="text-sm text-ink-muted">
                {t.settings.csv.newDecks(plan.decksToCreate.join(', '))}
              </p>
            ) : null}
            {plan.items.length > 0 ? (
              <div>
                <h3 className="text-sm text-ink-muted">{t.settings.csv.preview}</h3>
                <ul className="text-sm">
                  {plan.items.slice(0, 5).map((i) => (
                    <li key={i.line} className="truncate">
                      {i.row.front}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {plan.errors.length > 0 ? (
              <div>
                <h3 className="font-medium text-danger">{t.settings.csv.errorsHeading}</h3>
                <ul className="text-sm text-danger">
                  {plan.errors.map((e) => (
                    <li key={`${e.line}-${e.message}`}>
                      {t.settings.csv.lineError(e.line, e.message)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : null}

        {error ? (
          <p role="alert" className="text-danger">
            {error}
          </p>
        ) : null}
        {done ? <p role="status">{done}</p> : null}

        <div className="flex justify-end gap-2">
          <Button onClick={() => onOpenChange(false)}>{t.common.close}</Button>
          <Button
            variant="primary"
            disabled={!plan || !actionable || busy}
            onClick={() => void run()}
          >
            {t.settings.csv.run}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

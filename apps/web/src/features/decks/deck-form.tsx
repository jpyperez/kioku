import { DataError } from '@kioku/data'
import { type FormEvent, useState } from 'react'
import { t } from '../../strings/pt-BR'
import { Button } from '../../ui/button'
import { Dialog } from '../../ui/dialog'
import { TextField } from '../../ui/text-field'

export function messageOf(e: unknown): string {
  return e instanceof DataError ? e.message : t.errors.generic
}

/** Formulário de nome de baralho (criar/renomear). Fica aberto se `onSubmit` lançar. */
export function DeckFormDialog({
  open,
  onOpenChange,
  title,
  initialName = '',
  onSubmit,
}: {
  open: boolean
  onOpenChange(open: boolean): void
  title: string
  initialName?: string
  onSubmit(name: string): Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const [error, setError] = useState<string | undefined>()

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      await onSubmit(name)
      onOpenChange(false)
    } catch (err) {
      setError(messageOf(err))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <TextField
          label={t.decks.nameLabel}
          value={name}
          error={error}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
        <div className="flex justify-end gap-2">
          <Button onClick={() => onOpenChange(false)}>{t.common.cancel}</Button>
          <Button type="submit" variant="primary">
            {t.decks.save}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

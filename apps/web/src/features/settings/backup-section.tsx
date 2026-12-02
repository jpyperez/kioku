import { exportBackup, importBackup } from '@kioku/data'
import { useId, useState } from 'react'
import { ctx } from '../../data/app-data'
import { messageOf } from '../../data/messages'
import { t } from '../../strings/pt-BR'
import { Button } from '../../ui/button'
import { downloadText } from '../../ui/download'
import { readFileBytes } from '../../ui/read-file'

/** Baixa o backup JSON de tudo o que está neste aparelho (Ajustes e diálogo de troca de conta). */
export async function downloadBackup(): Promise<void> {
  const backup = await exportBackup(ctx)
  const day = new Date(ctx.now()).toISOString().slice(0, 10)
  downloadText(`kioku-backup-${day}.json`, JSON.stringify(backup), 'application/json')
}

export function BackupSection() {
  const fileId = useId()
  const [message, setMessage] = useState<string | undefined>()
  const [error, setError] = useState<string | undefined>()

  async function doImport(file: File | undefined) {
    if (!file) return
    setMessage(undefined)
    setError(undefined)
    let data: unknown
    try {
      data = JSON.parse(new TextDecoder('utf-8').decode(await readFileBytes(file)))
    } catch {
      setError(t.settings.backup.notJson)
      return
    }
    try {
      setMessage(t.settings.backup.imported(await importBackup(ctx, data)))
    } catch (e) {
      setError(messageOf(e))
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-medium">{t.settings.data.backupHeading}</h3>
      <div className="flex flex-wrap items-end gap-3">
        <Button onClick={() => void downloadBackup()}>{t.settings.data.exportBackup}</Button>
        <div className="flex flex-col gap-1">
          <label htmlFor={fileId} className="text-sm text-ink-muted">
            {t.settings.backup.file}
          </label>
          <input
            id={fileId}
            type="file"
            accept=".json,application/json"
            className="min-h-11 text-sm"
            onChange={(e) => {
              void doImport(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </div>
      </div>
      {message ? <p role="status">{message}</p> : null}
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

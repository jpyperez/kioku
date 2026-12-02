import { LIMITS } from '@kioku/core'
import { exportCsv, getSettings, saveSettings } from '@kioku/data'
import { useId, useState } from 'react'
import { ctx, useLiveData } from '../../data/app-data'
import { messageOf } from '../../data/messages'
import { t } from '../../strings/pt-BR'
import { type ThemeMode, useTheme } from '../../theme/theme-provider'
import { Button } from '../../ui/button'
import { downloadText } from '../../ui/download'
import { AccountSection } from './account-section'
import { BackupSection } from './backup-section'
import { CsvImportDialog } from './csv-import-dialog'
import { InvitesSection } from './invites-section'
import { ReminderSection } from './reminder-section'

const inputClass =
  'min-h-11 w-full min-w-0 max-w-full rounded-control border border-line bg-surface px-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-focus'

/** Campo numérico que grava ao sair (blur) ou com Enter; se `commit` lançar, o texto fica e o erro aparece. */
function NumberField({
  label,
  value,
  min,
  max,
  commit,
}: {
  label: string
  value: number
  min?: number
  max?: number
  commit(n: number): Promise<void>
}) {
  const id = useId()
  const [draft, setDraft] = useState<string | undefined>()
  const [error, setError] = useState<string | undefined>()

  async function save() {
    if (draft === undefined) return
    try {
      await commit(draft.trim() === '' ? Number.NaN : Number(draft))
      setDraft(undefined)
      setError(undefined)
    } catch (e) {
      setError(messageOf(e))
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-ink-muted">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        {...(min !== undefined ? { min } : {})}
        {...(max !== undefined ? { max } : {})}
        className={inputClass}
        value={draft ?? String(value)}
        aria-invalid={error ? true : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void save()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void save()
        }}
      />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function timeZones(current: string): string[] {
  const list: string[] =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []
  return list.includes(current) ? list : [current, ...list]
}

export function SettingsPage() {
  const settings = useLiveData(getSettings)
  const { mode, setMode } = useTheme()
  const tzId = useId()
  const [csvOpen, setCsvOpen] = useState(false)
  const [tzError, setTzError] = useState<string | undefined>()

  async function exportAll() {
    downloadText('kioku.csv', await exportCsv(ctx), 'text/csv')
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 p-4">
      <h1 className="font-content text-2xl font-semibold">{t.settings.title}</h1>

      <AccountSection />

      <InvitesSection />

      <section className="flex flex-col gap-4" aria-labelledby="sec-study">
        <h2 id="sec-study" className="font-content text-xl">
          {t.settings.study.heading}
        </h2>
        {settings ? (
          <>
            <NumberField
              label={t.settings.study.goal}
              value={settings.dailyGoal.target}
              min={1}
              max={LIMITS.int4Max}
              commit={async (n) => {
                await saveSettings(ctx, {
                  dailyGoal: { target: n, orClearDue: settings.dailyGoal.orClearDue },
                })
              }}
            />
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                className="size-5"
                checked={settings.dailyGoal.orClearDue}
                onChange={(e) =>
                  void saveSettings(ctx, {
                    dailyGoal: { target: settings.dailyGoal.target, orClearDue: e.target.checked },
                  })
                }
              />
              {t.settings.study.orClear}
            </label>
            <NumberField
              label={t.settings.study.newPerDay}
              value={settings.newPerDay}
              min={0}
              max={LIMITS.int4Max}
              commit={async (n) => void (await saveSettings(ctx, { newPerDay: n }))}
            />
            <NumberField
              label={t.settings.study.retention}
              value={Math.round(settings.targetRetention * 100)}
              min={70}
              max={99}
              commit={async (n) => void (await saveSettings(ctx, { targetRetention: n / 100 }))}
            />
            <div className="flex flex-col gap-1">
              <label htmlFor={tzId} className="text-sm text-ink-muted">
                {t.settings.study.timezone}
              </label>
              <select
                id={tzId}
                className={inputClass}
                value={settings.timezone}
                onChange={(e) => {
                  setTzError(undefined)
                  saveSettings(ctx, { timezone: e.target.value }).catch((err) =>
                    setTzError(messageOf(err)),
                  )
                }}
              >
                {timeZones(settings.timezone).map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
              {tzError ? (
                <p role="alert" className="text-sm text-danger">
                  {tzError}
                </p>
              ) : null}
            </div>
            <NumberField
              label={t.settings.study.rollover}
              value={settings.dayRolloverHour}
              min={0}
              max={23}
              commit={async (n) => void (await saveSettings(ctx, { dayRolloverHour: n }))}
            />
          </>
        ) : (
          <p className="text-ink-muted">{t.common.loading}</p>
        )}
      </section>

      <ReminderSection />

      <section className="flex flex-col gap-4" aria-labelledby="sec-data">
        <h2 id="sec-data" className="font-content text-xl">
          {t.settings.data.heading}
        </h2>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => setCsvOpen(true)}>{t.settings.data.importCsv}</Button>
          <Button onClick={() => void exportAll()}>{t.settings.data.exportCsv}</Button>
        </div>
        <BackupSection />
        {csvOpen ? <CsvImportDialog open onOpenChange={setCsvOpen} /> : null}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="sec-look">
        <h2 id="sec-look" className="font-content text-xl">
          {t.settings.appearance.heading}
        </h2>
        <fieldset className="flex flex-wrap gap-4">
          <legend className="mb-1 text-sm text-ink-muted">{t.settings.appearance.theme}</legend>
          {(['system', 'light', 'dark'] as const satisfies readonly ThemeMode[]).map((m) => (
            <label key={m} className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="theme"
                className="size-5"
                checked={mode === m}
                onChange={() => setMode(m)}
              />
              {t.settings.appearance.modes[m]}
            </label>
          ))}
        </fieldset>
      </section>
    </div>
  )
}

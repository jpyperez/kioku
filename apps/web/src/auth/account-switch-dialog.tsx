import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { t } from '../strings/pt-BR'
import { Button, buttonClass } from '../ui/button'

/** Outra conta entrando num aparelho ligado a uma conta diferente: só segue apagando ou cancela. */
export function AccountSwitchDialog({
  open,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean
  busy: boolean
  error: boolean
  onConfirm(): void
  onCancel(): void
}) {
  return (
    <AlertDialog.Root open={open}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-ink/40" />
        <AlertDialog.Content
          onEscapeKeyDown={(e) => e.preventDefault()}
          className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 rounded-card border border-line bg-surface-raised p-5 font-ui text-ink shadow-lg"
        >
          <AlertDialog.Title className="mb-3 text-lg font-semibold">
            {t.auth.switch.title}
          </AlertDialog.Title>
          <AlertDialog.Description className="mb-5 text-ink-muted">
            {t.auth.switch.body}
          </AlertDialog.Description>
          {error ? (
            <p role="alert" className="mb-4 text-danger">
              {t.auth.switch.error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button disabled={busy} onClick={onCancel}>
              {t.auth.switch.cancel}
            </Button>
            <AlertDialog.Action
              className={buttonClass('danger')}
              disabled={busy}
              onClick={(e) => {
                // Radix fecha ao clicar na ação; aqui quem fecha é o provedor, após apagar.
                e.preventDefault()
                onConfirm()
              }}
            >
              {t.auth.switch.confirm}
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

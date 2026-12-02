import { expect, test } from '@playwright/test'

test('cria baralho e nota, estuda, vê o fim da sessão e reabre offline', async ({
  page,
  context,
}) => {
  // O app exige entrada: simula uma sessão já confirmada (sessão lembrada + /api/me), sem Google.
  await page.addInitScript(() => {
    localStorage.setItem(
      'kioku:session',
      JSON.stringify({ accountId: 'e2e', name: 'E2E', email: 'e2e@example.com', role: 'user' }),
    )
  })
  await page.route('**/api/me', (route) =>
    route.fulfill({
      json: { accountId: 'e2e', role: 'user', name: 'E2E', email: 'e2e@example.com' },
    }),
  )
  await page.route('**/api/sync', (route) =>
    route.fulfill({
      json: {
        accountId: 'e2e',
        changes: { decks: [], notes: [], reviewLogs: [], dayMarks: [], settings: null },
        nextCursor: 0,
        hasMore: false,
      },
    }),
  )
  await page.goto('/')
  const nav = page.getByRole('navigation')

  // Baralho
  await nav.getByRole('link', { name: 'Baralhos' }).click()
  await page.getByRole('button', { name: 'Criar baralho' }).click()
  await page.getByLabel('Nome do baralho').fill('Inglês')
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByRole('link', { name: /Inglês/ })).toBeVisible()

  // Nota Básica
  await page.getByRole('link', { name: /Inglês/ }).click()
  await page.getByRole('link', { name: '+ Nota' }).click()
  await page.getByLabel('Frente').fill('ubiquitous')
  await page.getByLabel('Verso').fill('onipresente')
  await page.getByRole('button', { name: 'Salvar nota' }).click()
  await expect(page.getByText('Nota salva')).toBeVisible()

  // Hoje: 1 novo
  await nav.getByRole('link', { name: 'Hoje' }).click()
  await expect(page.getByText(/1 novo/).first()).toBeVisible()

  // Estudar
  await page.getByRole('link', { name: 'Estudar', exact: true }).click()
  await expect(page.getByText('ubiquitous')).toBeVisible()
  await page.getByRole('button', { name: 'Mostrar resposta' }).click()
  await expect(page.getByText('onipresente')).toBeVisible()
  await page.getByRole('button', { name: /^Bom,/ }).click()
  await expect(page.getByText('Sessão concluída')).toBeVisible()

  // A primeira revisão fecha a meta do dia: celebra a sequência antes de voltar
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('heading', { name: '1 dia seguido' })).toBeAttached()

  // Volta a Hoje: sequência acesa e nada vencido
  await page.getByRole('link', { name: 'Continuar' }).click()
  await expect(page.getByLabel('1 dia seguido')).toBeVisible()
  await expect(page.getByText(/^0 para revisar/)).toBeVisible()

  // Offline: o service worker serve a casca e o IndexedDB guarda os dados
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await page.reload() // já controlada pelo SW
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('navigation').getByRole('link', { name: 'Baralhos' }).click()
  await expect(page.getByRole('link', { name: /Inglês/ })).toBeVisible()
})

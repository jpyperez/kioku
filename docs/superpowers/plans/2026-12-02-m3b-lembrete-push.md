# M3b · Lembrete diário por Web Push — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O usuário liga um lembrete nos Ajustes e recebe um push no horário escolhido, se a meta do dia ainda não foi cumprida.

**Architecture:** Um Vercel Schedule a cada 15 min chama `/api/push/run`, que varre usuários com `reminderAt`, decide pelo fuso/`DayMark`/`lastSentStudyDay` e envia via `web-push` (sender injetável). O cliente assina via `pushManager`, registra em `/api/push/subscribe`; o service worker passa a `injectManifest` para tratar `push`.

**Tech Stack:** Hono, Drizzle (Neon/PGlite), `web-push`, Vite 8 + `vite-plugin-pwa` (injectManifest, `workbox-*`), React, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-m3b-lembrete-push-design.md` (também `docs/spec.md` §5.4 e §10)

## Global Constraints

- Textos de interface e do push em **pt-BR**, via `apps/web/src/strings/pt-BR.ts`; o corpo do push vem do servidor em pt-BR.
- Hobby da Vercel: **Schedules** (`schedules` no `vercel.json`) com `*/15 * * * *`; nunca `crons` (legado, só 1×/dia). Janela de decisão = **15 min** (`REMINDER_WINDOW_MS = 15 * 60_000`).
- Sem chaves estrangeiras no banco (spec §5.8); novo SQL só por `pnpm --filter @kioku/api db:generate`.
- Segredos (`VAPID_PRIVATE_KEY`, `CRON_SECRET`) nunca em log, resposta ou git. Logs de erro só com `errorTag(err)`.
- Sem variáveis push configuradas, a API continua subindo; rotas push respondem `503 {error:'push_not_configured'}`.
- Rota do agendador é pública para sessão, mas exige `Authorization: Bearer <CRON_SECRET>` (comparação em tempo constante).
- Commits em português, no formato dos existentes (`feat(api): …`), terminando com a linha `Co-Authored-By` do ambiente. Sem push para o remoto nem deploy sem pedido do usuário.
- Testes: `pnpm --filter @kioku/api test`, `pnpm --filter @kioku/core test`, e dentro de `apps/web`: `pnpm vitest run` (o `pnpm test` na raiz pode falhar no Windows por leitura de node_modules).

## Review Focus

1. Usuário em fuso :30/:45 (ex.: `Asia/Kolkata`, `Asia/Kathmandu`) com `reminderAt` em hora não cheia: dispara exatamente uma vez.
2. Janela que cruza a meia-noite local e a virada do dia de estudo (`dayRolloverHour` > 0): o `studyDay` usado no `DayMark` e em `lastSentStudyDay` é o do instante do envio.
3. Dois disparos seguidos do agendador (retry) ou janelas sobrepostas: um único push por dia.
4. Aparelho com assinatura expirada (410/404) e outro válido do mesmo usuário: só o expirado é apagado; o outro ainda recebe.
5. `reminderAt = null` (desligado) ou usuário sem assinaturas: nada é enviado e nada falha; DST (lacuna/repetição de hora) não duplica nem pula o lembrete do dia.

---

### Task 1: Janela do lembrete no core

**Files:**
- Create: `packages/core/src/reminder.ts`; Test: `packages/core/src/reminder.test.ts`
- Modify: `packages/core/src/index.ts` (exportar)

**Interfaces:**
- Produces: `export const REMINDER_WINDOW_MS = 900_000` e `export function reminderDue(reminderAt: string | null, timezone: string, now: number, windowMs?: number): boolean`. Verdadeiro se algum minuto inteiro em `(now − windowMs, now]` tem hora local (no `timezone`) igual a `reminderAt` ('HH:MM').

- [ ] **Step 1: Testes** (nomes e asserções, `now` em ms UTC):
  - `dispara quando HH:MM local cai na janela`: `reminderDue('09:00','America/Sao_Paulo', Date.UTC(2026,5,10,12,10))` → `true` (12:10Z = 09:10 local; 09:00 está nos 15 min anteriores? 09:10−15 = 08:55 → sim).
  - `não dispara fora da janela`: mesmo horário com `now = Date.UTC(2026,5,10,12,20)` → `false`.
  - `fuso :30`: `reminderDue('09:30','Asia/Kolkata', Date.UTC(2026,5,10,4,10))` → `true` (04:10Z = 09:40 IST).
  - `fuso :45`: `reminderDue('09:45','Asia/Kathmandu', Date.UTC(2026,5,10,4,10))` → `true` (04:10Z = 09:55).
  - `cruza meia-noite local`: `reminderDue('23:55','UTC', Date.UTC(2026,5,11,0,5))` → `true`.
  - `reminderAt null` → `false`.
  - `borda`: instante exatamente em `HH:MM` conta (`true`); exatamente `windowMs` depois não (`false`).
- [ ] **Step 2:** Rodar `pnpm --filter @kioku/core test -- reminder` → FAIL (módulo inexistente).
- [ ] **Step 3: Implementar** iterando os minutos da janela e formatando a hora local com `Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})` (robusto a DST; reaproveitar `wallParts` de `study-day.ts` se estiver exportável, senão `Intl`). Sem libs novas.
- [ ] **Step 4:** Rodar → PASS. Rodar `pnpm --filter @kioku/core typecheck`.
- [ ] **Step 5:** Commit `feat(core): janela do lembrete diário (reminderDue)`.

### Task 2: Tabela de assinaturas, env e rotas de assinatura

**Files:**
- Modify: `apps/api/src/db/schema.ts` (tabela `pushSubscriptions`), `apps/api/src/env.ts` (+ teste em `env.test.ts`), `apps/api/src/app.ts` (deps + rotas), `apps/api/test/harness.ts` (passar `push`), `apps/api/.env.example`
- Create: `apps/api/src/push/config.ts`, `apps/api/src/routes/push.ts`; Test: `apps/api/src/routes/push.test.ts`; migração gerada em `apps/api/drizzle/`

**Interfaces:**
- Produces:
  - Tabela `push_subscriptions`: `id text pk` (sha256 hex do endpoint), `userId text not null`, `endpoint text not null unique`, `p256dh text not null`, `auth text not null`, `createdAt ms not null`, `lastSentStudyDay text` (nullable); índice por `userId`.
  - `export interface PushConfig { publicKey: string; privateKey: string; subject: string; cronSecret: string }` e `export function loadPushConfig(source: Record<string,string|undefined>): PushConfig | null` (null se qualquer das 4 variáveis `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` faltar/vazia).
  - `AppDeps` ganha `push?: { config: PushConfig; send: PushSender; now?: () => number }` com `export type PushSender = (sub: { endpoint: string; p256dh: string; auth: string }, payload: string) => Promise<'ok' | 'gone'>` (definido em `apps/api/src/push/types.ts`).
  - Rotas: `GET /api/push/vapid-key` → `{publicKey}` (pública); `POST /api/push/subscribe` body `{endpoint, keys:{p256dh,auth}}` (validado com zod, `https://` obrigatório, tamanhos limitados) → 204, upsert por `endpoint` reatribuindo ao usuário atual e zerando `lastSentStudyDay`; `DELETE /api/push/subscribe` body `{endpoint}` → 204 (só apaga se for do usuário). Sem `push` nas deps: as três respondem 503 `{error:'push_not_configured'}`.

- [ ] **Step 1: Testes** (`push.test.ts`, usando `createTestApp({ push })`): `vapid-key devolve a chave pública sem login`; `subscribe sem login → 401`; `subscribe grava e é idempotente por endpoint (duas chamadas, uma linha)`; `subscribe rejeita endpoint http:// → 400`; `subscribe do mesmo endpoint por outro usuário reatribui a linha`; `DELETE remove só do dono (outro usuário → 204 sem apagar)`; `sem push configurado → 503`. `env.test.ts`: `loadPushConfig devolve null se faltar uma variável` e `devolve a config completa`.
- [ ] **Step 2:** Rodar `pnpm --filter @kioku/api test` → FAIL.
- [ ] **Step 3: Implementar** schema, `pnpm --filter @kioku/api db:generate` (conferir que o SQL gerado só cria a tabela/índice), `loadPushConfig`, rotas (padrão de `routes/invites.ts`; `/vapid-key` montada antes do grupo protegido, as demais dentro), harness aceita `push`. Adicionar as 4 variáveis (só nomes, com comentário de como gerar o par VAPID: `npx web-push generate-vapid-keys`) a `.env.example`.
- [ ] **Step 4:** Rodar testes e `pnpm --filter @kioku/api typecheck` → PASS.
- [ ] **Step 5:** Commit `feat(api): assinaturas push e chaves VAPID`.

### Task 3: Seleção e envio dos lembretes

**Files:**
- Create: `apps/api/src/push/run-reminders.ts`, `apps/api/src/push/web-push-sender.ts`; Test: `apps/api/src/push/run-reminders.test.ts`
- Modify: `apps/api/package.json` (dependência `web-push` + `@types/web-push`, via `pnpm --filter @kioku/api add`)

**Interfaces:**
- Consumes: `reminderDue`, `toStudyDay` de `@kioku/core`; `PushSender`, tabelas `settings`, `dayMarks`, `pushSubscriptions`.
- Produces: `export async function runReminders(db: Db, now: number, send: PushSender): Promise<{ sent: number; removed: number; skipped: number }>` e `export function createWebPushSender(cfg: Pick<PushConfig,'publicKey'|'privateKey'|'subject'>): PushSender` (404/410 → `'gone'`; outros erros relançados). Payload enviado: `JSON.stringify({ title: 'Kioku', body: 'Hora de estudar — sua meta de hoje ainda está aberta.' })`.

Regras de `runReminders`, por usuário em `settings` com `reminderAt` não nulo: pular se `!reminderDue(reminderAt, timezone, now)`; `day = toStudyDay(now, timezone, dayRolloverHour)`; pular se existe `dayMarks` do usuário com `studyDay = day`; para cada assinatura do usuário com `lastSentStudyDay !== day`: enviar; `'ok'` → gravar `lastSentStudyDay = day`; `'gone'` → apagar a linha. Falha de um envio (exceção) é logada com `errorTag` e não interrompe os demais nem marca `lastSentStudyDay`.

- [ ] **Step 1: Testes** (PGlite via harness, sender falso que registra chamadas; `now` fixo): `envia uma vez quando a hora chegou e não há DayMark`; `não envia com DayMark do dia`; `DayMark de ontem não bloqueia`; `segundo run na mesma janela não reenvia (lastSentStudyDay)`; `reminderAt null não envia`; `fuso Asia/Kolkata 09:30 envia`; `rollover 4h: às 02:00 locais o dia de estudo é o anterior e o DayMark dele bloqueia`; `gone apaga só a assinatura expirada e a outra recebe`; `exceção num envio não impede os outros e não marca como enviado`; `usuário sem assinatura é ignorado sem erro`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3: Implementar** (`web-push` com `setVapidDetails`, `sendNotification({endpoint,keys:{p256dh,auth}}, payload, { TTL: 3600 })`). Consultas em lote (settings com `reminderAt`, depois marks/assinaturas desses usuários), sem N+1 evitável.
- [ ] **Step 4:** Rodar testes + typecheck → PASS.
- [ ] **Step 5:** Commit `feat(api): seleção e envio dos lembretes`.

### Task 4: Endpoint do agendador, fiação de produção e `vercel.json`

**Files:**
- Modify: `apps/api/src/app.ts` (rota `run`), `apps/api/src/server.ts` (montar `push` com `loadPushConfig(process.env)` e `createWebPushSender`), `apps/api/src/dev.ts` (sem push), `vercel.json` (bloco `schedules`), `README.md` (variáveis, geração das chaves VAPID, como validar), `docs/spec.md` §10 (cron horário → Schedule a cada 15 min, com a razão)
- Test: `apps/api/src/routes/push.test.ts` (acrescentar)

**Interfaces:**
- Consumes: `runReminders`, `AppDeps.push`.
- Produces: `GET /api/push/run` (e `POST`, aceitar os dois) → exige `Authorization: Bearer <cronSecret>`; sem/errado → 401 `{error:'unauthorized'}` (sem tocar o banco); ok → 200 `{sent, removed, skipped}`; erro interno → 500 `{error:'server'}`.
- `vercel.json` ganha `"schedules": { "push-reminders": { "schedule": "*/15 * * * *", "path": "/api/push/run", "requestMethod": "GET" } }` no nível raiz (formato documentado em vercel.com/docs/schedules/migrate-from-cron-jobs; confirmar se, com `services`, o bloco vai na raiz ou dentro do service `api`).

- [ ] **Step 1: Testes:** `run sem Authorization → 401 e não envia`; `run com segredo errado → 401`; `run com segredo certo executa e devolve contagens` (sender falso, `now` injetado); `run sem push configurado → 503`.
- [ ] **Step 2:** FAIL → **Step 3:** implementar (comparação com `timingSafeEqual` sobre buffers de mesmo tamanho) → **Step 4:** PASS + typecheck + `pnpm --filter @kioku/api build`.
- [ ] **Step 5:** Commit `feat(api): endpoint do agendador de lembretes`.

### Task 5: Service worker com handler de push

**Files:**
- Create: `apps/web/src/sw.ts`; Test: `apps/web/src/sw.test.ts`
- Modify: `apps/web/vite.config.ts` (trocar `workbox` por `strategies: 'injectManifest'`, `srcDir: 'src'`, `filename: 'sw.ts'`, `injectManifest: { globPatterns: <os mesmos de hoje> }`), `apps/web/src/vite-config.test.ts`, `apps/web/tsconfig` se o SW exigir `lib: webworker`, `apps/web/package.json` (`workbox-precaching`, `workbox-routing` se faltarem)

**Interfaces:**
- Produces (em `sw.ts`, exportadas para teste): `export function pushNotification(data: unknown): { title: string; options: NotificationOptions }` (parse defensivo: JSON inválido/ausente → título "Kioku", corpo padrão) e `export async function focusOrOpen(clients: Clients, url: string): Promise<void>` (foca janela existente do app, senão abre `/`).
- Comportamento do SW: precache do manifest + `cleanupOutdatedCaches`; `NavigationRoute` para `index.html` com denylist `/^\/api\//` (igual ao `workboxOptions` atual); `self.skipWaiting()` e `clientsClaim()` (equivalente ao `autoUpdate`); evento `push` chama `showNotification(pushNotification(...))`; `notificationclick` fecha e chama `focusOrOpen`.

- [ ] **Step 1: Testes:** `pushNotification com payload válido usa título e corpo do servidor`; `com payload inválido cai no texto padrão em pt-BR`; `focusOrOpen foca a janela existente`; `focusOrOpen abre / sem janelas`; `vite-config.test` atualizado: o plugin usa `injectManifest`, o `sw.ts` mantém a denylist `/api/` (ler o arquivo e conferir a regex), o `Cache-Control: no-cache` de `/sw.js` no `vercel.json` continua.
- [ ] **Step 2:** FAIL → **Step 3:** implementar → **Step 4:** `pnpm vitest run` em `apps/web`, `pnpm --filter @kioku/web build` e conferir que `dist/sw.js` existe com os handlers (`grep -c "push" dist/sw.js`) e que `dist/manifest.webmanifest` continua gerado → PASS.
- [ ] **Step 5:** Commit `feat(web): service worker próprio com notificações push`.

### Task 6: Seção "Lembrete" nos Ajustes

**Files:**
- Create: `apps/web/src/features/settings/push-client.ts`, `apps/web/src/features/settings/reminder-section.tsx`; Tests: `push-client.test.ts`, `reminder-section.test.tsx`
- Modify: `apps/web/src/features/settings/settings-page.tsx` (montar `<ReminderSection />` logo após a seção de estudo), `apps/web/src/strings/pt-BR.ts` (`t.settings.reminder.*`)

**Interfaces:**
- Produces (`push-client.ts`):
  - `type PushSupport = 'unsupported' | 'needs-install' | 'denied' | 'ready'` e `export function pushSupport(env?): PushSupport` (`unsupported` sem `serviceWorker`/`PushManager`/`Notification`; `needs-install` em iOS fora do modo standalone; `denied` se `Notification.permission === 'denied'`).
  - `export async function enablePush(): Promise<void>`: pede permissão (`Notification.requestPermission`), busca `GET /api/push/vapid-key`, `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`, `POST /api/push/subscribe`. Lança erro com mensagem pt-BR se a permissão for negada ou a API falhar.
  - `export async function disablePush(): Promise<void>`: `DELETE /api/push/subscribe` e `subscription.unsubscribe()` (ignora ausência de assinatura).
- `ReminderSection`: interruptor "Lembrete diário" + `<input type="time">` (padrão `20:00`). Ligar: `enablePush()` e só então `saveSettings(ctx, { reminderAt })`; desligar: `saveSettings(ctx, { reminderAt: null })` e `disablePush()`; mudar o horário com o interruptor ligado: `saveSettings` do novo valor. Estados: `unsupported` → texto explicativo, controles desabilitados; `needs-install` → "Instale o Kioku na tela inicial para receber lembretes"; `denied` → orientação para liberar nas configurações do aparelho; erro de rede → mensagem via `messageOf`. A permissão só é pedida no clique do interruptor (gesto do usuário).

- [ ] **Step 1: Testes:** `pushSupport` nos 4 estados (ambiente injetado); `enablePush` chama vapid-key → subscribe → POST com o corpo `{endpoint, keys:{p256dh,auth}}` (fakes de `navigator.serviceWorker`/`fetch`); `enablePush` com permissão negada lança e não chama a API; `disablePush` tolera falta de assinatura; seção: `ligar grava reminderAt só depois do enablePush ok`, `falha em enablePush deixa o interruptor desligado e mostra o erro`, `desligar grava null`, `mudar horário grava o novo valor`, `needs-install desabilita o interruptor e mostra a instrução`.
- [ ] **Step 2:** FAIL → **Step 3:** implementar (seguir o estilo de `account-section.tsx`/`NumberField`; `urlBase64ToUint8Array` para a chave) → **Step 4:** `pnpm vitest run` em `apps/web` + `pnpm --filter @kioku/web typecheck` e `lint` do repo → PASS.
- [ ] **Step 5:** Commit `feat(web): lembrete diário nos Ajustes`.

### Task 7: Verificação em produção (exige autorização do usuário)

**Files:** nenhum código novo; atualizar `docs/spec.md` §12 e a memória do projeto com o resultado.

- [ ] **Step 1:** Parar e pedir ao usuário: (a) gerar o par VAPID e cadastrar `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:`), `CRON_SECRET` na Vercel (Production, Sensitive); (b) autorizar `git push` da `main` (migração roda no build).
- [ ] **Step 2:** Após o deploy, confirmar com `vercel schedules list`/painel que `push-reminders` foi registrado e está ativo. Se o bloco `schedules` não for aceito com `services`, ajustar a posição no `vercel.json` (Task 4) e repetir; se a Vercel não enviar `Authorization: Bearer`, adaptar a checagem ao cabeçalho real documentado (`CRON_SECRET` é o nome padrão da Vercel) e registrar no design.
- [ ] **Step 3:** No iPhone com o PWA instalado: ligar o lembrete para 5 min à frente; verificar que o push chega, que o toque abre o app e que, com a meta cumprida antes do horário, nada chega. Registrar no resultado o que foi (ou não) verificado.
- [ ] **Step 4:** Commit da atualização de docs `docs: M3b verificado em produção`.

---

## Self-review

- **Cobertura do design:** tabela e rotas (T2), agendador e limpeza 404/410 (T3–T4), SW (T5), UI e estados iOS/permissão (T6), VAPID/env/`vercel.json` (T2, T4), verificação do risco do `schedules` + `services` (T4 Step 1 de config, T7), docs (T4, T7).
- **Tipos consistentes:** `PushSender`, `PushConfig`, `reminderDue`, `runReminders` definidos antes de usados.
- **Lacuna assumida:** o design cita uma chave pública via rota; adotada `GET /api/push/vapid-key` (sem variável de build no web).

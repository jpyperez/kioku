# M4c · Otimizador FSRS automático Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Um cron semanal otimiza os pesos FSRS-6 de cada usuário no servidor e os aparelhos os recebem pelo sync, sem nenhuma interface.

**Architecture:** Funções puras no `core` montam os itens do otimizador a partir do `ReviewLog` e validam os 21 pesos; a API envolve o binding nativo `@open-spaced-repetition/binding` atrás de uma porta `optimize` injetável (testes usam um falso), grava o resultado em `settings` (avançando `seq`) e em `fsrs_runs`; no aparelho, `rebuildCardState` preserva as datas já agendadas quando só os pesos mudaram.

**Tech Stack:** TypeScript, Hono, Drizzle + Neon (PGlite nos testes), Vitest, `ts-fsrs ~5.4.2` (FSRS-6), `@open-spaced-repetition/binding`.

**Spec:** `docs/superpowers/specs/2026-12-02-m4c-otimizador-design.md`

## Global Constraints

- O otimizador é sempre chamado com `modelVersion: 'FSRS-6'` (21 pesos). **Não** atualizar `ts-fsrs` (fica `~5.4.2`) nem passar para FSRS-7.
- Fixar a versão exata do binding (sem `^`) em `apps/api/package.json`; Node ≥ 24 só na função da API (`engines`/runtime), o web não muda.
- Nenhuma interface, texto, toast ou item de Ajustes. Nenhuma string nova em `pt-BR.ts`.
- Elegibilidade: ≥ 1.000 revisões do usuário **e** ≥ 500 revisões desde a última execução aplicada (constantes `FSRS_MIN_REVIEWS = 1000` e `FSRS_MIN_NEW_REVIEWS = 500` em `@kioku/core`).
- Aplicar só se `lossAfter < lossBefore` e `validateFsrs6Params` for verdadeiro.
- Usar `npx pnpm` (não há `pnpm` no PATH dos subagentes). Imports sem extensão. Não commitar `packages/core/src/reminder.ts` nem `reminder.test.ts`. Não fazer push.
- A tarefa 6 (preview da Vercel) é um **ponto de parada**: exige push e deploy, que são do usuário.

## Review Focus

- Usuário com menos de 1.000 revisões, ou com menos de 500 novas desde a última execução aplicada: nada muda, nenhuma linha de `settings` é tocada.
- O otimizador devolve NaN/Infinity, 20 ou 22 valores, ou erro maior que o atual: nada é aplicado; o resultado fica registrado com `applied = false`.
- Um usuário que falha (exceção do binding) não impede os outros, e a execução responde 200 com a contagem de falhas.
- Revisões duplicadas (mesmo `id`) e várias revisões no mesmo dia de estudo (`deltaT = 0`) não quebram nem enviesam a entrada.
- Pesos novos iguais aos atuais: nenhuma `due` muda no aparelho; pesos diferentes: `memory` é refeita mas todas as `due` (e `isNew`, `active`) ficam como estavam.
- `GET /api/fsrs/run` sem o segredo responde 401; sem `CRON_SECRET` configurado responde 503.

---

### Task 1: Entrada do otimizador e validação dos pesos (core)

**Files:**
- Create: `packages/core/src/fsrs-optimize.ts`, `packages/core/src/fsrs-optimize.test.ts`
- Modify: `packages/core/src/index.ts` (`export * from './fsrs-optimize'`, ordem alfabética)

**Interfaces:**
- Produces:
  - `FSRS_MIN_REVIEWS = 1000`, `FSRS_MIN_NEW_REVIEWS = 500`
  - `type FsrsItem = { rating: Rating; deltaT: number }[]` (uma sequência por cartão, 2 ou mais passos conta como item; ver abaixo)
  - `buildFsrsItems(logs: { id: string; cardId: string; rating: Rating; reviewedAt: number; studyDay: StudyDay }[]): FsrsItem[]` — deduplica por `id`, ordena por `reviewedAt` (desempate por `id`), agrupa por `cardId`; para cada cartão com ≥ 2 revisões gera **um item por prefixo** de comprimento 2..n; `deltaT` de cada passo = dias de estudo entre ele e o anterior (0 para o primeiro passo e para revisões no mesmo dia de estudo).
  - `validateFsrs6Params(p: unknown): p is number[]` — array de exatamente 21 números finitos.
  - `isEligibleForOptimization(totalReviews: number, reviewsSinceLastApplied: number): boolean` — `total >= FSRS_MIN_REVIEWS && since >= FSRS_MIN_NEW_REVIEWS`.

- [ ] **Step 1: Testes que falham** em `fsrs-optimize.test.ts`: (a) um cartão com 3 revisões em dias 01, 04 e 04 gera 2 itens: `[{r,0},{r,3}]` e `[{r,0},{r,3},{r,0}]`; (b) cartão com 1 revisão não gera item; (c) dois logs com o mesmo `id` contam uma vez; (d) ordem de entrada embaralhada produz o mesmo resultado; (e) `validateFsrs6Params`: 21 números → true; 20, 22, `NaN`, `Infinity`, `null`, string → false; (f) `isEligibleForOptimization(1000, 500)` true; `(999, 500)` e `(1000, 499)` false.
- [ ] **Step 2: Rodar** `npx pnpm --filter @kioku/core test fsrs-optimize` — Expected: FAIL (módulo inexistente).
- [ ] **Step 3: Implementar** as quatro funções e as constantes; `deltaT` por diferença de `studyDay` usando o helper de dias de `./study-day` (reutilizar o que já existe, não duplicar).
- [ ] **Step 4: Rodar** o mesmo comando — Expected: PASS; depois `npx pnpm --filter @kioku/core typecheck`.
- [ ] **Step 5: Commit** `feat(core): entrada do otimizador FSRS e validação dos pesos`

### Task 2: Viabilidade local do binding e porta `optimize` (api)

**Files:**
- Modify: `apps/api/package.json` (dependência `@open-spaced-repetition/binding` com versão exata `0.6.3`), `apps/api/scripts/build.mjs` (`external` ganha `@open-spaced-repetition/binding` e `@open-spaced-repetition/binding-*`; `target` fica `node22` só se o bundle não usar nada de Node 24, senão `node24`)
- Create: `apps/api/src/fsrs/optimizer.ts`, `apps/api/src/fsrs/optimizer.test.ts`

**Interfaces:**
- Consumes: `FsrsItem`, `validateFsrs6Params` de `@kioku/core`.
- Produces:
  - `interface OptimizeResult { params: number[]; lossBefore: number; lossAfter: number }`
  - `type OptimizeFn = (items: FsrsItem[], currentParams: number[] | null) => Promise<OptimizeResult>`
  - `bindingOptimize: OptimizeFn` — usa o binding com `modelVersion: 'FSRS-6'`: converte `FsrsItem[]` em `FSRSBindingItem`/`FSRSBindingReview`, chama `computeParameters` e mede `lossBefore`/`lossAfter` com `evaluateWithTimeSeriesSplits` usando `currentParams ?? pesos padrão do FSRS-6` e os novos, no mesmo conjunto. Valores não finitos viram erro (`throw`).

- [ ] **Step 1: Teste que falha** (`optimizer.test.ts`): gerar em memória ~1.500 itens sintéticos determinísticos (semente fixa; cartões com 2 a 8 revisões, `rating` 1–4, `deltaT` crescente) e afirmar que `bindingOptimize(items, null)` resolve com `validateFsrs6Params(result.params) === true` e números finitos em `lossBefore`/`lossAfter`. Timeout do teste 60 s.
- [ ] **Step 2: Rodar** `npx pnpm --filter @kioku/api test optimizer` — Expected: FAIL (módulo e dependência ausentes).
- [ ] **Step 3: Instalar** (`npx pnpm --filter @kioku/api add -E @open-spaced-repetition/binding@0.6.3`) e implementar `optimizer.ts`. Se a API do binding diferir do que está aqui, ajuste a chamada e registre o ajuste; a assinatura `OptimizeFn` não muda.
- [ ] **Step 4: Rodar** o teste — Expected: PASS. Depois `npx pnpm --filter @kioku/api build` e confirmar que `dist/server.mjs` não contém o código do `.node` (o binding está como `external`) e que o build segue passando.
- [ ] **Step 5: Commit** `feat(api): porta de otimização FSRS sobre o binding nativo`

### Task 3: Execução da otimização por usuário (api)

**Files:**
- Modify: `apps/api/src/db/schema.ts` (tabela `fsrsRuns`), `apps/api/drizzle/` (migração gerada por `npx pnpm --filter @kioku/api db:generate`)
- Create: `apps/api/src/fsrs/run-optimizations.ts`, `apps/api/src/fsrs/run-optimizations.test.ts`

**Interfaces:**
- Consumes: `buildFsrsItems`, `isEligibleForOptimization`, `validateFsrs6Params` (core); `OptimizeFn` (Task 2); `Db`; padrão de teste com PGlite de `run-reminders.test.ts`.
- Produces:
  - tabela `fsrs_runs(id text pk, user_id text, ran_at ms, review_count integer, loss_before double, loss_after double, applied boolean, params_before jsonb, params_after jsonb)` com índice `(user_id, ran_at)`
  - `runOptimizations(db: Db, now: number, optimize: OptimizeFn): Promise<{ users: number; applied: number; skipped: number; failed: number }>` — para cada usuário com linha em `settings`: conta `review_logs`; soma as revisões da última execução `applied = true` (0 se não houve) para obter `reviewsSinceLastApplied`; se elegível, monta os itens, chama `optimize`; registra sempre uma linha em `fsrs_runs`; se `lossAfter < lossBefore` e os pesos são válidos, atualiza `settings.fsrs_params`, `updated_at = now` e `seq = nextval('sync_seq')`, `applied = true`. Exceção do `optimize` conta em `failed`, registra `applied = false` e segue para o próximo usuário.

- [ ] **Step 1: Testes que falham** (`optimize` falso injetado; revisões inseridas direto em `review_logs`): (a) 999 revisões → `skipped: 1`, nenhuma linha em `fsrs_runs`, `settings` intacto; (b) 1.000 revisões e `optimize` melhora → pesos gravados, `seq` maior que antes, `updated_at = now`, linha `applied = true`; (c) `lossAfter >= lossBefore` → `applied = false`, `settings` intacto; (d) pesos com 20 valores ou NaN → `applied = false`; (e) segunda execução com só 100 revisões novas desde a aplicada → pulada; com 500 novas → roda; (f) usuário A falha (exceção) e usuário B é otimizado: `failed: 1, applied: 1`; (g) `params_before` guarda os pesos anteriores.
- [ ] **Step 2: Rodar** `npx pnpm --filter @kioku/api test run-optimizations` — Expected: FAIL.
- [ ] **Step 3: Implementar** o esquema, gerar a migração e `runOptimizations`.
- [ ] **Step 4: Rodar** o teste e `npx pnpm --filter @kioku/api typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): execução automática da otimização FSRS por usuário`

### Task 4: Rota do cron e agendamento (api)

**Files:**
- Create: `apps/api/src/routes/fsrs.ts`, `apps/api/src/routes/fsrs.test.ts`
- Modify: `apps/api/src/app.ts` (`AppDeps` ganha `fsrs?: { cronSecret: string; optimize: OptimizeFn; now?: () => number }`; monta `fsrsRunRoute(deps.db, deps.fsrs)` junto de `pushRunRoute`, antes do grupo protegido), `apps/api/src/server.ts` (injeta `bindingOptimize` e o `cronSecret` já lido de `CRON_SECRET`), `vercel.json` (cron `fsrs-optimize`, `"schedule": "0 4 * * 0"`, `"path": "/api/fsrs/run"`, `"requestMethod": "GET"`)

**Interfaces:**
- Consumes: `runOptimizations`; `bearerMatches` (o mesmo helper de `routes/push.ts`; exportá-lo se hoje é privado).
- Produces: `fsrsRunRoute(db: Db, fsrs: AppDeps['fsrs']): Hono` com `GET|POST /fsrs/run`: sem `fsrs` configurado → 503 `{ error: 'fsrs_not_configured' }`; sem bearer válido → 401 `{ error: 'unauthorized' }`; sucesso → 200 com o resultado de `runOptimizations`; exceção inesperada → 500 `{ error: 'server' }` (log com `errorTag`, nunca o erro cru).

- [ ] **Step 1: Testes que falham** em `fsrs.test.ts` (padrão de `push.test.ts`): 401 sem segredo e com segredo errado; 503 sem configuração; 200 com o JSON do resultado quando o segredo confere (com `optimize` falso).
- [ ] **Step 2: Rodar** `npx pnpm --filter @kioku/api test fsrs` — Expected: FAIL.
- [ ] **Step 3: Implementar** a rota, a fiação em `app.ts`/`server.ts` e o cron em `vercel.json`.
- [ ] **Step 4: Rodar** `npx pnpm --filter @kioku/api test` e `typecheck` — Expected: tudo verde.
- [ ] **Step 5: Commit** `feat(api): rota e cron semanal da otimização FSRS`

### Task 5: Aparelho preserva as datas quando só os pesos mudam (data)

**Files:**
- Modify: `packages/data/src/cards.ts` (`rebuildCardState`), `packages/data/src/cards.test.ts`

**Interfaces:**
- Consumes: `getSettings`, `schedulerFor`, `buildRow` (já existentes em `cards.ts`).
- Produces: comportamento novo de `rebuildCardState(ctx)`: guarda em `meta` a chave `fsrsParamsKey` com `JSON.stringify(settings.fsrsParams)` da última reconstrução. Se a chave existe e é **diferente** da atual, as linhas reconstruídas mantêm a `due` das linhas antigas do mesmo `id` (memória refeita, `due` preservada); se é igual ou ausente, comportamento atual. Ao final grava a chave atual. Linhas sem correspondência antiga usam a `due` reconstruída.

- [ ] **Step 1: Testes que falham** em `cards.test.ts`: (a) com um cartão revisado, trocar `fsrsParams` (via `saveSettings`) e chamar `rebuildCardState`: `memory.stability` muda e `due`/`isNew`/`active` ficam iguais; (b) segunda reconstrução com os mesmos pesos: igual ao comportamento atual (`due` reconstruída); (c) mudar só `targetRetention` (pesos iguais) não preserva `due` (comportamento atual); (d) cartão sem linha antiga usa a `due` reconstruída; (e) primeira reconstrução do aparelho (sem chave em `meta`) não preserva nada.
- [ ] **Step 2: Rodar** `npx pnpm --filter @kioku/data test cards` — Expected: FAIL.
- [ ] **Step 3: Implementar** dentro da transação existente de `rebuildCardState`; incluir `db.meta` nas tabelas da transação.
- [ ] **Step 4: Rodar** `npx pnpm --filter @kioku/data test` e `typecheck` — Expected: tudo verde (a suíte inteira, pois o sync chama `rebuildCardState`).
- [ ] **Step 5: Commit** `feat(data): reconstruir cartões com pesos novos sem mover as datas`

### Task 6: Prova na Vercel (PONTO DE PARADA — decisão do usuário)

**Files:** nenhum código novo; documentação em `docs/spec.md` §12 (bloco M4c).

- [ ] **Step 1: Parar e relatar** ao usuário: Tarefas 1–5 prontas e verdes localmente; falta provar na Vercel que o binding carrega na função com Node 24 (runtime da função e `CRON_SECRET` configurados), o que exige push e uma preview. Pedir o OK para enviar a branch e perguntar se a preview pode ser usada para chamar `GET /api/fsrs/run` com o segredo.
- [ ] **Step 2 (só após o OK):** conferir o log da função e a linha em `fsrs_runs`; se o binding não carregar, registrar a falha e parar.
- [ ] **Step 3:** escrever o bloco "M4c · implementado" em `docs/spec.md` com o que foi provado e o que não, e commitar.

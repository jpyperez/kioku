# M3a · Sequência na interface — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mostrar a sequência atual em Hoje, avisos de proteção/quebra, e uma tela de celebração (número subindo) ao cumprir a meta do dia, no fim da sessão.

**Architecture:** Um leitor novo em `@kioku/data` (`getStreakSummary`) deriva tudo dos `DayMark`s com o `computeStreak` do core (nada novo no banco, sync ou API). O web consome pelo `useLiveData`: Hoje ganha chama + aviso; `SessionEnd` ganha uma segunda etapa de celebração.

**Tech Stack:** TypeScript, Dexie (`@kioku/data`), React + TanStack Router + Tailwind v4 (`apps/web`), Vitest + Testing Library, Playwright. Texto da interface só em `apps/web/src/strings/pt-BR.ts`.

**Spec:** `docs/superpowers/specs/2026-12-02-m3a-sequencia-design.md` (regras de sequência: `docs/spec.md` §5).

## Global Constraints

- Interface em português; todo texto novo em `strings/pt-BR.ts` (`t.streak.*`), nunca literal em componente.
- Nada depende da nota dada em revisão (nenhuma prop/estado de celebração ou aviso recebe a nota).
- Sem mudança em Dexie schema, outbox, sync, API ou Ajustes. Sem dependência nova.
- Tokens do tema Washi (claro e escuro) via classes existentes (`text-accent`, `text-ink-muted`, `border-line`, `bg-surface-raised`); contraste AA. `h-dvh`/`dvh`, nunca `vh`, em telas novas de altura cheia.
- Animação respeita `prefers-reduced-motion` (já há regra global em `index.css`; o número final aparece direto).
- Imports sem extensão. Commits pequenos, **sem push**. Mensagem de commit termina com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- pnpm não está no PATH do bash: `export PATH="$PATH:/c/Users/Pedro/AppData/Roaming/npm"`. Verificações finais da tarefa: `pnpm lint`, `pnpm typecheck`, e o `pnpm test` do pacote tocado.

## Review Focus

- Primeiro dia de uso (nenhum `DayMark`): sequência 0, nenhum aviso, tira da semana sem dias "perdidos".
- Vários dias protegidos seguidos terminando ontem: aviso com contagem ("2 proteções"), não só uma.
- Dia perdido sem proteção: aviso "recomeça hoje" e `current` 0; ao cumprir a meta hoje o aviso some.
- Segunda sessão no mesmo dia (meta já cumprida antes): sem etapa de celebração.
- Meta cumprida na virada do dia (`dayRolloverHour`): "hoje" segue o dia de estudo, não o dia civil.

---

## File Structure

- Create `packages/data/src/streak.ts` (+ `streak.test.ts`): `getStreakSummary`.
- Modify `packages/data/src/index.ts`: exporta `getStreakSummary` e tipos.
- Create `apps/web/src/features/streak/flame.tsx`: SVG `Flame` (acesa/apagada).
- Create `apps/web/src/features/streak/streak-notice.tsx`: aviso de proteção/quebra.
- Create `apps/web/src/features/streak/streak-celebration.tsx` (+ test): tela da sequência subindo.
- Modify `apps/web/src/features/today/today-page.tsx` (+ test): chama no cabeçalho e aviso.
- Modify `apps/web/src/features/review/session-end.tsx` (+ test): etapa de celebração.
- Modify `apps/web/src/strings/pt-BR.ts`: `t.streak`.
- Modify `apps/web/tests/e2e/study-flow.spec.ts`: cruza a celebração.

---

### Task 1: Leitor `getStreakSummary` em `@kioku/data`

**Files:**
- Create: `packages/data/src/streak.ts`
- Test: `packages/data/src/streak.test.ts`
- Modify: `packages/data/src/index.ts`

**Interfaces:**
- Consumes: `computeStreak`, `metDaysFromMarks`, `toStudyDay`, `addDays`, `StudyDay`, `DayStatus` de `@kioku/core`; `getSettings(ctx)`; `ctx.db.dayMarks`; `createTestCtx` (`./test-utils`, relógio `ctx.set(ms)`/`ctx.advance(ms)`).
- Produces (exportar de `index.ts`):
  ```ts
  export type WeekDayStatus = DayStatus | 'none'
  export type StreakNotice = { kind: 'frozen'; days: number } | { kind: 'broken' }
  export interface StreakSummary {
    studyDay: StudyDay
    current: number            // sequência em vigor (inclui hoje se cumprido)
    before: number             // sequência sem contar hoje (N-1 na celebração)
    goalMetToday: boolean
    notice: StreakNotice | null
    week: { studyDay: StudyDay; status: WeekDayStatus }[]  // 7 itens, o último é hoje
  }
  export function getStreakSummary(ctx: Ctx): Promise<StreakSummary>
  ```

Regras (do desenho): `studyDay` de hoje por `toStudyDay(ctx.now(), settings.timezone, settings.dayRolloverHour)`. `current = computeStreak(met, today).current`; `before = computeStreak(met sem hoje, today).current`; `goalMetToday = met.has(today)`. `notice` é `null` se `goalMetToday`; senão olha o status de ontem no `days` do `computeStreak`: `frozen` → `{kind:'frozen', days}` com `days` = quantidade de dias `frozen` consecutivos terminando ontem; `missed` → `{kind:'broken'}`; qualquer outro → `null`. `week`: os 7 dias terminando hoje; status = `days.get(d)`, ou `'pending'` se for hoje e não houver entrada, ou `'none'` (dia antes do primeiro `DayMark`).

- [ ] **Step 1: Write the failing tests** em `streak.test.ts` (padrão de `summary.test.ts`: `createTestCtx()` com `saveSettings(ctx,{timezone:'UTC',dayRolloverHour:4,...})`; para criar dias cumpridos insira `DayMark`s direto com `ctx.db.dayMarks.put({ id, userId: LOCAL_USER_ID, studyDay, ... })` conferindo o tipo `DayMark` em `packages/core/src/types.ts`). Nomes e asserts:
  - `'sem nenhum DayMark: current 0, before 0, sem aviso, week de 7 dias com hoje pending e o resto none'`
  - `'3 dias cumpridos até ontem, hoje não: current 3, before 3, goalMetToday false, notice null'`
  - `'hoje cumprido: current 4, before 3, goalMetToday true'` (3 até ontem + hoje)
  - `'ontem protegido: notice {kind:"frozen", days:1}'` — sequência de 7 dias cumpridos gera a 1ª proteção (`freezeRequirement(1) = 7`); depois um dia sem marca é consumido como `frozen`; hoje não cumprido.
  - `'dois dias protegidos seguidos terminando ontem: notice {kind:"frozen", days:2}'` — 28 dias cumpridos acumulam 2 proteções (7 + 21), seguidos de 2 dias sem marca.
  - `'ontem perdido sem proteção: notice {kind:"broken"}, current 0'` — 2 dias cumpridos, lacuna de 2 dias, hoje não cumprido.
  - `'hoje cumprido depois de quebra: notice null, current 1, before 0'`
  - `'virada do dia: às 03:00 UTC com rollover 4 ainda é o dia anterior'` (fixe `ctx.set(Date.UTC(2026,0,5,3,0))` e confirme `studyDay === '2026-01-04'`).

- [ ] **Step 2: Run to verify fail**
Run: `cd packages/data && pnpm vitest run src/streak.test.ts` → FAIL (módulo `./streak` inexistente).

- [ ] **Step 3: Implement `getStreakSummary(ctx: Ctx): Promise<StreakSummary>` em `streak.ts`** e exportar de `index.ts` (`export type { StreakNotice, StreakSummary, WeekDayStatus } from './streak'` + `export { getStreakSummary } from './streak'`). Ler marcas com `ctx.db.dayMarks.toArray()` (filtrar `deletedAt` se o tipo `DayMark` tiver soft delete — conferir em `types.ts`/`daily-goal.ts`).

- [ ] **Step 4: Run to verify pass**
Run: `cd packages/data && pnpm vitest run src/streak.test.ts` → todos PASS; depois `pnpm test` em `packages/data` verde.

- [ ] **Step 5: Commit**
`git add packages/data/src/streak.ts packages/data/src/streak.test.ts packages/data/src/index.ts && git commit -m "feat(data): getStreakSummary (sequência, aviso e semana)"`

---

### Task 2: Hoje — chama, número e aviso

**Files:**
- Create: `apps/web/src/features/streak/flame.tsx`, `apps/web/src/features/streak/streak-notice.tsx`
- Modify: `apps/web/src/features/today/today-page.tsx`, `apps/web/src/strings/pt-BR.ts`
- Test: `apps/web/src/features/today/today-page.test.tsx`

**Interfaces:**
- Consumes: `getStreakSummary`, `StreakSummary`, `StreakNotice` (Task 1); `useLiveData`, `t`.
- Produces:
  - `export function Flame({ lit, className }: { lit: boolean; className?: string }): JSX.Element` — SVG decorativo (`aria-hidden`), `text-accent` quando `lit`, `text-ink-muted` quando apagada; sem biblioteca de ícones.
  - `export function StreakNotice({ notice }: { notice: NonNullable<StreakSummary['notice']> }): JSX.Element` — usa `t.streak.noticeFrozen(days)` / `t.streak.noticeBroken`, `role="status"`.
  - Strings: `t.streak = { label: (n: number) => ..., noticeFrozen: (days: number) => string, noticeBroken: string, ... }`. Textos: `noticeFrozen(1)` = "Uma proteção salvou sua sequência", `noticeFrozen(n>1)` = `${n} proteções salvaram sua sequência`; `noticeBroken` = "Sua sequência recomeça hoje"; `label(n)` = `${n} ${n === 1 ? 'dia seguido' : 'dias seguidos'}` (rótulo acessível da chama + número). Task 3 acrescenta o resto de `t.streak`.

Comportamento em Hoje: carregar `getStreakSummary` no mesmo `useLiveData` existente (`Promise.all`). No cabeçalho, ao lado do botão Editar, bloco com `Flame` + número (`aria-label={t.streak.label(current)}`); `lit = goalMetToday`; com `current === 0` não renderiza o número (só a chama apagada). O aviso (se houver) aparece abaixo do cabeçalho, acima do resumo, também quando não há baralhos.

- [ ] **Step 1: Write the failing tests** em `today-page.test.tsx` (use `makeTestCtx`, `renderApp`; para marcas, insira `DayMark`s com `ctx.db.dayMarks.put`, igual ao teste da Task 1; relógio do `makeTestCtx` — confira `apps/web/src/test-utils.ts`):
  - `'mostra a sequência atual com rótulo acessível'`: 3 dias cumpridos até ontem → elemento com nome `t.streak.label(3)`.
  - `'a chama fica apagada até a meta de hoje'` e `'acesa depois'`: asserte pela classe `text-accent` vs `text-ink-muted` no SVG, ou por `data-lit="true|false"` no wrapper (escolha `data-lit` e use-o).
  - `'sem nenhum dia: sem número, sem aviso'`.
  - `'aviso de proteção usada'`: ver cenário da Task 1 → `screen.getByText(t.streak.noticeFrozen(1))`.
  - `'aviso de quebra'` → `t.streak.noticeBroken`.
  - `'o aviso some quando a meta de hoje é cumprida'`.

- [ ] **Step 2: Run to verify fail**: `cd apps/web && pnpm vitest run src/features/today/today-page.test.tsx` → FAIL.
- [ ] **Step 3: Implement** `Flame`, `StreakNotice`, strings `t.streak` e a integração em `today-page.tsx` conforme acima.
- [ ] **Step 4: Run to verify pass**: o mesmo comando verde; `pnpm test` e `pnpm typecheck` em `apps/web` verdes; `pnpm lint` na raiz verde.
- [ ] **Step 5: Verificar no navegador** (`preview_start` do dev server do web; se precisar de dados, importe um backup JSON ou estude): chama no cabeçalho em claro e escuro, aviso legível, sem quebra de layout a 375px.
- [ ] **Step 6: Commit**: `git commit -m "feat(web): sequência e avisos na tela Hoje"` (adicione os arquivos tocados).

---

### Task 3: Celebração no fim da sessão

**Files:**
- Create: `apps/web/src/features/streak/streak-celebration.tsx`
- Test: `apps/web/src/features/streak/streak-celebration.test.tsx`; modify `apps/web/src/features/review/session-end.test.tsx`
- Modify: `apps/web/src/features/review/session-end.tsx`, `apps/web/src/strings/pt-BR.ts`

**Interfaces:**
- Consumes: `Flame` (Task 2); `getStreakSummary`/`StreakSummary` (Task 1); `useLiveData`; `Link` do TanStack Router.
- Produces:
  ```ts
  export function StreakCelebration(props: {
    before: number; current: number;
    week: StreakSummary['week'];
  }): JSX.Element
  ```
  Strings novas em `t.streak`: `continue: 'Continuar'`, `daysLabel: (n: number) => string` (reuse `label`), `weekdayShort` derivado de `Intl.DateTimeFormat('pt-BR',{weekday:'narrow',timeZone:'UTC'})` sobre o `studyDay` (sem lista de strings).

Comportamento do `StreakCelebration`: `Flame` acesa com `stamp-in`/pulso (reaproveite keyframes de `index.css` ou adicione um em `index.css`), número grande que começa em `before` e passa a `current` após ~600 ms (troca com animação de rolagem vertical por CSS); se `window.matchMedia('(prefers-reduced-motion: reduce)').matches`, começa direto em `current`. Texto acessível: um `role="status"` visualmente oculto (`sr-only`) com `t.streak.label(current)` — o valor final, sem esperar o timer. Tira da semana: 7 itens (`week`), cada um com a inicial do dia; `met` e `frozen` preenchidos (o `frozen` com contorno/ícone distinto para não depender só de cor), `pending`/`missed`/`none` vazios; o último é hoje (marcado).

Comportamento do `SessionEnd`: carregar `useLiveData(getStreakSummary)`. `celebrate = summary.goalMetNow && streak?.goalMetToday`. Estado `step: 'summary' | 'streak'`. Em `summary`: se `celebrate`, trocar o link "Voltar para Hoje" por um botão `t.streak.continue` que muda para `streak`; senão manter o link atual (`t.review.toToday`). Em `streak`: renderizar `StreakCelebration` com `before`, `current`, `week` e um `Link to="/"` com `t.streak.continue`. Segunda sessão no mesmo dia (`goalMetNow` false) nunca mostra a etapa.

- [ ] **Step 1: Write the failing tests.**
  - `streak-celebration.test.tsx` (Vitest `vi.useFakeTimers()`): `'começa no número anterior e passa ao atual depois do atraso'` (asserta que o número visível vai de `before` a `current` ao avançar 700 ms); `'com prefers-reduced-motion mostra direto o número atual'` (stub de `window.matchMedia`); `'o texto acessível já traz a sequência final'` (`t.streak.label(current)` presente de imediato); `'a tira tem 7 dias e marca met e frozen de forma distinta'`.
  - `session-end.test.tsx`: `'com goalMetNow e meta gravada: "Continuar" abre a sequência e o segundo "Continuar" volta para Hoje (href "/")'` (crie a revisão que grava o `DayMark` como no teste existente de "meta já cumprida" e passe `goalMetNow: true`); `'sem goalMetNow não há "Continuar": só "Voltar para Hoje"'` (os testes existentes já cobrem o link; mantenha-os verdes); `'segunda sessão no mesmo dia (goalMetNow false, meta já cumprida): sem etapa de celebração'`.
- [ ] **Step 2: Run to verify fail**: `cd apps/web && pnpm vitest run src/features/streak src/features/review/session-end.test.tsx`.
- [ ] **Step 3: Implement** `StreakCelebration`, strings e a etapa em `session-end.tsx`.
- [ ] **Step 4: Run to verify pass**: os comandos acima verdes; `pnpm test`, `pnpm typecheck` (web) e `pnpm lint` (raiz) verdes.
- [ ] **Step 5: Verificar no navegador**: estudar uma sessão até bater a meta; conferir a sequência subindo, a tira da semana em claro/escuro e a 375px; conferir com `prefers-reduced-motion` emulado.
- [ ] **Step 6: Commit**: `git commit -m "feat(web): celebração da sequência no fim da sessão"`.

---

### Task 4: E2E e fechamento

**Files:**
- Modify: `apps/web/tests/e2e/study-flow.spec.ts` (linhas ~55-60: após `Sessão concluída`, hoje clica em `Voltar para Hoje`)

- [ ] **Step 1: Adaptar o fluxo**: com a meta padrão (20 cartões ou zerar vencidos) a primeira revisão do dia fecha a meta, então após `Sessão concluída` clique em `Continuar`, confira a tela da sequência (número `1`, texto `1 dia seguido` — `t.streak.label(1)`), clique em `Continuar` (link para Hoje) e siga com `0 para revisar`. Confirme em Hoje o nome acessível `1 dia seguido`.
- [ ] **Step 2: Rodar** `pnpm test:e2e` na raiz (ou `cd apps/web && pnpm test:e2e`) → verde (inclui o trecho offline existente).
- [ ] **Step 3: Rodar tudo**: `pnpm lint && pnpm typecheck && pnpm test` na raiz → verde.
- [ ] **Step 4: Atualizar `docs/spec.md`**: em §12 acrescentar o parágrafo "M3a · Sequência na interface — implementado (2026-12-02)" com o entregue e o que sobrou (calendário, conquistas, metas nos Ajustes e M3b push).
- [ ] **Step 5: Commit**: `git commit -m "test(e2e): fluxo de estudo cruza a celebração da sequência" ` e outro `docs: M3a registrado no spec`.

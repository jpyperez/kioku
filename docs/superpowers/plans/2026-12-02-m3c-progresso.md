# M3c · Tela Progresso Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir a aba "Novo" por uma tela **Progresso** com heatmap de ~20 semanas (dia cumprido ou não) e as seis conquistas de constância.

**Architecture:** `getProgressSummary(ctx)` em `@kioku/data` (molde de `getStreakSummary`) lê `DayMark`s e a contagem do ReviewLog, reusa `computeStreak` e `evaluateAchievements` do core e não grava nada. A tela web só desenha o resultado via `useLiveData`.

**Tech Stack:** TypeScript, Dexie (fake-indexeddb nos testes), React 19, TanStack Router, Tailwind v4 com tokens, Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-m3c-progresso-design.md` (e `docs/spec.md` §5.4).

## Global Constraints

- Nenhuma recompensa depende da nota dada: só `DayMark` e contagem de `reviewLogs` (spec §1).
- Textos em português, centralizados em `apps/web/src/strings/pt-BR.ts`; cores só por tokens (`text-accent`, `bg-line/40`, `bg-surface-raised`…), claro e escuro.
- WCAG 2.2 AA: o estado de um dia não pode depender só de cor (forma/preenchimento + legenda em texto); alvos de toque ≥ 44 px onde houver interação.
- Altura de tela com `dvh`, nunca `vh`; telas seguem o padrão `mx-auto w-full max-w-2xl p-4` e `font-content` nos títulos.
- Imports sem extensão. Biome (`pnpm lint`) e `pnpm typecheck` verdes.
- Funciona offline; sem migração nem sync novo.
- Rodar testes por pacote (`pnpm --filter <pkg> exec vitest run <arquivo>`); o `pnpm test` da raiz pode falhar de forma intermitente no Windows.

## Review Focus

- Usuário novo, sem nenhum `DayMark` nem revisão: heatmap todo vazio, 0 conquistas, sem erro (Task 1 e 2).
- Hoje não cumprido não conta como dia perdido (`pending`) e não zera a sequência exibida (Task 1).
- Semana corrente incompleta: dias depois de hoje não aparecem como "perdidos" (Task 1, células `null`).
- Dia protegido (freeze) aparece diferente de dia cumprido e de dia vazio, e conta como protegido no resumo em texto (Task 1 e 2).
- Maior sequência histórica continua valendo depois de uma quebra: conquista de 7 dias permanece desbloqueada com sequência atual 0 (Task 1).

---

### Task 1: `getProgressSummary` em `@kioku/data` (+ catálogo de conquistas no core)

**Files:**
- Modify: `packages/core/src/achievements.ts` (exportar o catálogo)
- Modify: `packages/core/src/achievements.test.ts`
- Create: `packages/data/src/progress.ts`
- Create: `packages/data/src/progress.test.ts`
- Modify: `packages/data/src/index.ts`

**Interfaces:**
- Consumes (core): `computeStreak(met: Set<StudyDay>, today: StudyDay): StreakState` (campos `current`, `longest`, `days: Map<StudyDay, DayStatus>`), `metDaysFromMarks`, `toStudyDay`, `addDays`, `evaluateAchievements`, `AchievementId`; de `./streak`: o tipo `WeekDayStatus` (`DayStatus | 'none'`); `getSettings(ctx)`; teste: `createTestCtx`, `saveSettings`, `LOCAL_USER_ID` (como em `streak.test.ts`).
- Produces:
  - core: `export const ACHIEVEMENT_CATALOG: readonly { id: AchievementId; kind: 'streak' | 'reviews'; threshold: number }[]` (a mesma lista hoje privada, na mesma ordem; `evaluateAchievements` passa a usá-la).
  - data (`progress.ts`):
    ```ts
    export const PROGRESS_WEEKS = 20
    export interface ProgressDay { studyDay: StudyDay; status: WeekDayStatus }
    export interface ProgressAchievement {
      id: AchievementId
      kind: 'streak' | 'reviews'
      threshold: number
      /** maior sequência (kind streak) ou total de revisões (kind reviews) */
      value: number
      unlocked: boolean
    }
    export interface ProgressSummary {
      studyDay: StudyDay
      current: number
      longest: number
      totalReviews: number
      /** PROGRESS_WEEKS colunas (semanas, domingo→sábado, a última contém hoje); cada coluna tem 7 células, `null` depois de hoje. */
      weeks: (ProgressDay | null)[][]
      achievements: ProgressAchievement[]
    }
    export async function getProgressSummary(ctx: Ctx): Promise<ProgressSummary>
    ```
    exportados também por `packages/data/src/index.ts` (`export type {...}` e `export { getProgressSummary, PROGRESS_WEEKS }`).

- [ ] **Step 1: Test do catálogo (core)** em `achievements.test.ts`: `ACHIEVEMENT_CATALOG.map(a => a.id)` é `['streak-7','streak-30','streak-100','streak-365','reviews-1000','reviews-10000']` e os limiares são `[7,30,100,365,1000,10000]`.
- [ ] **Step 2: Rodar e ver falhar:** `pnpm --filter @kioku/core exec vitest run src/achievements.test.ts` → FAIL (export inexistente).
- [ ] **Step 3: Exportar `ACHIEVEMENT_CATALOG`** em `achievements.ts` (renomear a constante privada, sem mudar valores) e usá-la em `evaluateAchievements`.
- [ ] **Step 4: Rodar:** mesmo comando → PASS (inclui os testes antigos).
- [ ] **Step 5: Escrever `progress.test.ts`** com o `setup` de `streak.test.ts` (hoje = `'2026-01-20'`, terça; fuso UTC; `meet(offsets)`; adicione `logs(n)` que insere `n` linhas em `ctx.db.reviewLogs` com `id` únicos, `userId: LOCAL_USER_ID`, `studyDay` qualquer). Casos (nomes e asserts):
  - `sem dados`: `weeks` tem 20 colunas de 7; última coluna tem hoje com status `'pending'`; `current 0`, `longest 0`, `totalReviews 0`; `achievements` tem 6 itens, todos `unlocked: false`.
  - `domingo a sábado e dias futuros nulos`: hoje é terça, então a última coluna é `[dom, seg, ter, null, null, null, null]` e `weeks[0][0]` é o domingo 19 semanas antes do domingo da semana de hoje (`'2025-09-07'`).
  - `dias cumpridos e protegidos`: `meet(range(-14,-8))` (7 dias, ganha 1 proteção) e `meet(range(-6,-1))`: o dia `-7` fica `'frozen'`, `-8` e `-6` ficam `'met'`, o dia `-15` e anteriores `'none'` e hoje `'pending'`; `current` é 13.
  - `quebra`: `meet(range(-20,-14))` (7 dias, ganha 1 proteção) e nada depois: `-13` fica `'frozen'`, `-12` fica `'missed'`; `current 0`, `longest 7` e `achievements` contém `streak-7` com `unlocked: true` e `value 7`.
  - `total de revisões`: `logs(1000)` → `reviews-1000` desbloqueada com `value 1000`; `reviews-10000` bloqueada com `value 1000`.
  - `hoje cumprido`: a célula de hoje é `'met'` e `current` inclui hoje.
- [ ] **Step 6: Rodar e ver falhar:** `pnpm --filter @kioku/data exec vitest run src/progress.test.ts` → FAIL (módulo inexistente).
- [ ] **Step 7: Implementar `getProgressSummary`** em `progress.ts`. Abordagem: mesmo cálculo de `today`/`state` do `getStreakSummary`; dia da semana de um `StudyDay` via `new Date(Date.UTC(y, m-1, d)).getUTCDay()` (0 = domingo); início da grade = domingo da semana de hoje menos `(PROGRESS_WEEKS-1)*7` dias; status de cada célula `state.days.get(d) ?? (d === today ? 'pending' : 'none')`, `null` se `d > today` (comparação de strings ISO); `totalReviews = await ctx.db.reviewLogs.count()`; `achievements` = `ACHIEVEMENT_CATALOG` mapeado com `value`/`unlocked` (usar `evaluateAchievements({ longestStreak, totalReviews })` para `unlocked`).
- [ ] **Step 8: Exportar em `index.ts`** (ordem alfabética como o resto do arquivo).
- [ ] **Step 9: Rodar:** `pnpm --filter @kioku/data exec vitest run src/progress.test.ts` e `pnpm --filter @kioku/data typecheck` → PASS.
- [ ] **Step 10: Commit:** `git add packages/core packages/data && git commit -m "feat(data): getProgressSummary com grade de semanas e conquistas"` (com a linha `Co-Authored-By` do ambiente).

---

### Task 2: Página Progresso e rota `/progresso`

**Files:**
- Create: `apps/web/src/features/progress/progress-page.tsx`
- Create: `apps/web/src/features/progress/progress-page.test.tsx`
- Modify: `apps/web/src/strings/pt-BR.ts` (novo bloco `progress` e `nav.progress`)
- Modify: `apps/web/src/router.tsx` (rota `/progresso`)

**Interfaces:**
- Consumes: `getProgressSummary`, `ProgressSummary`, `ProgressAchievement` de `@kioku/data`; `ctx`, `useLiveData` de `../../data/app-data` (como em `today-page.tsx`, com `{ refreshMs: 30_000 }`); `Flame`/`Snowflake` de `../streak/*` se úteis; testes: `renderApp(path, ctx?)` de `../../test-render`, `makeTestCtx` de `../../test-utils`, `saveSettings`/`LOCAL_USER_ID` como em `today-page.test.tsx`.
- Produces: `export function ProgressPage()`; strings `t.nav.progress = 'Progresso'` e `t.progress` com ao menos: `title: 'Progresso'`, `heatmapHeading` (ex.: "Últimas 20 semanas"), `legend: { met: 'Cumprido', frozen: 'Protegido', none: 'Sem estudo' }`, `heatmapLabel(met, frozen)` (frase lida por leitor de tela), `summary(current, longest)`, `achievementsHeading: 'Conquistas'`, `achievementName(id)` (ex.: "7 dias seguidos", "1.000 revisões"), `achievementProgress(value, threshold)`, `unlocked: 'Conquistada'`; rota `/progresso` com `<h1>` = `t.progress.title`.

- [ ] **Step 1: Escrever `progress-page.test.tsx`** (`renderApp('/progresso', ctx)`):
  - `usuário novo`: heading nível 1 `t.progress.title`; heatmap presente (`role="img"` com nome `t.progress.heatmapLabel(0, 0)`); 6 conquistas, nenhuma com `t.progress.unlocked`; mostra `achievementProgress(0, 7)` para a de 7 dias.
  - `com histórico`: com `ctx.db.dayMarks` de 7 dias seguidos (padrão do `setup` de `today-page.test.tsx`/`streak.test.ts`), a conquista "7 dias seguidos" aparece com `t.progress.unlocked` e o `heatmapLabel` conta 7 cumpridos.
  - `protegido`: um dia salvo por proteção entra na contagem de `frozen` do `heatmapLabel`.
- [ ] **Step 2: Rodar e ver falhar:** `pnpm --filter @kioku/web exec vitest run src/features/progress` → FAIL.
- [ ] **Step 3: Strings** em `pt-BR.ts` conforme Interfaces (`nav.progress` entra agora; **não** remover `nav.new` ainda, a Task 3 cuida).
- [ ] **Step 4: Implementar `ProgressPage`.** Cabeçalho (`h1` + `summary`: sequência atual e maior sequência). Heatmap: `role="img"` com `aria-label={t.progress.heatmapLabel(...)}`; 20 colunas × 7 linhas (CSS grid de colunas, células ~12–16 px com gap), células `aria-hidden` e `title` com o dia formatado; cumprido = preenchido `bg-accent`, protegido = só contorno `border-accent`, sem estudo/perdido = `bg-line/40`, hoje com anel; `null` = célula invisível; legenda em texto abaixo com as três formas. Conquistas: lista de carimbos (círculo/selo); desbloqueada em `accent` + `t.progress.unlocked`; bloqueada apagada (`text-ink-muted`, `opacity`) com `achievementProgress(value, threshold)` e uma barra decorativa `aria-hidden`. Estado de carregamento igual ao da Hoje (`t.common.loading`).
- [ ] **Step 5: Rota** em `router.tsx`: `progressRoute` com `path: '/progresso'`, `component: ProgressPage`, incluída em `routeTree`.
- [ ] **Step 6: Rodar:** `pnpm --filter @kioku/web exec vitest run src/features/progress` e `pnpm --filter @kioku/web typecheck` → PASS.
- [ ] **Step 7: Verificar no navegador** (preview do app em `/progresso`, tema claro e escuro, largura de celular 375 px): heatmap legível, sem rolagem horizontal, legenda visível; erros de console vazios. Descrever o que viu.
- [ ] **Step 8: Commit:** `git add apps/web && git commit -m "feat(web): tela Progresso com heatmap e conquistas"`.

---

### Task 3: Trocar a aba "Novo" por "Progresso" e atualizar testes e docs

**Files:**
- Modify: `apps/web/src/shell/app-shell.tsx` (item da navegação)
- Modify: `apps/web/src/strings/pt-BR.ts` (remover `nav.new`)
- Modify: `apps/web/src/shell/app-shell.test.tsx`
- Modify: `apps/web/src/router.test.tsx`
- Modify: `apps/web/tests/e2e/study-flow.spec.ts`
- Modify: `docs/spec.md` (§12: bloco M3c)

**Interfaces:**
- Consumes: rota `/progresso` e `t.nav.progress` (Task 2); botão `t.decks.addNote` (`'+ Nota'`) na página do baralho, que leva a `/nota/novo?deck=<id>`.
- Produces: navegação `Hoje · Baralhos · Progresso · Ajustes`; a rota `/nota/novo` continua existindo.

- [ ] **Step 1: Ajustar testes primeiro.** `app-shell.test.tsx`: trocar `t.nav.new` por `t.nav.progress` na lista dos 4 destinos. `router.test.tsx`: manter `/nota/novo` e acrescentar `/progresso` (h1 = `t.progress.title`). E2E `study-flow.spec.ts` (linha ~40): em vez de `nav ... 'Novo'`, abrir o baralho (`page.getByRole('link', { name: /Inglês/ }).click()`) e clicar no link `+ Nota` (`getByRole('link', { name: '+ Nota' })`), mantendo o resto do fluxo; depois de salvar a nota, voltar com `nav` → "Hoje" como já faz.
- [ ] **Step 2: Rodar e ver falhar:** `pnpm --filter @kioku/web exec vitest run src/shell src/router.test.tsx` → FAIL (`t.nav.progress` ainda não está na navegação).
- [ ] **Step 3: Trocar o item** em `app-shell.tsx`: `{ to: '/progresso', label: t.nav.progress, exact: false }` no lugar de `/nota/novo`, na posição entre Baralhos e Ajustes; remover `new` de `strings/pt-BR.ts` (confira com `pnpm --filter @kioku/web typecheck` que nada mais o usa).
- [ ] **Step 4: Rodar:** `pnpm --filter @kioku/web exec vitest run` (todos os testes do web) e `pnpm --filter @kioku/web typecheck` → PASS.
- [ ] **Step 5: E2E:** `pnpm test:e2e` → PASS (se o ambiente não rodar Playwright, dizer isso no relatório, sem declarar como verificado).
- [ ] **Step 6: Docs.** Em `docs/spec.md` §12, acrescentar um bloco "M3c · Progresso — implementado (2026-12-02)" no formato dos M3a/M3b: o que foi entregue (tela Progresso no lugar da aba Novo, heatmap de 20 semanas, conquistas sem data de desbloqueio) e o que segue aberto (retenção e previsão no M4; meta já estava nos Ajustes). Ajustar a linha "Falta" do M3a se ela ainda listar calendário/conquistas.
- [ ] **Step 7: Lint e commit:** `pnpm lint` → verde; `git add apps/web docs && git commit -m "feat(web): aba Progresso no lugar de Novo"`.

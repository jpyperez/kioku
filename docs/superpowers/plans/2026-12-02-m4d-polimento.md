# M4d · Polimento de design (Apple) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cartão de revisão que cresce com pouco texto, fontes legíveis de japonês/coreano/hebraico/grego (offline em camadas) e os fundamentos de design da Apple (toque 44px, tamanho de texto do sistema, barra inferior com ícones e material, contraste/transparência reduzidos), sem mudar o tema Washi/Sumi.

**Architecture:** Tudo em `apps/web`. O tamanho do cartão é uma função pura (`cardTextSize`) que escolhe uma classe; as fontes de escrita são `@font-face` escritos à mão a partir das fatias do Fontsource (cada um com seu `unicode-range`), pré-cacheadas só as fatias do orçamento e o resto por uma rota `CacheFirst` no service worker; o restante é CSS/Tailwind e dois componentes novos de ícones.

**Tech Stack:** React, Tailwind v4, Vite + vite-plugin-pwa (injectManifest), workbox, Vitest + Testing Library, Biome. Comandos com `npx pnpm`.

**Spec:** `docs/superpowers/specs/2026-12-02-m4d-polimento-design.md`

## Global Constraints

- Tema, cores e serifado do conteúdo **inalterados**; `src/theme/contrast.test.ts` segue verde; componentes só usam tokens semânticos (`--k-*`).
- Sem gestos novos, sem bottom sheets, sem animações novas. Animações existentes ficam como estão.
- Textos de interface em `src/strings/pt-BR.ts`.
- Tamanho mínimo de toque: 44px (`min-h-11 min-w-11`); o `sm` do `Button` passa de 40px para 44px.
- Texto secundário nunca abaixo de 12px; nada de `px` fixo em tamanho de fonte.
- Pilha de conteúdo: Source Serif 4, Noto Sans JP, Noto Sans KR, Noto Serif Hebrew, fonte do sistema. Cada Noto só cobre o seu bloco (latim, dígitos e pontuação ficam no Source Serif 4).
- Pré-cache de fontes: meta de ~5 MB (não é falha de teste); kana, hangul comum (~2.350 sílabas + jamos) e hebraico completo ficam pré-cacheados; o resto entra por cache de execução.
- Fonte da UI: `-apple-system` primeiro, Inter de reserva.
- `black-translucent` na barra de status **não** entra por padrão (decisão do usuário depois de testar no iPhone).
- A barra inferior continua em fluxo (não vira overlay), com `env(safe-area-inset-bottom)`; pull-to-refresh não pode quebrar.

## Review Focus

1. Cartão com 1 caractere na frente e 1 no verso (os dois no tamanho máximo) numa tela de 320×568: rola, não corta.
2. Texto vazio, só espaços ou só marcação (`**`, `$$`) não quebra e usa o tamanho padrão.
3. Hangul decomposto (jamos separados, NFD), emoji composto e acento combinado contam como **um** caractere.
4. Cartão misto "あ (a)": a letra latina continua no Source Serif 4 (nenhum `@font-face` Noto cobre U+0020–007E).
5. Sem rede e sem a fatia no cache: o glifo cai na fonte do sistema, sem texto invisível (`font-display: swap`).

## File Structure

- Create `apps/web/src/features/review/card-text-size.ts` (+ `.test.ts`): `cardTextSize` e `cardTextClass`.
- Modify `apps/web/src/features/review/review-page.tsx`: aplica o tamanho e usa `CloseIcon`.
- Modify `apps/web/src/fonts.css`, `apps/web/src/theme/tokens.css` (pilhas), `apps/web/vite.config.ts`, `apps/web/src/sw.ts`, `apps/web/package.json`; test `apps/web/src/vite-config.test.ts` e novo `apps/web/src/fonts.test.ts`.
- Modify `apps/web/src/ui/button.tsx`, `apps/web/src/index.css`, `apps/web/src/features/review/grade-buttons.tsx`, `apps/web/src/features/today/today-page.tsx`; test novo `apps/web/src/theme/apple-foundations.test.ts`, `apps/web/src/ui/button.test.tsx`.
- Create `apps/web/src/ui/icons.tsx`; modify `apps/web/src/shell/app-shell.tsx` (+ `app-shell.test.tsx`).
- Modify `docs/spec.md` §12 (bloco M4d).

---

### Task 1: Cartão adaptativo

**Files:**
- Create: `apps/web/src/features/review/card-text-size.ts`
- Test: `apps/web/src/features/review/card-text-size.test.ts`
- Modify: `apps/web/src/features/review/review-page.tsx:98-116`, `apps/web/src/features/review/review-page.test.tsx`

**Interfaces:**
- Produces: `type CardTextSize = 'huge' | 'large' | 'medium' | 'base'`; `cardTextSize(source: string): CardTextSize`; `cardTextClass(size: CardTextSize): string` (classes Tailwind; `base` devolve `''`).

- [ ] **Step 1: Escrever os testes (`card-text-size.test.ts`)** com estes casos, como `it`:
  - `'파'` → `huge`; `'あい'` → `huge`; `'こんにちは'` (5) → `large`; `'あ (a)'` (5) → `large`; 12 caracteres → `large`; 13 a 40 → `medium`; 41 → `base`.
  - 2 e 3 linhas de 4 caracteres → `huge`/`large` conforme a **linha mais longa**; 4 linhas → `base`; total acima de 40 em várias linhas → `base`.
  - `'**olá**'`, `` '`ab`' ``, `'$x$'` e `'[oi](https://a.b)'` contam só o texto visível (`olá` → `huge`).
  - Bloco de código (```` ``` ````), `$$` em bloco, lista (`- a`, `1. a`) e imagem (`![](x)`) → `base`.
  - `''`, `'   '`, `'**'` → `base` (sem lançar).
  - Hangul decomposto `'한'` e emoji composto `'👨‍👩‍👧'` contam 1 → `huge`.
  - `cardTextClass('base')` é `''`; as outras três contêm `text-center` e um `text-[clamp(`.

- [ ] **Step 2: Rodar e ver falhar:** `npx pnpm --filter @kioku/web test -- card-text-size` → FAIL (módulo inexistente).

- [ ] **Step 3: Implementar `card-text-size.ts`.** `cardTextSize` primeiro devolve `base` se achar bloco de código/`$$`/lista/imagem; depois tira marcação inline (`**`, `*`, `_`, crases, `$`, `[texto](url)`→`texto`), separa em linhas não vazias; `base` se houver mais de 3 linhas ou mais de 40 caracteres no total; senão faixa pela linha mais longa (≤4 `huge`, ≤12 `large`, ≤40 `medium`). Contar com `Intl.Segmenter` (granularidade `grapheme`, locale `und`); sem ele, normalizar NFC e usar `Array.from`. `cardTextClass`: `huge` → `text-center leading-tight text-[clamp(3.5rem,22vw,6rem)]`; `large` → `text-center leading-tight text-[clamp(2rem,12vw,3rem)]`; `medium` → `text-center text-[clamp(1.5rem,8vw,2rem)]`.

- [ ] **Step 4: Rodar e ver passar** (mesmo comando) → PASS.

- [ ] **Step 5: Integrar em `review-page.tsx`.** Cada lado usa `cardTextSize` do seu próprio `source` e passa `cardTextClass(...)` no `className` do `RichText` (a frente continua com `opacity-60` quando respondida). Teste novo em `review-page.test.tsx`: um cartão `front: '파'` renderiza o texto dentro de um elemento com classe `text-center`; um cartão `front: 'frente 0'` (7 caracteres, `large`) também, e um com 41+ caracteres não; o contêiner `.review-card` mantém `overflow-y-auto`.

- [ ] **Step 6: Rodar** `npx pnpm --filter @kioku/web test -- review-page card-text-size` → PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/review
git commit -m "feat(web): cartão de revisão cresce quando há pouco texto"
```

---

### Task 2: Fontes de escrita (japonês, coreano, hebraico) e cache

**Files:**
- Modify: `apps/web/package.json`, `apps/web/src/fonts.css`, `apps/web/src/theme/tokens.css:21-23`, `apps/web/vite.config.ts`, `apps/web/src/sw.ts`
- Test: `apps/web/src/fonts.test.ts` (novo), `apps/web/src/vite-config.test.ts`

**Interfaces:**
- Produces: `injectManifestOptions.globIgnores` (lista de globs de fontes que **não** são pré-cacheadas); `--font-content-stack` e `--font-ui-stack` novas.

- [ ] **Step 1: Instalar** `@fontsource/noto-sans-jp`, `@fontsource/noto-sans-kr`, `@fontsource/noto-serif-hebrew` (ou as `@fontsource-variable/*` se o peso total ficar menor) e `workbox-strategies`, `workbox-expiration` em `apps/web`: `npx pnpm --filter @kioku/web add ...`.

- [ ] **Step 2: Escolher as fatias.** Listar `node_modules/@fontsource*/noto-*/` (arquivos `.woff2` e o CSS com `unicode-range` por fatia). Decidir, medindo o tamanho em bytes, quais fatias entram no pré-cache: kana (hiragana/katakana), hangul das sílabas mais comuns e jamos, hebraico completo. Se o total passar de ~5 MB, reduzir o hangul comum e mandar o resto para o cache de execução. Se o pacote não oferecer fatias por nome, usar as disponíveis; gerar subconjuntos próprios (`pyftsubset`) só se for indispensável, e então parar e avisar o usuário.

- [ ] **Step 3: Escrever o teste `fonts.test.ts`** lendo `src/fonts.css` e `src/theme/tokens.css` como texto: (a) todo `@font-face` Noto tem `unicode-range` e `font-display: swap`; (b) nenhum `unicode-range` de Noto inclui `U+0020-007E`, `U+0000-00FF` nem `U+0020`; (c) `--font-content-stack` lista, nesta ordem, `Source Serif 4 Variable`, `Noto Sans JP`, `Noto Sans KR`, `Noto Serif Hebrew`, e termina em `serif`; (d) `--font-ui-stack` começa por `-apple-system` e contém `Inter Variable`.

- [ ] **Step 4: Rodar e ver falhar:** `npx pnpm --filter @kioku/web test -- fonts` → FAIL.

- [ ] **Step 5: Implementar.** `fonts.css`: manter os imports atuais e acrescentar `@font-face` escritos à mão, copiados do CSS do Fontsource, só das fatias escolhidas, cada um com seu `unicode-range` (sem latim) e `font-display: swap`. Fatias do cache de execução também recebem `@font-face` (para o navegador baixar quando precisar), mas ficam fora do pré-cache: emitir esses `.woff2` num diretório reconhecível (por exemplo via `build.rollupOptions.output.assetFileNames` em `assets/fonts-lazy/`) e listar `'**/fonts-lazy/**'` em `globIgnores`. `tokens.css`: pilhas novas.

- [ ] **Step 6: Rota de cache de execução em `sw.ts`:** dentro de `registerHandlers`, `registerRoute(({ request }) => request.destination === 'font', new CacheFirst({ cacheName: 'kioku-fonts', plugins: [new ExpirationPlugin({ maxEntries: 80 })] }))`. Atualizar `vite-config.test.ts`: o teste existente de `globPatterns` continua; novo `it` confere que `injectManifestOptions.globIgnores` contém `'**/fonts-lazy/**'` e que `sw.ts` contém `CacheFirst` e `request.destination === 'font'`.

- [ ] **Step 7: Rodar** `npx pnpm --filter @kioku/web test -- fonts vite-config` → PASS. Rodar `npx pnpm --filter @kioku/web build` e somar os tamanhos dos `.woff2` pré-cacheados em `apps/web/dist` (anotar o total para o Task 5); conferir que os `fonts-lazy` **não** aparecem em `dist/sw.js` (`grep fonts-lazy apps/web/dist/sw.js` sem resultado).

- [ ] **Step 8: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml apps/web/src apps/web/vite.config.ts
git commit -m "feat(web): fontes para japonês, coreano e hebraico, offline em camadas"
```

---

### Task 3: Toque, tipografia e acessibilidade (CSS)

**Files:**
- Modify: `apps/web/src/ui/button.tsx:13`, `apps/web/src/index.css`, `apps/web/src/features/review/grade-buttons.tsx:27-28`, `apps/web/src/features/today/today-page.tsx:75`
- Test: `apps/web/src/ui/button.test.tsx` (novo), `apps/web/src/theme/apple-foundations.test.ts` (novo), ajustes em testes que falharem

**Interfaces:**
- Produces: classe CSS `.nav-bar` (usada no Task 4) definida em `index.css`.

- [ ] **Step 1: Escrever os testes.** `button.test.tsx`: `buttonClass('secondary', '', 'sm')` contém `min-h-11` e `min-w-11` e não contém `min-h-10`. `apple-foundations.test.ts` lê `src/index.css` como texto e confere: (a) `font: -apple-system-body` dentro de `@supports`; (b) `@media (prefers-reduced-transparency: reduce)` e `@media (prefers-contrast: more)`, ambos com `.nav-bar`; (c) existe regra de `h1` com `letter-spacing` negativo e `line-height` menor que 1.3; (d) `.nav-bar` tem `backdrop-filter`. `grade-buttons` (teste existente ou novo): o intervalo não tem `text-xs`.

- [ ] **Step 2: Rodar e ver falhar:** `npx pnpm --filter @kioku/web test -- button apple-foundations` → FAIL.

- [ ] **Step 3: Implementar.**
  - `button.tsx`: `sm` → `min-h-11 min-w-11 px-3 text-sm`.
  - `index.css`: `@supports (font: -apple-system-body) { html { font: -apple-system-body; font-family: var(--font-ui-stack); } }` (a base vira ~17px no iPhone; isso é esperado e faz toda a UI em `rem` seguir o tamanho de texto do sistema); `h1 { letter-spacing: -0.02em; line-height: 1.15 }`, `h2 { letter-spacing: -0.01em }`; `.nav-bar` com fundo `color-mix(in srgb, var(--k-surface-raised) 80%, transparent)` e `backdrop-filter: blur(20px) saturate(180%)`; em `prefers-reduced-transparency: reduce` fundo sólido `var(--k-surface-raised)` e sem filtro; em `prefers-contrast: more` fundo sólido e borda `var(--k-ink)`.
  - `grade-buttons.tsx` (intervalo) e `today-page.tsx` (contagens do baralho): `text-xs` → `text-sm`.

- [ ] **Step 4: Alturas fixas.** `grep -rn "h-\[\|style={{ height" apps/web/src --include=*.tsx`: qualquer altura fixa ao lado de texto vira `min-h-*`. (A busca do plano só achou barras de progresso decorativas, que ficam.) Conferir o `Button sm` em linhas apertadas a 320px: botões de nota (`grade-buttons`), barra do editor (`format-toolbar.tsx`) e a linha de edição de Hoje (`today-page.tsx`, modo editar) não podem quebrar.

- [ ] **Step 5: Rodar a suíte inteira do web:** `npx pnpm --filter @kioku/web test` → PASS (corrigir testes que dependiam de `text-xs`/`min-h-10`).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src
git commit -m "feat(web): toque de 44px, texto do sistema, transparência e contraste reduzidos"
```

---

### Task 4: Ícones e barra inferior

**Files:**
- Create: `apps/web/src/ui/icons.tsx`
- Modify: `apps/web/src/shell/app-shell.tsx:11-16,80-93`, `apps/web/src/features/review/review-page.tsx:55-61`
- Test: `apps/web/src/shell/app-shell.test.tsx`, `apps/web/src/features/review/review-page.test.tsx`

**Interfaces:**
- Consumes: classe `.nav-bar` do Task 3.
- Produces: em `ui/icons.tsx`, componentes `TodayIcon`, `DecksIcon`, `ProgressIcon`, `SettingsIcon`, `CloseIcon`, todos `(props: { className?: string }) => JSX.Element`, SVG inline `aria-hidden="true"`, `stroke="currentColor"`, traço ~1.75, sem preenchimento (estilo SF Symbols).

- [ ] **Step 1: Escrever os testes.** `app-shell.test.tsx`: cada link da barra tem um `svg[aria-hidden="true"]` e continua acessível pelo rótulo (`getByRole('link', { name: t.nav.today })`); a `nav` tem a classe `nav-bar`. `review-page.test.tsx`: o link de sair (`t.review.exit`) contém um `svg[aria-hidden]` e continua com `min-h-11`/`min-w-11`.

- [ ] **Step 2: Rodar e ver falhar:** `npx pnpm --filter @kioku/web test -- app-shell review-page` → FAIL.

- [ ] **Step 3: Implementar.** Criar os cinco ícones em `ui/icons.tsx`. Em `app-shell.tsx`, cada item da lista ganha `Icon`; o `Link` fica `flex-col` no celular (ícone sobre rótulo) e linha no desktop (`md:flex-row`); a `nav` usa `nav-bar` no lugar de `bg-surface-raised`, mantendo `border-t`, `pb-[max(env(safe-area-inset-bottom),12px)]` e o layout atual. `review-page.tsx`: trocar `<span aria-hidden>✕</span>` por `<CloseIcon />`.

- [ ] **Step 4: Rodar a suíte inteira do web e o typecheck:** `npx pnpm --filter @kioku/web test` e `npx pnpm --filter @kioku/web typecheck` → PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src
git commit -m "feat(web): barra inferior com ícones e material, ícone de sair na revisão"
```

---

### Task 5: Documentação e verificação final

**Files:**
- Modify: `docs/spec.md` (novo bloco "M4d" no §12, logo depois do M4c)
- Test: suíte completa

- [ ] **Step 1: Escrever o bloco M4d no `docs/spec.md` §12** com: o que foi entregue; o tamanho real do pré-cache de fontes medido no Task 2; a limitação de hanja (variante japonesa antes da coreana); como reativar `black-translucent` (trocar `apple-mobile-web-app-status-bar-style` em `apps/web/index.html` de `black` para `black-translucent` e conferir o `padding-top` de `env(safe-area-inset-top)`, sabendo que o texto da barra fica branco e pode sumir no tema claro); que a base de texto no iPhone passa a ser ~17px (Dynamic Type); a lista do que ficou para um M4e opcional (bottom sheets, gesto de voltar, título grande).

- [ ] **Step 2: Rodar tudo:** `npx pnpm test`, `npx pnpm typecheck`, `npx pnpm lint` (Biome) e `npx pnpm --filter @kioku/web build` → todos passam.

- [ ] **Step 3: Conferência no navegador** com `preview_start`: abrir um cartão de uma letra e um de vários parágrafos em largura de celular (375×812) e de 320×568, nos temas claro e escuro; confirmar o centralizado/tamanho, a barra inferior e o ✕. Registrar o que **não** foi verificável (iPhone real: Dynamic Type, barra de status, fontes sem rede).

- [ ] **Step 4: Commit**

```bash
git add docs/spec.md
git commit -m "docs: M4d entregue e como reativar a barra de status translúcida"
```

---

## Self-review (feito)

- **Cobertura do spec:** cartão adaptativo → T1; fontes + pré-cache seletivo + cache de execução + pilhas → T2; toque 44px, Dynamic Type, tracking, texto ≥12px, reduced-transparency/contrast → T3; ícones, barra translúcida em fluxo, ✕ → T4; barra de status (padrão inalterado, como reativar), medição, limitação de hanja → T5. Fonte da UI (`-apple-system`) → T2/T3.
- **Consistência de nomes:** `cardTextSize`/`cardTextClass`, `.nav-bar`, `globIgnores`, `fonts-lazy` iguais em todas as tarefas.
- **Proporção:** tarefas com assinaturas, valores do spec e asserções; sem corpos de função.
- **Observação:** com a barra em fluxo, o `backdrop-filter` quase não tem o que desfocar; o material é visual (cor com transparência). Virar overlay (conteúdo rolando por baixo) é opcional e fica para depois, pois exige `padding-bottom` acompanhando a altura da barra com Dynamic Type.

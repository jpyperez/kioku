# M1b · Interface Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar `apps/web`, uma PWA em português que o José Pedro instala no iPhone e usa offline para estudar de verdade (Baralhos, Editor, Revisão, Hoje, Fim da sessão, Ajustes com CSV e backup).

**Architecture:** SPA Vite + React sobre `@kioku/data` (a UI nunca toca o Dexie; leitura reativa por `observe*`/`liveQuery`, escrita por funções `Promise`). Tokens CSS em 3 camadas com `data-theme`/`data-mode` na raiz; componentes usam só tokens semânticos. Casca primeiro (PWA + HTTPS no iPhone), depois uma tela por tarefa.

**Tech Stack:** Vite, React 19, TypeScript estrito, TanStack Router, Tailwind v4 (`@tailwindcss/vite`), Radix (primitivos sem estilo), `vite-plugin-pwa`, Vitest + Testing Library + `fake-indexeddb`, Playwright, KaTeX, Biome.

**Spec:** `docs/superpowers/specs/2026-12-01-m1b-interface-design.md` (desenho aprovado; mockups das telas em `.superpowers/brainstorm/*/content/*.html`). Contexto: `docs/spec.md` §6–§8, `docs/superpowers/specs/2026-12-01-m1-offline-design.md`.

## Global Constraints

- TypeScript estrito como `tsconfig.base.json` (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`); Biome (`biome ci .`): aspas simples, sem ponto e vírgula, largura 100, LF. Imports **sem extensão**.
- Node 24 (`.nvmrc`), pnpm 10 (`packageManager`). Versões em `package.json` no mesmo estilo dos pacotes existentes (`~` para TypeScript/Vitest/Biome, `^` para o resto). **Conferir cada versão com `pnpm view <pacote> version` antes de gravar**; Vitest `~5.1.2` e Vite `^8.4.0` como em `packages/core`.
- UI em português; **todo texto visível sai de `apps/web/src/strings/pt-BR.ts`**, nunca literal em componente.
- A UI só importa de `@kioku/data` e `@kioku/core`; nunca `dexie` nem `db.*` em `apps/web/src` fora de `data/app-data.ts`.
- Componentes usam **só tokens semânticos** (`bg-surface`, `text-ink`…), nunca cor, fonte ou raio crus.
- Nada vem de CDN: fontes, KaTeX CSS e ícones empacotados. O app deve abrir sem rede depois da primeira carga.
- Markdown sem HTML cru; KaTeX com `trust: false`; links com `rel="noopener noreferrer"` e só `http(s):`/`mailto:`.
- Nenhum texto, cor ou efeito depende da **nota dada** (Errei/Difícil/Bom/Fácil).
- Nenhum handler de swipe horizontal; nada de `pushState` manual (só o roteador). Toques a <30 px das bordas nunca são tratados.
- Tela standalone no iOS: `viewport-fit=cover`, status bar `black` (**não** `black-translucent`), casca `100dvh` com uma só região de rolagem `data-scroll-root`, `overscroll-behavior-y: contain`, barra inferior com `padding-bottom: max(env(safe-area-inset-bottom), 12px)`.
- WCAG 2.2 AA nos dois temas; foco visível; alvos de toque ≥ 44 px; respeitar `prefers-reduced-motion`.
- Textos idênticos em qualquer tema futuro: o tema só muda o visual.
- CI (`.github/workflows/ci.yml`) continua `pnpm lint && pnpm typecheck && pnpm test`; cada tarefa deixa os três verdes.

## Review Focus

Entradas e condições que o desenho implica mas as tarefas de tela não exercitam sozinhas (cada uma tem o teste na tarefa dona):

1. **Markdown malicioso** (`<script>`, `<img onerror>`, `[x](javascript:…)`, `$\href{javascript:…}{x}$`) numa nota, na revisão e na prévia: nada executa, o texto aparece inofensivo. → Task 6.
2. **Cartão que deixa de existir durante a revisão** (nota/baralho apagado, `card_inactive`/`card_not_found`): a sessão pula o cartão sem erro na tela e não perde as revisões já gravadas. → Task 9.
3. **Dados vazios**: sem baralhos, baralho sem notas, fila zerada, `newPerDay = 0`: Hoje e Revisão mostram estado vazio útil, nunca tela em branco. → Tasks 5, 9, 10.
4. **Arquivo ruim na importação** (CSV com linhas inválidas, CSV em Windows-1252, backup JSON com `formatVersion` errado ou JSON quebrado): mensagem em português, **nada gravado** quando o backup é inválido; CSV mostra plano e erros antes de aplicar. → Task 11.
5. **Virada do dia com o app aberto** (passou das 4 h no fuso dos Ajustes, ou o app volta do segundo plano no dia seguinte): Hoje recalcula contagens e meta sem recarregar a página. → Task 3 (`useLiveData`) e Task 10.
6. **Texto digitado no Editor não se perde** quando salvar falha (`DataError`): campos mantidos e erro visível. → Task 7.

---

## File Structure

```
apps/web/
  package.json  tsconfig.json  vite.config.ts  index.html  playwright.config.ts
  public/icons/ (icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png)
  src/
    main.tsx                     # monta React, registra SW, pede storage.persist()
    router.tsx                   # TanStack Router: árvore de rotas
    strings/pt-BR.ts             # todos os textos
    data/app-data.ts             # ctx único + useLiveData
    theme/tokens.css             # 3 camadas, washi claro/escuro
    theme/theme-provider.tsx     # ThemeProvider, useTheme
    theme/slots.tsx              # ThemeIllustration, SessionCelebration
    ui/                          # Button, Sheet, Dialog, TextField… (Radix + tokens)
    shell/app-shell.tsx          # casca, navegação, data-scroll-root
    rich-text/rich-text.tsx      # Markdown + KaTeX + código, sanitizado
    features/decks/              # lista, notas do baralho
    features/editor/             # editor e prévia
    features/review/             # sessão, tela, atalhos, fim da sessão
    features/today/              # Hoje
    features/settings/           # ajustes, importar/exportar
  tests/e2e/                     # Playwright
```

Responsabilidade: `features/*` falam com `@kioku/data` via `data/app-data.ts`; `ui/` e `rich-text/` não sabem de dados.

---

### Task 1: Esqueleto de `apps/web`, strings e roteador

**Files:**
- Create: `apps/web/package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/router.tsx`, `src/strings/pt-BR.ts`, `src/test-setup.ts`
- Test: `apps/web/src/router.test.tsx`

**Interfaces:**
- Produces: `export const t` (objeto `as const` de strings, agrupado por tela: `t.nav`, `t.today`, `t.decks`, `t.editor`, `t.review`, `t.settings`, `t.errors`, `t.common`); `export const router` e `export const routeTree` em `router.tsx`; rotas `/`, `/baralhos`, `/baralhos/$deckId`, `/nota/novo` (search `deck?: string`), `/nota/$noteId`, `/revisao` (search `deck?: string`), `/ajustes`.

- [ ] **Step 1: Criar o pacote.** `@kioku/web`, `type: module`, `private`, scripts `dev`, `build`, `test` (`vitest run`), `typecheck` (`tsc --noEmit`). Dependências: `@kioku/core`, `@kioku/data` (`workspace:*`), `react`, `react-dom`, `@tanstack/react-router`. Dev: `vite`, `@vitejs/plugin-react`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `fake-indexeddb`, `typescript`, `@types/react`, `@types/react-dom`. `vite.config.ts` com `test: { environment: 'jsdom', setupFiles: ['src/test-setup.ts'] }` (o setup importa `fake-indexeddb/auto` e `@testing-library/jest-dom/vitest`). Rodar `pnpm install`.
- [ ] **Step 2: Escrever o teste que falha** em `router.test.tsx`: renderiza `<RouterProvider router={router} />` com `createMemoryHistory({ initialEntries: ['/baralhos'] })` e afirma que existe o texto `t.nav.decks`; repete para `/ajustes` (`t.nav.settings`), `/` (`t.nav.today`), `/revisao` e `/nota/novo` (cada um mostra um `<h1>` com o título provisório da rota).
- [ ] **Step 3: Rodar e ver falhar:** `pnpm --filter @kioku/web test` → FAIL (módulos inexistentes).
- [ ] **Step 4: Implementar** `strings/pt-BR.ts` (começar só com `nav`, `common`, títulos provisórios por tela), `router.tsx` com a árvore acima (`createRootRoute`, `createRoute`, `createRouter`; fábrica `createAppRouter(history?)` além do `router` padrão, para os testes) e `main.tsx`. Cada rota renderiza um placeholder com `<h1>`.
- [ ] **Step 5: Rodar:** `pnpm --filter @kioku/web test && pnpm typecheck && pnpm lint` → verdes.
- [ ] **Step 6: Commit** `feat(web): esqueleto, strings e rotas`.

### Task 2: Tokens Washi, tema claro/escuro, fontes e casca

**Files:**
- Create: `src/theme/tokens.css`, `src/theme/theme-provider.tsx`, `src/theme/slots.tsx`, `src/shell/app-shell.tsx`, `src/ui/button.tsx`, `src/fonts.css` (+ arquivos de fonte via `@fontsource-variable/*` ou `@fontsource/*`)
- Modify: `index.html`, `src/main.tsx`, `src/router.tsx` (rota raiz usa `AppShell`), `src/index.css` (Tailwind v4: `@import "tailwindcss"` e `@theme` mapeando os tokens semânticos)
- Test: `src/theme/theme-provider.test.tsx`, `src/shell/app-shell.test.tsx`

**Interfaces:**
- Produces: `type ThemeMode = 'system' | 'light' | 'dark'`; `ThemeProvider({ children })` aplica `data-theme="washi"` e `data-mode="light|dark"` em `document.documentElement`; `useTheme(): { mode: ThemeMode; setMode(m: ThemeMode): void; resolved: 'light' | 'dark' }`; preferência em `localStorage['kioku.theme']`, padrão `'system'` (segue `prefers-color-scheme`). `ThemeIllustration(): null` (A1 vazio) e `SessionCelebration({ studyDay?: string }): JSX.Element` (hanko; implementado de verdade na Task 10, aqui só o stub). `AppShell` com `<main data-scroll-root>`; navegação com destinos Hoje, Baralhos, Novo, Ajustes (`role="navigation"`, item atual com `aria-current="page"`).
- Tokens semânticos mínimos (valores dos mockups: papel `#f6efe0`, tinta `#2b2420`, linha `#cdbfa6`, acento `#b23a2e`; **escuro Sumi** nanquim com acento clareado e **contraste AA verificado**): `surface`, `surface-raised`, `ink`, `ink-muted`, `line`, `accent`, `accent-ink`, `focus`, `danger`; `font-content` (Source Serif 4 ou Literata, escolha sua), `font-ui` (Inter), `font-mono`; `radius-control`, `radius-card`.

- [ ] **Step 1: Testes que falham.** (a) `theme-provider.test.tsx`: sem preferência salva e `matchMedia('(prefers-color-scheme: dark)')` verdadeiro, `data-mode` vira `dark`; `setMode('light')` grava `kioku.theme = 'light'` e troca o atributo; `'system'` volta a seguir o sistema. (b) `app-shell.test.tsx`: renderiza os 4 destinos com textos de `t.nav`, o destino da rota atual tem `aria-current="page"`, e existe exatamente um elemento `[data-scroll-root]`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** tokens em 3 camadas (primitivos `--wa-*` → semânticos `--color-*` por `[data-theme=washi][data-mode=light|dark]` → uso nos componentes); o Tailwind expõe só os semânticos. Fontes empacotadas, `font-display: swap`. `AppShell`: barra inferior no celular (`pb-[max(env(safe-area-inset-bottom),12px)]`), barra lateral a partir de `md`; `Novo` leva a `/nota/novo`; casca `h-dvh overflow-hidden`, `main` com `overscroll-behavior-y: contain`. `index.html`: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, `theme-color` por esquema, `lang="pt-BR"`.
- [ ] **Step 4: Teste de contraste.** Em `src/theme/contrast.test.ts`, ler os valores semânticos dos dois modos (exportá-los de `tokens` em TS também, fonte única gerando o CSS, ou parsear o CSS) e afirmar razão ≥ 4.5 para `ink/surface`, `ink-muted/surface`, `accent-ink/accent`, e ≥ 3 para `focus/surface` e `line/surface`, nos dois modos. Falha primeiro, depois ajuste os valores escuros.
- [ ] **Step 5: Rodar tudo** (`pnpm --filter @kioku/web test`, `pnpm typecheck`, `pnpm lint`) → verdes.
- [ ] **Step 6: Commit** `feat(web): tokens Washi claro e escuro, fontes e casca`.

### Task 3: Camada de dados da UI e PWA

**Files:**
- Create: `src/data/app-data.ts`, `src/pwa/register.ts`, `public/icons/*`, `public/manifest` (gerado pelo plugin)
- Modify: `vite.config.ts` (plugin PWA), `index.html` (metas iOS), `src/main.tsx`
- Test: `src/data/app-data.test.tsx`, `src/pwa/register.test.ts`

**Interfaces:**
- Produces: `export const ctx: Ctx` (um `KiokuDb('kioku')` e `now: () => Date.now()`); `export function setCtxForTests(c: Ctx): void` (troca o ctx; só os testes usam); `useLiveData<T>(query: (ctx: Ctx) => Promise<T>): T | undefined` (assina `observe(ctx, query)`; **reassina ao voltar a aba para visível** (`visibilitychange`) para recalcular o que depende do relógio; devolve `undefined` até a primeira leitura; cancela a assinatura ao desmontar). `requestPersistentStorage(): Promise<boolean>` (chama `navigator.storage.persist()` se existir; nunca lança).
- Consumes: `observe`, `KiokuDb`, `Ctx` de `@kioku/data`.

- [ ] **Step 1: Testes que falham.** (a) `useLiveData(listDecks)` com `createTestCtx`-equivalente (um `Ctx` com `new KiokuDb('t-' + n)`): começa `undefined`, depois lista vazia; após `createDeck`, rerenderiza com o baralho. (b) Reassinatura: contar chamadas a `query`; disparar `document.dispatchEvent(new Event('visibilitychange'))` com `visibilityState = 'visible'` aumenta a contagem em 1. (c) `requestPersistentStorage` devolve `false` sem lançar quando `navigator.storage` não existe e `true` quando `persist` resolve `true`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** os três itens acima. PWA: `vite-plugin-pwa` com `registerType: 'prompt'` **ou** `autoUpdate` (sua escolha; documentar no README de `apps/web` o porquê), pré-cache da casca e das fontes, `navigateFallback: 'index.html'`, manifest (`name: 'Kioku'`, `short_name: 'Kioku'`, `lang: 'pt-BR'`, `display: 'standalone'`, `start_url: '/'`, `scope: '/'`, `theme_color` e `background_color` do Washi claro, ícones 192/512/maskable). `index.html`: `apple-mobile-web-app-capable=yes`, `apple-mobile-web-app-status-bar-style=black`, `apple-mobile-web-app-title=Kioku`, `apple-touch-icon`. Ícones: gerar PNGs simples (o kanji 記 em vermelho-tinta sobre creme) com um script em `apps/web/scripts/make-icons.mjs` e commitar os PNGs. Chamar `requestPersistentStorage()` em `main.tsx` depois do primeiro render.
- [ ] **Step 4: Rodar tudo e `pnpm --filter @kioku/web build`** (o build deve gerar `sw.js` e `manifest.webmanifest`) → sucesso.
- [ ] **Step 5: Commit** `feat(web): dados reativos e PWA`.

### Task 4: HTTPS em `kioku.lab` e verificação no iPhone (manual, cruza repositórios)

**Files:**
- Modify (repositório `home-lab`, fora deste): `proxy/Caddyfile`, `proxy/docker-compose.yml`, `.env`, `_rules/port-registry` (via ai-memory) 
- Create: `apps/web/README.md` (como rodar, como instalar no iPhone, o que fazer se não abrir)

**Interfaces:** Produces: o app servido em `https://kioku.lab:<porta>` com certificado confiável no iPhone; marco do M1b.

Esta tarefa é de operação, não de TDD. **Antes de qualquer passo**, ler no ai-memory (projeto `home-lab`) `procedures/https-for-a-service`, `procedures/new-home-lab-service` e `_rules/port-registry`; e no projeto `jpyperez-perfin`, `procedures/pwa-pull-to-refresh-and-header` (só a parte de cabeçalho/safe-area). Seguir a opção A do procedimento.

- [ ] **Step 1: Conferir a porta livre** no `port-registry` e no `.env` do `home-lab` (a spec sugere 31853; o registro já indicou 31852 como próxima livre). Registrar a escolhida.
- [ ] **Step 2: Servir o build.** `pnpm --filter @kioku/web build` gera `apps/web/dist`. Servir `dist` por um container estático (nginx/Caddy `file_server`) montado como volume read-only, ou pelo próprio Caddy do proxy com `root`; o que for mais simples dentro do padrão do `home-lab`. Fallback de SPA para `index.html`; **cabeçalho `Cache-Control: no-cache` para `sw.js` e `index.html`**.
- [ ] **Step 3: Bloco no Caddyfile** `https://kioku.lab:<porta> { tls internal … }`, publicar a porta no `docker-compose.yml` do proxy, regra de firewall do Windows (perfil Privado) para a porta. **Recriar o Caddy pelo shell Debian** (nunca pelo Windows) e conferir que a raiz continua a de 2026-08-13 (`08:01:9D:F8…`). Sem HSTS.
- [ ] **Step 4: Verificar do lado do servidor:** `openssl s_client -connect 100.91.222.28:<porta> -servername kioku.lab -CAfile <raiz>` → `Verify return code: 0`.
- [ ] **Step 5: Verificar no iPhone** (com Tailscale ligado): abrir `https://kioku.lab:<porta>`; se aparecer "servidor não encontrado", suspeitar do certificado antes do DNS (procedimento de diagnóstico). Adicionar à Tela de Início, abrir pelo ícone, ver a casca em claro e escuro, **ativar o modo avião e abrir de novo** → a casca abre. Conferir: sem vão sob a barra inferior, sem conteúdo sob o relógio, `navigator.storage.persisted()` no console remoto ou numa sonda temporária.
- [ ] **Step 6: Registrar no ai-memory** a porta usada em `_rules/port-registry` (peça ao José Pedro ou use a skill de páginas duráveis; não improvisar o formato) e escrever `apps/web/README.md`.
- [ ] **Step 7: Commit** `docs(web): como servir e instalar no iPhone`.

**Marco:** a casca abre, instala e reabre em modo avião no iPhone. Se falhar, **parar** e depurar antes das telas.

### Task 5: Baralhos

**Files:**
- Create: `src/features/decks/decks-page.tsx`, `src/features/decks/deck-form.tsx`, `src/ui/dialog.tsx`, `src/ui/menu.tsx`
- Modify: `src/router.tsx`, `src/strings/pt-BR.ts`
- Test: `src/features/decks/decks-page.test.tsx`

**Interfaces:**
- Consumes: `useLiveData`, `ctx`; de `@kioku/data`: `getDeckCounts(ctx): Promise<DeckCounts[]>` (`{ deckId, name, due, newCards }`), `createDeck(ctx, name)`, `renameDeck(ctx, id, name)`, `deleteDeck(ctx, id)`, `exportCsv(ctx, { deckId })`, `listNotes(ctx, deckId)`, `DataError` (`code`, `message` em português).
- Produces: rota `/baralhos` com a lista; `DecksPage`. Cada item: nome, "N notas · M vencidos", link para `/baralhos/$deckId`; "⋯" (Radix DropdownMenu) com Renomear, Exportar CSV, Apagar.

- [ ] **Step 1: Testes que falham** (RTL + `setCtxForTests`): (a) sem baralhos mostra o estado vazio `t.decks.empty` com botão "Criar baralho"; (b) criar "Inglês" pelo formulário o mostra na lista; nome vazio mostra o texto do `DataError` (`invalid_name`) e não fecha o formulário; (c) renomear atualiza a lista; (d) apagar pede confirmação (`role="alertdialog"`) citando o nome e a quantidade de notas, "Cancelar" não apaga, "Apagar" apaga (a lista some e `listNotes` do baralho volta vazia); (e) "Exportar CSV" dispara o download de um arquivo `<nome>.csv` com o conteúdo de `exportCsv` (função `downloadText(filename, content, mime)` em `src/ui/download.ts`, testada espiando `URL.createObjectURL`).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** com `useLiveData(getDeckCounts)`; contagem de notas via `useLiveData((c) => listNotes(c, id))` por item **ou** uma consulta única agregada no próprio `decks-page` (sua escolha; evitar N+1 visível). Foco volta ao gatilho ao fechar diálogos (Radix já faz). Alvos ≥ 44 px.
- [ ] **Step 4: Rodar tudo** → verdes.
- [ ] **Step 5: Commit** `feat(web): baralhos`.

### Task 6: Texto rico seguro (Markdown, KaTeX, código)

**Files:**
- Create: `src/rich-text/rich-text.tsx`, `src/rich-text/rich-text.css`
- Test: `src/rich-text/rich-text.test.tsx`

**Interfaces:**
- Produces: `RichText({ source, className }: { source: string; className?: string }): JSX.Element` — renderiza Markdown + `$…$`/`$$…$$` (KaTeX) + blocos de código; usado pela Revisão e pela prévia do Editor. Realce de código carregado sob demanda (`import()`), com fallback para texto simples enquanto não carrega.
- Pick sugerido (pode trocar mantendo as restrições): `react-markdown` + `remark-math` + `rehype-katex` (`trust: false`, `strict: 'ignore'`) + `rehype-sanitize` com esquema restrito + `lowlight` (poucas linguagens: js, ts, python, sql, html, css, bash, json) .

- [ ] **Step 1: Testes que falham** (todos como `RichText` renderizada e inspeção do DOM): (a) `**negrito**` vira `<strong>`; `` `x` `` vira `<code>`; (b) `$a^2$` produz `.katex`; `$\href{javascript:alert(1)}{x}$` **não** produz `<a href^="javascript">`; (c) `<script>alert(1)</script>` e `<img src=x onerror=alert(1)>` não geram `script` nem `img` nem atributo `onerror` (o texto aparece escapado ou some, mas nada executa); (d) `[x](javascript:alert(1))` não vira link clicável com esse `href`; `[ok](https://exemplo.com)` vira `<a>` com `rel="noopener noreferrer"` e `target="_blank"`; (e) bloco ```` ```ts ```` renderiza `<pre><code>` (com e sem o realce carregado); (f) fonte vazia não quebra; texto de 50 mil caracteres renderiza sem lançar.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** `RichText` e importar o CSS do KaTeX empacotado (`katex/dist/katex.min.css`; as fontes do KaTeX também empacotadas, sem CDN). Tipografia: conteúdo em `font-content`, código em `font-mono`, tokens semânticos.
- [ ] **Step 4: Rodar tudo** → verdes.
- [ ] **Step 5: Commit** `feat(web): texto rico seguro com Markdown, KaTeX e código`.

### Task 7: Editor de notas

**Files:**
- Create: `src/features/editor/note-editor.tsx`, `src/features/editor/format-toolbar.tsx`, `src/features/editor/card-preview.tsx`, `src/features/editor/last-deck.ts`
- Modify: `src/router.tsx`, `src/strings/pt-BR.ts`
- Test: `src/features/editor/note-editor.test.tsx`, `src/features/editor/last-deck.test.ts`

**Interfaces:**
- Consumes: `RichText`; de `@kioku/core`: `cardsForNote(note)`, `renderCard(note, ordinal)`, `clozeIndices(text)`, `normalizeTags(tags)`, `NoteType`; de `@kioku/data`: `listDecks`, `createNote(ctx, NoteInput)`, `updateNote(ctx, id, Partial<NoteInput>)`, `getNote`, `deleteNote`, `DataError`.
- Produces: rotas `/nota/novo` (search `deck?: string`) e `/nota/$noteId`; `NoteEditor({ noteId?: string })`; `getLastDeckId(): string | undefined` / `setLastDeckId(id: string): void` (`localStorage['kioku.lastDeck']`).
- Comportamento: tipo padrão **`basico`**; selects de tipo (rótulos: "Básica", "Ida e volta", "Lacuna") e baralho (padrão: `?deck`, senão o último usado, senão o primeiro); campos "Frente"/"Verso" (Básica e Ida e volta) ou "Texto"/"Extra (opcional)" (Lacuna); tags separadas por espaço; contador "Gera N cartões" (usa `cardsForNote`); prévia = cada cartão gerado com `renderCard` + `RichText` (no celular, abas Escrever/Prévia; a partir de `md`, lado a lado); barra: negrito `**`, itálico `*`, código `` ` ``, fórmula `$`, lacuna `{{cN::…}}` (insere com o próximo N, envolvendo a seleção); `Ctrl/Cmd+Enter` salva; após salvar uma nota **nova**, o editor limpa os campos mantendo tipo e baralho e mostra confirmação ("Nota salva") para cadastrar em sequência; editar nota existente volta para a lista do baralho. Sem baralho existente: mostra caminho para criar um.

- [ ] **Step 1: Testes que falham:** (a) abre com tipo "Básica"; preencher frente e verso e salvar chama `createNote` (ler de volta com `listNotes`) com `tags` normalizadas e mostra "Nota salva" com os campos limpos e o baralho mantido; (b) frente vazia: o `DataError` (`invalid_note`) aparece e **os textos digitados continuam nos campos**; (c) tipo Lacuna com `A {{c1::Paris}} e {{c2::Brasília}}` mostra "Gera 2 cartões" e a prévia contém dois cartões, cada um com `[...]` no lugar certo; Lacuna sem `{{c1::` mostra o erro ao salvar; (d) botão de lacuna sobre a seleção "Paris" num texto sem lacunas produz `{{c1::Paris}}`, e num texto que já tem c1 e c2 produz `c3`; (e) `Ctrl+Enter` salva; (f) `/nota/$noteId` carrega os valores, salvar chama `updateNote`; apagar a nota pede confirmação e chama `deleteNote`; (g) `last-deck`: `setLastDeckId`/`getLastDeckId` ida e volta, e valor ausente → `undefined`; (h) nota com `$$\href{javascript:…}$$` na prévia não gera link perigoso (cobertura do `RichText` já existe; aqui só confirma que a prévia usa `RichText`).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** Erros de salvar nunca limpam o formulário. Selects acessíveis (`<label>`), foco inicial no campo da frente.
- [ ] **Step 4: Rodar tudo** → verdes.
- [ ] **Step 5: Commit** `feat(web): editor de notas com prévia`.

### Task 8: Notas do baralho

**Files:**
- Create: `src/features/decks/deck-notes-page.tsx`
- Modify: `src/router.tsx`, `src/strings/pt-BR.ts`
- Test: `src/features/decks/deck-notes-page.test.tsx`

**Interfaces:**
- Consumes: `listNotes(ctx, deckId)`, `listDecks`, `RichText`.
- Produces: rota `/baralhos/$deckId`: cabeçalho com o nome do baralho, botão "Estudar" (link `/revisao?deck=<id>`, desabilitado se não houver cartões vencidos nem novos disponíveis — usar `getDeckCounts`), "+ Nota" (`/nota/novo?deck=<id>`), lista de notas (frente em texto simples truncado, tipo e tags) que leva a `/nota/$noteId`.

- [ ] **Step 1: Testes que falham:** baralho sem notas mostra `t.decks.noNotes` e o atalho para criar; com duas notas lista as duas em ordem de criação; item leva a `/nota/<id>`; baralho inexistente ou apagado mostra "Baralho não encontrado" com volta para `/baralhos` (sem lançar).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar tudo** → verdes.
- [ ] **Step 5: Commit** `feat(web): notas do baralho`.

### Task 9: Revisão

**Files:**
- Create: `src/features/review/use-review-session.ts`, `src/features/review/review-page.tsx`, `src/features/review/grade-buttons.tsx`
- Modify: `src/router.tsx`, `src/strings/pt-BR.ts`
- Test: `src/features/review/use-review-session.test.ts`, `src/features/review/review-page.test.tsx`

**Interfaces:**
- Consumes: de `@kioku/data`: `getQueue(ctx, { deckId? }): Promise<QueueItem[]>`, `getCardView(ctx, cardId): Promise<{ front; back; deckId; isNew }>`, `previewCardIntervals(ctx, cardId): Promise<Record<Rating, { ms; label }>>`, `reviewCard(ctx, cardId, rating, durationMs): Promise<{ log; dayMark: DayMark | null }>`, `DataError`; `RichText`; `Rating` de `@kioku/core`.
- Produces: 
  ```ts
  type SessionState =
    | { status: 'loading' }
    | { status: 'empty' }
    | { status: 'asking'; index: number; total: number; card: CardView }
    | { status: 'answered'; index: number; total: number; card: CardView; intervals: Record<Rating, { label: string }> }
    | { status: 'done'; summary: { reviewed: number; totalMs: number; goalMetNow: boolean } }
  function useReviewSession(deckId?: string, nowMs?: () => number): {
    state: SessionState; reveal(): void; rate(rating: Rating): Promise<void>
  }
  ```
  Rota `/revisao` (search `deck?: string`) renderiza `ReviewPage`.
- Regras: a fila é um **instantâneo** tirado ao abrir (`getQueue`); cada nota é gravada **na hora** por `reviewCard` (fechar o app no meio não perde nada); `durationMs` = do cartão aparecer até a nota; erro `card_inactive`/`card_not_found` em `getCardView` ou `reviewCard` **pula o cartão** sem mensagem; `goalMetNow` fica verdadeiro se algum `reviewCard` da sessão devolveu `dayMark`. Cartões marcados "Errei" não voltam na mesma sessão **[decisão do plano: o instantâneo é a sessão; eles reaparecem quando vencerem]**.
- Tela: cabeçalho (✕ e `Esc` voltam para `/`, nome do baralho — ou "Tudo" —, "i / total", barra de progresso `role="progressbar"`), cartão com `RichText` (frente; na resposta, frente atenuada, divisória, verso), "Mostrar resposta", depois 4 botões de **mesmo peso visual** com `t.review.grades[rating]` e `label` do intervalo. Teclado: `Espaço`/`Enter` revela; `1`–`4` dão a nota só depois de revelar; ignora teclas quando o foco está em campo editável. Leitor de tela: região `aria-live="polite"` anuncia o cartão novo; botões com nome acessível "Errei, próximo em 10 min".

- [ ] **Step 1: Testes do hook que falham** (`createTestCtx`-equivalente, relógio simulado): (a) sem cartões → `empty`; (b) com 2 notas básicas: `loading` → `asking` (index 0, total 2) → `reveal()` → `answered` com `intervals[1..4].label` não vazios → `rate(3)` grava um `ReviewLog` e vai para `asking` index 1 → após o último → `done` com `reviewed: 2` e `totalMs` somando as durações; (c) `rate` antes de `reveal` não faz nada; (d) apagar a nota do cartão 2 (`deleteNote`) durante a sessão → o cartão é pulado e a sessão termina em `done` com `reviewed: 1`; (e) ao atingir a meta (ex.: `saveSettings({ dailyGoal: { target: 1, orClearDue: false } })`) `done.summary.goalMetNow === true`; (f) `deckId` filtra a fila.
- [ ] **Step 2: Testes da tela que falham:** "Mostrar resposta" revela o verso e os 4 botões com rótulos e intervalos; clicar em "Bom" avança; `Espaço` revela e `3` dá "Bom"; `1` antes de revelar não faz nada; `Esc` navega para `/`; estado vazio mostra `t.review.empty` com link para Hoje; os 4 botões têm a mesma classe de peso visual (nenhum com variante de destaque) — afirmar que as classes dos quatro são idênticas.
- [ ] **Step 3: Rodar e ver falhar.**
- [ ] **Step 4: Implementar** hook e tela. Animação do cartão 150–200 ms, desligada sob `prefers-reduced-motion`. Layout: botões na base com `padding-bottom` de safe area; no desktop, coluna centralizada de largura máxima.
- [ ] **Step 5: Rodar tudo** → verdes.
- [ ] **Step 6: Commit** `feat(web): revisão com atalhos e intervalos`.

### Task 10: Hoje e Fim da sessão

**Files:**
- Create: `src/features/today/today-page.tsx`, `src/features/review/session-end.tsx`
- Modify: `src/theme/slots.tsx` (hanko real), `src/features/review/review-page.tsx` (renderiza `SessionEnd` no estado `done`), `src/router.tsx` (índice `/` = `TodayPage`), `src/strings/pt-BR.ts`
- Test: `src/features/today/today-page.test.tsx`, `src/features/review/session-end.test.tsx`

**Interfaces:**
- Consumes: `getTodaySummary(ctx): Promise<TodaySummary>` (`{ studyDay, reviewedToday, goal, goalMet, dueTotal, newToday, estimatedMs }`), `getDeckCounts(ctx)`, `useLiveData`; `SessionState['done']` da Task 9.
- Produces: `TodayPage` (opção B do desenho): data por extenso em pt-BR, resumo "N para revisar · M novos · meta X%" e estimativa de tempo, um cartão por baralho (nome, "N vencidos · M novos", botão **Estudar** → `/revisao?deck=<id>`), link secundário "Estudar tudo" → `/revisao`, barra de meta (`role="progressbar"`, `aria-valuenow`). `SessionEnd({ summary, deckName })` com `SessionCelebration` (hanko 済, `aria-hidden`, animação curta que respeita `prefers-reduced-motion`), texto "Sessão concluída", "{deckName} · {n} cartões · {min} min", "Meta do dia atingida" **somente** se `goalMet` (do resumo de hoje, não da nota dada), "Voltar para Hoje". `meta %` = `min(100, reviewedToday / goal.target * 100)` (e 100 se `goalMet`).

- [ ] **Step 1: Testes que falham:** (a) Hoje sem baralhos: estado vazio com "Criar baralho"; com baralhos: cada um com contagens corretas e o botão Estudar leva ao link certo; baralho com 0 vencidos e 0 novos tem Estudar desabilitado e explica; (b) com `newPerDay = 0` e só cartões novos, "0 novos" e "Estudar tudo" desabilitado; (c) depois de revisar até a meta, a barra mostra 100% e o texto "Meta do dia atingida"; (d) **virada do dia**: com relógio simulado, avançar para depois das 4 h do dia seguinte e disparar `visibilitychange` zera "reviewedToday" e a barra sem recarregar; (e) `SessionEnd` mostra o resumo e "Meta do dia atingida" só com `goalMetNow` ou meta do dia já cumprida; **nenhum texto muda conforme as notas dadas** (renderizar com resumos idênticos de revisões "Errei" e "Fácil" produz o mesmo DOM).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** Formato de duração: "< 1 min" ou "N min". Hanko A1 como SVG inline (tokens de cor), sem texto dentro do SVG além do kanji, com `role="img"` ausente (decorativo).
- [ ] **Step 4: Rodar tudo** → verdes.
- [ ] **Step 5: Commit** `feat(web): Hoje por baralho e fim da sessão com carimbo`.

### Task 11: Ajustes, importar/exportar e backup

**Files:**
- Create: `src/features/settings/settings-page.tsx`, `src/features/settings/csv-import-dialog.tsx`, `src/features/settings/backup-section.tsx`
- Modify: `src/router.tsx`, `src/strings/pt-BR.ts`
- Test: `src/features/settings/settings-page.test.tsx`, `src/features/settings/csv-import-dialog.test.tsx`, `src/features/settings/backup-section.test.tsx`

**Interfaces:**
- Consumes: `getSettings(ctx)`, `saveSettings(ctx, patch)` (lança `DataError('invalid_settings')` com mensagem em português), `planCsvImport(ctx, input: string | Uint8Array, { defaultDeckName, duplicates: 'skip' | 'update' | 'create' }): Promise<CsvImportPlan>` (`items`, `decksToCreate`, `errors`, `columns`), `applyCsvImport(ctx, plan)` → `{ created, updated, skipped, decksCreated }`, `exportCsv(ctx, { deckId? })`, `exportBackup(ctx)`, `importBackup(ctx, data: unknown)` → `ImportCounts` (lança `DataError('invalid_backup')`), `useTheme`, `downloadText` (Task 5).
- Produces: `/ajustes` com seções **Estudo** (meta do dia: número + "ou zerar os vencidos"; novos por dia; retenção desejada em %, 70–99; fuso (lista `Intl.supportedValuesOf('timeZone')`); virada do dia 0–23), **Dados** (Importar CSV, Exportar CSV de tudo, Backup JSON: exportar / importar) e **Aparência** (Sistema/Claro/Escuro). Salvar ajustes de estudo é por campo ao sair/confirmar, com erro de validação inline; os valores `saveSettings` rejeitar **não** são gravados nem somem do campo.
- Fluxo do CSV: escolher arquivo (`input type=file accept=".csv,.tsv,.txt"`), ler `Uint8Array` (a decodificação Windows-1252 é do `@kioku/data`), escolher baralho padrão e política de duplicados, **mostrar o plano** (contagens de criar/atualizar/pular, baralhos novos, lista de erros com número da linha) e só então "Importar". Backup: importar lê o JSON, `importBackup`, mostra `ImportCounts`; JSON quebrado ou inválido mostra o erro em português e **não grava nada**.

- [ ] **Step 1: Testes que falham:** (a) altera novos por dia para 10 e salva (`getSettings` devolve 10); retenção 120% mostra o erro e `getSettings` continua com o valor anterior; (b) mudar a virada do dia para 25 → erro, nada gravado; (c) CSV de exemplo (3 linhas, `;` e cabeçalho `frente;verso;tags`) → o diálogo mostra "3 a criar", ao confirmar as notas existem; reimportar o mesmo arquivo com duplicados "pular" mostra "3 a pular" e nada é criado; (d) CSV com uma linha inválida lista o erro com o número da linha antes de importar; arquivo em Windows-1252 (bytes `0xE9` para "é") aparece corretamente; (e) backup: exportar gera um JSON com `formatVersion: 1`; importar esse JSON num banco novo restaura baralhos e notas; importar `{"formatVersion":2}` e texto que não é JSON mostram erro e deixam o banco intacto; (f) tema: escolher "Escuro" aplica `data-mode="dark"`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** Todo erro vem de `DataError.message` ou de `t.errors`; nunca `[object Object]`. Importar/exportar usam `downloadText` e `File.arrayBuffer()`.
- [ ] **Step 4: Rodar tudo** → verdes.
- [ ] **Step 5: Commit** `feat(web): ajustes, importação de CSV e backup`.

### Task 12: E2E, CI e fechamento

**Files:**
- Create: `apps/web/playwright.config.ts`, `apps/web/tests/e2e/study-flow.spec.ts`
- Modify: `.github/workflows/ci.yml` (job de E2E depois do job atual), `package.json` da raiz (script `test:e2e`), `docs/spec.md` §12 (M1b concluído; M2 pendências intactas), `README.md`

- [ ] **Step 1: Escrever o E2E que falha** (`study-flow.spec.ts`, contra `vite preview` do build): criar baralho "Inglês" → criar nota Básica ("ubiquitous" / "onipresente") → ir a Hoje, ver "1 novo" → Estudar → mostrar resposta → "Bom" → ver o fim da sessão ("Sessão concluída") → voltar a Hoje e ver 0 vencidos. Depois: com o contexto do navegador `offline: true`, **recarregar a página** e confirmar que o app abre e o baralho continua lá (service worker + IndexedDB).
- [ ] **Step 2: Rodar e ver falhar:** `pnpm --filter @kioku/web exec playwright test` (instalar o navegador com `playwright install chromium`).
- [ ] **Step 3: Corrigir o que o E2E expuser** (seletores acessíveis por papel/nome; nenhum `data-testid` onde um papel basta).
- [ ] **Step 4: CI:** job `e2e` (checkout, pnpm, node, `pnpm install --frozen-lockfile`, `playwright install --with-deps chromium`, `pnpm --filter @kioku/web build`, `pnpm test:e2e`). Os jobs existentes continuam iguais.
- [ ] **Step 5: Documentação:** `docs/spec.md` §12: marcar M1b entregue e listar o que sobrou; `README.md` com os comandos de `apps/web`.
- [ ] **Step 6: Rodar** `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` → verdes.
- [ ] **Step 7: Commit** `test(web): E2E do fluxo de estudo offline e CI`.

**Marco final do M1b (manual, no iPhone):** cadastrar notas Básicas reais, estudar a fila, bater a meta e ver o carimbo, tudo em modo avião; exportar o backup JSON.

---

## Self-Review

- **Cobertura do desenho:** §2 telas → Tasks 5, 7–11; §3 restrições (CDN, Markdown, strings) → Global Constraints + Tasks 2, 6; §6 casca/HTTPS/iOS → Tasks 2, 3, 4; §7 ordem → Tasks 1–11 na mesma ordem; §8 testes → Task 12 e testes por tarefa; §9 decisões → Tasks 2 (fontes, tema padrão), 10 (kanji), 9 ("Errei" não volta na sessão, decisão nova do plano). Ajustes gerais → Task 11.
- **Consistência de nomes:** `ctx`, `useLiveData`, `setCtxForTests` (Task 3) usados nas Tasks 5–11; `downloadText` (Task 5) usado na 11; `RichText` (Task 6) nas 7 e 9; `SessionState['done'].summary` (Task 9) consumido na 10.
- **Decisão nova deste plano (não estava no desenho):** na Revisão a fila é um instantâneo; cartões "Errei" voltam só quando vencerem. Se o José Pedro quiser repetição dentro da sessão, é uma tarefa à parte.

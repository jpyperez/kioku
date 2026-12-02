# M2 · Contas e sincronização — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dois aparelhos do mesmo usuário (login Google, acesso por convite) usam o Kioku offline e convergem ao sincronizar com `kioku.hyoou.dev`.

**Architecture:** O cliente (Dexie) captura mudanças numa fila `outbox` automática e fala com um único `POST /api/sync` (push em lote + pull paginado por `seq`). A API Hono (Vercel, Node) guarda tudo no Neon via Drizzle, aplica o mesmo merge do `@kioku/core` sob lock por usuário, e hospeda o Better Auth (só Google) com convites. Web estático e API na mesma origem.

**Tech Stack:** TypeScript, pnpm workspaces, Dexie 4, Vitest, Hono, Better Auth, Drizzle ORM, Neon (`@neondatabase/serverless`, Pool WebSocket), PGlite (testes), zod, React + TanStack Router.

**Spec:** `docs/superpowers/specs/2026-12-01-m2-contas-sync-design.md` (decisões e porquês; leia junto). Contexto maior: `docs/spec.md` §8.4, §8.5, §9.

## Global Constraints

- Monorepo pnpm: `packages/core`, `packages/data`, `apps/web`, novo `apps/api`. pnpm não está no PATH do bash: `export PATH="$PATH:/c/Users/Pedro/AppData/Roaming/npm"`. Testes: `pnpm --filter <pacote> test`; geral: `pnpm test`, `pnpm typecheck`, `pnpm lint` (`biome ci .`; formatar com `pnpm format`).
- TypeScript `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax` (`tsconfig.base.json`). Imports sem extensão.
- Textos de UI em português, sempre em `apps/web/src/strings/pt-BR.ts` (nunca literais nos componentes).
- IDs: UUIDv7 gerados no cliente; `Card.id` derivado; exclusão = soft delete (`deletedAt = updatedAt = agora`); sem desfazer.
- Merge (spec §8.5): LWW por registro; tombstone vence; empate → maior serialização canônica; `ReviewLog`/`DayMark` por união de `id`.
- Cookie de sessão `SameSite=Lax`, mesma origem (`/api`). Convite: 7 dias, só o hash do token guardado, não preso a e-mail, revogável, consumido só quando o usuário é criado.
- a conta com o e-mail de `ADMIN_EMAIL` entra como `admin` sem convite. Runtime Node (não Edge); lock `pg_advisory_xact_lock` por usuário em todo push.
- Nunca registrar conteúdo de cartões (`front`, `back`) em logs do servidor.
- Estado FSRS (`cardState`), sequência e proteções não sincronizam.
- Para APIs de bibliotecas cuja assinatura este plano não fixa (Better Auth, Drizzle, Hono na Vercel, Neon, Dexie), consulte a documentação atual com `npx ctx7@latest library <nome> "<pergunta>"` e depois `docs`; não escreva de memória.
- Commits em português com prefixo convencional (`feat(api): …`), terminando com a linha `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Trabalhe num branch `m2-contas-sync`.

## Review Focus

Entradas e condições que o spec implica, que nenhum teste "óbvio" cobre; cada uma tem teste na tarefa dona:
1. **Edição durante um push em voo** não pode ser perdida (a entrada da fila só sai se o contador não mudou) — Task 4.
2. **Primeiro sync grande** (mais registros que o lote, ex.: 1 200 `ReviewLog`) tem de subir em vários lotes sem perder nem duplicar — Task 4.
3. **Outra conta no mesmo aparelho** nunca pode receber dados da conta anterior — Task 4 (motor) e Task 9 (tela).
4. **O service worker não pode interceptar `/api/*`** (o retorno do OAuth do Google é uma navegação para `/api/auth/callback/google`) — Task 9.
5. **Abrir offline depois de já ter entrado** não pode mostrar a tela de login nem apagar nada; sessão expirada online pede novo login sem apagar dados — Task 9.

Ordem: 1 → 2 → 3 → 4 (cliente de dados); 5 → 6 (API); 7 (convergência, precisa de 4 e 6); 8 (convites, precisa de 5); 9 → 10 → 11 (web, precisam de 4 e 8); 12 (deploy). As tarefas 1–4 e 5–6 são independentes entre si.

---

### Task 1: `core` — serialização canônica e tipos do protocolo

**Files:**
- Create: `packages/core/src/canonical.ts`, `packages/core/src/canonical.test.ts`, `packages/core/src/sync-protocol.ts`
- Modify: `packages/core/src/sync-merge.ts`, `packages/core/src/sync-merge.test.ts`, `packages/core/src/index.ts`, `packages/data/src/backup.ts:237-248`

**Interfaces:**
- Produces: `canonicalStringify(value: unknown): string` (chaves ordenadas, recursivo, arrays na ordem original; `undefined` em objetos omitido como no `JSON.stringify`).
- Produces (`sync-protocol.ts`, só tipos, exportados de `@kioku/core`):
  - `type SyncTable = 'decks' | 'notes' | 'reviewLogs' | 'dayMarks' | 'settings'`
  - `type Wire<T> = Omit<T, 'userId'>`
  - `interface SyncChanges { decks: Wire<Deck>[]; notes: Wire<Note>[]; reviewLogs: Wire<ReviewLog>[]; dayMarks: Wire<DayMark>[]; settings: Wire<Settings> | null }`
  - `interface SyncRequest { cursor: number; changes: SyncChanges }`
  - `interface SyncResponse { accountId: string; changes: SyncChanges; nextCursor: number; hasMore: boolean }`

- [ ] **Step 1: Testes que falham** em `canonical.test.ts`: `canonicalStringify({b:1,a:{d:2,c:3}})` é `'{"a":{"c":3,"d":2},"b":1}'`; objetos com as mesmas chaves em ordens diferentes dão a mesma string; arrays mantêm a ordem. Em `sync-merge.test.ts`: `mergeRecord(a, b)` e `mergeRecord(b, a)` devolvem o mesmo registro quando `a` e `b` têm o mesmo `updatedAt` e o mesmo conteúdo com chaves em ordem diferente; idem `mergeAppendOnly` com dois itens de mesmo `id` e conteúdos diferentes (vence o de maior `canonicalStringify`, nos dois sentidos).
- [ ] **Step 2: Rodar `pnpm --filter @kioku/core test`** — esperado: falha (módulo inexistente).
- [ ] **Step 3: Implementar `canonicalStringify`** em `canonical.ts` e trocar os `JSON.stringify` do desempate em `mergeRecord` e `mergeAppendOnly` por ele. Criar `sync-protocol.ts` e exportar tudo (`canonicalStringify` e os tipos) de `index.ts`.
- [ ] **Step 4: Em `packages/data/src/backup.ts`** remover o `canon` e o `same` locais e usar `canonicalStringify` de `@kioku/core` (a comparação `same` vira igualdade de `canonicalStringify`; `canon` deixa de ser necessário porque o merge já é canônico — se algo ainda depender de uma cópia ordenada, mantenha só essa parte). Os testes existentes de `backup.test.ts` devem continuar verdes.
- [ ] **Step 5: Rodar `pnpm --filter @kioku/core test && pnpm --filter @kioku/data test && pnpm typecheck`** — esperado: tudo passa.
- [ ] **Step 6: Commit** `feat(core): serialização canônica no desempate do merge e tipos do protocolo de sync`.

---

### Task 2: `data` — captura automática na fila `outbox`

**Files:**
- Create: `packages/data/src/outbox.ts`, `packages/data/src/outbox.test.ts`
- Modify: `packages/data/src/db.ts`, `packages/data/src/index.ts`, e todo `db.transaction('rw', [...])` existente em `packages/data/src/*.ts` (backup, csv-import, decks, notes, review, settings, cards) para incluir `db.outbox` se a captura exigir.

**Interfaces:**
- Produces (`outbox.ts`):
  - `interface OutboxRow { key: string; table: SyncTable; id: string; n: number }` (`key = \`${table}:${id}\``; `n` sobe a cada captura da mesma chave)
  - `listOutbox(ctx: Ctx, limit: number): Promise<OutboxRow[]>` (ordem de inserção)
  - `ackOutbox(ctx: Ctx, sent: OutboxRow[]): Promise<void>` — remove cada linha só se o `n` atual for igual ao enviado
  - `enqueueAll(ctx: Ctx): Promise<void>` — enfileira todos os registros das cinco tabelas
  - `captureSuppressed<T>(db: KiokuDb, fn: () => Promise<T>): Promise<T>` — dentro de `fn`, as gravações **não** entram na fila; gravações de outras transações concorrentes continuam entrando.
- `KiokuDb` ganha `outbox!: Table<OutboxRow, string>` com `this.version(2).stores({ ...as tabelas atuais, outbox: 'key' })` (schema v1 preservado).
- Settings entra na fila com `id = 'local'` (a chave primária de `settings` é `userId`).

- [ ] **Step 1: Testes que falham** (`outbox.test.ts`, `fake-indexeddb`; use os helpers de `test-utils.ts`). Cobrir, com os mesmos valores de linha esperados (`table`, `id`):
  - `createDeck`, `createNote`, `reviewCard` (cria `ReviewLog`, `DayMark` quando a meta fecha), `saveSettings` e `deleteDeck` (decks e notas em cascata) deixam as linhas certas em `listOutbox`.
  - `importBackup` e `applyCsvImport` enfileiram o que gravaram (e nada de `cardState`).
  - Duas gravações do mesmo registro dão **uma** linha com `n` maior.
  - `ackOutbox` com `n` desatualizado **não** remove; com `n` igual remove.
  - `captureSuppressed` não enfileira o que grava dentro dele, mas uma gravação feita fora dele, enquanto ele roda, enfileira.
  - `enqueueAll` cobre os cinco tipos.
  - Escrita implícita (um `db.decks.put` solto), escrita em transação explícita multi-tabela e `bulkPut` capturam.
- [ ] **Step 2: Rodar `pnpm --filter @kioku/data test`** — esperado: falha.
- [ ] **Step 3: Implementar a captura.** Primeira tentativa: hooks do Dexie (`creating`/`updating`/`deleting`) nas cinco tabelas, escrevendo em `outbox` na mesma transação. **Risco conhecido:** uma transação do Dexie só enxerga as tabelas do seu escopo; se o hook não puder gravar em `outbox` em escritas implícitas ou nas transações explícitas, troque por um middleware DBCore (`db.use({ stack: 'dbcore', ... })`) que amplia o escopo da transação com `outbox` e captura nos `mutate`. Os testes do Step 1 são o contrato; qualquer das duas formas serve. Registre no topo de `outbox.ts` qual foi usada e por quê.
- [ ] **Step 4: Rodar `pnpm --filter @kioku/data test && pnpm --filter @kioku/web test`** — esperado: tudo passa (a UI usa o `KiokuDb`; confirme que migrar de v1 para v2 não quebra bancos existentes: teste abrindo um banco criado só com o schema v1 e conferindo que os dados continuam).
- [ ] **Step 5: Commit** `feat(data): fila outbox com captura automática das tabelas sincronizáveis`.

---

### Task 3: `data` — aplicar pull, montar push e estado de sync

**Files:**
- Create: `packages/data/src/sync.ts`, `packages/data/src/sync.test.ts`
- Modify: `packages/data/src/index.ts`

**Interfaces:**
- Consumes: Task 1 (`SyncChanges`, `SyncResponse`, `mergeRecord`, `mergeAppendOnly`), Task 2 (`listOutbox`, `captureSuppressed`), `rebuildCardState(ctx)`, `LOCAL_USER_ID`.
- Produces:
  - `collectPush(ctx: Ctx, limit: number): Promise<{ changes: SyncChanges; sent: OutboxRow[] }>` — lê as linhas da fila, carrega o registro atual de cada uma, tira `userId`; linha cujo registro não existe mais é descartada da lista `sent` mas removida da fila.
  - `applyPull(ctx: Ctx, res: SyncResponse): Promise<{ changed: number }>` — numa transação do Dexie, sob `captureSuppressed`: mescla cada registro com o do banco (`mergeRecord`/união), reescreve `userId` para `LOCAL_USER_ID`, grava só o que mudou, grava `meta.syncCursor = res.nextCursor`, e chama `rebuildCardState` se `changed > 0`.
  - `getSyncState(ctx: Ctx): Promise<{ accountId: string | null; cursor: number; lastSyncAt: number | null; pending: number }>` (chaves `meta`: `accountId`, `syncCursor` (padrão 0), `lastSyncAt`).
  - `clearLocalData(ctx: Ctx): Promise<void>` — apaga as cinco tabelas, `cardState`, `outbox` e as chaves `accountId`, `syncCursor`, `lastSyncAt` de `meta`; mantém `deviceId`.

- [ ] **Step 1: Testes que falham** (`sync.test.ts`): `collectPush` respeita `limit` e devolve `settings` como `Wire<Settings>` sem `userId`; `applyPull` com um registro mais novo substitui o local, com um mais velho não muda nada e devolve `changed: 0`; tombstone vindo do servidor vence edição local; `ReviewLog` novo vira linha local e o `cardState` do cartão é reconstruído (o cartão deixa de estar "novo"); `applyPull` não deixa nada na fila; o cursor é gravado; reaplicar a mesma resposta é idempotente; `clearLocalData` zera tudo e preserva `deviceId`.
- [ ] **Step 2: Rodar `pnpm --filter @kioku/data test`** — esperado: falha.
- [ ] **Step 3: Implementar** as quatro funções acima e exportá-las de `index.ts`. `applyPull` reutiliza a lógica de `lwwChanges`/`appendOnlyChanges` de `backup.ts` (extraia-as para um módulo comum, p. ex. `merge-table.ts`, em vez de copiar).
- [ ] **Step 4: Rodar `pnpm --filter @kioku/data test && pnpm typecheck`** — esperado: passa.
- [ ] **Step 5: Commit** `feat(data): coleta de push, aplicação de pull e estado de sincronização`.

---

### Task 4: `data` — motor `syncOnce` e vínculo de conta

**Files:**
- Create: `packages/data/src/sync-engine.ts`, `packages/data/src/sync-engine.test.ts`
- Modify: `packages/data/src/index.ts`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  - `interface SyncTransport { me(): Promise<{ accountId: string }>; sync(req: SyncRequest): Promise<SyncResponse> }`
  - `class SyncError extends Error { code: 'unauthorized' | 'network' | 'account_mismatch' | 'server' }` (o transporte lança `unauthorized`/`network`/`server`)
  - `syncOnce(ctx: Ctx, transport: SyncTransport, opts?: { batchSize?: number }): Promise<{ pushed: number; pulled: number }>` — `batchSize` padrão 500.
- Algoritmo (decisões fixas): (1) `me()`; (2) se `accountId` local é `null`: grava o id e chama `enqueueAll` (o banco local é adotado); se difere de `me`: lança `SyncError('account_mismatch')` sem tocar em nada; (3) laço: `collectPush(batchSize)` → `transport.sync({ cursor, changes })` → confere `res.accountId === accountId` (senão `account_mismatch`) → `applyPull` → `ackOutbox(sent)`; repete enquanto houver fila ou `hasMore`; (4) grava `meta.lastSyncAt = ctx.now()`.

- [ ] **Step 1: Testes que falham** com um servidor falso em memória (um `SyncTransport` que guarda o que recebe e responde páginas por cursor):
  - Banco sem conta + dados locais: primeiro `syncOnce` vincula a conta, sobe tudo (`pushed` = total) e `getSyncState().pending === 0`.
  - **Primeiro sync grande:** 1 200 `ReviewLog` com `batchSize: 500` sobem em 3 lotes, sem perda nem duplicata no servidor falso.
  - **Edição durante o voo:** o transporte falso, durante `sync`, edita uma nota que está no lote em voo; depois do `syncOnce` a entrada continua na fila (`pending === 1`) e um segundo `syncOnce` a envia com o conteúdo novo.
  - **Outra conta:** banco vinculado a `a`, `me()` devolve `b` → `SyncError('account_mismatch')`, nada enviado e nada alterado; depois de `clearLocalData`, `syncOnce` vincula `b`.
  - `res.accountId` diferente do vinculado no meio do laço → `account_mismatch`.
  - Erro de rede do transporte propaga `SyncError('network')` e deixa a fila intacta.
  - Pull com `hasMore: true` busca as páginas seguintes (chamadas com `changes` vazias) até acabar.
- [ ] **Step 2: Rodar `pnpm --filter @kioku/data test`** — esperado: falha.
- [ ] **Step 3: Implementar `syncOnce`/`SyncTransport`/`SyncError`** conforme o algoritmo; exportar de `index.ts`.
- [ ] **Step 4: Rodar `pnpm --filter @kioku/data test && pnpm typecheck`** — esperado: passa.
- [ ] **Step 5: Commit** `feat(data): motor de sincronização e vínculo de conta`.

---

### Task 5: `api` — esqueleto, banco e harness de testes

**Files:**
- Create: `apps/api/package.json` (`@kioku/api`, `type: module`, scripts `test`, `typecheck`, `dev`, `db:generate`, `db:migrate`), `apps/api/tsconfig.json`, `apps/api/vitest.config.ts`, `apps/api/drizzle.config.ts`, `apps/api/src/app.ts`, `apps/api/src/db/schema.ts`, `apps/api/src/db/client.ts`, `apps/api/src/dev.ts`, `apps/api/test/harness.ts`, `apps/api/src/app.test.ts`
- Modify: `pnpm-workspace.yaml` (já inclui `apps/*`), `biome.json` se necessário.

**Interfaces:**
- Produces (`app.ts`):
  - `interface AuthPort { userFor(req: Request): Promise<{ id: string; role: 'admin' | 'user' } | null> }`
  - `interface AppDeps { db: Db; auth: AuthPort; env: { adminEmail: string } }`
  - `createApp(deps: AppDeps): Hono` — rotas sob `/api`; middleware que resolve o usuário via `deps.auth.userFor` e responde `401 {error:'unauthorized'}` nas rotas protegidas.
  - `type Db` = o tipo base do Drizzle para Postgres, comum aos drivers Neon e PGlite.
- Produces (`schema.ts`): tabelas das cinco entidades sincronizáveis, **todas com `user_id text not null` e `seq bigint not null`** (valor de uma sequência única `sync_seq`), colunas tipadas espelhando `packages/core/src/types.ts`: `decks`, `notes` (`tags` como `text[]`), `review_logs`, `day_marks`, `settings` (chave `user_id`; `fsrs_params` e `daily_goal` em `jsonb`). Índices em `(user_id, seq)`. Chaves primárias das quatro primeiras: `(user_id, id)`. Sem chaves estrangeiras (spec §5.8).
- Produces (`test/harness.ts`): `createTestApp(): Promise<{ app: Hono; db: Db; asUser(id: string, role?: 'admin'|'user'): { fetch(path: string, init?: RequestInit): Promise<Response> } }>` — PGlite em memória, migrações aplicadas, `AuthPort` falso que lê o cabeçalho `x-test-user`/`x-test-role`.
- Produces (`client.ts`): `createDb(url: string): Db` com `Pool` WebSocket do Neon (Node); `dev.ts` sobe `@hono/node-server` na porta 8787 usando PGlite em arquivo (`apps/api/.dev-db`, ignorado pelo git) quando `DATABASE_URL` não existe.

- [ ] **Step 1: Teste que falha** (`app.test.ts`): `GET /api/health` responde 200 `{ok:true}` sem login; `GET /api/me` sem cabeçalho responde 401; com `asUser('u1')` responde 200 `{ accountId:'u1', role:'user' }`.
- [ ] **Step 2: Rodar `pnpm --filter @kioku/api test`** — esperado: falha.
- [ ] **Step 3: Criar o pacote** (dependências: `hono`, `drizzle-orm`, `@neondatabase/serverless`, `zod`, `@kioku/core` como `workspace:*`; dev: `drizzle-kit`, `@electric-sql/pglite`, `@hono/node-server`, `tsx`, `vitest`, `typescript`, `@types/node`), o schema, a primeira migração (`pnpm --filter @kioku/api db:generate`, commitada em `apps/api/drizzle/`), `createApp`, `createDb`, harness e `dev.ts`. Acrescentar `.dev-db` ao `.gitignore`. Confirmar com a documentação atual do Drizzle como o mesmo schema roda em PGlite e em Neon.
- [ ] **Step 4: Rodar `pnpm --filter @kioku/api test && pnpm typecheck && pnpm lint`** — esperado: passa.
- [ ] **Step 5: Commit** `feat(api): esqueleto Hono, schema Drizzle e harness com PGlite`.

---

### Task 6: `api` — endpoint `POST /api/sync`

**Files:**
- Create: `apps/api/src/sync/handler.ts`, `apps/api/src/sync/schemas.ts`, `apps/api/src/sync/handler.test.ts`
- Modify: `apps/api/src/app.ts`

**Interfaces:**
- Consumes: Task 5 (`createApp`, schema, harness), Task 1 (`mergeRecord`, `mergeAppendOnly`, `canonicalStringify`, `SyncRequest`, `SyncResponse`).
- Produces:
  - `applySync(db: Db, userId: string, req: SyncRequest, pageSize?: number): Promise<SyncResponse>` (`pageSize` padrão 500).
  - `syncRequestSchema` (zod) — rejeita com `400`: mais de 1 000 registros no total, `front`/`back` > 100 000 caracteres, `tags` > 50 itens, `rating` fora de 1–4, `cursor` negativo ou não inteiro, campos desconhecidos.
- Comportamento: tudo numa transação; primeiro `select pg_advisory_xact_lock(hashtextextended(userId, 0))`; para cada registro enviado, lê o existente do mesmo `(user_id, id)` `FOR UPDATE`, aplica o merge do core e **só grava (e só consome `seq` novo) se o resultado difere do existente**; o `userId` vem sempre do argumento, nunca do corpo. Depois lê as linhas com `seq > req.cursor` do usuário, nas cinco tabelas, ordenadas por `seq`, até `pageSize`; `nextCursor` = último `seq` devolvido (ou `req.cursor` se nenhuma); `hasMore` = ainda existem linhas com `seq > nextCursor`; `accountId = userId`. Resposta sem `userId` nos registros. Nenhum log contém `front`/`back`.

- [ ] **Step 1: Testes que falham** (`handler.test.ts`, via `asUser(...).fetch('/api/sync', …)`): push de um baralho e de uma nota aparece no pull seguinte com `seq` crescente; reenviar o mesmo lote não cria `seq` novo; LWW: o mais novo vence, em qualquer ordem de chegada; tombstone vence edição mais nova; dois `ReviewLog` com mesmo `id` e conteúdo diferente: fica o de maior serialização canônica; `DayMark`s distintos no mesmo `studyDay` ficam os dois; paginação com `pageSize` 2 e 5 linhas dá 3 páginas, `hasMore` correto, sem repetir nem pular; dois usuários não veem os dados um do outro, e um `userId` forjado no corpo é ignorado; 20 pushes concorrentes (`Promise.all`) do mesmo usuário terminam sem perda e com `seq` único por linha; corpo inválido → 400; sem login → 401.
- [ ] **Step 2: Rodar `pnpm --filter @kioku/api test`** — esperado: falha.
- [ ] **Step 3: Implementar `applySync`, os schemas e a rota** em `createApp`. Observação para o revisor: PGlite serializa as transações, então o teste de concorrência prova ausência de perda, não o efeito do lock em Postgres real; deixe um comentário no código dizendo isso.
- [ ] **Step 4: Rodar `pnpm --filter @kioku/api test && pnpm typecheck && pnpm lint`** — esperado: passa.
- [ ] **Step 5: Commit** `feat(api): endpoint de sincronização com merge LWW, cursor e lock por usuário`.

---

### Task 7: Teste de convergência de dois aparelhos

**Files:**
- Create: `apps/api/test/convergence.test.ts`, `apps/api/test/device.ts`
- Modify: `apps/api/package.json` (devDependencies `@kioku/data` e `fake-indexeddb` como `workspace:*`/`^6.2.8`)

**Interfaces:**
- Consumes: Tasks 4 e 6, harness.
- Produces: `createDevice(app: Hono, userId: string, name: string): Promise<{ ctx: Ctx; sync(): Promise<void>; transport: SyncTransport }>` — um `KiokuDb` próprio (nome distinto) e um `SyncTransport` que chama `app.request` com o cabeçalho de teste; `GET /api/me` para `me()`.

- [ ] **Step 1: Testes que falham** (`convergence.test.ts`): (a) **Marco:** aparelhos A e B vazios; offline, A cria baralho + notas e revisa cartões, B cria outro baralho e revisa outros; ambos sincronizam (A, B, A); os dois têm os mesmos baralhos, notas, `ReviewLog`s, `DayMark`s (comparados por conteúdo canônico) e o mesmo `cardState` (due/estado por cartão). (b) Edição concorrente da mesma nota nos dois: vence a de maior `updatedAt` nos dois. (c) A apaga um baralho com notas enquanto B edita uma delas: nos dois fica apagado. (d) Os dois revisam o **mesmo cartão** offline: depois de sincronizar, os dois têm os dois logs e o mesmo estado de cartão. (e) Mesma meta cumprida nos dois no mesmo dia: dois `DayMark`s, e `getTodaySummary` (ou o cálculo da sequência) conta um dia só. (f) Segundo usuário não recebe nada do primeiro.
- [ ] **Step 2: Rodar `pnpm --filter @kioku/api test convergence`** — esperado: falha (ou falha por falta do `device.ts`).
- [ ] **Step 3: Implementar `device.ts`.** Se algum cenário revelar bug no motor ou no servidor, corrija na tarefa de origem (Tasks 3, 4 ou 6) com um teste novo lá, e só então volte aqui.
- [ ] **Step 4: Rodar `pnpm test`** — esperado: tudo verde.
- [ ] **Step 5: Commit** `test(api): convergência de dois aparelhos com sync completo em processo`.

---

### Task 8: `api` — Better Auth (Google), convites e admin

**Files:**
- Create: `apps/api/src/auth/auth.ts`, `apps/api/src/auth/invites.ts`, `apps/api/src/auth/invites.test.ts`, `apps/api/src/auth/signup-gate.test.ts`, `apps/api/src/routes/invites.ts`, `apps/api/src/db/auth-schema.ts` (gerado pela CLI do Better Auth para Drizzle) e a próxima migração.
- Modify: `apps/api/src/app.ts`, `apps/api/src/db/schema.ts` (tabela `invites`), `apps/api/test/harness.ts`.

**Interfaces:**
- Consumes: Task 5.
- Produces (`invites.ts`; todas recebem `db: Db`):
  - `createInvite(db, createdBy: string, now?: Date): Promise<{ id: string; token: string; expiresAt: Date }>` — token aleatório de 32 bytes em base64url; guarda só `sha256` do token; `expiresAt = now + 7 dias`.
  - `findUsableInvite(db, token: string, now?: Date): Promise<{ id: string } | null>` — pendente, não expirado, não revogado, não usado.
  - `claimInvite(db, inviteId: string, userId: string, now?: Date): Promise<boolean>` — `UPDATE … WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > now RETURNING` (atômico; `true` só para um).
  - `listInvites(db, now?: Date): Promise<Array<{ id; createdAt; expiresAt; status: 'pendente' | 'usado' | 'expirado' | 'revogado'; usedByEmail: string | null }>>`
  - `revokeInvite(db, id: string): Promise<boolean>`
- Produces (`auth.ts`): `createAuth(deps: { db: Db; env: { secret: string; baseUrl: string; googleClientId: string; googleClientSecret: string; adminEmail: string } }): Auth` com Better Auth + adaptador Drizzle, só `socialProviders.google`, campo adicional `role` (`input: false`), sessão por cookie `SameSite=Lax`; `authPortFor(auth): AuthPort`.
- Rotas: `POST /api/invites/accept {token}` (público; valida com `findUsableInvite`; grava o cookie `kioku_invite` `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=900`; 400 `invalid_invite` caso contrário); `GET /api/invites` e `POST /api/invites` (cria; devolve o link `${baseUrl}/convite/${token}` **uma única vez**) e `DELETE /api/invites/:id` — só `admin` (403 para `user`); `/api/auth/*` delega ao Better Auth.
- Regra de criação de usuário (hook `databaseHooks.user.create`): e-mail igual a `adminEmail` (comparação sem diferenciar maiúsculas) → `role: 'admin'`, sem convite; senão exige o cookie `kioku_invite` com convite usável, `role: 'user'`; senão recusa com erro de API legível (`signup_requires_invite`). Convite é reivindicado (`claimInvite`) só quando o usuário foi de fato criado; dois cadastros simultâneos com o mesmo convite criam no máximo um usuário. Usuário já existente entra sem convite.

- [ ] **Step 1: Spike que prova a premissa** (`signup-gate.test.ts`): subir `createAuth` com um provedor Google de teste (sobrescrever a verificação de identidade para devolver um perfil fixo; consulte a documentação atual do Better Auth para o caminho de `idToken` / `getUserInfo`) e fazer um cadastro via `auth.handler` com e sem o cookie `kioku_invite`. Esperado: sem cookie → recusado; com cookie válido → criado, e o hook enxerga o cookie. **Se o hook não enxergar o cookie**, use o plano B do spec §5.8 (token no `state`/outro canal que sobreviva ao OAuth) e ajuste a rota `accept` e este teste, mantendo as regras acima.
- [ ] **Step 2: Testes que falham** em `invites.test.ts`: token guardado só como hash (o valor bruto não existe em nenhuma coluna); `findUsableInvite` falha para expirado (8 dias depois), revogado e usado; `claimInvite` retorna `true` uma vez e `false` na segunda (duas chamadas em `Promise.all`); `listInvites` devolve os quatro estados; convite não é preso a e-mail (dois e-mails diferentes, mas só um consegue). Em `signup-gate.test.ts` acrescente: `ADMIN_EMAIL` entra como admin sem convite (caixa diferente também); usuário existente entra sem convite; convite usado por um segundo e-mail simultâneo → só um criado; falha na criação (provedor devolve erro) **não** consome o convite. Em `app.test.ts`/rotas: `POST /api/invites` por `user` → 403; por `admin` → 200 com link; `GET /api/me` devolve `role`.
- [ ] **Step 3: Rodar `pnpm --filter @kioku/api test`** — esperado: falha.
- [ ] **Step 4: Implementar** (`pnpm --filter @kioku/api db:generate` para a migração das tabelas do Better Auth e de `invites`), ligar `createAuth` ao `createApp` real (o harness continua usando o `AuthPort` falso, mas o teste do portão usa o Better Auth de verdade em PGlite).
- [ ] **Step 5: Rodar `pnpm --filter @kioku/api test && pnpm typecheck && pnpm lint`** — esperado: passa.
- [ ] **Step 6: Commit** `feat(api): login Google com Better Auth, convites e papel admin`.

---

### Task 9: `web` — sessão, tela de entrada e conta

**Files:**
- Create: `apps/web/src/auth/auth-client.ts`, `apps/web/src/auth/session.tsx`, `apps/web/src/auth/login-page.tsx`, `apps/web/src/auth/account-switch-dialog.tsx`, testes `*.test.tsx` ao lado de cada um.
- Modify: `apps/web/src/shell/app-shell.tsx`, `apps/web/src/strings/pt-BR.ts`, `apps/web/vite.config.ts`, `apps/web/package.json` (`better-auth`), `apps/web/src/data/app-data.ts` se precisar expor o `ctx`.

**Interfaces:**
- Produces:
  - `useSession(): { status: 'loading' | 'signed-out' | 'signed-in'; user: { name: string; email: string; role: 'admin' | 'user' } | null; offline: boolean; signIn(): Promise<void>; signOut(): Promise<void> }`
  - Persistência local para abrir offline: `localStorage['kioku:session']` com `{ accountId, name, email, role }` gravado a cada sessão confirmada online. Com rede, a verdade é `GET /api/me`; sem rede, vale o gravado.
  - `AccountSwitchDialog` (Radix AlertDialog existente): "Entrar com outra conta apaga os dados deste aparelho" com **Apagar e entrar** (chama `clearLocalData`) e **Cancelar** (faz `signOut` e volta).
- `AppShell` renderiza `LoginPage` quando `status === 'signed-out'` (sem sessão gravada e sem rede, o texto explica que o primeiro acesso precisa de internet) e o app normal quando `signed-in`.
- Ao `signOut`, os dados locais **permanecem** (o vínculo `accountId` evita que outra conta os receba).
- `vite.config.ts`: `workbox.navigateFallbackDenylist: [/^\/api\//]`; `server.proxy['/api'] = 'http://localhost:8787'`.

- [ ] **Step 1: Testes que falham** (RTL, `fetch` simulado): sem sessão gravada e `/api/me` 401 → mostra o botão "Entrar com Google" (texto em `strings`); com sessão gravada e rede caída → entra no app sem login e sem chamar nada que apague dados (**Review Focus 5**); com sessão gravada e `/api/me` 401 online → pede novo login e **mantém** o IndexedDB; `/api/me` devolvendo conta diferente da vinculada em `getSyncState().accountId` → abre `AccountSwitchDialog`, e só "Apagar e entrar" chama `clearLocalData` (**Review Focus 3**). Teste de configuração: o `workbox.navigateFallbackDenylist` contém o padrão de `/api/` (**Review Focus 4**; importar a config do Vite no teste ou checar o `sw.js` do build).
- [ ] **Step 2: Rodar `pnpm --filter @kioku/web test`** — esperado: falha.
- [ ] **Step 3: Implementar** com o cliente do Better Auth (consultar a documentação atual para `signIn.social({ provider: 'google', callbackURL: '/' })`), o provedor de sessão, a tela de entrada no tema Washi existente (tokens e componentes de `src/ui`), e os textos em `pt-BR.ts`.
- [ ] **Step 4: Rodar `pnpm --filter @kioku/web test && pnpm typecheck && pnpm lint`** — esperado: passa. Rodar também `pnpm --filter @kioku/web build` e abrir `apps/web/dist/sw.js` para confirmar que `/api/` está na lista de exclusão.
- [ ] **Step 5: Commit** `feat(web): login com Google, sessão offline e troca de conta`.

---

### Task 10: `web` — runner de sincronização e seção em Ajustes

**Files:**
- Create: `apps/web/src/sync/http-transport.ts`, `apps/web/src/sync/sync-runner.ts`, `apps/web/src/sync/use-sync-status.ts`, `apps/web/src/features/settings/account-section.tsx`, testes ao lado de cada um.
- Modify: `apps/web/src/features/settings/settings-page.tsx`, `apps/web/src/shell/app-shell.tsx`, `apps/web/src/strings/pt-BR.ts`.

**Interfaces:**
- Consumes: Task 4 (`syncOnce`, `SyncTransport`, `SyncError`, `getSyncState`), Task 9 (`useSession`).
- Produces:
  - `createHttpTransport(fetchImpl?: typeof fetch): SyncTransport` — `GET /api/me` e `POST /api/sync` (JSON, `credentials: 'same-origin'`); 401 → `SyncError('unauthorized')`; falha de fetch → `SyncError('network')`; 5xx → `SyncError('server')`.
  - `startSyncRunner(ctx: Ctx, transport: SyncTransport, opts?: { intervalMs?: number }): { trigger(): void; stop(): void; subscribe(fn: (s: SyncStatus) => void): () => void }` com `SyncStatus = { state: 'idle' | 'syncing' | 'offline' | 'unauthorized' | 'mismatch' | 'error'; lastSyncAt: number | null; pending: number }`; `intervalMs` padrão 180 000. Gatilhos: início, evento `online`, `visibilitychange` para visível, fim de sessão de estudo (`trigger()` chamado por quem a encerra), intervalo, e o botão "Sincronizar agora". Um sync por vez **entre abas** via `navigator.locks.request('kioku-sync', { ifAvailable: true }, …)`.
  - `useSyncStatus(): SyncStatus`.
- Ajustes ganha "Conta e sincronização": nome/e-mail, "Sair", estado (última sincronização, pendências, "Sincronizar agora", aviso em `unauthorized` com botão "Entrar de novo").
- O runner só roda com `status === 'signed-in'`; `mismatch` abre o `AccountSwitchDialog` da Task 9.

- [ ] **Step 1: Testes que falham:** `createHttpTransport` mapeia 401/rede/5xx para o `SyncError` certo e envia o corpo esperado; o runner chama `syncOnce` ao iniciar, ao disparar `online`, a cada intervalo (relógio falso), não roda dois ao mesmo tempo (segunda chamada durante a primeira vira no máximo um sync seguinte), respeita o lock entre abas (`navigator.locks` simulado indisponível → pula), publica `offline` quando o transporte lança `network`, `unauthorized` em 401 sem apagar dados, `mismatch` quando o motor lança `account_mismatch`; a seção de Ajustes mostra as pendências e o botão chama `trigger`.
- [ ] **Step 2: Rodar `pnpm --filter @kioku/web test`** — esperado: falha.
- [ ] **Step 3: Implementar** o transporte, o runner e a seção; chamar `trigger()` no fim da sessão de estudo (onde hoje o Fim da sessão é exibido).
- [ ] **Step 4: Rodar `pnpm --filter @kioku/web test && pnpm typecheck && pnpm lint`** — esperado: passa.
- [ ] **Step 5: Commit** `feat(web): sincronização automática e painel de conta em Ajustes`.

---

### Task 11: `web` — rota de convite e tela de convites (admin)

**Files:**
- Create: `apps/web/src/features/invite/invite-page.tsx`, `apps/web/src/features/settings/invites-section.tsx`, testes ao lado de cada um.
- Modify: `apps/web/src/router.tsx`, `apps/web/src/features/settings/settings-page.tsx`, `apps/web/src/shell/app-shell.tsx`, `apps/web/src/strings/pt-BR.ts`.

**Interfaces:**
- Consumes: Task 8 (rotas), Task 9 (`useSession`, cliente de auth).
- Produces: rota pública `/convite/$token` renderizada **fora** do portão de login; ela chama `POST /api/invites/accept`, e se aceito inicia o login do Google; se `invalid_invite`, mostra "Convite inválido, expirado ou já usado". `InvitesSection` (só se `role === 'admin'`): botão "Criar convite" mostra o link uma vez com "Copiar", lista com os quatro estados e "Revogar" nos pendentes.

- [ ] **Step 1: Testes que falham:** a rota `/convite/abc` com `accept` aceito dispara o login; com 400 mostra a mensagem; a seção não aparece para `user`; para `admin` cria, mostra o link uma vez (ao recarregar a lista não há link), lista os estados e revoga.
- [ ] **Step 2: Rodar `pnpm --filter @kioku/web test`** — esperado: falha.
- [ ] **Step 3: Implementar** as duas telas e a rota; textos em `pt-BR.ts`.
- [ ] **Step 4: Rodar `pnpm test && pnpm typecheck && pnpm lint`** — esperado: tudo verde.
- [ ] **Step 5: Commit** `feat(web): página de convite e gestão de convites para admin`.

---

### Task 12: Deploy, CI e documentação

**Files:**
- Create: `vercel.json` (raiz), `api/index.ts` (raiz, entrada da função), `apps/api/.env.example`
- Modify: `.github/workflows/ci.yml` (nada novo se `pnpm test` já cobre `apps/api`; conferir), `docs/spec.md` (§8.2, §9, §11, §12, texto de login: só Google; M2 entregue), `README.md` (variáveis e passos), `apps/api/package.json` (`db:migrate`).

**Interfaces:**
- `vercel.json`: `installCommand: "pnpm install --frozen-lockfile"`; `buildCommand: "pnpm --filter @kioku/api db:migrate && pnpm --filter @kioku/web build"` (migra o banco de produção antes de publicar); `outputDirectory: "apps/web/dist"`; `regions: ["lhr1"]` (Londres, a mesma região do banco Neon `aws-eu-west-2`); `ignoreCommand: "[ \"$VERCEL_GIT_COMMIT_REF\" != \"main\" ]"` (sem previews); rewrite `/api/(.*)` → função e fallback de SPA para o resto, **sem** reescrever `/api`.
- `api/index.ts`: exporta o `createApp` real (Better Auth + `createDb(process.env.DATABASE_URL)`) no formato que a documentação atual de Hono na Vercel pede para o runtime Node. As variáveis lidas: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAIL`.

- [ ] **Step 1: Teste que falha** (`apps/api/src/env.test.ts`): `loadEnv({})` lança listando as variáveis que faltam (sem imprimir valores); com todas presentes devolve o objeto tipado. Implementar `loadEnv` e usá-lo em `api/index.ts` e em `dev.ts` (no dev, valores de teste e PGlite).
- [ ] **Step 2: Rodar `pnpm --filter @kioku/api test`** — esperado: falha, depois passa após implementar.
- [ ] **Step 3: Escrever** `vercel.json`, `api/index.ts`, `.env.example` (nomes, sem valores), atualizar `docs/spec.md` e `README.md`.
- [ ] **Step 4: Rodar `pnpm lint && pnpm typecheck && pnpm test && pnpm --filter @kioku/web build`** — esperado: tudo verde. Commit `feat: configuração de deploy na Vercel e documentação do M2`.
- [ ] **Step 5: Passos manuais do usuário** (peça um de cada vez, na ordem; segredos nunca no chat): (1) Neon: projeto já criado pelo usuário em Londres (`aws-eu-west-2`), Neon Auth e Data API desligados; copiar a connection string com `-pooler`; (2) Google Cloud Console: cliente OAuth "Aplicativo da Web" com redirect `https://kioku.hyoou.dev/api/auth/callback/google` (e, para testar local, `http://localhost:5173/api/auth/callback/google`); (3) Vercel: criar o projeto ligado a `github.com/jpyperez/kioku`, raiz = raiz do monorepo, runtime Node, colocar as seis variáveis (o MCP da Vercel pode criar o projeto e as variáveis não secretas; as secretas o usuário cola no painel); (4) adicionar o domínio `kioku.hyoou.dev` na Vercel e o CNAME `kioku` → `cname.vercel-dns.com` no Cloudflare, proxy desligado; (5) fazer merge em `main` e esperar o deploy.
- [ ] **Step 6: Verificação em produção** (checklist com o usuário): abrir `https://kioku.hyoou.dev`, entrar com a conta do e-mail de `ADMIN_EMAIL` (vira admin); criar um baralho e uma nota; criar um convite e abrir o link numa janela anônima com **outra** conta Google (entra); tentar entrar com uma terceira conta sem convite (recusada); no iPhone, instalar, entrar, ativar modo avião, estudar, reconectar e conferir no computador que as revisões chegaram; confirmar `GET https://kioku.hyoou.dev/api/health`.
- [ ] **Step 7: Registrar o marco** em `docs/spec.md` §12 (M2 entregue, pendências que sobraram) e commit `docs: M2 entregue`.

# M2 · Contas e sincronização — design

Data: 2026-12-01. Complementa `docs/spec.md` (§8.4, §8.5, §9, §11, §12) e substitui o que ele diz sobre login por link mágico.

## 1. Intenção

O Kioku funciona hoje num aparelho só, offline (M1a dados, M1b interface). O M2 faz o mesmo app rodar em vários aparelhos do mesmo usuário e converger, sem nunca atrapalhar o estudo offline. É o que torna o app útil de verdade: estudar no celular e no computador com a mesma fila.

**Pronto quando:** dois aparelhos usam o app offline, depois ficam online e acabam com os mesmos baralhos, notas, revisões e marcas de dia.

## 2. Objetivos, não objetivos, antiobjetivos

**Objetivos**
- Login com Google, sem senha. Acesso controlado por convite, sem lista de e-mails permitidos.
- Sincronização push/pull com cursor, entre o IndexedDB e o Neon.
- Deploy em produção em `kioku.hyoou.dev` (web estático + API Hono na Vercel, mesma origem).
- `sync-merge` do `core` com `JSON.stringify` canônico (chaves ordenadas), pendência obrigatória do spec §12.1.

**Não objetivos (ficam para depois)**
- Link mágico e Resend (o login é só Google).
- Push/lembretes e cron (M3). Estatísticas e busca (M4).
- Websocket e tempo real. Desfazer exclusão. Sentry (continua previsto no spec, mas fora deste marco).
- Ambiente de preview por PR e branch de banco por PR (a Vercel e o Neon são só produção).
- Migrar dados de `kioku.lab`: o usuário confirmou que não há dados a manter.

**Antiobjetivos (falha mesmo que "funcione")**
- Perder uma revisão (`ReviewLog`) ou uma marca de dia por causa do sync.
- Enviar dados de uma conta para outra conta no mesmo aparelho.
- Sync que bloqueia, atrasa ou quebra o estudo offline.
- Conteúdo de cartões em logs do servidor.

## 3. Restrições

- Web já existente: Vite + React + Dexie, `userId` local fixo `'local'` (`LOCAL_USER_ID`), `meta.syncCursor` já reservado em `packages/data`.
- O estado FSRS por cartão (`cardState`) é um cache derivado do `ReviewLog` e não sincroniza. Depois de aplicar logs vindos do servidor, o cliente precisa reconstruí-lo para os cartões afetados, do mesmo jeito que a importação de backup já faz.
- Vercel: projeto novo na conta `jpyperezs-projects`; repositório `github.com/jpyperez/kioku`; domínio `hyoou.dev` está no Cloudflare (CNAME `kioku` → `cname.vercel-dns.com`, proxy desligado).
- Corpo de requisição da função Vercel é limitado (~4,5 MB): o push precisa ser em lotes.
- O app abre offline depois do primeiro login (spec §9).

## 4. Abordagens consideradas (detecção de mudanças no cliente)

1. **Fila de saída (`outbox`) preenchida por hooks do Dexie — escolhida.** Os hooks das cinco tabelas sincronizáveis anotam `(tabela, id)` na mesma transação da gravação. O push lê o registro atual, então várias edições viram uma. Quase não mexe nas funções de `packages/data`, e importações (backup, CSV) entram na fila sozinhas. Custo: é preciso suprimir os hooks ao aplicar dados que vieram do servidor.
2. **Fila escrita à mão em cada função de dados.** Explícita, mas toca em tudo e um esquecimento vira bug silencioso.
3. **Marca-d'água de horário (`updatedAt` > último push).** Mais simples, mas falha com relógio errado e com backup importado (`updatedAt` antigo), e o `ReviewLog` nem tem `updatedAt`.

**Escolha do usuário:** a 1.

## 5. Decisões

### 5.1 Contas e convites
- **Better Auth** montado no Hono em `/api/auth/*`, só o provedor Google, cookie de sessão `SameSite=Lax`, mesma origem. Persistência no Neon.
- **Primeiro admin:** variável `ADMIN_EMAIL` na Vercel, com o e-mail do admin (o valor fica só no painel). Quem entra com esse e-mail vira `admin` sem convite. *(decisão do usuário: o e-mail; mecanismo: minha escolha)*
- **Convite (spec §9, sem mudanças de regra):** admin cria em Ajustes; o link `kioku.hyoou.dev/convite/<token>` é mostrado uma vez, só o hash do token é guardado; 7 dias; não preso a e-mail; revogável; estados pendente/usado/expirado/revogado.
- **Como o token atravessa o OAuth:** a rota `/convite/:token` do web chama a API, que valida o convite (pendente e não expirado) e grava um cookie `httpOnly` de vida curta com o token. Em seguida o web inicia o login do Google. No hook de criação de usuário do Better Auth, se o e-mail não é o do admin, a API lê o cookie, valida o convite e permite a criação; senão recusa com erro. O convite é consumido só quando o usuário é efetivamente criado (login completo); falha no meio mantém o convite válido. O consumo precisa ser atômico (dois usos simultâneos: só um vence). *(minha escolha de mecanismo; verificar no primeiro passo do plano que o hook enxerga cookies da requisição)*
- Usuário já existente entra sem convite. Sem convite válido e sem conta, o login é recusado com mensagem clara.
- Papéis: `admin` e `user`. Só admin vê e usa a tela de convites.

### 5.2 Servidor e dados
- **Hono** como função da Vercel; **Neon Postgres** com **Drizzle** e o driver serverless do Neon (Better Auth tem adaptador Drizzle). *(minha escolha)*
- Tabelas de sincronização no servidor, espelhando `types.ts` com colunas tipadas e `user_id` em todas: `decks`, `notes`, `review_logs`, `day_marks`, `settings`. Mais as tabelas do Better Auth e `invites`.
- Cada linha sincronizável tem um `seq` monotônico atribuído pelo servidor (cursor de pull).
- **Segurança do cursor:** `seq` de uma sequência do Postgres pode ser confirmado fora de ordem entre transações concorrentes, e o cliente pularia linhas. Por isso cada push de um usuário toma um lock consultivo por usuário (`pg_advisory_xact_lock`), serializando as escritas daquele usuário. Aí a ordem de `seq` é a ordem de commit.
- O `userId` nunca vem do cliente: o servidor usa o da sessão.

### 5.3 Protocolo
- **`POST /api/sync`** recebe `{ cursor, changes }` e devolve `{ changes, nextCursor, hasMore }`.
  - `changes` do cliente: lista de registros por tabela, em lotes de até ~500, sem `userId`.
  - Para cada registro, o servidor lê o existente (travado) e aplica `mergeRecord` (decks, notes, settings) ou união por `id` com desempate canônico (`review_logs`, `day_marks`), do `@kioku/core`. Só grava, e só avança `seq`, se o resultado mudou.
  - A resposta traz as linhas com `seq` > cursor, em páginas; o cliente repete até `hasMore = false`.
- **Cliente:** aplica o que veio com o mesmo merge do `core`, numa transação do Dexie com os hooks da fila suprimidos, grava `meta.syncCursor` e reconstrói o `cardState` dos cartões afetados.
- **Fila:** tabela `outbox` com chave `(tabela, id)` e um contador que sobe a cada gravação. Depois do push, remove-se a entrada só se o contador continua o mesmo que foi enviado (edição durante o voo volta no próximo ciclo).
- **Gatilhos:** abrir o app, fim de sessão, evento `online` e intervalo de poucos minutos com o app aberto e online. Um sync por vez. Falha de rede é silenciosa e tenta de novo.

### 5.4 Cliente: conta e sessão
- O app exige login na primeira vez (tela de entrada com "Entrar com Google"). Depois, abre offline com a sessão lembrada localmente; sem rede, não tenta validar.
- O cliente continua gravando `userId = 'local'`; o servidor troca pelo `userId` da sessão. Ao baixar, o cliente reescreve para `'local'`.
- O `meta` guarda o id da conta ligada ao banco local. **Se outra conta entrar no mesmo aparelho**, o app avisa e só prossegue apagando os dados locais (ou cancelando), para nunca enviar dados de uma conta para outra.
- Sessão expirada com rede: pede novo login, sem apagar nada local.
- Tela de Ajustes ganha: conta e sair, estado do sync (última sincronização, pendências, "sincronizar agora") e, para admin, convites.

### 5.5 `core`
- Nova função de serialização canônica (chaves ordenadas, recursiva) usada em `mergeRecord` e `mergeAppendOnly` no lugar de `JSON.stringify`. TDD em `packages/core`. O `canon`/`same` de `packages/data/src/backup.ts` passa a usar a mesma função.

### 5.6 Deploy e infraestrutura
- Um projeto Vercel só de produção, ligado ao repositório, deploy a partir de `main`; previews desativados (não há banco de preview).
- Web estático (`apps/web`) e `apps/api` como função; rewrite `/api/*` → função.
- Variáveis: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAIL`.
- Migrações do banco com Drizzle, aplicadas antes de publicar. O `buildCommand` do `vercel.json` é `pnpm --filter @kioku/api db:migrate && pnpm --filter @kioku/api build && pnpm --filter @kioku/web build`: o bundle da API (`apps/api/dist/server.mjs`, importado por `api/index.mjs`) sai do próprio `buildCommand`, sem depender do script `vercel-build` da raiz (que continua existindo).
- O build servido em `kioku.lab:31853` deixa de ser o alvo (o Google exige domínio público).
- **Passos manuais do usuário, na ordem:** (1) criar o projeto no Neon e passar a connection string para a Vercel; (2) criar o cliente OAuth no Google Cloud Console (redirect `https://kioku.hyoou.dev/api/auth/callback/google`); (3) criar o projeto na Vercel e colocar as variáveis; (4) adicionar o domínio `kioku.hyoou.dev` na Vercel e o CNAME no Cloudflare (DNS only).

### 5.7 Testes
- `core`: testes do desempate canônico (ordem das chaves não muda o resultado).
- API: Vitest com Hono (`app.request`) contra Postgres em processo (PGlite) *(minha escolha; se o Drizzle com PGlite der problema, o plano decide)*. Cobre: convite (válido, expirado, revogado, usado, concorrência), recusa sem convite, `ADMIN_EMAIL`, merge LWW e tombstone no servidor, paginação por cursor, lock por usuário, isolamento entre usuários.
- **Convergência:** teste que liga dois bancos Dexie (`fake-indexeddb`) à API em processo, faz edições e revisões offline nos dois, sincroniza e confere que ficam iguais (inclusive `cardState`). É o marco automatizado.
- Verificação manual final pelo usuário: dois aparelhos reais, um deles em modo avião; convite para uma segunda conta Google; conta não convidada recusada.

### 5.8 Escolhas minhas depois da revisão (marcadas para conferência)
- **Dados locais antes do primeiro login:** o app já roda sem conta (M1b). No primeiro login, se o banco local ainda não está ligado a nenhuma conta, ele é adotado: tudo entra na fila e sobe. Se já está ligado a outra conta, vale o aviso de troca (§5.4). Se a conta já tem dados no servidor, o merge normal junta os dois lados (nada é apagado).
- **Várias abas:** um lock entre abas (Web Locks) garante um sync por vez; cursor e dados aplicados são gravados na mesma transação do Dexie.
- **Exclusões:** sem desfazer e sem limpeza de tombstones no M2 (spec §8.5). Apagar baralho já grava tombstones em cascata nas notas (`decks.ts`); o sync só os carrega.
- **Sem chaves estrangeiras no servidor:** páginas chegam por `seq`, não por dependência, então notas órfãs e logs sem nota são tolerados (como no Dexie, que também não tem FK). A UI continua ignorando o que não resolve.
- **`DayMark` duplicado:** aceito. A sequência já deduplica por dia (`computeStreak` recebe um `Set` de dias), então dois aparelhos na mesma data contam como um dia.
- **Conta em cache:** `GET /api/me` e a resposta do `/api/sync` devolvem o id da conta; o cliente compara com o id guardado em `meta`, nunca com um cache. `401` online pede novo login sem apagar nada.
- **Reconstrução do `cardState`:** a existente (`rebuildCardState`) refaz tudo. Basta chamá-la depois de um pull que trouxe logs ou notas; sem versão incremental no M2.
- **Runtime da API:** Node (não Edge), com o `Pool` WebSocket do Neon, necessário para o lock consultivo dentro de uma transação. Raiz do projeto Vercel = raiz do monorepo.
- **Validação:** esquemas (zod) para os registros recebidos e limite de tamanho por lote e por campo.
- **Se o gancho do Better Auth não enxergar o cookie do convite:** o token vai em outro canal que sobreviva ao OAuth (por exemplo, no `state`), mantendo as mesmas regras de consumo.

## 6. Deixado para quem for construir
- Esquema exato das tabelas e dos índices; nomes de arquivos e pastas de `apps/api`.
- Como organizar a tela de entrada, o aviso de troca de conta e a seção de convites (textos em `strings/pt-BR.ts`, tema Washi existente).
- Tamanho de lote, intervalo do sync periódico, tratamento de erros de rede.
- Como reutilizar a reconstrução de `cardState` já existente em `packages/data`.
- Se o consumo atômico do convite vai no mesmo transação da criação do usuário ou como "reservar e liberar".

# Kioku

Kioku é um app de repetição espaçada (flashcards) baseado no algoritmo FSRS. A especificação completa está em [docs/spec.md](docs/spec.md).

## Desenvolvimento

Requer Node 24 e pnpm 10.

```sh
pnpm install
pnpm test
pnpm typecheck
pnpm lint
```

## Estrutura

Monorepo pnpm.

- `packages/core` (`@kioku/core`): domínio puro, sem I/O. Contém FSRS, notas e cloze, dia de estudo, meta diária, sequência, conquistas, merge de sync e CSV.
- `packages/data` (`@kioku/data`): camada de dados offline (Dexie): baralhos, notas, fila, revisão, resumo, CSV e backup.
- `apps/web` (`@kioku/web`): PWA (Vite + React). Veja [apps/web/README.md](apps/web/README.md).
- `apps/api` (`@kioku/api`): API Hono (Better Auth com Google, convites, sincronização) com Drizzle no Neon. `src/server.ts` é a montagem de produção; `src/dev.ts` é um servidor local com autenticação falsa, só para desenvolvimento.
- `apps/api/vercel-entry.mjs`: entrada da função do serviço `api` na Vercel; reexporta o bundle `apps/api/dist/server.mjs`.

## Comandos

```sh
pnpm install    # instala as dependências
pnpm test       # testes (vitest)
pnpm typecheck  # checagem de tipos
pnpm lint       # lint (biome)
pnpm format     # formata o código (biome)
pnpm --filter @kioku/web dev      # app em http://localhost:5173
pnpm --filter @kioku/web build    # build de produção (dist/, com service worker)
pnpm test:e2e                     # E2E do fluxo de estudo (Playwright; precisa de `playwright install chromium`)
pnpm --filter @kioku/api dev      # API local em http://localhost:8787 (PGlite, login falso; recusa DATABASE_URL)
pnpm --filter @kioku/api build    # bundle de produção da API (dist/server.mjs)
pnpm --filter @kioku/api db:migrate  # aplica as migrações no banco de DATABASE_URL
```

## Deploy (Vercel + Neon)

Produção em `https://kioku.hyoou.dev`: um só projeto da Vercel com dois _services_ na mesma origem, o PWA estático (`web`) e a API Hono como função Node (`api`). Só `main` publica; não há previews por PR nem banco de preview. A configuração está em [vercel.json](vercel.json):

- serviço `api` (raiz `apps/api`, framework `hono`, entrada `vercel-entry.mjs`, `maxDuration` 30 s): build `pnpm db:migrate && pnpm build`. As migrações rodam no banco de produção antes de publicar (um erro nelas derruba o deploy) e depois o esbuild gera `dist/server.mjs` (um só arquivo ESM, importado por `vercel-entry.mjs`);
- serviço `web` (raiz `apps/web`, framework `vite`, saída `dist`): build `pnpm build`. Dentro dele, o que não é arquivo cai no SPA (`index.html`), menos `/assets/*`: um asset com hash antigo responde 404 em vez de HTML. `sw.js` sai com `Cache-Control: no-cache`;
- roteamento público (rewrites do topo): `/api` e `/api/*` vão para `api`, que recebe o caminho original (o Hono monta as rotas em `/api`); todo o resto vai para `web`. Não há bindings: o navegador chama `/api/*` na mesma origem e nenhum serviço chama o outro;
- instalação `pnpm install --frozen-lockfile` nos dois serviços;
- o script `vercel-build` da raiz (`pnpm --filter @kioku/api build`) só existe para o CI conferir o bundle; a Vercel não o usa;
- região `lhr1` (Londres), a mesma do banco;
- só `main` publica: o `ignoreCommand` de cada serviço pula qualquer outro branch e também deploys sem metadados do git (por exemplo `vercel --prod` pela CLI, em que `VERCEL_GIT_COMMIT_REF` vem vazio).

### Variáveis de ambiente

As da tabela abaixo são obrigatórias: se faltar alguma, a função não sobe e o log lista só os nomes que faltam. As de push (seção seguinte) são opcionais. Modelo em [apps/api/.env.example](apps/api/.env.example).

| Variável               | Conteúdo                                                   |
| ---------------------- | ---------------------------------------------------------- |
| `DATABASE_URL`         | connection string do Neon com `-pooler` no host            |
| `BETTER_AUTH_SECRET`   | segredo aleatório de 32+ bytes (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL`      | `https://kioku.hyoou.dev`                                  |
| `GOOGLE_CLIENT_ID`     | ID do cliente OAuth do Google                              |
| `GOOGLE_CLIENT_SECRET` | segredo do cliente OAuth do Google                         |
| `ADMIN_EMAIL`          | e-mail da conta Google que vira admin no primeiro login    |

Para migrar à mão, `DATABASE_URL_UNPOOLED` (opcional, a connection string direta do Neon, sem `-pooler`) tem prioridade sobre `DATABASE_URL` no `db:migrate`; a API em produção só lê `DATABASE_URL`.

Segredos nunca entram no git nem no chat; só no painel da Vercel.

#### Lembrete diário (Web Push, opcional)

Só liga com as **quatro** variáveis juntas; sem alguma, as rotas de push respondem 503 e o resto do app segue normal. Um valor malformado (chave VAPID fora do formato, `VAPID_SUBJECT` que não começa com `mailto:` ou `https:`) desliga o push do mesmo jeito: o log registra só o nome do erro, nunca os valores, e a API não cai.

| Variável            | Conteúdo                                                                 |
| ------------------- | ------------------------------------------------------------------------ |
| `VAPID_PUBLIC_KEY`  | chave pública VAPID (a mesma que o navegador usa para assinar)           |
| `VAPID_PRIVATE_KEY` | chave privada VAPID (**Sensitive**)                                      |
| `VAPID_SUBJECT`     | contato do operador, p. ex. `mailto:voce@exemplo.com`                    |
| `CRON_SECRET`       | segredo aleatório (`openssl rand -base64 32`, **Sensitive**)             |

Gere o par VAPID uma vez com `npx web-push generate-vapid-keys`. A Vercel envia `Authorization: Bearer $CRON_SECRET` nas chamadas agendadas; `/api/push/run` recusa (401) qualquer outra.

O `vercel.json` declara o Schedule `push-reminders` (`*/15 * * * *`, `GET /api/push/run`). Cada execução considera o lembrete que caiu nos últimos 30 min, então uma execução atrasada ou perdida não pula o dia; o envio é no máximo um por aparelho por dia de estudo. Para validar: depois do deploy, confira em Settings > Schedules (ou `vercel schedules ls`) que ele aparece e rode-o com `vercel schedules invoke push-reminders`; sem o cabeçalho, `curl https://kioku.hyoou.dev/api/push/run` deve dar 401, e com `-H "Authorization: Bearer $CRON_SECRET"` deve devolver `{"sent":N,"removed":N,"skipped":N}`.

### Configuração manual, na ordem

1. **Neon:** projeto na região Londres (`aws-eu-west-2`), com Neon Auth e Data API desligados. Copie a connection string **pooled** (host com `-pooler`).
2. **Google Cloud Console:** crie um cliente OAuth do tipo "Aplicativo da Web" com os URIs de redirecionamento `https://kioku.hyoou.dev/api/auth/callback/google` e, opcionalmente, `http://localhost:5173/api/auth/callback/google` (para um teste local futuro: hoje o `pnpm --filter @kioku/api dev` usa login falso e não fala com o Google).
3. **Vercel:** crie o projeto ligado a `github.com/jpyperez/kioku`, com o diretório raiz = raiz do repositório (o `vercel.json` define o resto). Cadastre as seis variáveis no escopo **Production**, com os segredos (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_SECRET`) marcados como **Sensitive**.
4. **Domínio:** adicione `kioku.hyoou.dev` ao projeto na Vercel e, no Cloudflare, o CNAME `kioku` → `cname.vercel-dns.com` com o **proxy desligado** (DNS only).
5. Faça merge em `main` e espere o deploy.

### Verificação em produção

- [ ] `GET https://kioku.hyoou.dev/api/health` responde `{"ok":true}`.
- [ ] Entrar com a conta Google de `ADMIN_EMAIL`: a conta vira admin (Ajustes mostra a gestão de convites).
- [ ] Criar um baralho e uma nota.
- [ ] Criar um convite e abrir o link numa janela anônima com **outra** conta Google: o cadastro entra.
- [ ] Tentar entrar com uma terceira conta, sem convite: é recusada.
- [ ] No iPhone: instalar o PWA, entrar, ativar o modo avião, estudar, reconectar e conferir no computador que as revisões chegaram.

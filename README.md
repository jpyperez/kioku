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
- `apps/api`: virá no M2.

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
```

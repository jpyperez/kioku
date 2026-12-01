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
- `apps/web` e `apps/api`: virão nos próximos marcos.

## Comandos

```sh
pnpm install    # instala as dependências
pnpm test       # testes (vitest)
pnpm typecheck  # checagem de tipos
pnpm lint       # lint (biome)
pnpm format     # formata o código (biome)
```

# M3c · Tela Progresso (heatmap + conquistas) — design

## Intenção
Dar ao hábito um lugar para ser visto: um calendário das últimas semanas e os carimbos de constância (spec §5.4). A meta diária já está nos Ajustes, então ela **não** entra no M3c.

## Objetivos
- Nova tela **Progresso** no lugar da aba "Novo" da navegação (criar nota segue pelo botão dentro de cada baralho; a rota `/nota/novo` permanece).
- Heatmap das ~20 semanas terminando hoje: cada dia é **cumprido**, **protegido** (freeze), **perdido** ou **vazio**. Só marca cumprido ou não; sem intensidade por quantidade de revisões (decisão do usuário).
- Conquistas em carimbos: sequência de 7/30/100/365 dias e 1.000/10.000 revisões. Não alcançadas aparecem apagadas, com o progresso até a próxima.

## Não objetivos
- Meta diária nos Ajustes (já existe). Retenção e previsão de carga (M4, entrarão nesta mesma tela). Data de desbloqueio. Nada de XP nem ranking.

## Anti-objetivo
Qualquer recompensa que dependa da nota dada às revisões (corromperia o FSRS). Conquistas e heatmap leem só `DayMark` e a contagem de revisões.

## Abordagens
- **A (escolhida):** `getProgressSummary(ctx)` em `@kioku/data`, no molde de `getStreakSummary`. Sem gravar nada; conquistas recalculadas a cada leitura. Sem migração nem sync novo, funciona offline.
- B: gravar cada conquista ao desbloquear (entidade sincronizada com data). Descartada: mais sync e migração, sem ganho que o spec peça.
- C: calcular no componente. Descartada: lógica sem teste isolado, foge do padrão.

## Design
- `@kioku/data`: `getProgressSummary(ctx)` devolve `{ studyDay, grid, achievements }`.
  - `grid`: ~20 semanas alinhadas por semana, terminando hoje; dia → `met | frozen | missed | none | pending` (hoje não cumprido = `pending`), reusando `computeStreak`/`metDaysFromMarks` do core.
  - `longestStreak` derivado dos dias calculados; `totalReviews` = contagem do ReviewLog local.
  - `achievements`: usa `evaluateAchievements` do core; para cada uma, `unlocked` e, se bloqueada, o progresso (valor atual / limiar).
- Web: `features/progress/progress-page.tsx` com `useLiveData`, rota `/progresso`, aba "Progresso" no lugar de "Novo", textos em `strings/pt-BR.ts`. Heatmap acessível (rótulo por dia ou resumo em texto), cores só por tokens, tema claro e escuro.

## Restrições
Mobile primeiro (altura com `dvh`), WCAG 2.2 AA (estado não só por cor), português, tudo offline.

## Fica para quem constrói
Largura exata da grade e início da semana; texto dos carimbos; ícone da aba; atualizar spec §12 e testes que citam a aba "Novo" (shell, router).

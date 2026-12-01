# Etapa 9: Prontidão para implementação (plano M0)

- **Alvo (DetailedRange):** `docs/superpowers/plans/2026-12-01-m0-fundacao.md`, L1–576. A spec não tem seção de plano, então o plano M0 entra no lugar dela.
- **Contexto:** `docs/spec.md`, `docs/review/intermediate_zoom_out_report.md`
- **Revisores (isolados, em paralelo):** egm-implementation-readiness e egm-codebase-details (padrão `implementation-readiness-standard`), egm-style
- **Status:** os 3 concluíram.
- **Vereditos:** readiness **NÃO PRONTO** (1 Blocker, 11 Major, 11 Nit) · codebase-details: aprovar com mudanças (1 Blocker condicional, 12 Major, 12 Nit) · style: 0 Blocker, 8 Major, 13 Nit

## Verificação no npm pelo orquestrador (2026-12-01)

Rodei `npm view` para resolver as dúvidas de versão que os revisores levantaram:

| Pacote | `latest` | Plano diz | Consequência |
|---|---|---|---|
| `ts-fsrs` | **6.0.1** | `^6` | `^6` existe. O Blocker condicional de codebase-details (B1) **não se confirma**. Ainda é preciso conferir se a API usada (`generatorParameters`, `createEmptyCard`, `next`/`repeat`, campos de `Card`/`ReviewLog`) continua igual na 6.x. |
| `typescript` | **7.0.2** | "TypeScript 5", sem pino | 🔴 **Instalar sem versão traz o TS 7 (o port nativo em Go).** Isso contradiz o Tech Stack e pode mudar opções e o comportamento do `tsc`. É preciso fixar a versão (`~5.x` ou adotar a 7 de forma explícita). |
| `pnpm` | **12.25.1** | `pnpm@10` | O valor não tem semver completo, e a major ficou duas versões para trás. Fixar a versão exata. |
| `vitest` | **5.1.2** | sem pino | Fixar. |
| `@biomejs/biome` | **2.6.9** | não instalado | Instalar na raiz com versão exata e usar o formato 2.x do `biome.json`. |
| `uuid` | **14.0.3** | `^11` | Funciona, mas está atrasado. Escolher uma major de propósito. |
| `papaparse` | 5.7.1 | — | ok |
| `fsrs-browser` | 6.6.0 | "resolve §13" | O pacote existe. Ainda não foi confirmado que funciona no cliente com FSRS-6. |

---

## 🔴 Blockers

**R1. O plano contradiz o conjunto P0 da Etapa 8** [readiness-B1, codebase-M12]
O plano grava `DayMark{clearedDueAt}` (precisa ser `goalMetAt`), mantém a meta em `minutes` (L136, L337, L366) e faz o LWW de `Note` por campo (L127, L450). O Step 0 só acrescenta uma linha na §8.4 (a spec continua com `Card.deletedAt`, `fields` e `StreakLedger`). São formatos que vão para o sync: mudá-los depois do M2 exige migração. **Decidir e aplicar o P0 antes da Task 1.**

**R2. Versões de ferramentas sem pino, ou erradas** [codebase-M4, codebase-M5, readiness-M2, style-M7, mais a verificação no npm]
`typescript` sem versão instala a 7.x. `pnpm@10` é inválido para o Corepack/`action-setup` e está atrasado. `vitest` não tem pino. Isso viola a regra de zero decisões para quem executa o plano.

## 🟡 Majors

**R3. Biome não é instalado, a config não é literal e o código do plano não passa no `biome ci`** [readiness-M1, codebase-M1, codebase-M2]
Adicionar `@biomejs/biome@2.6.x` na raiz e escrever o `biome.json` literal (no Biome o padrão é tab, então é preciso declarar `indentStyle: "space"`). Criar um script `format` (`biome check --write`) e rodá-lo antes de cada `lint`.

**R4. O `typecheck` deve falhar nos `.d.ts` do Vitest/Vite** [codebase-M3]
Falta `skipLibCheck: true` e `@types/node`. Escrever o `tsconfig.json` do core literalmente.

**R5. `studyDayStart` com DST: hora inexistente ou ambígua sem regra, e testes que não cobrem o risco** [readiness-M3, codebase-M10, style-N2]
Regra sugerida: hora na lacuna → primeiro instante válido depois dela; hora ambígua → primeira ocorrência. Adicionar testes NY 2026-03-08 (virada 2) e 2026-11-01 (viradas 1 e 4). Validar `rolloverHour ∈ [0,23]` e decidir o que fazer com fuso inválido.

**R6. Número da linha no CSV errado depois de linhas em branco** [readiness-M4, codebase-M8]
Com `skipEmptyLines: 'greedy'`, o `meta.cursor` do registro anterior fica antes das linhas puladas. Ajustar o algoritmo e adicionar um teste com linha vazia no meio do arquivo.

**R7. Autodetecção de separador e erros do Papa** [readiness-M5, codebase-M9]
Usar `delimitersToGuess: [';', ',', '\t']`. Arquivo de uma coluna só cai em `,` e trunca o texto, o que precisa de regra. Definir a mensagem em português para `MissingQuotes`/`InvalidQuotes`.

**R8. Regex do cloze** [readiness-M10, codebase-M7, codebase-N4]
Não atravessa quebras de linha (usar a flag `s`). KaTeX com `}}` fecha o cloze antes da hora (escolher uma convenção ou um parser). `c0` e ordinal inválido em `renderCard` estão indefinidos. Faltam testes.

**R9. `mergeDeck`/`mergeAppendOnly` subespecificados e sem testes; snippets da Task 8 não compilam** [readiness-M6, codebase-M11, readiness-N1]
Falta definir o tombstone contra o LWW em `Deck`, `fieldUpdatedAt` = máximo por campo (se continuar por campo) e quem vence com o mesmo `id` e conteúdo diferente. Falta registrar a política para baralhos de mesmo nome criados offline e notas órfãs de baralho apagado. Os testes usam `a`/`b` fora de escopo e `note()`/`base` não estão definidos.

**R10. "Vencido" não está definido** [readiness-M7]
Não está dito se aprendizado em minutos conta, se cartões novos contam, nem qual é o corte (`due ≤ agora` ou `< início de amanhã`). Isso afeta a meta e o `DayMark`. Definir em uma frase ou criar `isDue()` puro com testes.

**R11. Como o `apps/api` vai consumir o core no M2** [readiness-M8]
`main` aponta para `src/index.ts` sem build e usa `moduleResolution: bundler`. Funciona no Vite, mas a Vercel Function pode não transpilar. Registrar a estratégia agora (bundler incluindo o workspace, ou `tsup` para `dist`).

**R12. Export CSV sem BOM quebra a ida e volta pelo Excel BR** [readiness-M9]
Começar com `﻿`, especificar o escape de aspas e testar.

**R13. BOM invisível literal no teste e no texto** [codebase-M6, style-M8]
O formatador pode removê-lo sem aviso, e aí o teste passa pelo motivo errado. Escrever `﻿`.

**R14. `formatInterval`: arredondamento de horas e dias indefinido, e saída "2,0 ano"** [readiness-M11, codebase-N3]
Usar `Math.round` por faixa e decidir singular ou plural pelo valor já formatado. Testar as bordas.

**R15. Afirmações maiores que a evidência** [style-M1–M4]
"100% testável" (L7). "Determinística entre aparelhos (há teste)" (L34), quando o teste roda num único processo. `fsrs-browser` "resolve a §13" (L35, L574), sem nenhuma verificação. "Padrão de mercado" (L31).

**R16. Termos e idioma** [style-M5, style-M6]
"Nota" com três sentidos: avaliação, `Note` e observação. Rótulos em inglês (Goal, Files, Step, Expected) num corpo em português.

## 🟢 Nits (resumo)

- As Tasks 3 a 8 rodam só `vitest`. Incluir `typecheck` + `lint` em todas. [readiness-N2]
- `uuid.v7()` lê o relógio, o que contradiz "o core não chama `Date.now()`". [readiness-N3]
- `exactOptionalPropertyTypes` + `w?: params` exige spread condicional. Validar 21 pesos. Conflito entre o `Rating` do domínio e o do `ts-fsrs`. [readiness-N5, codebase-N5]
- `computeStreak` com dias no futuro. `summarizeDays` com `DayMark` sem logs. [readiness-N6, N7, codebase-N6]
- CSV: frente só com espaços, `tipo` sem diferenciar acento e maiúscula, NFC na chave de duplicados, precedência de erros. [readiness-N8, codebase-N7]
- `index.test.ts` e `types.ts` sem funções. `pnpm-lock.yaml` e `index.test.ts` fora da lista de Files. `vitest.config.ts` e imports dos snippets não especificados. `DEFAULT_SETTINGS` sem inicializador. [readiness-N9, codebase-N1, N2, N10]
- O critério do M0 "verde no CI" não é verificável sem push. [readiness-N11]
- Actions `@v4` usam Node 20, que está em descontinuação. Declarar `onlyBuiltDependencies` no pnpm. [codebase-N9]
- Redação: "é trivial", "sem ponto e vírgula opcional", `normalize` vs `normalizeFront`, aviso/erro do Papa, "congela", `note(over)`, "nessa sessão", "tudo verde" → "código de saída 0". [style-N1–N13]

## O que já está pronto

- Tasks 3, 6 e 7: os testes de `studyDay` (caso comum), `computeStreak` e proteções foram conferidos à mão por dois revisores e batem com o pseudocódigo.
- Task 4: a reconstrução fora de ordem e duplicada é coerente com o `ts-fsrs`. O fuzz determinístico confere (semente pelo instante + `reps` + D×S).
- Task 9: os testes de BOM, CRLF, campo multilinha e ida e volta são coerentes com o Papa, mas veja R13.

## Ordem sugerida de correção

1. **R1** (aplicar o P0 da Etapa 8 à spec e ao plano) e **R2** (fixar versões). Sem isso, nem a Task 1 fecha.
2. **R3, R4** (ferramentas verdes no Step 5 da Task 1).
3. **R9, R10, R11** (formatos que vão para o sync e para o M2).
4. **R5–R8, R12–R14** (bordas de domínio e CSV, com testes).
5. **R15, R16** e Nits.

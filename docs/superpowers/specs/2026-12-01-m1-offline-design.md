# M1 · Offline, um aparelho — Desenho

> Complementa `docs/spec.md` (§12, M1). Em conflito, a spec manda, salvo nas decisões marcadas **[decisão desta sessão]**.
> Data: 2026-12-01. Estado: aguardando aprovação.

## 1. Intenção

O M1 faz o Kioku funcionar sozinho no celular do José Pedro, offline, sem conta nem servidor. É pronto quando ele consegue **estudar de verdade no celular, offline** (spec §12).

Nesta fase o uso é de teste: os dados podem ser descartados. A pergunta que o M1 responde é "o fluxo de estudo funciona e é agradável?", não "os dados estão seguros?".

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- Camada de dados local completa e testada, sem depender de React nem de navegador real.
- Fluxo completo: criar baralho e nota → fila do dia → revisar → `DayMark` quando a meta é atingida → importar/exportar CSV → backup JSON.
- Esquema pronto para o sync do M2 (campos `updatedAt`/`deletedAt`, merge reutilizando o `core`), sem implementar sync.
- Fechar as pendências do `core` marcadas "entram no M1" (spec §12.1).

**Não-objetivos (M1)**
- Contas, API, sync, fila de saída (outbox), convites, push.
- Tela de sequência/proteções, conquistas, estatísticas, busca, tema Mochi, imagens, swipe, desfazer avaliação, otimizador FSRS.
- Migrações de Dexie e proteção dos dados contra perda (o backup existe, mas sem prioridade).

**Anti-objetivos (seria fracasso mesmo "funcionando")**
- Qualquer recompensa ou meta que dependa da *nota* dada (spec §2).
- Dia de estudo calculado com o fuso do aparelho em vez do fuso de `Settings`.
- Código de UI falando direto com o Dexie.
- Estado FSRS virar fonte da verdade: a fonte é o `ReviewLog`.

## 3. Restrições

- TypeScript estrito, pnpm workspaces (`packages/*`, `apps/*`), Biome, Vitest, CI existente (`.github/workflows/ci.yml`).
- Dexie (IndexedDB). Testes de dados com `fake-indexeddb` em Node.
- UI em português, strings centralizadas; tokens em 3 camadas; tema Washi claro/escuro (spec §7).
- Um usuário local: `userId` fixo `LOCAL_USER_ID` **[decisão desta sessão]**; o M2 decide como adotar os dados.

## 4. Abordagens consideradas

| | Abordagem | Custo |
|---|---|---|
| A | Fatias verticais por tela | Dexie, tokens e PWA decididos de passagem na 1ª fatia; erro ali custa retrabalho |
| **B** | **Dados primeiro, telas depois (escolhida pelo José Pedro)** | Só se vê algo estudável no fim; o risco da PWA no iOS com HTTPS interno aparece tarde |
| C | Dois planos: casca+PWA+dados, depois telas | Descartada: o José Pedro preferiu isolar os dados |

**Mitigação do risco de B (minha proposta):** o primeiro passo do M1b é a casca com PWA e HTTPS (`kioku.lab`) abrindo no iPhone, antes de qualquer tela.

## 5. Divisão em dois planos

- **M1a — Dados (este desenho, detalhado).** Pendências do `core` + pacote `@kioku/data`. Pronto quando um teste de integração "estudo sem cabeça" passa no CI (§7.4).
- **M1b — Interface (esboçado em §8).** App `apps/web`. Antes do plano do M1b, uma rodada curta de desenho de telas (layout de Hoje, Revisão, Editor), possivelmente com o companheiro visual.

## 6. M1a, parte 1 — pendências do `core`

| Pendência | Comportamento definido |
|---|---|
| `studyDayStart` em lacuna de DST com `rolloverHour` ≤ 2 | Se o horário local `rollover:00` não existe naquele dia (lacuna de primavera), devolve o **primeiro instante válido depois da lacuna**. Teste com `America/Sao_Paulo` em data com DST histórica e com fuso atual (ex.: `America/New_York`, `Europe/Lisbon`). |
| Validar `rolloverHour` | Inteiro de 0 a 23; fora disso, lança erro. Validado em `Settings` na escrita e nas funções de dia de estudo. |
| CSV injection no export | Célula que começa com `=`, `+`, `-`, `@`, TAB ou CR recebe `'` na frente. Na importação, um `'` inicial seguido de um desses caracteres é removido, para o round-trip não alterar o conteúdo. **[decisão desta sessão]** |
| Tags com espaço | Tag não contém espaço em branco. Na importação e no editor, espaço separa tags; em backup/dados já existentes, espaço dentro de uma tag vira `-`. Export junta com espaço. **[decisão desta sessão]** |
| Windows-1252 no import CSV | Helper `decodeCsvBytes(bytes)`: tenta UTF-8 estrito; se falhar, decodifica como Windows-1252. Remove BOM. A tela de importação lê o arquivo como bytes e chama o helper. |

## 7. M1a, parte 2 — pacote `@kioku/data`

Novo pacote `packages/data`, depende de `@kioku/core` e `dexie`. Sem React. A UI só conhece a API dos serviços.

### 7.1 Armazenamento (Dexie, versão única)

| Tabela | Conteúdo | Observação |
|---|---|---|
| `decks`, `notes` | tipos do `core` | soft delete; índice por `deckId`, `updatedAt` |
| `reviewLogs` | `ReviewLog` | append-only; índices por `cardId`, `studyDay`, `reviewedAt` |
| `dayMarks` | `DayMark` | append-only; índice por `studyDay` |
| `settings` | `Settings` do usuário local | um registro |
| `cardState` | cache derivado: `cardId`, `noteId`, `deckId`, memória FSRS, `due`, `active` | **reconstruível** do log; nunca sincroniza |
| `meta` | pares chave/valor (`deviceId`, `syncCursor` reservado) | `syncCursor` só reservado, sem uso no M1 |

### 7.2 Serviços (API pública)

- **Baralhos:** criar, renomear, apagar (soft), listar com contagens (vencidos, novos).
- **Notas:** criar, editar, apagar (soft). Ao salvar, **reconcilia** `cardState` com `cardsForNote`: cria os cartões que faltam; marca `active=false` os que sumiram (ex.: `cN` removido) sem apagar logs; reativa se voltarem.
- **Fila:** `getQueue({deckId?, now})` → vencidos por `due` crescente, depois novos até o saldo de `newPerDay` (novos já iniciados hoje, contados pelo `studyDay` do primeiro log do cartão).
- **Revisão:** `review(cardId, rating, durationMs, now)` numa transação: grava `ReviewLog`, atualiza `cardState` com `applyReview`, e, se a meta em vigor foi atingida e não há `DayMark` do dia, grava um. `previewIntervals` para os 4 botões.
- **Settings:** ler (com `DEFAULT_SETTINGS` e fuso do aparelho como padrão inicial) e salvar com validação.
- **Hoje:** resumo do dia (revisados hoje, meta, vencidos/novos por baralho, tempo estimado).
- **Reconstrução:** `rebuildCardState()` recalcula tudo do log + notas (`rebuildCardMemory`). Usada em testes e como recuperação.
- **CSV:** `planCsvImport(bytes|texto, opções)` (parse + duplicados + baralhos a criar + erros por linha) e `applyCsvImport(plano)` numa transação; `exportCsv(deckId?)`.
- **Backup JSON:** `exportBackup()` com `formatVersion`; `importBackup()` valida o formato e **faz merge** com `mergeRecord`/`mergeAppendOnly` do `core` (não apaga o que existe). Ao final reconstrói `cardState`. **[decisão desta sessão]**
- Relógio injetável (`now`) em tudo; nada lê `Date.now()` direto.

### 7.3 Regras que os serviços garantem

- Toda escrita define `updatedAt = agora`; apagar define `deletedAt = updatedAt = agora` (spec §8.4).
- Dia de estudo sempre via `toStudyDay(instante, settings.timezone, settings.dayRolloverHour)`.
- A nota dada não influencia `DayMark` nem contagem de meta.
- `ReviewLog` nunca é editado nem apagado.

### 7.4 Teste de aceite do M1a

Um teste de integração "estudo sem cabeça", em Node com `fake-indexeddb`:
1. cria baralho e três notas (básica, ida-e-volta, lacuna com c1 e c2);
2. fila contém os novos esperados, respeitando `newPerDay`;
3. revisa vários cartões com relógio simulado; fila e intervalos mudam como o FSRS prevê;
4. atingir a meta grava exatamente um `DayMark` por `studyDay` no mesmo aparelho, mesmo com mais revisões; importar um backup que já traz outro `DayMark` do mesmo dia deixa duas linhas, mas `metDaysFromMarks` conta **um** dia (§10.1);
5. exporta backup, limpa o banco, importa; `rebuildCardState()` produz o mesmo `cardState` (§10.4);
6. exporta CSV, importa em banco vazio; notas iguais (módulo ids).

## 8. M1b — interface (esboço)

Ordem: **(1)** casca: `apps/web` (Vite, React, TanStack Router, Tailwind v4, Radix), tokens Washi claro/escuro, strings, PWA (`vite-plugin-pwa`), `storage.persist()`, bloco `https://kioku.lab:<porta>` no Caddy do `home-lab` (porta livre 31853; regra de firewall Privada; ver `home-lab` procedure `https-for-a-service`) e checagem de abrir/instalar no iPhone. **(2)** Baralhos. **(3)** Editor com prévia (Markdown, KaTeX, código). **(4)** Revisão (4 botões com intervalo, atalhos, `Esc`). **(5)** Hoje + Fim da sessão (carimbo). **(6)** Importar/Exportar CSV e backup em Ajustes (Ajustes mínimos: meta, retenção, limite de novos, fuso, virada do dia).

Fora do M1b: sequência/proteções na UI (M3), Buscar e Estatísticas (M4).

## 10. Decisões de planejamento (minhas, resolvidas na revisão do desenho)

1. **`DayMark` único por dia:** o `review` consulta o índice `studyDay` antes de gravar (cobre um aparelho). `id` continua UUIDv7, sem id determinístico. Duplicatas vindas de backup ou sync são legítimas (spec §8.5): a contagem é por `studyDay` distinto.
2. **"Meta atingida":** `reviewCount` = `countReviews` do dia (inclui novos). `dueCleared` = **nenhum** cartão ativo, não novo, com `due ≤ agora`, em **todos** os baralhos não apagados (a meta é do usuário, não do baralho). Cartões com `due` mais tarde no mesmo dia não contam. Avaliada após cada revisão, com as `Settings` em vigor naquele momento.
3. **Apagar baralho:** apaga em cascata as notas dele (mesmo `deletedAt`/`updatedAt`) na mesma transação; os `cardState` ficam `active=false`. Fila, contagens e reconstrução também ignoram notas cujo baralho esteja apagado, por segurança no merge.
4. **Igualdade do `cardState` no teste:** `createdAt` do cartão = `createdAt` da nota (reconstruível). O fuzz do `ts-fsrs` é semeado por estado e instante, então a igualdade estrita de memória e `due` é esperada; se o builder constatar o contrário, o teste compara estado, `reps` e `lapses` estritamente e `due` dentro da tolerância do fuzz. O teste não muda retenção nem parâmetros entre revisões.
5. **Reatividade:** consultas que a UI observa (`listDecks`, resumo de Hoje, contagens, fila) têm uma variante `observe*` baseada em `liveQuery` do Dexie. Escritas são `Promise`.
6. **Backup, importação:** `Settings` por LWW (`updatedAt`); `meta` (`deviceId`, cursor) **não** é importada; `userId` do backup é reescrito para `LOCAL_USER_ID`; tombstone vence, como no sync.
7. **`newPerDay`:** limite **global** por dia de estudo, mesmo quando a fila é de um baralho (consome o saldo global). Irmãos de uma mesma nota não recebem tratamento especial no M1; novos saem por ordem de criação da nota e ordinal.

## 11. O que fica para quem for planejar

Esquema exato de índices, layout de arquivos do pacote, tipos de erro, fixtures de teste, versão do Dexie e do `fake-indexeddb`, parâmetros de tempo estimado em Hoje, e a ordem interna das tarefas do M1a.

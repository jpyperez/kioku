# Técnicas de retenção no Kioku

Lista viva de técnicas que complementam o **FSRS-6** na jornada de estudo **sílabas (kana, hangul, hebraico, grego) → kanji → conceitos**.

O FSRS resolve *quando* revisar; estas técnicas atuam em *como* a fila é montada, *qualidade* do cartão e *evocação ativa* (*active recall*).

## Roteiro de implementação

- [x] **Enterrar cartões irmãos (*Sibling Burying*)** — Nunca exibir na mesma sessão dois cartões da mesma `Note` (`ida_e_volta` ou `lacuna` `c1`/`c2`). Evita *priming* imediato e impede que a memória de curto prazo infle a estabilidade calculada pelo FSRS. Implementação derivada do `ReviewLog` do `studyDay` atual em `getQueue`, `getDeckCounts` e `reviewCard` (`orClearDue`), sem alterar schema nem sync.
- [x] **Detecção de *Leeches* + edição rápida na revisão** — Sinalizar cartões com `lapses >= 8` (`LEECH_THRESHOLD`) após revelar o verso na revisão (para não enviesar a resposta antes do recall), oferecer acesso direto para editar a nota a partir da revisão e permitir filtrar notas difíceis (`Difíceis`) em `/busca`.
- [ ] **Campo extra de mnemônico / contexto / pares confundíveis** — Campo opcional na `Note` (e no CSV/sync) exibido *apenas depois de revelar a resposta*. Essencial para `ida_e_volta` (não vaza contexto na frente do cartão invertido), para anotar pares visualmente parecidos (`シ` vs `ツ`, `ד` vs `ר`) e para decomposição em radicais + história mnemônica de kanji.
- [x] **Rascunho na tela (*Scratchpad* / memória motora)** — Canvas leve e efêmero na tela de revisão (sem IA, sem persistência/sync) para traçar kana, hangul, hebraico ou kanji com o dedo antes de revelar a resposta, mantendo o desenho visível após revelar para comparação. Configurável por baralho (`Desligado`, `Só na volta (verso → frente)`, `Sempre`) + botão manual na revisão e ação de conversão em lote (`basico` → `ida_e_volta`) no menu do baralho.
- [ ] **Idioma opcional no baralho (`lang`) + pronúncia nativa (`speechSynthesis`)** — Associar código de idioma opcional ao baralho (`ja`, `ko`, `he`, `el`, etc.) para habilitar: (1) botão discreto de áudio offline via Web Speech API no verso (*dual coding* som + glifo); (2) atributo `lang` correto no conteúdo para desambiguar kanji japonês vs hanja coreano; (3) direção `dir="rtl"` automática para hebraico.
- [ ] **Ordenação por *Retrievability* ($R$) + Intercalação (*Interleaving*)** — Ordenar cartões vencidos usando a *retrievability* calculada pelo FSRS (evita espiral de erros em atrasos) e intercalar cartões de baralhos/scripts diferentes ou misturar novos ao longo da sessão em vez de deixá-los só no fim.
- [ ] **Evocação digitada opcional (*Typed Recall / Generation Effect*)** — Modo opcional por baralho ou nota para digitar a resposta antes de revelar, exibindo um *diff* visual para comparação antes da autoavaliação 1–4. Útil para leitura de sílabas, furigana/romaji e termos exatos.
- [ ] **Retenção ótima (CMRR) e análise de sobrecarga (`durationMs`)** — Aproveitar o `durationMs` já gravado no `ReviewLog` e o suporte do `@open-spaced-repetition/binding` para estimar a `targetRetention` ótima (CMRR — máximo de conhecimento retido por minuto) e identificar cartões com tempo alto e baixa retenção.

## Impacto por fase de estudo

| Técnica | Sílabas (agora) | Kanji (próximo) | Conceitos (depois) | Encaixe no Kioku |
|---|---|---|---|---|
| **Sibling Burying** | Muito alto | Muito alto | Alto | Derivado do `ReviewLog` (sem mudança de schema/sync) |
| **Leeches + edição rápida** | Alto | Crítico | Alto | `memory.lapses` já calculado pelo `ts-fsrs` |
| **Campo extra (mnemônico)** | Alto | Crítico | Muito alto | Novo campo opcional em `Note`, CSV e sync |
| **Rascunho (*Scratchpad*)** | Alto | Muito alto | Baixo | Estado efêmero só na UI de revisão |
| **Idioma + Áudio (`speechSynthesis`)** | Muito alto | Alto | Baixo | Campo `lang` opcional em `Deck` + Web Speech API |
| **Retrievability + Intercalação** | Médio | Muito alto | Alto | Ordenação da fila em `packages/data/src/queue.ts` |
| **Evocação digitada** | Alto | Médio | Médio | Opção de exibição na UI de revisão |
| **CMRR / sobrecarga (`durationMs`)** | Baixo | Médio | Alto | Cálculo sobre `ReviewLog` + `@open-spaced-repetition/binding` |

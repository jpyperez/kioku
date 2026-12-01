# Etapa 8: Zoom Out intermediário

- **Alvo:** `docs/spec.md` (L1–228, sem edição desde as etapas 5–7)
- **Contexto:** plano M0, `zoom_out_report.md`, `comprehension_report.md`, `critic_report.md`
- **Revisor:** egm-zoom-out (padrão `zoom-out-standard`), isolado
- **Veredito:** aprovar com mudanças. As etapas 6 e 7 pedem mais do que um SRS pessoal precisa. Este relatório separa o que é necessário, o que pode esperar e o que deve ser descartado.

## Verificação feita pelo orquestrador: cron da Vercel

Consultei a documentação atual da Vercel (via Vercel MCP). As Etapas 5 e 7 tinham dúvidas que precisavam ser confirmadas. Resultado:
- Os **Cron Jobs** estão sendo substituídos por **Vercel Schedules** (há guia "migrate-from-cron-jobs").
- No **Hobby**, Schedules aceitam só `jitter` = 15 min. O disparo pode ocorrer em qualquer momento dentro de uma janela de 15 min. No Pro, a janela padrão é de 1 min.
- Schedules permitem **agendamentos por usuário**, recorrentes (`cron` + `timezone`) ou únicos (`--at` + `timezone`), cada um num namespace por tenant. Isso é exatamente o "agendamento individual" que o Inventive Catalyst sugeriu com o QStash, só que nativo e já com fuso. Isso resolve os fusos de :30/:45 sem varredura horária.
- **Ainda não confirmado:** a frequência mínima e o número máximo de schedules por equipe no Hobby. Os trechos retornados citam um "schedule limit" da equipe, mas sem o valor. É preciso conferir na página de limites antes do M3.
- **Consequência:** a premissa "cron horário que varre todo mundo" (L197) fica desatualizada. A opção mais simples passa a ser um Schedule recorrente por usuário com `timezone`, criado ou atualizado quando `reminderAt` muda, aceitando uma imprecisão de até 15 min no Hobby. Isso dispensa GitHub Actions, Cloudflare e QStash.

---

## 1. Avaliação das recomendações anteriores

### Necessário antes do M0 (muda os tipos do `core`)

- **[Blocker] C3 / Comprehension #1: alinhar §8.4 ao plano.** `Card` deixa de ser entidade persistida: passa a ser derivado, com `id = noteId:ordinal`. Isso elimina `Card.deletedAt` e a regra de sync de `Card`, e resolve o caso de um `cN` removido: o log fica órfão e volta a valer se o `cN` reaparecer. **Remover `StreakLedger`**, que é só cache. Usar `front`/`back` e adicionar `Note.createdAt`.
- **[Blocker] Juntar `DayMark` (plano L29) com C13 "DayResult" num único registro:** `DayMark{ id, userId, studyDay, goalMetAt }`, gravado pelo cliente quando a meta *em vigor naquele dia* é cumprida.
  - Resolve C13 (mudar a meta não reescreve o passado).
  - Resolve Comprehension #3 (o cron só pergunta "existe DayMark hoje?").
  - Resolve Catalyst #1 (essa marca pode ser enviada na hora).
  - `computeStreak(metDays)` não muda.
  - **Rejeitar:** `DayResult` separado e `Settings` versionado.
- **[Blocker] C16 / C28 / Comprehension #4: §5.2.** Meta = N cartões, OU zerar vencidos com pelo menos 1 revisão. Dia protegido mantém a sequência mas não a incrementa. Só dias passados são julgados. **Cortar a meta por `minutes`** (plano L136, L337), que é YAGNI e não está na spec.
- **[Major] `Note` com LWW por registro em vez de por campo.** C6 mostrou que o merge por campo pode gerar nota inválida, e o zoom-out #3 já apontava isso. Usar `Note.updatedAt` igual ao `Deck` e remover `fieldUpdatedAt`. Registrar "tombstone vence" e o desempate determinístico. Isso muda `types.ts` e a Task 8.
- **[Major] `Settings` como registro LWW único** (com `fsrsParams`; renomear para `dayRolloverHour`). Como `studyDay` é gravado no log, mudar o fuso não reescreve o passado. **Rejeitar** `ParamsSet` (Catalyst #5).

### Necessário no M1 (uma ou duas linhas na spec cada)

- **C11 XSS:** Markdown sem HTML cru, KaTeX com `trust: false`, sanitização. A CSP fica para o M2.
- **C9 IndexedDB:** `persist()`, mostrar o status e lembrar de fazer backup.
- **C4 backup:** importar = mesclar com as mesmas funções de `sync-merge`.
- **C14 cache:** `CardState` local descartável (cardId, due, estado). Recalcular por cartão a cada log e completo quando `fsrsParams` mudar. **Rejeitar** snapshot com marca d'água.
- **C8 M1→M2:** `userId` provisório, outbox/`dirty` no Dexie desde o M1, `version()` do Dexie. A "adoção" é um push. Ids determinísticos + união/LWW convergem sem regra especial.
- **C23 tela Hoje:** levar meta e sequência para a UI do M1 (o `core` já tem isso desde o M0) e deixar o M3 com calendário, conquistas e push. Ou cortar os dois da tela Hoje.
- **Zoom-out #4 temas:** no M1 só tokens semânticos + `data-mode`.

### Registrar agora, implementar no M2/M3

- **C5:** cursor = `serverSeq` (`bigserial`), push idempotente por `id`. O outbox do M1 depende disso.
- **C7:** o servidor ignora o `userId` do payload e usa o da sessão. PK `(userId, id)`. Validação de esquema e lote máximo no M2.
- **C6 HLC: rejeitar.** No M2, basta limitar no servidor os timestamps que estiverem no futuro.
- **C12 vs. zoom-out #5/#9, conflito:** com só Google + allowlist + `ADMIN_EMAIL` em env var, quase todo o C12 deixa de existir (rate limit do link mágico, enumeração, token no OAuth, vinculação, convite atômico). Também saem Resend, SPF/DKIM e `role`. "Convites" continua no pós-MVP (L216). Se os convites ficarem, adotar só o consumo atômico e o rate limit do Better Auth. **Decidir antes do M2.**
- **C10 / Catalyst #2:** ver a verificação acima (Vercel Schedules). Remover a branch do Neon por PR (L203). **Rejeitar** a tabela de cotas.
- **C27:** a outbox não depende da sessão e é reenviada depois do novo login.

### Descartar ou adiar

Lixeira e desfazer exclusão (Catalyst #4, contradiz o tombstone) · política de privacidade e exclusão de conta (C26: basta `beforeSend` sem replay) · suspensão e leeches (pós-MVP) · fórmulas das estatísticas (M4) · teto de proteções (C24: decisão do usuário, Q18/Q23, manter) · fontes CJK (fallback do sistema, M4).

### Texto e estrutura

- **C1/C2:** rebaixar para Major. Uma tabela curta de alternativas (5 linhas) e uma lista de 4 ou 5 riscos.
- **C19:** remover as Qn ou declarar que vêm de uma sessão não publicada.
- **C20:** limitar a garantia de L55. Pular uma data ao viajar para leste fica como limitação aceita.
- **C15, C17, C18, C21, C22, C30–C34:** correções mecânicas.

## 2. Conflitos entre recomendações

1. C12 (endurecer convites) vs. zoom-out #5/#9 (cortar convites). Decidir primeiro.
2. C6 + zoom-out #3 (LWW por registro) vs. Task 8 do plano (por campo). Decidir no M0.
3. C13 (DayResult/Settings versionado) vs. L19/L169 vs. `DayMark`. Resolve-se com um só `DayMark{goalMetAt}`.
4. C14 + Catalyst #5 (snapshot) vs. YAGNI. Fica só o cache descartável.
5. Catalyst #4 (desfazer) vs. tombstone. Fica o tombstone.
6. Catalyst #5 (`ParamsSet`) vs. Settings LWW. Fica o LWW.
7. C10 (limpar branches) vs. zoom-out #14 (remover branch por PR). Remover.
8. C7 (checar dono por id) vs. PK `(userId, id)`. Fica a PK.
9. Plano (`minutes`) vs. spec L58. Cortar do plano.
10. C8 (fluxo de migração) vs. regras de merge. As regras de merge já fazem a adoção.

## 3. Conjunto mínimo de mudanças

**P0, antes de executar o plano M0** (muda `types.ts`, `streak.ts` e `sync-merge.ts`; Tasks 1, 2, 6 e 8 do plano):
1. §8.4: `Card` derivado (`noteId:ordinal`). Sem `Card.deletedAt`, sem `StreakLedger`. `front`/`back` e `Note.createdAt`.
2. `DayMark{ id, userId, studyDay, goalMetAt }` como fonte dos dias cumpridos.
3. §5.2: meta = N cartões, OU zerar vencidos com pelo menos 1 revisão. Definir "sequência". Dia protegido não incrementa. Sem `minutes`.
4. §8.5: `Note`/`Deck` com LWW por registro, tombstone vence, desempate determinístico. `Settings` como registro LWW. `ReviewLog`/`DayMark` por união.

**P1, antes do M1:**
5. Uma linha para cada: XSS, `persist()` + lembrete de backup, importar = mesclar, cache `CardState`.
6. `userId` provisório, outbox e versionamento do Dexie.
7. Escopo da tela Hoje coerente com os marcos. Temas só com tokens + `data-mode`.

**P2, registrar agora e implementar no M2/M3:**
8. `serverSeq`, `userId` vindo da sessão, PK `(userId, id)`, limite de timestamps no futuro, lote máximo.
9. Decidir a autenticação: só Google + allowlist, ou convites com o mínimo do C12.
10. Lembretes com Vercel Schedules por usuário (`timezone`, imprecisão de até 15 min no Hobby). Confirmar o limite de schedules do Hobby. Remover a branch do Neon por PR.

**P3, redação:** C1/C2 em versão curta, C15, C17–C22 e Nits.

**Fora do conjunto:** HLC, `ParamsSet`, snapshot com marca d'água, `DayResult` separado, lixeira, tabela de cotas, política de privacidade, leeches e suspensão no MVP.

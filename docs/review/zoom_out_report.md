# Etapa 5: Zoom Out inicial

- **Alvo:** `docs/spec.md` (linhas 1–228)
- **Contexto:** `docs/superpowers/plans/2026-12-01-m0-fundacao.md`
- **Revisores:** egm-zoom-out (padrão `zoom-out-standard`) e egm-inventive-catalyst (modo REVIEW), cada um em contexto isolado

## Notas do orquestrador

- **Conflito entre revisores:** para o problema do cron, o Zoom Out sugere usar o `schedule` do GitHub Actions. O Inventive Catalyst avisa que esse cron costuma atrasar muito e não serve para lembretes. Os dois propõem saídas diferentes: um agendador externo (Cloudflare Cron Trigger a cada 15 min) ou uma fila com entrega atrasada (QStash).
- **Ainda não verificado:** os dois revisores afirmam que, no plano Hobby, a Vercel só roda cron uma vez por dia. Isso veio da memória deles, não de documentação. É preciso confirmar antes de decidir.
- **Pontos em comum:** os dois apontaram, cada um por conta própria, que §8.5 não define como `Settings`/`fsrsParams` sincronizam. Por isso esse ponto entra como prioridade alta.

---

## Parte A: egm-zoom-out

**Contexto:** aprovado. Objetivo e motivação estão claros em §1 e §5.
**Veredito:** aprovar com mudanças.

### Major

1. **A meta "zerar vencidos" (L58) cria um estado que não sai do log.** O plano M0 inventou a `DayMark` (plano L29) para resolver isso, mas a spec não a inclui em §8.4 nem em §8.5, e o cron (L197) depende dela. O plano também tem meta por `minutes` (plano L136, L337), que a spec não cita.
   *Mais simples:* meta só por cartões revisados, ou documentar a `DayMark` em §8.4/§8.5 e a dependência do cron. A meta por minutos ou entra na spec ou sai do plano.

2. **Cron de hora em hora na Vercel (L197) vs. limite do plano Hobby.** Se o Hobby só permitir uma execução por dia (a verificar), o critério do M3 "lembrete chega" (L213) fica inviável.
   *Mais simples:* deixar o plano escolhido explícito ou usar um agendador externo (ver o conflito nas notas).

3. **Sync próprio com LWW por campo (L165, L177) é mais do que o caso pede.** Com um usuário só, edição concorrente em campos diferentes da mesma nota é rara. `Deck` já usa LWW por registro (plano L451).
   *Mais simples:* LWW por registro em `Note`, ou avaliar Dexie Cloud/PowerSync/ElectricSQL. Se o objetivo for mostrar um sync feito à mão no portfólio, a spec deve dizer isso.
   *Lacuna:* §8.5 não diz como `Settings` sincroniza (`timezone`, `dayRollover` e `fsrsParams` afetam o resultado).

4. **Arquitetura de temas no M1 para um tema pós-MVP (L108–116).** Camadas de tokens, slots `ThemeIllustration`/`SessionCelebration` (vazio no A1) e `data-theme` existem só para o Mochi. "Salvo na conta" (L108) não tem campo em `Settings` (L168).
   *Mais simples:* tokens semânticos + `data-mode` no M1. O resto entra junto com o Mochi.

5. **Sistema de convites grande demais para um app pessoal (L186–192).** Quatro estados, hash, expiração, revogação, consumo atômico e tela de admin.
   *Mais simples:* allowlist de e-mails numa variável de ambiente no M2.

### Nit

6. `Card` pode ser derivado da `Note` (id determinístico `noteId:ordinal`, plano L23). A spec diz "UUIDv7 no cliente" (L172) sem registrar essa exceção.
7. Falta um cache local derivado do estado FSRS e de `due` por cartão. Hoje só o `StreakLedger` tem cache (L169).
8. Proteções ×3 com "estoque ilimitado" (L61–74): na prática o máximo é 4 ou 5. Um teto fixo seria mais fácil de explicar e testar.
9. Dois métodos de login no M2 (L184). Só Google elimina Resend e SPF/DKIM.
10. Três opções para duplicados no CSV (L95). "Pular" basta no M1.
11. Leeches (L23) não aparecem em nenhum marco, tela ou no `core`.
12. CNAME, proxy e SPF/DKIM (L202, L185) são runbook. Mover para `docs/deploy.md`.
13. §13 (L219) e o "senão no servidor" (L20) já estão resolvidos no plano (plano L35). Levar para a spec também as decisões do plano: tombstone vence, desempate LWW e dia protegido não incrementa (plano L27–35).
14. Branch do Neon por PR (L203) é especulativa para um projeto solo.

### Pontos fortes
FSRS via `ts-fsrs`. Log append-only como fonte da verdade, com estado derivado. `core` puro. Fora do escopo bem cortado. M1 já entrega valor offline.

---

## Parte B: egm-inventive-catalyst

Base equilibrada: o par core puro + log como verdade + estado derivado resolve offline vs. consistência sem concessão. Encontrou estas concessões falsas:

1. **Major: lembrete falso positivo aceito como inevitável (L198, L179).** O caso comum não é ficar offline o tempo todo. É estudar e o log ficar parado na fila até o próximo sync. Para um produto de hábito, isso desgasta a confiança.
   *Resolução:* enviar a marca de "meta cumprida" na hora (generalizar a `DayMark`), Background Sync no SW e, no evento `push`, consultar o Dexie e trocar o texto.
   *Passivos:* Background Sync não existe no Safari/iOS nem no Firefox. `userVisibleOnly` impede suprimir o push (dá para trocar o conteúdo, mas não cancelar).

2. **Major: cron horário vs. "no horário escolhido" (L79, L197, L201).** Fusos de :30 e :45 (ex.: Asia/Kolkata) nunca coincidem com o cron em :00. Some-se a isso o possível limite do Hobby.
   *Resolução:* agendamento por usuário (QStash) ou Cloudflare Cron Trigger a cada 15 min. Senão, a UI aceita só hora cheia e documenta a limitação.
   *Passivos:* reconciliação de agendamentos, segredo no endpoint, ponto único de falha. O cron do GitHub Actions atrasa e não serve.

3. **Nit: LWW com relógio de parede (L172, L177).** Um aparelho com o relógio adiantado vence todos os conflitos e descarta em silêncio o que os outros editaram. O `mergeAppendOnly` por UUIDv7 (plano L452) herda o problema.
   *Resolução:* Hybrid Logical Clock e clamp no servidor para timestamps no futuro.

4. **Nit: tombstone impede desfazer exclusões (L172, plano L32).**
   *Resolução:* `deletedAt` como campo LWW próprio. Só a ação "restaurar" grava `null`. Exige lixeira e política de expurgo.

5. **Nit: `Settings`/`fsrsParams` sem regra de sync, e recálculo sem checkpoint (L168–169, L178, L20).** Dois aparelhos que otimizam por conta própria chegam a estados FSRS diferentes a partir do mesmo log, e a convergência do M2 (L212) cai. A reconstrução cresce sem limite.
   *Resolução:* evento `ParamsSet` append-only e versionado, mais snapshot incremental com marca d'água e um teste comparando incremental com reconstrução completa.

Coerentes, sem concessão falsa: consumo do convite no primeiro login (L191) e "sem websocket" (L179).

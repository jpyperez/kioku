# Etapa 7: Revisão crítica (rodada 1)

- **Alvo:** `docs/spec.md`, FeatureRange L1–228
- **Contexto:** `docs/superpowers/plans/2026-12-01-m0-fundacao.md`
- **Revisores (isolados, em paralelo):** egm-design e egm-structural (padrão `feature-spec-standard`), egm-style
- **Status:** os 3 revisores concluíram. Nenhum ficou sem rodar.
- **Vereditos:** design: REPROVADO (3 Blockers, 12 Majors, 8 Nits) · structural: REPROVADO (2 Blockers, 5 Majors, 4 Nits) · style: 0 Blockers, 11 Majors, 15 Nits
- **Rodada limpa?** Não. Há Blockers e Majors sem tratamento.

Abaixo, os achados repetidos entre revisores estão juntos num item só, com os ids de origem entre colchetes.

---

## 🔴 Blockers

**C1. Falta a seção "Alternativas consideradas"** [design-1-B1, structural-1-1]
Nenhuma decisão estrutural registra a alternativa rejeitada e o motivo: local-first + sync próprio vs. servidor/Replicache/PowerSync/CRDT; FSRS vs. SM-2; Vercel+Neon vs. Workers+D1/Supabase; ×3 vs. teto; link mágico+Google vs. passkeys. As referências Qn apontam para uma sessão que o leitor não tem.

**C2. Falta a seção "Riscos e mitigações"** [design-1-B2, structural-1-2]
O único risco declarado é o lembrete falso positivo (L198). Ficam sem dono os riscos de perda de dados locais, segurança e integridade do sync, XSS, abuso de autenticação, cotas gratuitas e migração do M1 para o M2.

**C3. O modelo de dados (§8.4/§8.5) não suporta a meta e está atrás do plano M0** [design-1-B3, structural-1-4, style-1-M6, style-1-M7]
- Falta `DayMark`. `StreakLedger` "derivado de ReviewLog + Settings" (L169) está errado.
- "UUIDv7 no cliente" (L172) quebra a convergência. `Card.id` precisa ser `noteId:ordinal`.
- Falta `Note.createdAt`. Há divergências: `fields` vs. `front/back`, `dayRollover` vs. `dayRolloverHour`, `Card.deletedAt`, meta `minutes`.

## 🟡 Majors

**C4. Regras de merge incompletas e contraditórias** [design-1-M12, structural-1-5, style-1-M8]
`Deck` só tem `updatedAt` (L164), mas L177 diz que usa LWW por campo. `Settings`/`fsrsParams`, tema, `DayMark` e `PushSubscription` não têm regra. A semântica da importação do backup JSON (substituir ou mesclar) não está definida. "Tombstone vence" e o critério de desempate estão só no plano.

**C5. O cursor do sync não está definido** [design-1-M2]
Se o cursor vier de timestamps do cliente, uma mudança enviada atrasada nunca chega aos outros aparelhos. Proposta: `serverSeq` monotônico do servidor, paginação e push idempotente.

**C6. LWW com relógio do aparelho e merge que gera nota inválida** [design-1-M3]
Um relógio adiantado vence todos os conflitos (HLC ou limite pelo horário do servidor). Como `type` e `front` são mesclados separadamente, o resultado pode ser uma lacuna sem cloze. O ciclo de vida do cartão quando um `cN` some não está definido.

**C7. Autorização e limites do sync** [design-1-M4]
O servidor tem de usar o `userId` da sessão e checar o dono de cada `id` (IDs vêm do cliente). Faltam validação de esquema e lotes com tamanho máximo (limite de corpo da Vercel, cerca de 4,5 MB).

**C8. Migração do M1 (sem conta) para o M2** [design-1-M1]
Faltam o `userId` provisório, a "adoção" dos dados no primeiro login, a regra para um aparelho com dados que entra numa conta que já tem dados, e o versionamento do esquema Dexie.

**C9. Perda de dados no IndexedDB no M1** [design-1-M5]
`persist()` não é garantido, e o Safari apaga o armazenamento depois de cerca de 7 dias sem uso. No M1 o aparelho é a única cópia. Mitigação: instalar como PWA, mostrar o status de `persist()` e lembrar de fazer backup.

**C10. Cron horário e cotas dos planos gratuitos** [design-1-M6, design-1-M7]
O cron horário talvez não exista no plano Hobby (ainda não verificado). Fusos de :30 e :45 ficam sem regra. Faltam uma tabela de cotas (Neon, Resend, Sentry, Vercel), a limpeza de branches do Neon e o cold start do Neon. *(Repete pontos da Etapa 5.)*

**C11. XSS: Markdown, KaTeX e CSV de terceiros na mesma origem da sessão** [design-1-M8]
Propostas: DOMPurify ou allowlist, KaTeX com `trust: false`, CSP restritiva e nenhum HTML cru.

**C12. Riscos de autenticação e convites** [design-1-M9]
Faltam rate limit do link mágico, resposta uniforme (evita enumeração de contas), consumo atômico do convite, transporte do token no fluxo OAuth e vinculação de contas Google + link mágico.

**C13. Mudar a meta reescreve o histórico da sequência** [design-1-M10]
O recálculo usa os `Settings` atuais. Se a meta subir de 20 para 50, a sequência quebra para trás. Proposta: julgar cada dia com a meta que valia nele (`DayResult` imutável ou `Settings` versionado). Conquistas já ganhas não devem ser perdidas.

**C14. Cache do estado FSRS e custo do recálculo** [design-1-M11]
Proposta: `CardState` local materializado e indexado por `due`, recálculo incremental e completo só quando os parâmetros mudarem, com uma meta de tempo. *(Repete a Etapa 5.)*

**C15. Faltam Problem Statement e Goals explícitos** [structural-1-3, design-1-N1]
§1 diz o que o app é, mas não qual problema resolve nem metas mensuráveis.

**C16. §5.2 promete "sequência" e não a define, e a meta está subespecificada** [structural-1-6, style-1-M5]
Falta definir o que é configurável, a exigência de pelo menos 1 revisão, a regra de incremento e que o dia protegido não incrementa. "o que vier primeiro" está redundante.

**C17. O diagrama de §8.1 está com a moldura quebrada** [structural-1-7]
As linhas 130–133 não têm borda direita, e o bloco não usa `text`.

**C18. "Nota" com dois sentidos** [style-1-M1]
Ora é o rating de 1 a 4, ora a entidade `Note`. Usar "avaliação" para o rating.

**C19. Referência Q10 errada e as Qn sem fonte** [style-1-M2, style-1-M3, structural-1-8, design-1-N3]
L104 cita Q10, que trata de gamificação. "Cada decisão referencia…" (L4) não se confirma no texto.

**C20. "viagem nunca quebra nem duplica dia" (L55) é absoluta demais** [style-1-M4]
Trocar de fuso pode pular ou repetir uma data. Falta a regra, ou a garantia deve ficar restrita ao horário de verão.

**C21. "Tema" com dois sentidos** [style-1-M9]
Usar "tema" para Washi/Mochi e "modo" para claro/escuro. Em L121, falar em "cada combinação de tema e modo".

**C22. Códigos A1/A2/B2, "companion visual" e "Noji" sem definição** [style-1-M10]

**C23. Critérios "Pronto quando" não mensuráveis e escopo do M0 incompleto** [style-1-M11, structural-1-9, design-1-N4]
"de verdade", "corretamente" e o "—" do M4 não são verificáveis. A tela Hoje do M1 depende do M3. O escopo do M0 não bate com §8.3.

## 🟢 Nits

- **C24** O ×3 limita o estoque a cerca de 4 na prática. Justificar ou trocar por um teto. [design-1-N5]
- **C25** Fontes CJK fora de Source Serif/Literata e peso de Mincho/M PLUS no precache. [design-1-N6]
- **C26** Sentry: `beforeSend`, nenhum replay, política de privacidade e exclusão de conta. [design-1-N7]
- **C27** O que acontece com a fila local quando a sessão expira offline. [design-1-N8]
- **C28** §13 e "senão no servidor" (L20) já estão resolvidos no plano. Trazer para a spec as decisões do plano: dia protegido não incrementa e duplicados dentro do próprio CSV. [design-1-N2, style-1-N3, structural-1-11]
- **C29** Leeches sem limiar nem marco. [style-1-N5, structural-1-9]
- **C30** Formatação: linha em branco depois dos títulos, ` ```csv `, links do apêndice em `[texto](url)`, Apêndice sem número. [structural-1-10, structural-1-11]
- **C31** Enchimento e termos subjetivos: "sério", "Não reinventar", "Princípio inviolável", "foco total", "poucas e discretas", "das últimas semanas", "poucos minutos", "cantos discretos", "botões grandes". [style-1-N1, N2, N4, N6, N7, N9, N10, N13, N14]
- **C32** Anglicismos sem padrão: freezes, leeches, round-trip, free, soft delete. [style-1-N12]
- **C33** `persist()` deveria ir para §8.2. "preserva histórico" precisa dizer de quê. L152 está truncada. L193 contradiz o M1. [style-1-N11, N15]
- **C34** Referências do apêndice sem ligação com nenhuma decisão. [style-1-N15]

---

## Triagem do orquestrador (para a resolução)

O que **bloqueia a implementação do M0**, ou seja, o que o plano M0 já usa e a spec contradiz: **C3, C4 (parte de `Deck`/tombstone), C16, C28**. São atualizações mecânicas para alinhar a spec ao plano.

O que **precisa de decisão sua antes do M2/M3**: **C5–C14** (sync, segurança, autenticação, lembretes, cotas). Não bloqueiam o M0, mas, se ficarem para depois, o M2 vai estourar.

O que é **escrita e estrutura**: **C1, C2, C15, C17–C23** e os Nits. São baratos de corrigir. C1 e C2 dão mais trabalho, mas boa parte do conteúdo já existe nestes relatórios.

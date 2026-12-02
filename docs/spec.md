# Kioku (記憶) — Especificação

> Sistema pessoal de repetição espaçada, local-first, com foco em hábito.
> Decisões consolidadas na sessão de 2026-12-01. Cada decisão referencia a pergunta de origem (Qn).

---

## 1. Visão

- **O que é:** app de flashcards com repetição espaçada (FSRS-6), para uso pessoal sério e como peça de portfólio.
- **Para quem:** começa pessoal; entrada de novos usuários **somente por convite**. Modelo de dados multiusuário desde o início. (Q1)
- **Conteúdo:** uso geral — qualquer assunto. (Q2)
- **Fora do escopo:** IA (geração/correção de cartões) (Q5), importação de Anki `.apkg` (Q6), imagens no MVP (Q31), XP/níveis/pontos (Q10).

## 2. Fundamentos de aprendizagem

- **Algoritmo:** FSRS-6 via biblioteca pronta (`ts-fsrs` 5.x — a 6.x trocou a API e traz FSRS-7; migrar depois é só reprocessar o log). Não reinventar. (Q4)
- **Retenção alvo** padrão 90%, configurável.
- **Log completo de revisões** desde o dia 1 — é a fonte da verdade e permite recalibrar parâmetros ou trocar de algoritmo. (Q4)
- **Otimização de parâmetros** periódica (≈ a cada 1.000 revisões ou manual), no cliente via WASM se viável; senão no servidor. (Q28 — confirmar disponibilidade na implementação)
- **Avaliação:** 4 botões (Errei / Difícil / Bom / Fácil), cada um exibindo o próximo intervalo. (Q13)
- **Princípio inviolável:** nenhuma recompensa (sequência, conquista, meta) depende da *nota* dada — só do *trabalho feito*. Notas desonestas corrompem o FSRS. (Q10, Q21)
- Boas práticas suportadas: cloze, cartões nos dois sentidos, detecção de *leeches*, limite de novos/dia.

## 3. Conteúdo e cartões

- **Nota → Cartões.** Uma `Note` tem tipo e campos; os `Card`s são derivados. (Q30)
  - `basico`: frente → verso (1 cartão)
  - `ida_e_volta`: 2 cartões
  - `lacuna`: sintaxe `{{c1::texto}}`, `{{c1::texto::dica}}`; 1 cartão por índice cN
- **Formato dos campos:** Markdown + KaTeX (fórmulas) + blocos de código com destaque de sintaxe. (Q12, Q30)
- **Organização:** baralhos de **um nível** + **etiquetas** livres. (Q9)

## 4. Telas (MVP)

| Tela | Função |
|---|---|
| **Hoje** | Sequência, meta do dia, vencidos/novos por baralho, tempo estimado, calendário de atividade, botão Estudar |
| **Revisão** | Um cartão por vez, foco total. Espaço = mostrar; 1–4 = avaliar; Esc = sair |
| **Fim da sessão** | Momento de conclusão (carimbo), cartões, tempo, % lembrados, previsão de amanhã |
| **Baralhos** | Lista e gestão de baralhos |
| **Editor** | Criar/editar notas com prévia |
| **Buscar** | Busca por texto, baralho, etiqueta, estado |
| **Estatísticas** | Retenção real, previsão de carga 30 dias, calendário, conquistas |
| **Ajustes** | Meta, retenção alvo, limite de novos, fuso e virada do dia, lembrete, convites (admin), importar/exportar |

(Q8)

## 5. Hábito (gamificação de retorno)

Objetivo: fazer voltar todo dia. Sem XP. (Q10)

### 5.1 Dia de estudo
- O dia vira às **04:00** no fuso configurado (ajustável). (Q19)
- Vale o **fuso salvo em Ajustes**, não o do aparelho; ao detectar fuso diferente, o app pergunta se quer atualizar. Cada dia é registrado pela data local do fuso vigente naquele momento — viagem nunca quebra nem duplica dia. (Q47)

### 5.2 Meta diária e sequência
- **Meta configurável:** revisar **N cartões** no dia, com a opção **"ou zerar os vencidos"** ligada ou desligada. Padrão: 20 cartões, opção ligada. (Q17)
- **Zerar os vencidos** só vale com **≥1 revisão no dia** — um dia sem nada vencido e sem estudo não cumpre a meta.
- **Vencido** = cartão já estudado (não novo) cujo `due` ≤ agora. Cartões novos e o limite de novos/dia não entram na conta.
- **Dia cumprido:** quando a meta *em vigor naquele momento* é atingida, o cliente grava um `DayMark` (§8.4) para o dia de estudo. A sequência é calculada a partir dos `DayMark`s — mudar a meta depois **não reescreve** dias passados.
- **Sequência:** número de dias de estudo consecutivos cumpridos ou protegidos (§5.3). Dia protegido **mantém** a sequência mas **não a incrementa**. Só dias passados são julgados: o dia de hoje ainda não cumprido nunca quebra a sequência nem consome proteção.

### 5.3 Proteções da sequência (freezes)
- Estoque **ilimitado**, mas ganho com **escalada geométrica ×3** sobre **dias cumpridos** (não corridos): (Q18, Q23)

  | Proteção | Dias cumpridos adicionais | Acumulado |
  |---|---|---|
  | 1ª | 7 | 7 |
  | 2ª | 21 | 28 |
  | 3ª | 63 | 91 |
  | 4ª | 189 | 280 |
  | n-ésima | 7·3ⁿ⁻¹ | … |

- Dia salvo por proteção **não conta** como dia cumprido para a escalada.
- **Uso automático** no dia perdido.
- Usar proteção **não reinicia** a escalada.
- **Quebra real** (sem proteção disponível): sequência zera, estoque de proteções é perdido, escalada volta a 7.

### 5.4 Calendário, conquistas e lembretes
- Calendário de atividade (heatmap) das últimas semanas.
- **Conquistas** poucas e discretas, só de constância (7/30/100/365 dias, 1.000/10.000 revisões), exibidas como carimbos. (Q21)
- **Lembrete push** diário opcional, no horário escolhido, enviado **só se a meta não foi cumprida**. No iOS exige PWA instalado. (Q20)

## 6. Importação e exportação

### 6.1 CSV (conteúdo) — M1 (Q48–Q51)
```
frente;verso;tipo;baralho;etiquetas
Qual organela produz ATP?;Mitocôndria;basico;Biologia;celula energia
A {{c1::mitocôndria}} produz {{c2::ATP}};;lacuna;Biologia;celula
犬;cachorro;ida_e_volta;Japonês N4;
```
- Cabeçalho obrigatório; só `frente` é coluna obrigatória.
- Separador autodetectado: `;` `,` ou TAB. Aspas duplas para campos com quebra de linha/separador (RFC 4180).
- `tipo` vazio → `basico`; `baralho` vazio → baralho escolhido na tela; etiquetas separadas por espaço.
- Entrada por **arquivo ou colar texto**.
- Fluxo: entrada → **prévia em tabela** com erros por linha → confirmar → criação em uma transação. Roda offline no cliente. Baralhos inexistentes são criados; linhas inválidas são puladas.
- **Duplicados** (mesma frente normalizada — trim + case-insensitive — no mesmo baralho): **pular** por padrão; opções *atualizar* (preserva histórico) ou *criar mesmo assim*.
- **Exportação CSV** no mesmo formato (round-trip via planilha). Sem histórico.

### 6.2 Backup JSON — M1 (Q44)
- Exporta/importa tudo: notas, baralhos, log de revisões, marcas de dia (`DayMark`), ajustes. Cartões não entram (são derivados das notas).
- App solicita `navigator.storage.persist()`.

## 7. Design system

- **Estilo visual padrão: A1 · Washi** (decidido via companion visual, Q10):
  - Editorial: papel creme, serifada no conteúdo, vermelho-tinta (朱) como destaque, neutros quentes, linhas finas, cantos discretos.
  - Conclusão de sessão com carimbo *hanko*.
  - **Escuro do A1 = inspirado no A2 · Sumi**: fundo nanquim, mincho/serifada, vermelho clareado para contraste AA. (Q53)
- **Tema alternativo: B2 · Mochi** (pós-MVP, escolhível em Ajustes, salvo na conta e sincronizado). (Q52)
  - Lúdico aconchegante (linha Noji): pastéis, tudo arredondado (botões em pílula), fonte arredondada (M PLUS Rounded 1c / Nunito), **mascote** que acompanha a sequência.
  - Exige trabalho próprio: mascote com estados (feliz, dormindo, comemorando), paleta escura pastel, comemoração com mascote.
  - **Textos idênticos** nos dois temas — tema muda só o visual.
- **Arquitetura de temas desde o M1:**
  - **Tokens em 3 camadas** (primitivos → semânticos → componente) como variáveis CSS; cada tema = um conjunto de valores (cores, fontes, raios, sombras, formas). (Q11)
  - Componentes usam **somente tokens semânticos**, nunca valores crus.
  - **Slots por tema** para o que não é token: `ThemeIllustration` (vazio no A1, mascote no B2) e `SessionCelebration` (hanko no A1, mascote no B2).
  - `data-theme="washi|mochi"` + `data-mode="light|dark"` na raiz.
- **Temas claro e escuro** desde o início. (Q11)
- **Tipografia:** serifada para conteúdo (Source Serif 4 / Literata), sans para UI (Inter), mono para código. (Q12)
- **Movimento:** discreto na revisão (150–200 ms), comemoração moderada no fim da sessão/meta; respeita `prefers-reduced-motion`. (Q14)
- **Idioma:** UI em **português**, strings centralizadas para tradução futura. (Q15)
- **Acessibilidade:** WCAG 2.2 AA — contraste nos dois temas, navegação total por teclado, foco visível, leitor de tela na Revisão. (Q16)
- **Mobile:** botões grandes na base; sem swipe no MVP. **Desktop:** atalhos completos. (Q13)

## 8. Arquitetura

### 8.1 Visão geral
```
┌──────────────── kioku.hyoou.dev ────────────────┐
│  web (PWA, Vite+React)          /api (Hono)      │
│  ├─ UI                          ├─ auth (Better Auth)
│  ├─ core (domínio puro)         ├─ sync (push/pull)
│  └─ Dexie (IndexedDB) ◀─sync─▶  ├─ invites
│                                 └─ cron push ──▶ Web Push
└──────────────────────────────────────┬──────────┘
                                       ▼
                                 Neon Postgres
```

### 8.2 Decisões
| Tema | Decisão |
|---|---|
| Modelo | **Local-first**: banco principal no aparelho (IndexedDB via Dexie); servidor sincroniza. (Q24) |
| Front | TypeScript + Vite + React SPA, TanStack Router, vite-plugin-pwa. (Q26) |
| UI | Tailwind CSS v4 + primitivos Radix sem estilo (padrão shadcn, copiados e restilizados). (Q33) |
| Back | Hono na Vercel (função Node, região `lhr1`/Londres), Postgres no Neon (`aws-eu-west-2`/Londres), só produção. (Q27) |
| Monorepo | **pnpm** workspaces: `packages/core`, `apps/web`, `apps/api`. (Q29) |
| Testes | Vitest com TDD no `core`; Playwright para E2E; GitHub Actions (lint, typecheck, testes, empacotamento da API). (Q36) |
| Deploy | Só `main` publica; sem previews por PR (não há banco de preview). (M2) |
| Erros | Sentry (free) no web e api, sem conteúdo de cartões; sem analytics de rastreamento. (Q45) |
| Repo | GitHub público, licença MIT, README em português; segredos só em env vars. (Q46) |

### 8.3 Pacote `core` (domínio puro, sem I/O)
Responsável por — e coberto por testes antes do código:
- Wrapper do FSRS (agendar, prever intervalos, reconstruir estado a partir do log).
- Geração de cartões a partir de notas (cloze parsing).
- Dia de estudo (fuso + virada), meta, sequência, escalada de proteções, conquistas.
- Merge de sincronização (LWW por registro, união de logs e marcas de dia).
- Parser/serializador CSV e validação de linhas.

### 8.4 Modelo de dados (Q34)
| Entidade | Campos principais | Observação |
|---|---|---|
| `User` | id, email, name, role (`admin`/`user`) | |
| `Invite` | id, tokenHash, createdBy, expiresAt, usedAt, usedBy, revokedAt | ver §9 |
| `Deck` | id, userId, name, updatedAt, deletedAt | LWW por registro |
| `Note` | id, userId, deckId, type, front (md), back (md), tags[], createdAt, updatedAt, deletedAt | LWW por registro |
| `Card` | id = `noteId:ordinal`, noteId, ordinal (lado / cN) | **derivado da `Note`**, não persistido nem sincronizado |
| `ReviewLog` | id, cardId, userId, rating, reviewedAt, durationMs, studyDay | **append-only**, fonte da verdade |
| `DayMark` | id, userId, studyDay, goalMetAt | **append-only**; gravado quando a meta em vigor é cumprida (§5.2) |
| `Settings` | userId, dailyGoal {target, orClearDue}, targetRetention, newPerDay, timezone, dayRolloverHour, reminderAt, fsrsParams, updatedAt | um registro por usuário, LWW por registro |
| `PushSubscription` | id, userId, endpoint, keys, createdAt | um por aparelho (Q42) |

- **IDs:** UUIDv7 gerados no cliente (offline + ordenáveis), **exceto `Card.id`**, que é determinístico (`noteId:ordinal`) para que dois aparelhos gerem o mesmo cartão. (Q34)
- **Deleções:** soft delete (tombstones). Ao apagar, o cliente grava `deletedAt = updatedAt = agora`.
- **Estado derivado (não sincroniza):** estado FSRS por cartão (recalculado do `ReviewLog`; pode ser cacheado localmente) e sequência/proteções (recalculadas dos `DayMark`s). Cartões de uma lacuna cujo `cN` foi removido somem; seus logs ficam guardados e voltam a valer se o `cN` reaparecer.

### 8.5 Sincronização (Q25, Q35)
- **Push/pull com cursor:** cliente envia fila de mudanças locais; recebe tudo após seu último cursor.
- `ReviewLog` e `DayMark`: só crescem → merge = união por `id` (mesmo `id` com conteúdo diferente → vence o de maior `JSON.stringify`, para ser comutativo). Vários `DayMark`s no mesmo dia (dois aparelhos) contam como um dia só.
- `Note`, `Deck` e `Settings`: **LWW por registro** — vence o maior `updatedAt`; empate → maior `JSON.stringify` do registro. **Tombstone vence:** se só um lado tem `deletedAt`, vence o lado apagado (sem desfazer exclusão no MVP); se ambos, aplica-se o LWW normal entre eles.
- Estado FSRS e sequência **não sincronizam**: cada aparelho recalcula (log e `DayMark`s).
- Gatilhos: abrir app, fim de sessão, intervalo de poucos minutos quando online. Sem websocket no MVP.

## 9. Autenticação e convites (Q32, Q38, Q39)

- **Better Auth** dentro do Hono, persistência no Neon.
- Login: **só Google** (OAuth). Sem senha e sem link mágico por e-mail no M2. (Q41, revisto no M2)
- Admin: a conta Google com o e-mail de `ADMIN_EMAIL` (verificado pelo Google) vira admin no primeiro login, sem convite.
- Cookie de sessão `SameSite=Lax`, mesma origem (`/api`). (Q40)
- **Convites:**
  - Só **admin** cria (tela em Ajustes).
  - Link `kioku.hyoou.dev/convite/<token>`; só o **hash** do token é salvo.
  - **Não preso a e-mail** — quem recebe cadastra qualquer e-mail.
  - Validade **7 dias**; revogável; estados: pendente / usado / expirado / revogado.
  - Consumido **somente quando o primeiro login completa** (retorno do OAuth do Google). Falha no meio do caminho mantém o convite válido.
  - Sem convite válido, login só aceita contas existentes.
- App funciona offline após o primeiro login.

## 10. Notificações push (Q42)
- Web Push padrão com chaves **VAPID** (sem Firebase).
- **Vercel Schedule a cada 15 min** (`*/15 * * * *` → `GET /api/push/run`, autenticado por `CRON_SECRET`): seleciona usuários cujo horário de lembrete (no fuso deles) caiu nos últimos 30 min (o run é a cada 15 min, então uma execução atrasada ou perdida não pula o dia) e que não cumpriram a meta; envia push; remove assinaturas expiradas (404/410). O dia de estudo vem do minuto que casou com o horário (não do instante do run). A deduplicação por dia de estudo é `lastSentStudyDay` na assinatura.
- **Por que Schedule e não Cron:** no plano Hobby os Cron Jobs legados só rodam uma vez por dia, e o lembrete precisa de granularidade fina (cada usuário escolhe a hora). Os Schedules aceitam no mínimo 15 min e a cota é de 5.000 execuções/mês; a cada 15 min são ≈ 2.900/mês (96 × 30), dentro do limite.
- O servidor sabe se a meta foi cumprida verificando se existe `DayMark` do dia (não precisa de FSRS no servidor). Depende de o `DayMark` estar sincronizado; se o aparelho estiver offline, pode haver lembrete "falso positivo" (aceitável).

## 11. Infraestrutura e deploy (Q37, Q40)
- **Vercel**: um projeto com dois *services*, `web` (estático) e `api` (Hono como função Node), na região **`lhr1`** (Londres), mesma origem `kioku.hyoou.dev` (`/api/*` vai para `api` via rewrites; o resto para `web`, que cai no SPA). Configuração em `vercel.json`.
- **Só produção:** deploy apenas a partir de `main` (`ignoreCommand`); **sem previews por PR**.
- **DNS:** `hyoou.dev` está no **Cloudflare** → CNAME `kioku` → `cname.vercel-dns.com`, **proxy desligado** (DNS only).
- **Neon**: um único banco de **produção** em Londres (`aws-eu-west-2`, mesma região da função), connection string com `-pooler`; Neon Auth e Data API desligados. Migrações (Drizzle) rodam no build, antes de publicar.
- Segredos: só em variáveis de ambiente da Vercel (escopo Production, marcadas como Sensitive); nada no git. Lista em `apps/api/.env.example` e no README.

## 12. Marcos (Q43)

| Marco | Escopo | Pronto quando |
|---|---|---|
| **M0 · Fundação** | Monorepo pnpm, `core` com FSRS, cloze, dia de estudo, meta, sequência e proteções, conquistas, merge de sync (TDD), CSV parser, CI | testes do core verdes no CI |
| **M1 · Offline, um aparelho** | Dexie, Baralhos, Editor, Revisão, Hoje, Fim da sessão, import/export CSV, backup JSON, PWA instalável | estudar de verdade no celular, offline |
| **M2 · Contas e sync** | API Hono, Neon, Better Auth, convites, sincronização, deploy em kioku.hyoou.dev | dois aparelhos convergem após uso offline |
| **M3 · Hábito** | Meta, sequência e proteções na UI, calendário, conquistas, Web Push + cron | lembrete chega e proteção é consumida corretamente |
| **M4 · Estatísticas e acabamento** | Estatísticas, Busca, otimização de parâmetros FSRS, polimento do design system A1 (claro + escuro Sumi) | — |

### M2 · Contas e sync — implementado, aguardando deploy (2026-12-02)

**Entregue no código:** API Hono (`apps/api`) com Drizzle/Neon, Better Auth com Google, convites (admin), sincronização push/pull com LWW canônico, sync automático e painel de conta no web, teste de convergência entre dois aparelhos, configuração da Vercel (`vercel.json` com services, `apps/api/vercel-entry.mjs`, bundle `apps/api/dist/server.mjs`) e documentação de deploy.

**Falta (manual, pelo usuário):**
- Configurar Neon, Google OAuth, projeto Vercel com as variáveis e o domínio/CNAME (passos no README, "Deploy").
- Fazer merge em `main` e esperar o deploy.
- Verificação em produção (checklist do README): admin entra, convite para segunda conta, terceira conta recusada, iPhone offline e convergência com o computador, `GET /api/health`.

**Pós-MVP:** tema B2 · Mochi com mascote, imagens nos cartões (v1.1), convites por qualquer usuário, tempo real, swipe no mobile, i18n.

### M3a · Sequência na interface — implementado (2026-12-02)

**Entregue:** `getStreakSummary` em `@kioku/data` (sequência, aviso e semana), chama + número e avisos (proteção usada / sequência recomeça) na tela Hoje, passo de celebração da sequência no fim da sessão (botão "Continuar" quando a meta do dia fecha) e teste e2e que atravessa a celebração.

**Escopo original concluído** (calendário/heatmap e conquistas vieram no M3c; meta e lembrete nos Ajustes e o Web Push no M3b). Revisão final (2026-12-02): resolvidos a troca link→botão no fim da sessão (a celebração só espera os dados quando a meta não fechou agora), o foco após "Continuar" (título acessível focado) e a verificação visual no navegador (claro/escuro, 375px e desktop, movimento reduzido; contraste do ícone congelado, do contorno tracejado e dos anéis vazios ≥ 3:1). Ainda em aberto: letras repetidas na tira de dias, `t.streak.unit`/`label` duplicados, teste de UI para `noticeFrozen(n>1)` e erro de carga no `Promise.all` da consulta.

### M3b · Lembrete diário (Web Push) — implementado, aguardando verificação em produção (2026-12-02)

**Entregue:** service worker próprio com notificações push, lembrete diário nos Ajustes (assinar/desligar), endpoints de assinatura e do agendador (`/api/push/run`, Schedule a cada 15 min), envio via `web-push` com remoção de assinaturas expiradas e janela de 30 min. **Falta:** verificação em produção (Task 7 do plano: variáveis VAPID/`CRON_SECRET`, Schedule aparecendo na Vercel, lembrete chegando no iPhone).

**Seguimentos adiados (revisão final):**
- Sair da conta não cancela a assinatura push do aparelho (o aparelho continua recebendo o lembrete do usuário anterior até desligar nos Ajustes).
- Não há handler de `pushsubscriptionchange` no service worker: se o navegador renovar a assinatura, ela só volta a existir quando o usuário reativa o lembrete.
- Falta teste de 415 (corpo que não é JSON) nas rotas de push.

### M3c · Progresso — implementado (2026-12-02)

**Entregue:** `getProgressSummary` em `@kioku/data`, tela Progresso no lugar da aba Novo (a nota nova segue em `/nota/novo`, pelo botão "+ Nota" de cada baralho), heatmap de 20 semanas (cumprido / protegido / sem estudo) e conquistas sem data de desbloqueio. Dias perdidos e sem estudo aparecem iguais no heatmap (decisão do M3c) e o rótulo do dia por célula é só um tooltip (`title`); ambos ficam como seguimentos. **Segue aberto:** retenção e previsão de carga (M4); a meta diária já estava nos Ajustes.

### M4a · Busca — implementado (2026-12-02)

**Entregue:** `foldText`/`matchesQuery` em `@kioku/core`; `listSearchEntries`, `filterSearchEntries` e `listSearchTags` em `@kioku/data`; tela `/busca` (texto sem acento/caixa, filtros de baralho, etiqueta e estado da nota) aberta pela lupa em Baralhos. O filtro roda em memória sobre uma lista carregada de uma vez. Estado vale para a nota (uma nota com um cartão vencido entra em "Vencido"). **Segue aberto:** M4b retenção e carga prevista, M4c otimizador FSRS (no servidor, `@open-spaced-repetition/binding`, sempre FSRS-6), M4d polimento.

### M4b · Retenção e carga prevista — implementado (2026-12-02)

**Entregue:** `computeRetention` e `countUpcoming` em `@kioku/core`; `getProgressSummary` devolve `retention` e `upcoming`; seção "Retenção e carga" na tela Progresso (sem tela nova). Retenção = fração de revisões que não foram "Errei" nos últimos 30 dias de estudo, sem contar a primeira revisão de cada cartão; só aparece com 20 revisões ou mais (`MIN_RETENTION_REVIEWS`). Carga = cartões ativos já agendados (não novos) que vencem em 7 e em 30 dias, atrasados incluídos; não prevê revisões futuras nem cartões novos (a meta diária do usuário limita o dia). Aproximação: o log não guarda o estado anterior do cartão, então passos de aprendizado contam como revisão.

### M4c · Otimizador FSRS automático — implementado e provado em produção (2026-12-02)

**Entregue:** `buildFsrsItems`, `validateFsrs6Params`, `defaultFsrs6Params` e as regras de elegibilidade (≥ 1.000 revisões e ≥ 500 novas desde a última aplicação) em `@kioku/core`; `bindingOptimize` (`@open-spaced-repetition/binding` 0.6.3, sempre FSRS-6, comparação de erro em holdout de todo 5º cartão); `runOptimizations` e a tabela `fsrs_runs` na API; rota `GET|POST /api/fsrs/run` protegida por `CRON_SECRET` e cron semanal no `vercel.json` (domingo 04:00 UTC); `GET|POST /api/fsrs/probe` (mesmo segredo) que otimiza um conjunto sintético e devolve o tempo, ou a mensagem do erro, o Node e a plataforma; e `rebuildCardState` que mantém a `due` de todo cartão cujo histórico não mudou, então trocar os pesos refaz a memória sem mover datas. Nenhuma interface.

**Empacotamento (lição do deploy):** a Vercel leva para a função só `dist/server.mjs`; pacotes marcados como externos não existem em `/var/task` (`ERR_MODULE_NOT_FOUND`). Por isso `scripts/build.mjs` empacota o carregador JS do binding e embute o binário nativo do Linux (`binding-linux-x64-gnu`, gzip + base64) pelo módulo virtual `virtual:fsrs-native`; em tempo de execução ele é gravado em `/tmp` e apontado por `NAPI_RS_NATIVE_LIBRARY_PATH`. Fora do Linux o módulo vale `null` (testes, Windows). `FSRS_NATIVE_PACKAGE=binding-win32-x64-msvc pnpm build` embute o binário do Windows para simular a função localmente. Prova em produção: sonda com `ok:true`, 1.838 itens, 594 ms. O projeto da Vercel já roda Node 26.x.

**Limites aceitos:** o sync resolve configurações por registro inteiro (LWW), então um aparelho atrasado que editar uma configuração pode devolver os pesos antigos; `updatedAt` do servidor nunca recua e a execução da semana seguinte refaz a tentativa se os pesos foram revertidos. A rota roda os usuários em sequência dentro de 30 s, sem ordenação fixa. O UPDATE do cron não toma lock contra um sync simultâneo. A execução real (com usuário elegível) ainda não ocorreu: só a sonda sintética foi provada.

### M4d · Polimento de design (diretrizes da Apple) — implementado (2026-12-02)

**Entregue:** o cartão de revisão cresce quando há pouco texto (`cardTextSize`/`cardTextClass`, em `apps/web/src/features/review/card-text-size.ts`: pela linha mais longa do texto visível, até 4 caracteres muito grande, até 12 grande, até 40 médio, e mais que isso o tamanho padrão; texto curto centralizado, estruturado — código, `$`, listas, imagem — nunca ampliado); fontes de escrita (Noto Sans JP, Noto Sans KR, Noto Serif Hebrew) com `unicode-range` que exclui o latim, para o latim ficar sempre no Source Serif 4; toque mínimo de 44px também no `Button sm`; texto do sistema no iPhone (`font: -apple-system-body` na raiz) e fonte da UI `-apple-system` com Inter de reserva; tracking e entrelinha de títulos; texto secundário em 14px; barra inferior com ícones (`ui/icons.tsx`) e material translúcido (`.nav-bar`); ícone de sair na revisão; `prefers-reduced-transparency` e `prefers-contrast: more` na barra.

**Fontes em camadas:** `scripts/gen-fonts-css.mjs` lê os pacotes `@fontsource-variable/noto-sans-{jp,kr}` e gera `src/fonts-scripts.css` e `font-slices.json`. Entram no pré-cache do PWA as todas as fatias com algum hiragana ou katakana (JP, 7 fatias, ~215 KB) e todas as com hangul (KR, ~1,9 MB), mais o hebraico (2 pesos, ~16 KB). As demais (kanji e hangul raros, 154 arquivos, ~6,9 MB) saem em `assets/fonts-lazy/`, fora do pré-cache (`globIgnores`), e uma rota `CacheFirst` (`kioku-fonts`) no `sw.ts` as guarda na primeira vez que aparecem. Pré-cache total do app depois do M4d: 4.639 KiB (157 entradas). Para regerar depois de atualizar os pacotes: `node scripts/gen-fonts-css.mjs` dentro de `apps/web`.

**Limitações aceitas:** sem idioma declarado, kanji e hanja usam a primeira fonte da pilha que tiver o glifo (japonesa antes da coreana), então hanja num cartão de coreano pode sair com a variante japonesa. Sem rede e sem a fatia no cache, o glifo cai na fonte do sistema (`font-display: swap`). Grego politônico não está coberto pelo Source Serif 4. A base de texto no iPhone passa a ser ~17px (Dynamic Type), então a UI fica ~6% maior que antes. A barra inferior segue em fluxo: o desfoque tem pouco o que desfocar, o efeito é principalmente a cor translúcida; deixar o conteúdo rolar por baixo dela exigiria acompanhar a altura da barra com Dynamic Type.

**Selo da resposta anterior e Ajustes (mesma branch):** depois de dar uma nota a um cartão, o cartão seguinte mostra no canto superior direito um selo com aquela nota (✕ errei, ~ difícil, ✓ bom, ✓✓ fácil); ele fica ~2 s e some sozinho, mesmo antes de revelar a resposta. O primeiro cartão da rodada não mostra nada. É só retorno visual da própria sessão (`previousRating` em `useReviewSession`), sem mudar esquema nem sync, e fica escondido dos leitores de tela. **Decisão do usuário:** não mostrar a última nota *da nota/cartão* (histórico), porque induz a tentar "acertar" em vez de dizer honestamente se sabe. Cores `--k-grade-*` com contraste ≥ 3:1 testado nos dois temas. Em Ajustes, os campos (`select`, número, hora) ganharam `min-w-0 max-w-full` e o `<main>` trava a rolagem horizontal; a causa exata no iPhone não foi reproduzida no navegador de teste.

**Barra de status (decisão do usuário, ainda aberta):** `apple-mobile-web-app-status-bar-style` continua `black`. Para testar `black-translucent`, trocar o valor em `apps/web/index.html` e conferir o `padding-top: env(safe-area-inset-top)` do `<main>`; nesse modo o texto da barra fica branco e pode sumir no tema claro. Só adotar depois de testar no iPhone.

**Fica para um M4e opcional:** bottom sheets arrastáveis, voltar por gesto de borda, título grande que encolhe, conteúdo rolando por baixo da barra.

**Não verificado:** Dynamic Type, barra de status e fontes sem rede só se confirmam num iPhone real.

### 12.1 Pendências herdadas do M0 (`@kioku/core`)

**Concluídas no M1a (2026-12-01):** `studyDayStart` em lacuna de DST com `rolloverHour` ≤ 2; validar `rolloverHour` (faixa e inteiro); export CSV com guard contra CSV injection (células iniciadas por `=`, `+`, `-`, `@`); tags com espaço (regra no parser/export); import CSV com decodificação Windows-1252 (Excel brasileiro).

**Obrigatória no M2:** `sync-merge` precisa de `JSON.stringify` canônico (chaves ordenadas) no desempate do LWW.

**Baixa prioridade:** cache dos `Intl` formatters, cloze multilinha, varredura mínima no streak, `onlyBuiltDependencies` inerte, migrar `recommended` do Biome para `preset` (aviso no CI).

### 12.2 M1b · Interface (`apps/web`, 2026-12-01)

**Entregue:** PWA em português (Vite + React + TanStack Router + Tailwind v4) com tokens Washi claro/escuro, Baralhos (criar, renomear, apagar com cascata, exportar CSV, notas do baralho), Editor (Básica, Ida e volta e Lacuna, prévia com Markdown/KaTeX/código sanitizados), Revisão (atalhos, intervalos, fila como instantâneo), Hoje por baralho, Fim da sessão com carimbo, Ajustes gerais, importação de CSV com plano, backup JSON e E2E (Playwright) do fluxo de estudo, inclusive recarregar offline.

**Sobrou:**
- Servir o build em HTTPS (`kioku.lab` no Caddy do `home-lab`), firewall e conferir no iPhone real: abrir, instalar, modo avião, claro/escuro, safe areas e `navigator.storage.persisted()` (Task 4 do plano; passos manuais em outro repositório). Marco final no iPhone ainda não verificado.
- Na Revisão, cartões marcados "Errei" só voltam quando vencerem (decisão do plano); repetição dentro da sessão seria uma tarefa à parte.
- O bundle principal passa de 500 kB (aviso do Vite): dividir o código por rota se pesar no iPhone.
- Pull-to-refresh, swipe, desfazer nota, imagens e tema Mochi seguem fora de escopo.

## 13. Questões em aberto
1. **Otimizador FSRS no navegador** — verificar disponibilidade de build WASM; senão, rodar no servidor. (Q28)
   - Candidato a validar no M4: `fsrs-browser` (fsrs-rs em WASM, disponível no npm).

## Apêndice — Referências da pesquisa
- FSRS / open-spaced-repetition: https://github.com/open-spaced-repetition
- Benchmark de algoritmos: https://expertium.github.io/Benchmark.html
- História do FSRS: https://www.lesswrong.com/posts/G7fpGCi8r7nCKXsQk/the-history-of-fsrs-for-anki
- KAR3L (escalonamento ciente de conteúdo): https://arxiv.org/pdf/2402.12291
- LECTOR: https://arxiv.org/pdf/2508.03275
- Memdora: https://arxiv.org/pdf/2607.25096
- Interpretable Memory Models: https://arxiv.org/pdf/2610.10548

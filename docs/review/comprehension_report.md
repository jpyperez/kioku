# Etapa 6: Teste de compreensão

- **Alvo:** `docs/spec.md`. FeatureRange L1–228; DetailedRange: N/A
- **Revisor:** egm-comprehension, isolado, sem contexto e sem padrão de documento

## O que este documento propõe

O Kioku é um app pessoal de flashcards com repetição espaçada, que funciona sem servidor (local-first) e serve também como peça de portfólio. O agendamento usa o algoritmo FSRS-6 pela biblioteca `ts-fsrs`. O log de revisões, que só cresce, é a fonte da verdade, e dele se derivam o estado de cada cartão e a sequência de dias (streak) (L17-19, L166-169). O usuário escreve notas de três tipos: básico, ida e volta, e lacuna (cloze). Elas geram cartões, organizados em baralhos de um nível e etiquetas. Há importação e exportação em CSV e backup em JSON (L27-32, L83-100). A camada de hábito tem várias peças: meta diária, sequência, proteções (freezes) ganhas em escala geométrica ×3 sobre dias cumpridos, conquistas de constância e um lembrete push só quando a meta não foi cumprida. Tudo segue o princípio de que nenhuma recompensa depende da nota dada (L22, L49-79). Na arquitetura, uma PWA em React guarda os dados em IndexedDB (Dexie) e sincroniza por push/pull com uma API Hono na Vercel e um Postgres no Neon. Notas e baralhos usam LWW por campo (vence a última escrita); o log de revisões é mesclado por união (L124-179). O login é por link mágico ou Google, e só entra quem tem convite criado por um admin (L181-193). A entrega vai em marcos de M0 a M4 (L206-216).

## Como o sistema existente funciona, segundo este documento

O documento não descreve nenhum sistema existente: é uma especificação de projeto novo (greenfield). O único "estado atual" citado são as decisões tomadas numa sessão em 2026-12-01, referenciadas como Qn (L4), e uma infraestrutura que já existe: o domínio `hyoou.dev` no Cloudflare (L202). Não há código, dados ou usuários anteriores mencionados.

---

## Achados

### 1. Major: identidade dos `Card` entre aparelhos não está definida
- **Escopo:** §3 (L27), §8.4 (L166, L172), §8.5 (L174-179), M2 (L212)
- Os cartões são derivados da nota, mas os IDs são "UUIDv7 gerados no cliente" (L172). Se cada aparelho derivar os cartões por conta própria, cada um gera IDs diferentes, e o `ReviewLog.cardId` de um aparelho aponta para cartões que não existem no outro. Também não está dito o que acontece com o histórico ao remover `c2` de uma lacuna, nem como "atualizar (preserva histórico)" no CSV (L95) mantém o vínculo.
- *Nota do orquestrador:* o plano M0 já resolve isso com `Card.id = noteId:ordinal` (plano L23), mas a spec não diz isso.

### 2. Major: faltam regras de sync para `Settings`, `Card`, `PushSubscription` e `Invite`
- **Escopo:** §8.4 (L168), §8.5 (L176-178), §5.1 (L55), §2 (L20)
- Se dois aparelhos tiverem fusos ou metas diferentes, a sequência diverge. Se cada um otimizar `fsrsParams` por conta própria, não está dito qual valor prevalece. O tema é "salvo na conta e sincronizado" (L108), mas não está dito como. *(Mesmo ponto que a Etapa 5 levantou.)*

### 3. Major: o servidor precisa saber se a meta foi cumprida, mas o estado FSRS só existe no cliente
- **Escopo:** §10 (L197-198), §5.2 (L58), §8.5 (L178), §8.3
- Saber se os vencidos foram zerados exige o estado FSRS de cada cartão. A spec não diz se o servidor roda o `core` sobre o log ou se o cliente envia um resumo diário. *(Mesmo ponto que a `DayMark` da Etapa 5.)*

### 4. Major: dia sem nenhum vencido x princípio inviolável
- **Escopo:** §5.2 (L58), §2 (L22)
- Se não houver vencidos, a meta conta como cumprida sem esforço nenhum? Isso contraria a regra de recompensar "só o trabalho feito". As opções da "meta configurável" também não estão definidas (`dailyGoal` é um único campo).

### 5. Major: as referências Qn apontam para um documento ausente
- **Escopo:** L4 e todas as citações Q1…Q53
- Não há como rastrear a justificativa de nenhuma decisão. Q10 aparece em temas diferentes (gamificação em L13/L22/L51 e estilo visual em L104).

### 6. Major: primeiro admin e passagem do M1 (sem conta) para o M2
- **Escopo:** §9 (L187, L192-193), §12 (L211-212), §8.4 (L162)
- Não está dito como surge o primeiro admin, o que acontece com os dados locais do M1 no primeiro login, nem se o login é obrigatório antes de usar o app (L193).

### 7. Major: "viagem nunca quebra nem duplica dia" (L55) sem mecanismo
- Numa viagem para oeste, a mesma data local pode se repetir. Falta a regra que evita buracos e duplicações, e o que acontece se o usuário não atualizar o fuso.

### 8. Major: rótulos de design remetem a material que não está no documento
- **Escopo:** §7 (L104-110)
- "A1/A2/B2", "companion visual" e "linha Noji" não são definidos e não têm link.

### 9. Nit: `Deck` só tem `updatedAt` (L164), mas a §8.5 aplica LWW por campo a ele (L177)

### 10. Nit: "cursor" e origem do timestamp do LWW não definidos (L175, L177)

### 11. Nit: a tela Hoje do M1 mostra sequência, meta e calendário, que só chegam no M3 (L38, L211, L213). Ajustes não aparece em nenhum marco.

### 12. Nit: leeches sem limiar, ação, campo ou marco (L23). Os estados do cartão para busca (L43) não estão listados e não há campo de suspensão.

### 13. Nit: tempo estimado, previsão de amanhã, retenção real e carga de 30 dias aparecem sem definição de cálculo (L38, L40, L44)

### 14. Nit: as referências do apêndice (L221-228) não se ligam a nenhuma decisão

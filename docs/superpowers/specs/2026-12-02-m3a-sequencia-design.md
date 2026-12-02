# M3a · Sequência na interface — desenho curto

Data: 2026-12-02. Parte do marco M3 (Hábito) de `docs/spec.md` §5 e §12. O Web Push e o cron ficam para o M3b.

## Intenção
Fazer o usuário sentir, todo dia, que a sequência está viva: vê o número ao abrir o app e, ao bater a meta do dia, vê a sequência subir, no estilo do Duolingo. Só isso. (Palavras do usuário: "só mostrar o streak atual, e ao terminar, depois de fechar, mostrar que o streak está passando".)

## Objetivos
- Mostrar a sequência atual em Hoje.
- Tela de celebração com a sequência subindo, uma vez por dia, ao cumprir a meta.
- Avisos quando uma proteção salvou a sequência ou quando ela quebrou (aprovado pelo usuário).

## Fora do escopo (nesta etapa)
Calendário/heatmap, conquistas, tela de meta e lembrete nos Ajustes, tela própria de proteções, Web Push e cron (M3b). As proteções continuam sendo consumidas sozinhas pelo `computeStreak`, sem tela.

## Anti-objetivos
- Nada na celebração ou nos avisos depende da nota dada (regra do produto: recompensa nunca corrompe o FSRS).
- Não mudar banco, sync, API nem Ajustes. Tudo é derivado dos `DayMark`s que já existem.

## Abordagens consideradas
- **Celebração:** (1) etapa dentro do fim da sessão, escolhida; (2) rota própria `/sequencia`, descartada porque exige decidir o que fazer ao chegar nela sem ter estudado, e nada pede acesso de outros lugares.
- **Avisos:** (1) calculados na hora a partir do dia de ontem, escolhida; (2) "já vi" guardado, descartada porque, sincronizado, custaria campo novo nos Ajustes, migração e sync por uma frase, e, só no aparelho, cada aparelho repetiria o aviso.

## Desenho

**Dado.** Um leitor em `@kioku/data` (ao lado de `getTodaySummary`) lê os `DayMark`s, monta o conjunto de dias cumpridos (`metDaysFromMarks`) e chama `computeStreak(metDays, studyDay)`. Devolve: `current`, se hoje está cumprido, e o aviso do dia (abaixo).

**Hoje.** No cabeçalho, uma chama pequena com o número. Apagada enquanto a meta de hoje não foi cumprida; acesa depois. Com sequência 0 não mostra número (só a chama apagada).

**Avisos (em Hoje, calculados na hora, sem guardar nada).** Olha os dias consecutivos terminando em ontem:
- Ontem `frozen` (ou vários dias seguidos): "Uma proteção salvou sua sequência" (com contagem se mais de uma).
- Ontem `missed` e `longest` > 0: "Sua sequência recomeça hoje".
- Em qualquer outro caso, nenhum aviso. O aviso some quando a meta de hoje é cumprida, e reaparece a cada abertura até lá (é o convite para voltar).

**Celebração.** Dentro do fim da sessão (`session-end.tsx`): ao tocar em "Continuar", se a meta foi cumprida **agora** (`goalMetNow`, ou seja, esta sessão gravou o `DayMark` do dia) a mesma tela troca para a sequência: chama, número subindo de N−1 para N, e a tira da semana (7 dias terminando hoje, dias cumpridos/protegidos marcados). Um segundo "Continuar" leva a Hoje. Se a meta já estava cumprida antes da sessão, ou não foi cumprida, não há etapa extra. Respeita `prefers-reduced-motion` (mostra o número final, sem animar). Usa o espaço de tema `SessionCelebration` onde couber.

**Textos.** Todos em `strings/pt-BR.ts` (regra do projeto). Cores e tokens do tema Washi, claro e escuro, contraste AA.

## Testes
- Core/dados: o leitor com cenários de sequência normal, protegida, quebrada e primeiro dia (TDD).
- Web: Hoje mostra chama/número e cada aviso; fim da sessão mostra a etapa só quando `goalMetNow`; reduced-motion.
- E2E (Playwright): o fluxo de estudo existente passa a cruzar a celebração.
- Verificação local no navegador antes de cada commit.

## Fica para quem constrói
Forma exata da chama (SVG próprio, sem biblioteca nova), duração e curva da animação, posição da chama no cabeçalho, texto final das mensagens (seguem o tom das existentes).

## Entrega
Commits pequenos por parte, sem push até o final (pedido do usuário).

# M4d · Polimento de design (diretrizes da Apple) — design

Data: 2026-12-02. Abordagens e escolhas aprovadas pelo usuário no chat; este documento aguarda aprovação.

## Intenção
O app é estudado principalmente no iPhone. Ele deve parecer cuidado e confortável ali, seguindo as diretrizes da Apple (toque, tipografia, navegação, acessibilidade), **sem mudar o tema** Washi claro / Sumi escuro. Dois incômodos concretos do usuário: o texto do cartão é pequeno demais quando há pouco conteúdo (um único "퐈" flutua no vazio), e coreano, japonês e hebraico caem na fonte do sistema, fina e sem relação com o resto. Hoje só há hiragana, mas o conteúdo pode crescer (kanji, hangul, hebraico, grego).

## Objetivos
1. **Cartão adaptativo:** o texto da revisão cresce quando há pouco conteúdo e volta ao tamanho confortável quando há muito.
2. **Fontes de escrita:** grego, hebraico, coreano e japonês com fonte legível e consistente, funcionando offline para o que o usuário usa hoje.
3. **Fundamentos Apple:** alvos de toque, tamanho de texto do sistema, tipografia por tamanho, barra inferior com ícones e material translúcido, barra de status, contraste e transparência reduzidos.

## Fora do escopo (anti-objetivos)
- Gestos novos, bottom sheets arrastáveis, voltar por gesto de borda, título grande que encolhe, animações grandes. Ficam para um M4e opcional, só se o usuário pedir. Animações existentes continuam como estão.
- Trocar o tema, as cores ou o serifado do conteúdo.
- Campo de idioma por cartão ou por baralho.
- Háptico (o iOS Safari não expõe a Vibration API).
- Hanja/kanji com variante regional correta por idioma (ver Limitação).

## Abordagens consideradas
- **A. Fundamentos, sem gestos (escolhida).** Baixo risco, quase não mexe nos testes existentes.
- B. A mais bottom sheets, gesto de voltar e título grande. Mais "nativo", mas bem mais trabalho, conflita com a decisão "sem swipe no MVP" e pesa nos testes. Adiada para M4e.
- Fontes: A) tudo offline (~15 MB), B) tudo sob demanda (quebra o offline no primeiro cartão), **C) em camadas (escolhida):** o que se usa hoje fica pré-armazenado, o resto entra no cache na primeira vez que aparece.

## Decisões do usuário
- Seguir as diretrizes da Apple mantendo o tema.
- Texto maior quando há pouco conteúdo.
- Fontes para grego, hebraico, coreano e japonês, bem legíveis, em camadas (C).
- Sem animações grandes.

## Decisões minhas (calls, a corrigir se discordar)
- **Fonte da interface:** `-apple-system` (San Francisco) nos aparelhos Apple, Inter nos demais. O conteúdo continua em Source Serif 4.
- **Japonês e coreano em sans (Noto Sans JP/KR)** nos cartões: traço uniforme é mais claro para quem aprende kana e hangul. **Hebraico em serifada** (Noto Serif Hebrew), alinhada com o conteúdo. **Grego:** o Source Serif 4 já cobre; politônico fica fora a menos que o usuário peça.
- **Seleção de fonte por glifo** (pilha de fontes com `unicode-range`), sem campo de idioma. A ordem da pilha é: Source Serif 4, Noto Sans JP, Noto Sans KR, Noto Serif Hebrew, fonte do sistema.
- **Orçamento do pré-cache de fontes:** em torno de 5 MB no total (assumido; o construtor mede e ajusta). Entram: hiragana e katakana, hangul comum (as ~2.350 sílabas mais usadas e os jamos), hebraico completo. Kanji e hangul raros vão para um cache de execução (primeiro uso precisa de rede, depois fica salvo).

## Constraints
- PWA offline-first: o `globPatterns` atual pré-armazena todo `.woff2`; importar um pacote de fonte inteiro puxaria o pacote inteiro. O pré-cache precisa ser seletivo e o resto passar por uma rota de cache de execução em `src/sw.ts`.
- WCAG 2.2 AA continua valendo (há `theme/contrast.test.ts`); tema em três camadas de tokens, componentes usam só os semânticos.
- Textos em pt-BR centralizados em `strings/pt-BR.ts`.
- Suporte real: iPhone (PWA instalada). Dynamic Type via `-apple-system-body` só existe no WebKit; nos outros navegadores o tamanho base é o padrão.

## Especificação

### 1. Cartão adaptativo (revisão)
- O tamanho vem do **comprimento do texto visível** (texto puro depois de tirar a marcação), medido por tamanho do lado visível do cartão. Faixas indicativas: até ~4 caracteres → muito grande (~6rem); até ~12 → grande (~3rem); até ~40 → ~2rem; acima disso, o tamanho atual (`text-xl`) ou o que o conteúdo pedir.
- Texto curto fica **centralizado** (horizontal e vertical); texto longo continua alinhado à esquerda como hoje.
- Conteúdo com bloco de código, LaTeX em bloco, lista ou imagem usa o tamanho padrão (sem ampliar).
- O verso, quando revelado, segue a mesma regra, e a frente continua esmaecida.
- Os valores finais saem de teste visual no iPhone; usar `clamp()`/`rem` para respeitar o tamanho de texto do sistema.

### 2. Fontes
- Dependências `@fontsource/noto-sans-jp`, `noto-sans-kr`, `noto-serif-hebrew` (ou as variáveis, se o tamanho compensar), importando só as fatias escolhidas.
- Atualizar `--font-content-stack` (e a pilha da UI) com a ordem acima.
- Pré-cache: apenas as fatias do orçamento. Fatias restantes: rota `CacheFirst` para fontes no `sw.ts`, com expiração/limite de entradas razoável.
- Medir e registrar no spec §12 o tamanho real do pré-cache.

### 3. Fundamentos Apple
- **Toque:** o tamanho `sm` do `Button` passa de 40px para 44px; conferir os demais alvos (✕ da revisão, links da barra, itens de lista, botões de nota).
- **Texto:** base em `rem` seguindo `font: -apple-system-body` onde existir (raiz); nada de `px` fixo em tamanho de texto. Mínimo de 12px para texto secundário (contagens, intervalos dos botões de nota passam de `text-xs` para um passo acima). Títulos com tracking levemente negativo e entrelinha menor; corpo com tracking ~0.
- **Fonte da UI:** `-apple-system` primeiro, Inter de reserva.
- **Barra inferior:** ícones (SVG inline, traço estilo SF Symbols) com rótulo, nas quatro abas (Hoje, Baralhos, Progresso, Ajustes); fundo translúcido com `backdrop-filter`. O último item da página nunca fica escondido atrás da barra (ver "A critério do construtor").
- **Barra de status:** verificar no iPhone se `black-translucent` melhora o tema claro ou piora (o texto da barra fica branco). Só mudar se for comprovadamente melhor; senão manter.
- **Acessibilidade extra:** `prefers-reduced-transparency` (fundos sólidos, sem blur), `prefers-contrast: more` (bordas definidas, fundos sólidos). `prefers-reduced-motion` já existe.
- **Revisão:** o ✕ vira um ícone SVG com alvo de 44px; sem gesto novo.
- **Cores e tema:** inalterados; `contrast.test.ts` continua passando.

## Limitação conhecida
Kanji e hanja compartilham pontos de código; sem idioma declarado, o navegador usa a primeira fonte da pilha que tiver o glifo (japonesa antes da coreana). Hanja num cartão de coreano pode sair com a variante japonesa. Aceito por enquanto.

## Calls acrescentadas após a revisão (minhas)
- **Pilha por escrita:** cada Noto fica limitada ao seu bloco (`unicode-range` de kana/CJK, hangul, hebraico). Latim, dígitos e pontuação ficam sempre no Source Serif 4, mesmo em cartão misto ("あ (a)", "한 (han)"). Se o CSS das fatias do Fontsource não restringir assim, escrever os `@font-face` à mão.
- **Medição do cartão adaptativo:** conta o texto depois de tirar a marcação; negrito, código em linha e LaTeX em linha contam como texto. A faixa vem da **linha mais longa**; mais de 3 linhas ou mais de ~40 caracteres no total usa o tamanho padrão. Palavra longa que não cabe usa `overflow-wrap: anywhere` e o tamanho nunca passa de uma fração da largura da tela (`clamp` com `vw`). A regra é uma função pura, testada com testes unitários, e vale para os dois lados do cartão.
- **Dynamic Type:** garantir que nada quebra no tamanho padrão e que as telas principais (Hoje, Revisão, Baralhos, Progresso, Ajustes) não cortam texto num tamanho maior; alturas fixas ao lado de texto viram `min-height`. Não é uma auditoria de acessibilidade completa.
- **Barra de status:** a mudança para `black-translucent` entra como uma troca isolada (meta + padding), com o padrão **inalterado**; o usuário decide depois de testar no iPhone. A barra inferior hoje está em fluxo e já usa `env(safe-area-inset-bottom)`; o pull-to-refresh não pode quebrar.
- **Pré-cache:** os ~5 MB são meta, não falha de teste: o tamanho medido é registrado no §12. Se kana + hebraico + hangul comum passarem de ~5 MB, o hangul comum é reduzido (jamos e sílabas mais frequentes) e o resto vai para o cache de execução, avisando o usuário. Sem rede e sem a fatia no cache, o glifo cai na fonte do sistema. Se o Fontsource não oferecer as fatias por nome, usar as fatias disponíveis; criar subconjuntos próprios com `pyftsubset` só se for indispensável, e então avisar o usuário.
- **Translucidez e contraste:** o teste de contraste mede o token sólido; o translúcido usa a mesma cor com alfa, então não surgem pares novos. Sem `backdrop-filter` ou com transparência reduzida, vale o fundo sólido.
- **Botão `sm` de 44px:** conferir as linhas apertadas (botões de nota, barras de ferramentas) a 320px de largura.

## A critério do construtor
- Estrutura do componente de texto adaptativo, as faixas exatas e como medir o texto visível.
- Quais fatias exatas entram no pré-cache e a rota de cache de execução.
- Se a barra inferior fica sobre o conteúdo (rola por baixo) ou em fluxo com fundo translúcido, desde que o último item nunca fique escondido e o pull-to-refresh siga funcionando.
- Desenho dos ícones.
- Testes: ajustar os existentes e acrescentar os do cartão adaptativo (faixas), alvos de toque e pré-cache seletivo (`vite-config.test.ts`).

## Verificação
Unitários e `contrast.test.ts` verdes; build com o tamanho do pré-cache medido; conferência no iPhone (tamanho do cartão com 1, 5 e 40 caracteres em hiragana, hangul, hebraico; barra de status nos dois temas; Dynamic Type alterado em Ajustes do iOS).

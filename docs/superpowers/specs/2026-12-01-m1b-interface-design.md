# M1b · Interface — Desenho

> Complementa `docs/spec.md` (§6, §7, §12) e `docs/superpowers/specs/2026-12-01-m1-offline-design.md` (§8). Em conflito, a spec manda, salvo nas decisões marcadas **[decisão desta sessão]**.
> Data: 2026-12-01. Estado: aguardando aprovação.

## 1. Intenção

O M1a entregou a camada de dados (`@kioku/data`). O M1b entrega o app: `apps/web`, uma PWA que o José Pedro instala no iPhone e usa **offline** para estudar de verdade. É pronto quando ele consegue, no celular e sem rede: criar baralhos e notas, estudar a fila do dia, ver o carimbo ao bater a meta, e importar/exportar CSV e backup JSON.

Continua sendo uso de teste (dados descartáveis), mas a pergunta agora é "estudar aqui é agradável e confiável?". O uso inicial é quase todo de notas **Básicas (pergunta e resposta)**; Lacuna e Ida-e-volta existem, mas são secundárias.

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- App instalável no iPhone (e usável no desktop), offline depois da primeira carga.
- Seis áreas: Hoje, Baralhos (com lista de notas), Editor, Revisão, Fim da sessão, Ajustes (com importar/exportar).
- Tema Washi claro e escuro, tokens em 3 camadas, slots de tema (`ThemeIllustration`, `SessionCelebration`) prontos para o Mochi.
- Português, strings centralizadas; WCAG 2.2 AA; teclado completo no desktop.

**Não-objetivos (M1b)**
- Contas, sync, push, sequência/proteções/conquistas na UI (M2, M3).
- Busca, estatísticas, otimização FSRS (M4); tema Mochi, imagens nos cartões, swipe, desfazer nota.
- Ajustes por baralho. Os ajustes são **gerais** (um registro só).
- Pull-to-refresh próprio.

**Anti-objetivos**
- Qualquer recompensa, texto ou efeito que dependa da nota dada.
- Código de UI falando direto com o Dexie: a UI usa só a API de `@kioku/data` (`observe*` para leitura reativa).
- Valores cru de cor/fonte/raio em componentes: só tokens semânticos.
- Fonte ou recurso carregado de CDN (o app precisa abrir offline).
- Handler de swipe horizontal nas bordas da tela (ver §6).

## 3. Restrições

- Stack já decidida na spec §8.2: Vite + React + TypeScript, TanStack Router, Tailwind v4, primitivos Radix sem estilo (padrão shadcn), `vite-plugin-pwa`.
- pnpm workspace (`apps/*` já está previsto), Biome, Vitest, CI existente.
- Markdown sem HTML cru; KaTeX com `trust: false` (revisão de segurança do M0).
- Fontes (Source Serif 4 ou Literata para conteúdo, Inter para UI, mono para código) **empacotadas no app**, não vindas de CDN **[decisão desta sessão]**.
- Um usuário local (`LOCAL_USER_ID`), como no M1a.

## 4. Abordagens consideradas

| | Abordagem | Custo |
|---|---|---|
| **A** | **Casca primeiro (PWA + HTTPS no iPhone), depois telas: Baralhos → Editor → Revisão → Hoje/Fim → Ajustes (escolhida pelo José Pedro)** | Só se estuda de verdade nas últimas etapas, mas já se cadastra notas reais desde a 2ª |
| B | Fatias verticais, começando pela Revisão com dados de exemplo | Tokens e PWA decididos às pressas na 1ª fatia; o risco do iOS aparece tarde |

## 5. Telas (decididas na conversa, mockups em `.superpowers/brainstorm/`)

- **Hoje (opção B escolhida):** data, resumo ("23 para revisar · 8 novos · meta 40%"), um cartão por baralho com contagem de vencidos/novos e botão **Estudar**; "Estudar tudo" é link secundário. Barra inferior no celular: Hoje, Baralhos, Novo, Ajustes. No desktop a mesma navegação vira barra lateral ou superior (decisão do builder).
- **Revisão:** cabeçalho mínimo (✕/`Esc`, baralho, "7 / 23", barra fina de progresso); pergunta centralizada; "Mostrar resposta" na base; depois, quatro botões iguais em peso (Errei, Difícil, Bom, Fácil) com o próximo intervalo. Desktop: mesma tela, mais estreita; `Espaço` mostra, `1`–`4` dão a nota. Sem desfazer, sem swipe.
- **Editor:** tipo no topo (padrão **Básica**; também Ida-e-volta e Lacuna), baralho (padrão: o último usado), abas Escrever/Prévia no celular, escrita e prévia lado a lado no desktop; a prévia mostra os cartões que serão gerados e quantos; barra de formatação simples (negrito, itálico, código, fórmula, lacuna); tags; `Ctrl+Enter` salva. Edita também notas existentes.
- **Fim da sessão:** carimbo (slot `SessionCelebration`, A1 = hanko), resumo (baralho, cartões, minutos), "Meta do dia atingida" quando for o caso, próximo vencimento, "Voltar para Hoje". Aparece ao fim da fila de um baralho ou ao bater a meta; some sozinho; respeita `prefers-reduced-motion`.
- **Baralhos:** lista com nº de notas e vencidos, "+ Novo", "⋯" (renomear, apagar com confirmação e cascata, exportar CSV do baralho). Tocar abre as notas do baralho.
- **Ajustes (gerais):** meta do dia, novos por dia, retenção, fuso e virada do dia; importar CSV, exportar CSV, backup JSON; tema (Sistema, Claro, Escuro).

## 6. Casca, PWA e iPhone (primeiro passo da execução)

Resultado de pesquisa no ai-memory (home-lab, Perfin, Bereia); o builder deve ler as páginas citadas antes de executar.

**HTTPS.** Service worker e instalação exigem contexto seguro. Usar o procedimento `https-for-a-service` do `home-lab`, **opção A**: bloco `https://kioku.lab:<porta>` no Caddy com `tls internal`, atrás do container/servidor do app. A spec sugere a porta 31853; **conferir o `port-registry` no momento da execução** (o registro mostrava 31852 como próxima livre). Pontos que já custaram tempo:
- DNS: `*.lab` já resolve para o PC via AdGuard; o iPhone chega pelo Tailscale. Logo, **a primeira carga e a instalação exigem Tailscale ligado**; depois de instalado, o app abre offline.
- O iPhone precisa confiar na raiz do Caddy (a mesma do Perfin). Se já confia, nada a fazer; **comparar a impressão digital `08:01:9D:F8…`** com a do procedimento. Instalar o perfil não basta: ativar em Ajustes → Geral → Sobre → Ajustes de Confiança de Certificados.
- Regra de firewall do Windows, perfil Privado, para a porta.
- Recriar o Caddy **sempre pelo shell Debian**, nunca pelo Windows, senão ele gera outra raiz e quebra todos os aparelhos.
- Não enviar HSTS. Se o URL inicial mudar, o ícone da tela de início deve ser removido e adicionado de novo.
- Safari mostra "servidor não encontrado" quando o problema é o certificado: não confiar na mensagem; diagnóstico por captura está no procedimento.
- Em dev no PC, `localhost` já é contexto seguro; HTTPS interno só é necessário para o iPhone.

**Layout de PWA no iOS** (receita `pwa-pull-to-refresh-and-header` do Perfin, sem o pull-to-refresh):
- `viewport-fit=cover`; `apple-mobile-web-app-capable`; status bar **`black`, não `black-translucent`** (no iOS 26 o app desenha sob o relógio e sobra vão embaixo). Trocar o estilo exige remover e readicionar o ícone.
- Casca de altura fixa (`100dvh`, sem rolagem no documento) com **uma única região de rolagem** marcada `data-scroll-root`; `overscroll-behavior-y: contain`.
- Barra inferior com `padding-bottom: max(env(safe-area-inset-bottom), 12px)` (e laterais); folhas/modais com o mesmo.
- Dica de depuração do Perfin: uma sonda na tela com `innerHeight`, `visualViewport` e os insets resolve problemas de layout standalone em uma rodada.

**Gesto de voltar no Safari** (gotcha do Bereia): nenhum handler de swipe horizontal deve reagir a toques a menos de 30 px das bordas, e a navegação não deve fazer `pushState` no meio de um gesto. No M1b não há swipe; a regra vale para qualquer coisa adicionada depois.

**Armazenamento.** Chamar `navigator.storage.persist()` depois da instalação. O iOS pode apagar dados de sites que não estão na tela de início; o backup JSON é a rede de segurança (minha leitura; o builder confirma no iPhone real).

Para o primeiro marco ser objetivo: **a casca "Kioku" abre, instala e abre de novo em modo avião no iPhone, com claro/escuro funcionando**, antes de qualquer tela.

## 7. Ordem de entrega

1. Casca: `apps/web`, tokens Washi claro/escuro, fontes empacotadas, strings, roteamento, PWA, `storage.persist()`, HTTPS e teste no iPhone (§6).
2. Baralhos (lista, criar, renomear, apagar com cascata, notas do baralho).
3. Editor (Básica primeiro; Ida-e-volta e Lacuna; prévia com Markdown, KaTeX, código; editar nota).
4. Revisão (fila, 4 botões com intervalo, atalhos, `Esc`).
5. Hoje (opção B) + Fim da sessão (carimbo).
6. Ajustes (gerais) com importar/exportar CSV e backup JSON; tema.

Cada etapa termina com testes verdes no CI e, quando mexe no layout, uma conferência no iPhone.

## 8. Testes

- Componentes e fluxos com Vitest + Testing Library, usando `@kioku/data` sobre `fake-indexeddb` (nunca mocks do Dexie).
- Pelo menos um E2E (Playwright) do fluxo central: criar baralho → criar nota Básica → revisar → carimbo, incluindo recarregar a página sem rede (service worker).
- Acessibilidade: verificação automática de contraste e de foco nos dois temas; revisão de teclado na Revisão.

## 9. Decisões minhas (para você conferir)

1. Fontes empacotadas no app (offline).
2. Tema padrão "Sistema", com as opções Claro e Escuro em Ajustes.
3. O carimbo usa um kanji como arte provisória (済 nos mockups); trocável no slot `SessionCelebration`.
4. "Estudar tudo" fica como link secundário na Hoje.
5. Navegação no desktop (barra lateral ou superior) fica a cargo do builder, com os mesmos destinos do celular.
6. Pull-to-refresh fora do M1b.
7. Meu palpite sobre o iOS apagar dados fora da tela de início; o builder confirma antes de depender disso.

## 10. O que fica para quem for planejar

Estrutura de pastas de `apps/web`, biblioteca de Markdown e de realce de código (carregamento sob demanda), escolha entre Source Serif 4 e Literata, nomes de rotas, estratégia de cache do service worker (pré-cache da casca, atualização), estimativa de tempo em Hoje e Fim da sessão, e a divisão em tarefas dentro de cada etapa da §7.

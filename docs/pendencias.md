# Pendências do Kioku

Lista viva do que falta depois do M4d (criada em 2026-12-03). Marque `[x]` ao terminar cada item.
Ordem combinada: **1)** o que dá para fazer e verificar aqui → **2)** enviar para produção → **3)** você verifica em produção → **4)** por último, o tema Mochi.

## 1. Fazer e verificar aqui

### M3b · Push (seguimentos adiados)
- [x] Sair da conta cancela a assinatura push do aparelho (`dropPushSubscription` em `session.tsx`, antes do `signOut`; com timeout de 3 s).
- [x] Handler de `pushsubscriptionchange` no service worker (`renewSubscription`; sem a chave antiga, como no Safari, só volta ao reativar nos Ajustes).
- [x] Teste de 415 (corpo que não é JSON) nas rotas de push.

### M3a · Sequência (seguimentos da revisão final)
- [x] Letras repetidas na tira de dias da semana (agora "seg", "ter", "qua"…).
- [x] `t.streak.unit` / `t.streak.label` duplicados nas strings.
- [x] Teste de UI para `noticeFrozen(n > 1)`.
- [x] Erro de carga na sequência: Hoje abre sem chama/floco em vez de ficar em "Carregando…".

### M3c · Progresso (seguimentos)
- [ ] **Decisão sua:** dias perdidos e dias sem estudo aparecem iguais no heatmap (decisão original do M3c). Separar ou manter?
- [x] Rótulo do dia no heatmap: tocar numa célula mostra "data: estado" numa linha fixa (o `title` não aparece no toque). Leitor de tela segue com o resumo do `aria-label`.

### M4d · Polimento (menores adiados da revisão final)
- [x] Hangul decomposto (NFD) → normalizar para NFC ao medir o texto do cartão.
- [x] `ExpirationPlugin` na rota `CacheFirst` das fontes (`kioku-fonts`, `sw.ts`).
- [x] Guarda no gerador `scripts/gen-fonts-css.mjs`.
- [ ] Demais menores da revisão final do M4d (#6–#13): a spec só nomeia os três acima; os outros não estão escritos em lugar nenhum do repositório.

### §12.1 · M0 `@kioku/core` (baixa prioridade)
- [x] Cache dos formatadores `Intl`.
- [x] Cloze multilinha.
- [x] ~~Varredura mínima no cálculo da sequência~~ — não feito de propósito: as proteções acumulam desde o primeiro dia, então o cálculo precisa de todo o histórico; custo O(dias de uso), irrelevante em escala pessoal.
- [x] `onlyBuiltDependencies`: verificado, não é inerte no pnpm 10 (permite o script do `esbuild`); mantido.
- [x] Migrar `recommended` do Biome para `preset` (aviso no CI).

### M1b · Desempenho
- [x] Bundle principal: Editor, Revisão, Busca e Ajustes viraram `lazy` (principal 1.112 → 692 kB; Markdown/KaTeX num pedaço de 392 kB; pré-cache segue ~4,6 MiB e o e2e offline passa). O aviso do Vite de 500 kB continua.

## 2. Enviar para produção
- [x] Tudo acima verde: testes de core, data, api e web (incluindo o e2e do Playwright, que recarrega offline) e `tsc`. Não conferi o visual no navegador (o login local exige o banco); o heatmap tocável e os rótulos "seg/ter/qua" ficam para o seu olho em produção.
- [x] Push em `main` e deploy da Vercel em `READY` (ver commit abaixo).

## 3. Verificação em produção (você)
- [ ] **M3b:** variáveis VAPID e `CRON_SECRET` na Vercel; Schedule de 15 min aparecendo; lembrete chegando no iPhone.
- [ ] **M3b (novo):** sair da conta e conferir que o aparelho não recebe mais o lembrete do usuário anterior.
- [ ] **M4d no iPhone:** Dynamic Type, fontes sem rede, rolagem horizontal em Ajustes.
- [ ] **M1b no iPhone:** instalar o PWA, modo avião, claro/escuro, safe areas, `navigator.storage.persisted()`.
- [ ] **M4c:** primeira execução real do otimizador FSRS (precisa de ≥ 1.000 revisões e ≥ 500 novas desde a última aplicação).
- [ ] **Login:** conta Google sem convite mostra "cadastro só por convite" (já em produção desde 2026-12-03).
- [ ] **Progresso:** tocar numa célula do heatmap mostra a data e o estado; os rótulos da tira de dias no fim da sessão cabem no iPhone.
- [ ] **Fontes:** o app abre e as fontes carregam normalmente depois do `ExpirationPlugin`, e Editor/Revisão/Busca/Ajustes abrem sem demora (agora carregam em pedaços).
- [ ] **Decisão:** testar `apple-mobile-web-app-status-bar-style` = `black-translucent` e decidir se adota (hoje `black`).

## 4. Por último: tema Mochi
- [ ] Tema B2 · Mochi com mascote (hoje pós-MVP na spec). Começa só depois dos itens 1–3.

## Opcional / pós-MVP (sem data)
- M4e: bottom sheets arrastáveis, voltar por gesto de borda, título grande que encolhe, conteúdo rolando por baixo da barra.
- Imagens nos cartões (v1.1), convites por qualquer usuário, tempo real, swipe no mobile, i18n.
- Técnicas de retenção complementares ao FSRS-6: acompanhar o roteiro em [docs/retencao.md](retencao.md).

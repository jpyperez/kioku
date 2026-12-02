# M3b · Lembrete diário por Web Push — Design

## Intenção
O usuário escolhe um horário nos Ajustes e, se naquele dia a meta ainda não foi cumprida, recebe um push no celular. Serve para lembrar de estudar sem abrir o app. Spec §5.4 e §10.

## Objetivos
- Ativar/desativar o lembrete e escolher o horário (`reminderAt`, já existente em `Settings` e sincronizado).
- Registrar a assinatura push de cada aparelho (um por aparelho, spec §8.4).
- Um agendador envia o push só a quem tem lembrete configurado, chegou o horário e **não** há `DayMark` do dia.
- Remover assinaturas expiradas (404/410).

## Não-objetivos
Calendário/heatmap, conquistas, tela de meta nos Ajustes (outros pedaços do M3). Cancelar um push já a caminho quando a meta é cumprida (spec aceita falso positivo offline).

## Anti-objetivos
Lembrete em dia com meta cumprida; lembrete duplicado no mesmo dia; vazar chaves VAPID; quebrar o fluxo OAuth/SW atual.

## Restrições verificadas (docs da Vercel, 2026-12-02)
- Hobby: Cron Jobs antigos só 1×/dia (±59 min) e falham o deploy se forem mais frequentes. **Schedules** (beta) rodam a cada 15 min no mínimo, janela de 15 min. Cota: 5.000 execuções/mês por conta; 15 min = ~2.900/mês.
- Atraso de até 15 min é aceito pelo usuário.
- No iOS, push exige o PWA instalado.

## Abordagens consideradas
1. **Schedule estático a cada 15 min → endpoint que varre (escolhida).** Sem estado por usuário; fusos de :30/:45 resolvidos pela janela.
2. Schedule dinâmico por usuário + consumidor de fila: mais peças e reconciliação, sem ganho aqui.
3. Cron diário antigo: horário impreciso em até 1 h; descartado.

## Desenho
**Servidor (`apps/api`)**
- Tabela `push_subscriptions` (`id`, `userId`, `endpoint` único, `p256dh`, `auth`, `createdAt`, `lastSentStudyDay`) + migração Drizzle. **Não** entra no sync de logs; rotas próprias autenticadas: `POST /api/push/subscribe` (upsert por endpoint) e `DELETE /api/push/subscribe`.
- `GET /api/push/vapid-key` (pública) ou chave pública embutida no build do web.
- Endpoint do agendador `POST|GET /api/push/run` (método a confirmar na doc de Schedules): protegido por segredo/cabeçalho da Vercel; sem sessão. Lógica pura e testável: dado `now` e a janela `(now−15min, now]`, para cada usuário com `reminderAt` e assinaturas, converte para o horário local (fuso do usuário), vê se `reminderAt` caiu na janela, calcula o `studyDay` (reutilizar a função do core que respeita `dayRolloverHour`), pula se existe `DayMark` desse dia ou se `lastSentStudyDay` já é o dia (idempotência contra retry/janelas sobrepostas), envia com a biblioteca `web-push` e apaga assinaturas 404/410.
- Variáveis novas: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, segredo do agendador; adicionadas em `env.ts`, `.env.example` e README.
- `vercel.json`: bloco `schedules` (`*/15 * * * *`, `path` do endpoint).

**Web (`apps/web`)**
- Service worker passa de `generateSW` para `injectManifest` (precache mantido, `navigateFallback` e denylist `/api/` preservados) com handlers `push` (mostra notificação em pt-BR) e `notificationclick` (abre/foca o app em Hoje).
- Seção "Lembrete" nos Ajustes: interruptor + seletor de horário. Ao ligar: pede permissão de notificação (só por gesto do usuário), assina via `pushManager.subscribe` com a chave VAPID pública e envia à API; ao desligar: `reminderAt = null` e cancela a assinatura. Estados: sem suporte, iOS fora do PWA instalado (instrução para instalar), permissão negada.
- Texto do push curto e neutro (ex.: "Hora de estudar — sua meta de hoje ainda está aberta.").

## Verificação antes de construir (risco)
Deploy mínimo para confirmar: (a) `schedules` funciona com o layout de `services` do `vercel.json`; (b) como a Vercel autentica a chamada. Deploy/push só com autorização do usuário. Se (a) falhar, voltar ao usuário com alternativa.

## Testes
Unitário da seleção (janela, fuso, :30/:45, rollover, `DayMark` presente, idempotência, 404/410) com envio injetado; rotas de assinatura com o harness existente; teste do componente da seção; E2E manual no iPhone instalado.

## Deixado ao construtor
Nomes de arquivos/rotas, formato exato do segredo do agendador, texto final da notificação, biblioteca de registro do SW (`workbox-window` já presente).

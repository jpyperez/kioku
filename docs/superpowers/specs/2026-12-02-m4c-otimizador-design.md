# M4c · Otimizador FSRS automático — design

Data: 2026-12-02. Decisões do usuário no chat: roda no servidor; sem botão e sem nenhuma interface ("o usuário não percebe nada, só as melhorias"); ficar um tempo sem os melhores pesos é aceitável; as datas já agendadas dos cartões não mudam.

## Intenção
Os intervalos ficarem mais precisos com o tempo, sem o usuário fazer nada nem ver nada.

## Objetivos
- Um cron semanal otimiza os 21 pesos FSRS-6 de cada usuário a partir do `ReviewLog` guardado no Neon.
- Aplica só se o erro de previsão melhorar em validação temporal.
- Os pesos novos chegam aos aparelhos pelo sync existente; cada aparelho refaz a memória dos cartões com eles, mantendo as datas de vencimento.

## Fora do escopo / anti-objetivos
Botão, tela, aviso ou texto em Ajustes. Otimização no navegador. Parâmetros por baralho. Reagendar cartões. Atualizar o `ts-fsrs` para a v6 (FSRS-7): o app continua em `ts-fsrs ~5.4.2` e o otimizador é sempre chamado com `modelVersion: 'FSRS-6'`.

## Approaches
1. **Servidor, cron semanal, `@open-spaced-repetition/binding` (escolhida):** os logs já estão no Neon, não pesa no iPhone nem no cache do PWA, e a internet é necessária só para o sync que já existe.
2. Navegador (`fsrs-browser` / binding WASI): descartada. Exige COOP/COEP, ocupa a CPU do iPhone e soma ~1,6 MB ao cache.
3. Python no servidor: descartada, segundo runtime só para isto.

## Regras
- **Elegibilidade:** ≥ 1.000 revisões do usuário e ≥ 500 revisões desde a última execução aplicada.
- **Entrada:** por cartão, a sequência ordenada por `reviewedAt` (deduplicada por `id`) de `(rating, deltaT)`; `deltaT` em dias de estudo inteiros (diferença entre `studyDay`s), primeira revisão com 0; um item por prefixo de histórico a partir da 2ª revisão.
- **Aplicação:** executa `computeParameters`; calcula o erro com os pesos atuais (ou os padrão do FSRS-6 se `fsrsParams` é null) e com os novos, no mesmo conjunto de validação temporal; aplica só se o erro novo for menor e os 21 valores forem finitos (função `validateFsrs6Params` no `core`).
- **Registro:** tabela `fsrs_runs(id, user_id, ran_at, review_count, loss_before, loss_after, applied, params_before, params_after)`; os pesos anteriores ficam ali para reversão manual no banco.
- **Escrita:** ao aplicar, o servidor grava `settings.fsrs_params`, avança `updatedAt` e `seq` (o mesmo caminho do sync) para os aparelhos puxarem.
- **Aparelho:** ao receber um `fsrsParams` diferente do local, roda `refitCardMemory(ctx)`: reproduz os logs de cada cartão com o novo agendador, atualiza `memory` mas preserva `due` (e `isNew`/`active`).
- **Cron:** `vercel.json` ganha um agendamento semanal para `GET /api/fsrs/run`, protegido pelo mesmo segredo do `/api/push/run`.

## Risco que decide o plano
O binding exige Node ≥ 24 e carrega um `.node` nativo; a API hoje é empacotada para Node 22 em `apps/api/scripts/build.mjs`. A primeira tarefa é provar numa preview da Vercel que o binding carrega e otimiza dentro da função. Se não rodar, o plano para e volta ao usuário.

## Aceito (limite conhecido)
Se o usuário editar uma configuração num aparelho antes de ele receber os pesos novos, o LWW por registro pode sobrescrevê-los; a próxima execução semanal recoloca.

## Fica para quem constrói
Nome exato das rotas e do segredo (seguir `routes/push.ts`), migração Drizzle, batelada por usuário dentro do limite de duração da função, e a regra para `deltaT = 0` de revisões no mesmo dia.

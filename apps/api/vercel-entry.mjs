// Entrada da função do serviço `api` na Vercel (ver vercel.json, `services.api`).
// O código real é src/server.ts, empacotado num só ESM (dist/server.mjs) pelo `buildCommand`
// do serviço antes de a Vercel montar esta função. Ver README, "Deploy".
export { default } from './dist/server.mjs'

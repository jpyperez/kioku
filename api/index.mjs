// Função da Vercel (runtime Node) que atende todo /api/* (ver vercel.json).
// O código real é apps/api/src/server.ts, empacotado num só arquivo ESM pelo script
// `vercel-build` da raiz antes de a Vercel montar esta função. Ver README, "Deploy".
export { default } from '../apps/api/dist/server.mjs'

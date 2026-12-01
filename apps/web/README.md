# @kioku/web

PWA do Kioku (Vite + React + TanStack Router + Tailwind v4) sobre `@kioku/data`. Funciona offline
depois da primeira carga.

## Rodar

```powershell
pnpm install
pnpm --filter @kioku/web dev        # http://localhost:5173 (localhost já é contexto seguro)
pnpm --filter @kioku/web test       # Vitest + Testing Library + fake-indexeddb
pnpm --filter @kioku/web build      # gera dist/ com sw.js e manifest.webmanifest
pnpm --filter @kioku/web preview    # serve o build
```

Ícones: `node apps/web/scripts/make-icons.mjs` (記 em vermelho-tinta sobre creme) regenera
`public/icons/*`.

## Service worker

`registerType: 'autoUpdate'`: app de um usuário só, sem diálogo de "nova versão"; o novo service
worker assume na próxima abertura. Sirva `sw.js` e `index.html` com `Cache-Control: no-cache`.

## Instalar no iPhone

Service worker e instalação exigem HTTPS. O desenho prevê `https://kioku.lab:<porta>` no Caddy do
`home-lab` (opção A de `procedures/https-for-a-service`, `tls internal`), com o Tailscale ligado na
primeira carga:

1. Servir `apps/web/dist` (fallback de SPA para `index.html`; `Cache-Control: no-cache` em `sw.js` e
   `index.html`; sem HSTS).
2. No iPhone, abrir a URL no Safari; a raiz do Caddy precisa estar confiável
   (Ajustes → Geral → Sobre → Ajustes de Confiança de Certificados).
3. Compartilhar → Adicionar à Tela de Início; abrir pelo ícone.
4. Conferir: casca em claro e escuro; sem vão sob a barra inferior nem conteúdo sob o relógio;
   modo avião e abrir de novo.

Se o Safari disser "servidor não encontrado", suspeite do certificado antes do DNS. Se o URL mudar,
remova o ícone e adicione de novo. O iOS pode apagar dados de sites fora da tela de início: use o
backup JSON em Ajustes como rede de segurança.

> A configuração do Caddy e do firewall vive no repositório `home-lab` e é feita à mão (ver a
> Task 4 do plano `docs/superpowers/plans/2026-12-01-m1b-interface.md`).

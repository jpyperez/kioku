# @kioku/web

PWA do Kioku (Vite + React). Veja a seção "Como servir e instalar" abaixo depois da Task 4.

## Atualização do service worker

`registerType: 'autoUpdate'`: é um app de um usuário só, então não há diálogo "nova versão". O novo
service worker assume na próxima abertura. `sw.js` e `index.html` devem ser servidos com
`Cache-Control: no-cache`.

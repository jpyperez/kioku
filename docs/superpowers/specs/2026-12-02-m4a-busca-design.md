# M4a · Busca — design curto

Data: 2026-12-02. Aprovado pelo usuário no chat ("Pode ir").

## Intenção
Achar uma nota (para corrigir ou apagar) quando a coleção crescer. Não faz parte do fluxo de estudo, cujo objetivo continua sendo abrir, estudar e fechar.

## Escopo do M4
Ordem combinada: **M4a Busca → M4b retenção + carga prevista (mini-bloco, sem tela nova) → M4c otimizador FSRS → M4d polimento A1/Sumi.** Estatísticas grandes foram cortadas: o usuário só quer retenção e carga prevista, em uma linha cada.

## Objetivos
- Tela `/busca` com campo de texto: procura em frente, verso e etiquetas, sem distinguir maiúsculas nem acentos ("acao" acha "ação").
- Filtros em chips: baralho, etiqueta, estado.
- Resultado: trecho da nota, baralho, etiquetas; tocar abre `/nota/$noteId`.
- Offline, ao vivo (mesmo mecanismo `observe` do app).

## Fora do escopo
Busca no texto renderizado (LaTeX/código), operadores avançados, busca no servidor, índice dedicado.

## Approaches
1. **Filtro em memória sobre o Dexie (escolhida):** a coleção é pessoal e pequena; simples, offline, sem migração.
2. Índice invertido no Dexie: mais rápido, mas exige migração de esquema e manutenção do índice. Descartada por excesso para o tamanho de dados.
3. Busca no servidor: quebra o offline-first. Descartada.

## Decisões minhas (marcadas como calls)
- Entrada pela lupa no topo de Baralhos; a barra inferior segue com 4 abas.
- "Estado" vale para a **nota**, não para o cartão. Estados: novo, aprendendo, em revisão, vencido hoje. A nota entra em "vencido" se qualquer cartão dela estiver vencido, e aparece uma vez só na lista.
- Normalização de acentos com `normalize('NFD')` no `core` (função pura, testada com TDD).

## Fica para quem constrói
Debounce do campo, limite/paginação da lista, texto vazio e strings em português centralizadas em `strings`.

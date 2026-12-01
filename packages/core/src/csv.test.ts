import { expect, test } from 'vitest'
import { findDuplicates, normalizeFront, notesToCsv, parseCsv } from './csv'

test('formato da spec com ;', () => {
  const r = parseCsv(
    'frente;verso;tipo;baralho;etiquetas\nQual organela produz ATP?;Mitocôndria;basico;Biologia;celula energia\nA {{c1::mitocôndria}};;lacuna;Biologia;celula\n犬;cachorro;ida_e_volta;Japonês N4;\n',
  )
  expect(r.errors).toEqual([])
  expect(r.rows[0]).toEqual({
    line: 2,
    front: 'Qual organela produz ATP?',
    back: 'Mitocôndria',
    type: 'basico',
    deck: 'Biologia',
    tags: ['celula', 'energia'],
  })
  expect(r.rows[2]).toMatchObject({ type: 'ida_e_volta', deck: 'Japonês N4', tags: [] })
})

test('Excel BR: BOM, CRLF e campo multilinha entre aspas', () => {
  const r = parseCsv('\uFEFFfrente;verso\r\n"linha 1\r\nlinha 2";"a;b"\r\n')
  expect(r.errors).toEqual([])
  expect(r.rows[0]).toMatchObject({
    line: 2,
    front: 'linha 1\r\nlinha 2',
    back: 'a;b',
    type: 'basico',
    deck: null,
  })
})

test('vírgula e TAB também funcionam', () => {
  expect(parseCsv('frente,verso\na,b').rows[0]?.back).toBe('b')
  expect(parseCsv('frente\tverso\na\tb').rows[0]?.back).toBe('b')
})

test('só frente é obrigatória e cabeçalho é case-insensitive', () => {
  expect(parseCsv('Frente\nsó a frente').rows[0]).toMatchObject({ front: 'só a frente', back: '' })
})

test('erros por linha não bloqueiam as outras', () => {
  const r = parseCsv('frente;tipo\n;basico\nx;outro\nsem cloze;lacuna\nok;basico')
  expect(r.errors).toEqual([
    { line: 2, message: 'Frente vazia' },
    { line: 3, message: 'Tipo desconhecido: "outro"' },
    { line: 4, message: 'Lacuna sem {{c1::...}}' },
  ])
  expect(r.rows.map((x) => x.front)).toEqual(['ok'])
})

test('cabeçalho sem frente', () => {
  expect(parseCsv('pergunta;resposta\na;b')).toEqual({
    rows: [],
    errors: [{ line: 1, message: 'Cabeçalho sem a coluna "frente"' }],
  })
})

test('duplicados no arquivo e contra existentes', () => {
  const { rows } = parseCsv('frente;baralho\nATP;Bio\n atp ;Bio\nATP;Química\nNovo;')
  expect(findDuplicates(rows, [{ deck: 'Geral', front: 'novo' }], 'Geral')).toEqual([
    { line: 3, kind: 'in-file' },
    { line: 5, kind: 'existing' },
  ])
})

test('export → import preserva o conteúdo', () => {
  const items = [
    { front: 'a;b "c"\nd', back: 'x', type: 'basico' as const, deck: 'D', tags: ['t1', 't2'] },
  ]
  const back = parseCsv(notesToCsv(items)).rows[0]
  // quebras internas do campo são preservadas como estão; só o fim de registro é CRLF
  expect(back).toMatchObject({
    front: 'a;b "c"\nd',
    back: 'x',
    type: 'basico',
    deck: 'D',
    tags: ['t1', 't2'],
  })
})

// --- testes extras: números de linha com linhas em branco, CRLF e multilinha ---

test('linhas em branco entre registros não desalinham o número da linha (LF)', () => {
  const r = parseCsv('frente;tipo\na;basico\n\n   \nb;outro\nc;basico')
  expect(r.errors).toEqual([{ line: 5, message: 'Tipo desconhecido: "outro"' }])
  expect(r.rows.map((x) => [x.line, x.front])).toEqual([
    [2, 'a'],
    [6, 'c'],
  ])
})

test('CRLF com linha em branco e campo multilinha: linhas corretas', () => {
  const r = parseCsv('frente;tipo\r\n"m1\r\nm2\r\nm3";basico\r\n\r\nb;outro\r\nc;basico\r\n')
  expect(r.errors).toEqual([{ line: 6, message: 'Tipo desconhecido: "outro"' }])
  expect(r.rows.map((x) => [x.line, x.front])).toEqual([
    [2, 'm1\r\nm2\r\nm3'],
    [7, 'c'],
  ])
})

test('notesToCsv: cabeçalho, ; e CRLF com aspas quando necessário', () => {
  expect(
    notesToCsv([{ front: 'a', back: 'b"c', type: 'lacuna', deck: 'D;E', tags: ['x', 'y'] }]),
  ).toBe('frente;verso;tipo;baralho;etiquetas\r\na;"b""c";lacuna;"D;E";x y\r\n')
})

test('normalizeFront', () => {
  expect(normalizeFront('  ÁTP ')).toBe('átp')
})

// --- robustez: delimitador pelo cabeçalho, erros do Papa em português, tipo normalizado ---

test('aspas não fechadas num arquivo com ;: erro na linha certa e registro descartado', () => {
  const r = parseCsv('frente;verso\na;b\n"c;d\ne;f')
  expect(r.errors).toEqual([{ line: 3, message: 'Aspas não fechadas' }])
  expect(r.rows.map((x) => [x.line, x.front, x.back])).toEqual([[2, 'a', 'b']])
})

test('aspas mal formadas viram mensagem em português', () => {
  const r = parseCsv('frente;verso\nok;1\n"a"b;c')
  expect(r.errors).toEqual([{ line: 3, message: 'Aspas mal formadas' }])
  expect(r.rows.map((x) => x.front)).toEqual(['ok'])
})

test('cabeçalho de uma coluna: | nos dados não vira delimitador', () => {
  const r = parseCsv('frente\na|b\nc|d')
  expect(r.errors).toEqual([])
  expect(r.rows.map((x) => x.front)).toEqual(['a|b', 'c|d'])
})

test('tipo é normalizado (maiúsculas e espaços)', () => {
  const r = parseCsv('frente;tipo\nx; Basico \ny;IDA_E_VOLTA')
  expect(r.errors).toEqual([])
  expect(r.rows.map((x) => x.type)).toEqual(['basico', 'ida_e_volta'])
})

test('cabeçalho com aspas quebradas não promove a linha seguinte a cabeçalho', () => {
  expect(parseCsv('"frente;verso\na;b')).toEqual({
    rows: [],
    errors: [{ line: 1, message: 'Aspas não fechadas' }],
  })
})

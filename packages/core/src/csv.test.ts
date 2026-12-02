import { describe, expect, it, test } from 'vitest'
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

test('sem cabeçalho: 1ª coluna é a frente e a 2ª o verso, linhas contadas desde 1', () => {
  const r = parseCsv('uma,um\nduas,dois,sobra\n')
  expect(r.errors).toEqual([])
  expect(r.columns).toEqual(['verso'])
  expect(r.rows.map((x) => [x.line, x.front, x.back, x.type, x.deck])).toEqual([
    [1, 'uma', 'um', 'basico', null],
    [2, 'duas', 'dois', 'basico', null],
  ])
})

test('sem cabeçalho e só uma coluna: verso vazio', () => {
  const r = parseCsv('so frente\n')
  expect(r.rows.map((x) => [x.front, x.back])).toEqual([['so frente', '']])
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
    columns: [],
  })
})

describe('etiquetas e proteção contra CSV injection', () => {
  const item = (front: string, tags: string[] = []) => ({
    front,
    back: 'v',
    type: 'basico' as const,
    deck: 'D',
    tags,
  })

  it('parseCsv: espaço separa etiquetas e normaliza', () => {
    expect(parseCsv('frente;etiquetas\nx;a  b').rows[0]?.tags).toEqual(['a', 'b'])
  })

  it('parseCsv remove um apóstrofo inicial só antes de gatilho', () => {
    expect(parseCsv("frente\n'-3").rows[0]?.front).toBe('-3')
    expect(parseCsv("frente\n'abc").rows[0]?.front).toBe("'abc")
    expect(parseCsv("frente\n''=1+1").rows[0]?.front).toBe("'=1+1")
  })

  it('notesToCsv prefixa apóstrofo em células perigosas', () => {
    const csv = notesToCsv(
      ['=1+1', '-5 graus', '@x', '+1', '\tx', "'=1+1", 'Olá', "'abc"].map((f) => item(f)),
    )
    const lines = csv.split('\r\n')
    expect(lines[1]).toMatch(/^'=1\+1;/)
    expect(lines[2]).toMatch(/^'-5 graus;/)
    expect(lines[3]).toMatch(/^'@x;/)
    expect(lines[4]).toMatch(/^'\+1;/)
    expect(lines[5]).toMatch(/^'\tx;/)
    expect(lines[6]).toMatch(/^''=1\+1;/)
    expect(lines[7]).toMatch(/^Olá;/)
    expect(lines[8]).toMatch(/^'abc;/)
  })

  it('notesToCsv escreve etiquetas sem alteração', () => {
    expect(notesToCsv([item('a', ['a-b'])])).toContain(';a-b\r\n')
  })

  it('round-trip preserva as frentes', () => {
    const fronts = ['=1+1', "'=1+1", '-5 graus', 'normal', "'abc"]
    const out = parseCsv(notesToCsv(fronts.map((f) => item(f)))).rows.map((r) => r.front)
    expect(out).toEqual(fronts)
  })
})

describe('escape simétrico de fórmulas', () => {
  const mk = (over: Partial<{ front: string; back: string; deck: string; tags: string[] }>) => ({
    front: 'f',
    back: 'v',
    type: 'basico' as const,
    deck: 'D',
    tags: [] as string[],
    ...over,
  })

  it('round-trip de frentes com vários apóstrofos', () => {
    const fronts = ["''=1", "'''=1", "''-3", "'=1", '=1']
    const out = parseCsv(notesToCsv(fronts.map((front) => mk({ front })))).rows.map((r) => r.front)
    expect(out).toEqual(fronts)
  })

  it('round-trip de verso, baralho e primeira etiqueta', () => {
    const items = [
      mk({ back: "''=2", deck: "''-D", tags: ['-x', 'y'] }),
      mk({ front: 'g', back: '=2', deck: '@D', tags: ['=t'] }),
    ]
    const rows = parseCsv(notesToCsv(items)).rows
    expect(rows.map((r) => [r.back, r.deck, r.tags])).toEqual(
      items.map((i) => [i.back, i.deck, i.tags]),
    )
  })
})

test('columns informa quais colunas opcionais existem no cabeçalho', () => {
  expect(parseCsv('frente;verso\na;b').columns).toEqual(['verso'])
  expect(parseCsv('Frente;ETIQUETAS;Tipo;baralho;verso\na;x;basico;d;b').columns.sort()).toEqual([
    'baralho',
    'etiquetas',
    'tipo',
    'verso',
  ])
  expect(parseCsv('frente\na').columns).toEqual([])
  // sem "frente" na 1ª linha não há cabeçalho: vale frente,verso
  expect(parseCsv('verso\na').columns).toEqual(['verso'])
})

describe('limites do servidor', () => {
  it('linha com frente, verso, baralho ou etiquetas acima do limite vira erro e não é importada', () => {
    const big = 'x'.repeat(100_001)
    const manyTags = Array.from({ length: 51 }, (_, i) => `t${i}`).join(' ')
    const r = parseCsv(
      [
        'frente;verso;baralho;etiquetas',
        `${big};v;;`,
        `f2;${big};;`,
        `f3;v;${'d'.repeat(501)};`,
        `f4;v;;${manyTags}`,
        `f5;v;;${'t'.repeat(201)}`,
        'ok;v;;a b',
      ].join('\n'),
    )
    expect(r.rows.map((x) => x.front)).toEqual(['ok'])
    expect(r.errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 6])
    for (const e of r.errors) expect(e.message).not.toBe('')
  })

  it('texto com NUL ou surrogate solto vira erro', () => {
    const r = parseCsv(`frente;verso\na\u0000b;v\nok;\uD800\nbom;v`)
    expect(r.rows.map((x) => x.front)).toEqual(['bom'])
    expect(r.errors.map((e) => e.line)).toEqual([2, 3])
  })
})

// A diretoria das igrejas (rodada 40, aprovada em 08/12/2026; issues #125 e #126). Rodar: npm test
//   1. Completar a diretoria: o cargo que faltou entra na MESMA ata, com a conferência própria (a secretaria confere
//      pela ata que já está lá); pela ficha da igreja, entra já conferido. Nada se apaga: o recusado fica, com o motivo.
//   2. A eleição parcial: uma ata nova só com os cargos eleitos, que recompõe a ata principal. Quem sai deixa o cargo na
//      véspera da posse do novo; a validade da diretoria continua a da principal (não estende) e, se o eleito termina
//      antes, ela passa a valer só até esse dia (o menor mandato, pergunta 2). Na parcial do presidente da igreja, o
//      acesso passa para o eleito ao conferir (pergunta 3).
//   3. O limite do mandato pelo estatuto de cada igreja (pergunta 1): um campo opcional que só a secretaria e a
//      presidência preenchem; ele avisa nas telas e não barra.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo, hojeEmBelem } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'

/** A data de N dias a partir de uma data aaaa-mm-dd. */
function somar(data: string, dias: number): string {
  return new Date(Date.parse(`${data}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)
}
/** A posse mais N anos, menos um dia (a conta das telas). */
function anos(posse: string, n: number): string {
  const [a, m, d] = posse.split('-').map(Number)
  return somar(new Date(Date.UTC(a + n, m - 1, d, 12)).toISOString().slice(0, 10), -1)
}

type Linha = {
  id: string
  cargo: string
  nome: string
  pessoa_id: string | null
  inicio: string
  fim: string
  documento_id: string
  conferencia: string | null
  encerrado_em: string | null
  substitui_id: string | null
  motivo_recusa: string | null
  acrescentado_por: string | null
}
type Membro = { cargo: string; pessoa_id?: string | null; nome?: string; inicio: string; fim: string; substitui_id?: string }

describe('A diretoria das igrejas: completar a ata, a eleição parcial e o limite do estatuto (rodada 40)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let pastorA: string
  let pastorB: string
  let ministroA: string
  let igrejaA: string
  let igrejaB: string
  let ataA: string
  let ataB: string
  const pessoa: Record<string, string> = {}
  const hoje = hojeEmBelem()
  const posseA = somar(hoje, -100)
  const fimA = anos(posseA, 4)
  let arquivos = 0

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const linhas = async <T>(quem: string | null, sql: string, params: unknown[] = []) => (await chamar(quem, sql, params)).rows as T[]
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const pessoaDe = async (usuario: string) => (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
  const arquivo = async (quem: string, igreja: string) => {
    const caminho = `${igreja}/diretoria-${++arquivos}.pdf`
    await chamar(quem, "insert into storage.objects (bucket_id, name) values ('igrejas', $1)", [caminho])
    return { caminho, nome: `ata-${arquivos}.pdf`, tamanho: 1000 }
  }
  const enviar = async (quem: string, igreja: string, dados: Record<string, unknown>) =>
    (await linhas<{ id: string }>(quem, 'select public.enviar_documento_igreja($1, $2::jsonb) as id', [igreja, JSON.stringify(dados)]))[0].id
  const mandarAta = async (quem: string, igreja: string, diretoria: Membro[], pelaSecretaria: boolean, extra: Record<string, unknown> = {}) =>
    enviar(quem, igreja, { tipo: 'ata_diretoria', diretoria, partes: [await arquivo(quem, igreja)], pela_secretaria: pelaSecretaria, ...extra })
  const acrescentar = async (quem: string, ata: string, diretoria: Membro[], pelaSecretaria = false, partes: unknown[] = []) =>
    (
      await linhas<{ n: number }>(quem, 'select public.acrescentar_cargos($1, $2::jsonb) as n', [
        ata,
        JSON.stringify({ diretoria, partes, pela_secretaria: pelaSecretaria }),
      ])
    )[0].n
  /** Os cargos acrescentados que esperam na ata: o que a página de conferir mostra à secretaria quando abre. */
  const pendentesDaAta = async (ata: string) =>
    (
      await db.query<{ id: string }>("select id from public.igreja_diretoria where documento_id = $1 and conferencia = 'pendente' and arquivado_em is null order by ordem", [
        ata,
      ])
    ).rows.map((r) => r.id)
  /** A secretaria confere os cargos que viu (sem `vistos`: os que esperam agora, como a página que acabou de abrir). */
  const conferirAcrescentados = async (quem: string, ata: string, aceito: boolean, motivo: string | null = null, vistos?: string[]) =>
    chamar(quem, 'select public.conferir_cargos_acrescentados($1, $2::uuid[], $3, $4)', [ata, vistos ?? (await pendentesDaAta(ata)), aceito, motivo])
  const conferir = (quem: string, doc: string, aceito = true, motivo: string | null = null) =>
    chamar(quem, 'select public.conferir_documento_igreja($1, $2, $3)', [doc, aceito, motivo])
  const linhasDaAta = (ata: string) =>
    db
      .query<Linha>(
        `select id, cargo, nome, pessoa_id, inicio::text, fim::text, documento_id, conferencia, encerrado_em::text, substitui_id,
                motivo_recusa, acrescentado_por
         from public.igreja_diretoria where documento_id = $1 and arquivado_em is null order by ordem`,
        [ata],
      )
      .then((r) => r.rows)
  const queVale = (igreja: string) =>
    db.query<{ cargo: string; nome: string }>('select cargo, nome from interno.diretoria_que_vale($1) order by ordem', [igreja]).then((r) => r.rows)
  const validade = (doc: string) => um<{ valido_de: string; valido_ate: string | null }>('select valido_de::text, valido_ate::text from public.igreja_documentos where id = $1', [doc])
  const mandatoAte = async (igreja: string) => (await um<{ s: { mandato_ate: string | null } }>('select interno.situacao_igreja($1) as s', [igreja])).s.mandato_ate
  const linhaDoCargo = async (ata: string, cargo: string) => (await linhasDaAta(ata)).find((l) => l.cargo === cargo)!
  const preside = async (usuario: string, igreja: string) =>
    (
      await um<{ sim: boolean }>(
        `select exists (select 1 from public.vinculos_igreja v where v.pessoa_id = $1 and v.igreja_id = $2 and v.pastor_presidente
                        and v.fim is null and v.arquivado_em is null) as sim`,
        [pessoa[usuario], igreja],
      )
    ).sim
  const presideA = (usuario: string) => preside(usuario, igrejaA)
  const temPerfil = async (usuario: string, perfil: string) =>
    (await um<{ sim: boolean }>('select exists (select 1 from public.perfis_acesso where pessoa_id = $1 and perfil = $2 and arquivado_em is null) as sim', [pessoa[usuario], perfil])).sim
  const avisos = (usuario: string) =>
    db.query<{ titulo: string; texto: string; link: string }>('select titulo, texto, link from public.notificacoes where pessoa_id = $1 order by quando', [pessoa[usuario]]).then((r) => r.rows)

  async function ministro(email: string, nome: string, igreja: string, presidente = false) {
    const usuario = await criarUsuario(db, email, nome)
    pessoa[usuario] = await pessoaDe(usuario)
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[usuario]])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, $3)', [pessoa[usuario], igreja, presidente])
    return usuario
  }
  async function igreja(nome: string) {
    return (await um<{ id: string }>("insert into public.igrejas (nome, natureza_juridica) values ($1, 'organizacao_religiosa') returning id", [nome])).id
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@diretoria.local', 'Secretaria Fictícia da Diretoria')
    await darPerfil(db, secretaria, 'secretaria')
    pessoa[secretaria] = await pessoaDe(secretaria)
    presidencia = await criarUsuario(db, 'presidencia@diretoria.local', 'Presidência Fictícia da Diretoria')
    await darPerfil(db, presidencia, 'presidencia')
    igrejaA = await igreja('Igreja Missão Fictícia A')
    igrejaB = await igreja('Igreja Missão Fictícia B')
    pastorA = await ministro('pastor.a@diretoria.local', 'Presidente Fictício da Igreja A', igrejaA, true)
    pastorB = await ministro('pastor.b@diretoria.local', 'Presidente Fictício da Igreja B', igrejaB, true)
    ministroA = await ministro('ministro.a@diretoria.local', 'Ministro Fictício da Igreja A', igrejaA)
    // a ata principal de cada igreja, lançada pela secretaria (já conferida): 3 cargos, 4 anos
    ataA = await mandarAta(
      secretaria,
      igrejaA,
      [
        { cargo: 'Presidente', pessoa_id: pessoa[pastorA], inicio: posseA, fim: fimA },
        { cargo: 'Secretária', nome: 'Ana Clara Fictícia Moreira', inicio: posseA, fim: fimA },
        { cargo: 'Tesoureiro', nome: 'Jonas Fictício Batista Lima', inicio: posseA, fim: fimA },
      ],
      true,
    )
    ataB = await mandarAta(secretaria, igrejaB, [{ cargo: 'Presidente', pessoa_id: pessoa[pastorB], inicio: posseA, fim: fimA }], true)
  })

  // -------------------------------------------------------------------
  // 1. Completar a diretoria (#125)
  // -------------------------------------------------------------------
  describe('completar a diretoria: o cargo que faltou entra na mesma ata', () => {
    it('quem preside acrescenta os vices à ata conferida: ficam esperando a secretaria, na mesma ata, e a diretoria em vigor não muda', async () => {
      const antes = await validade(ataA)
      const n = await acrescentar(pastorA, ataA, [
        { cargo: '1º Vice-presidente', pessoa_id: pessoa[ministroA], inicio: posseA, fim: fimA },
        { cargo: '2º Vice-presidente', nome: 'Raquel Fictícia Souza Pinto', inicio: posseA, fim: fimA },
      ])
      assert.equal(n, 2)
      const novos = (await linhasDaAta(ataA)).filter((l) => l.conferencia !== null)
      assert.deepEqual(
        novos.map((l) => [l.cargo, l.conferencia, l.documento_id, l.acrescentado_por]),
        [
          ['1º Vice-presidente', 'pendente', ataA, pessoa[pastorA]],
          ['2º Vice-presidente', 'pendente', ataA, pessoa[pastorA]],
        ],
      )
      // nenhum documento novo: a mesma ata
      assert.equal((await um<{ n: number }>('select count(*)::int as n from public.igreja_documentos where igreja_id = $1', [igrejaA])).n, 1)
      assert.deepEqual(await validade(ataA), antes)
      assert.deepEqual((await queVale(igrejaA)).map((m) => m.cargo), ['Presidente', 'Secretária', 'Tesoureiro'])
    })

    it('quem preside não confere o que acrescentou; quem preside outra igreja não acrescenta nesta', async () => {
      await assert.rejects(conferirAcrescentados(pastorA, ataA, true), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(acrescentar(pastorB, ataA, [{ cargo: 'Vogal', nome: 'Pessoa Fictícia Vogal', inicio: posseA, fim: fimA }]), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(acrescentar(pastorB, ataA, [{ cargo: 'Vogal', nome: 'Pessoa Fictícia Vogal', inicio: posseA, fim: fimA }], true), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(null, 'select public.acrescentar_cargos($1, $2::jsonb)', [ataA, '{}']), erroComCodigo(SEM_PERMISSAO))
    })

    it('a secretaria recusa com o motivo: as linhas ficam, recusadas, e quem preside recebe o motivo no sino', async () => {
      await assert.rejects(conferirAcrescentados(secretaria, ataA, false, '  '), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await conferirAcrescentados(secretaria, ataA, false, 'Os vices não estão nesta ata')
      const novos = (await linhasDaAta(ataA)).filter((l) => l.conferencia !== null)
      assert.deepEqual(
        novos.map((l) => [l.conferencia, l.motivo_recusa]),
        [
          ['recusado', 'Os vices não estão nesta ata'],
          ['recusado', 'Os vices não estão nesta ata'],
        ],
      )
      assert.deepEqual((await queVale(igrejaA)).map((m) => m.cargo), ['Presidente', 'Secretária', 'Tesoureiro'])
      const aviso = (await avisos(pastorA)).at(-1)
      assert.ok(aviso)
      assert.match(aviso.texto, /Os vices não estão nesta ata/)
      assert.equal(aviso.link, '/minha-igreja/diretoria')
      // nada mais esperando: conferir de novo não acha nada
      await assert.rejects(conferirAcrescentados(secretaria, ataA, true), erroComCodigo(BLOQUEADO_PELO_BANCO))
    })

    it('mandados de novo e aceitos, entram na diretoria em vigor com o mandato da ata; a validade não muda', async () => {
      const antes = await validade(ataA)
      await acrescentar(pastorA, ataA, [
        { cargo: '1º Vice-presidente', pessoa_id: pessoa[ministroA], inicio: posseA, fim: fimA },
        { cargo: '2º Vice-presidente', nome: 'Raquel Fictícia Souza Pinto', inicio: posseA, fim: fimA },
      ])
      await conferirAcrescentados(secretaria, ataA, true)
      assert.deepEqual((await queVale(igrejaA)).map((m) => m.cargo), ['Presidente', 'Secretária', 'Tesoureiro', '1º Vice-presidente', '2º Vice-presidente'])
      assert.deepEqual(await validade(ataA), antes)
      assert.match((await avisos(pastorA)).at(-1)?.titulo ?? '', /conferid/)
      // os recusados continuam guardados (nada se apaga)
      assert.equal((await linhasDaAta(ataA)).filter((l) => l.conferencia === 'recusado').length, 2)
    })

    it('pela ficha da igreja, a secretaria acrescenta já conferido; o fim menor encurta a validade da ata (o menor mandato)', async () => {
      const fimMenor = somar(fimA, -30)
      await acrescentar(secretaria, ataB, [{ cargo: 'Tesoureira', nome: 'Tesoureira Fictícia da Igreja B', inicio: posseA, fim: fimMenor }], true)
      const linha = await linhaDoCargo(ataB, 'Tesoureira')
      assert.equal(linha.conferencia, 'conferido')
      assert.equal((await validade(ataB)).valido_ate, fimMenor)
      assert.equal(await mandatoAte(igrejaB), fimMenor)
      assert.deepEqual((await queVale(igrejaB)).map((m) => m.cargo), ['Presidente', 'Tesoureira'])
    })

    it('as regras: a ata conferida e em vigor, a posse dentro da ata, o fim depois da posse, o ministro associado, o nome completo', async () => {
      const ruim: Membro[][] = [
        [{ cargo: 'Vogal', nome: 'Pessoa Fictícia Vogal', inicio: somar(posseA, -1), fim: fimA }],
        // a posse depois do fim da ata: a linha nunca valeria (m7 do portão de 09/12/2026)
        [{ cargo: 'Vogal', nome: 'Pessoa Fictícia Vogal', inicio: somar(fimA, 1), fim: anos(somar(fimA, 1), 1) }],
        [{ cargo: 'Vogal', nome: 'Pessoa Fictícia Vogal', inicio: posseA, fim: posseA }],
        [{ cargo: 'Vogal', nome: 'Pessoa Fictícia Vogal', inicio: posseA, fim: anos(posseA, 21) }],
        [{ cargo: 'Vogal', nome: 'Ana', inicio: posseA, fim: fimA }],
        [{ cargo: 'V', nome: 'Pessoa Fictícia Vogal', inicio: posseA, fim: fimA }],
        [{ cargo: 'Vogal', pessoa_id: pessoa[secretaria], inicio: posseA, fim: fimA }],
        [],
      ]
      for (const diretoria of ruim) {
        await assert.rejects(acrescentar(pastorA, ataA, diretoria), erroComCodigo(BLOQUEADO_PELO_BANCO), JSON.stringify(diretoria))
      }
      // a ata pendente não recebe cargo: ela mesma ainda espera a conferência
      const pendente = await mandarAta(pastorA, igrejaA, [{ cargo: 'Presidente', pessoa_id: pessoa[pastorA], inicio: somar(fimA, 1), fim: anos(somar(fimA, 1), 4) }], false)
      await assert.rejects(acrescentar(pastorA, pendente, [{ cargo: 'Vogal', nome: 'Pessoa Fictícia Vogal', inicio: somar(fimA, 1), fim: anos(somar(fimA, 1), 4) }]), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await conferir(secretaria, pendente, false, 'Teste: recusada para não ficar esperando')
    })

    it('a página da ata que faltou vai junto (opcional), como mais uma parte da mesma ata', async () => {
      const antes = (await um<{ n: number }>('select count(*)::int as n from public.igreja_documento_partes where documento_id = $1', [ataA])).n
      const parte = await arquivo(pastorA, igrejaA)
      await acrescentar(pastorA, ataA, [{ cargo: 'Vogal', nome: 'Pessoa Fictícia Vogal', inicio: posseA, fim: fimA }], false, [parte])
      const partes = (await db.query<{ ordem: number; arquivo_caminho: string }>('select ordem, arquivo_caminho from public.igreja_documento_partes where documento_id = $1 order by ordem', [ataA])).rows
      assert.equal(partes.length, antes + 1)
      assert.deepEqual(partes.at(-1), { ordem: antes + 1, arquivo_caminho: parte.caminho })
      // o mesmo arquivo não vai duas vezes
      await assert.rejects(acrescentar(pastorA, ataA, [{ cargo: 'Vogal 2', nome: 'Pessoa Fictícia Vogal Dois', inicio: posseA, fim: fimA }], false, [parte]), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await conferirAcrescentados(secretaria, ataA, false, 'Teste: o vogal não está na ata')
      // recusado o cargo, a página que veio com ele sai da ata (guardada, arquivada); as da ata ficam
      const depois = (await db.query<{ arquivo_caminho: string; arquivada: boolean }>('select arquivo_caminho, arquivado_em is not null as arquivada from public.igreja_documento_partes where documento_id = $1 order by ordem', [ataA])).rows
      assert.deepEqual(depois.filter((p) => p.arquivada).map((p) => p.arquivo_caminho), [parte.caminho])
      assert.equal(depois.filter((p) => !p.arquivada).length, antes)
    })

    it('a ordem passa de 30 com os recusados guardados (nada se apaga), mas a ata fica com no máximo 30 cargos ativos', async () => {
      const restrito = await um<{ n: number }>("select count(*)::int as n from pg_constraint where conrelid = 'public.igreja_diretoria'::regclass and pg_get_constraintdef(oid) like '%30%'")
      assert.equal(restrito.n, 0, 'o limite antigo de 30 na ordem saiu')
      const ativos = (await linhasDaAta(ataA)).filter((l) => l.conferencia !== 'recusado').length
      const demais = Array.from({ length: 31 - ativos }, (_, i) => ({ cargo: 'Vogal ' + (i + 1), nome: 'Pessoa Fictícia Vogal ' + (i + 1), inicio: posseA, fim: fimA }))
      await assert.rejects(acrescentar(pastorA, ataA, demais), erroComCodigo(BLOQUEADO_PELO_BANCO))
      assert.equal(await acrescentar(pastorA, ataA, demais.slice(1)), 30 - ativos)
      await conferirAcrescentados(secretaria, ataA, false, 'Teste: os vogais não estão na ata')
    })

    it('ninguém confere o cargo que ele mesmo acrescentou pela Minha igreja, nem a secretaria; a presidência confere', async () => {
      // a secretaria que manda pela Minha igreja (e não pela ficha) espera a conferência de outra pessoa (M5 do portão)
      await acrescentar(secretaria, ataB, [{ cargo: 'Conselheiro', nome: 'Conselheiro Fictício da Igreja B', inicio: posseA, fim: fimA }], false)
      assert.equal((await linhaDoCargo(ataB, 'Conselheiro')).conferencia, 'pendente')
      await assert.rejects(conferirAcrescentados(secretaria, ataB, true), erroComCodigo(SEM_PERMISSAO))
      await conferirAcrescentados(presidencia, ataB, false, 'Teste: o conselheiro não está nesta ata')
      assert.equal((await linhaDoCargo(ataB, 'Conselheiro')).conferencia, 'recusado')
    })

    it('a secretaria aceita só os cargos que viu: o acrescentado depois de ela abrir a página continua esperando e não dá acesso', async () => {
      const ministroB = await ministro('ministro.b@diretoria.local', 'Ministro Fictício da Igreja B', igrejaB)
      await acrescentar(pastorB, ataB, [{ cargo: 'Vogal', nome: 'Vogal Fictício Visto Pela Secretaria', inicio: posseA, fim: fimA }])
      const vistos = await pendentesDaAta(ataB)
      assert.equal(vistos.length, 1)
      // enquanto ela lê a ata, quem preside acrescenta outro, ligado a um ministro da igreja (M1 do portão)
      await acrescentar(pastorB, ataB, [{ cargo: 'Secretário', pessoa_id: pessoa[ministroB], inicio: posseA, fim: fimA }])
      await conferirAcrescentados(secretaria, ataB, true, null, vistos)
      const vale = (await queVale(igrejaB)).map((m) => m.cargo)
      assert.ok(vale.includes('Vogal'))
      assert.ok(!vale.includes('Secretário'))
      const naoVisto = await linhaDoCargo(ataB, 'Secretário')
      assert.equal(naoVisto.conferencia, 'pendente')
      await assert.rejects(chamar(pastorB, 'select public.dar_acesso_editor($1, $2, true)', [igrejaB, naoVisto.id]), erroComCodigo(BLOQUEADO_PELO_BANCO))
      // o que já foi conferido, o de outra ata e a lista vazia não se conferem
      await assert.rejects(conferirAcrescentados(secretaria, ataB, false, 'Teste: de novo', vistos), erroComCodigo(BLOQUEADO_PELO_BANCO))
      const daOutraAta = (await linhasDaAta(ataA))[0].id
      await assert.rejects(conferirAcrescentados(secretaria, ataB, true, null, [naoVisto.id, daOutraAta]), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(conferirAcrescentados(secretaria, ataB, true, null, []), erroComCodigo(BLOQUEADO_PELO_BANCO))
      assert.equal((await linhaDoCargo(ataB, 'Secretário')).conferencia, 'pendente')
      // ela vê o que faltou na página aberta de novo
      await conferirAcrescentados(secretaria, ataB, false, 'Teste: o secretário não está nesta ata')
      assert.equal((await linhaDoCargo(ataB, 'Secretário')).conferencia, 'recusado')
    })
  })

  // -------------------------------------------------------------------
  // 2. A eleição parcial (#126)
  // -------------------------------------------------------------------
  describe('a eleição parcial: só os cargos eleitos; os outros continuam', () => {
    let parcial: string
    const posseParcial = somar(hoje, -2)

    it('quem preside manda a ata da eleição do tesoureiro: ela recompõe a principal, sem validade própria, e nada muda até a secretaria conferir', async () => {
      const jonas = await linhaDoCargo(ataA, 'Tesoureiro')
      parcial = await mandarAta(pastorA, igrejaA, [{ cargo: 'Tesoureiro', nome: 'Marcos Fictício Vieira Lopes', inicio: posseParcial, fim: fimA, substitui_id: jonas.id }], false, {
        recompoe_id: ataA,
      })
      const doc = await um<{ recompoe_id: string; situacao: string; valido_de: string; valido_ate: string | null }>(
        'select recompoe_id, situacao::text, valido_de::text, valido_ate::text from public.igreja_documentos where id = $1',
        [parcial],
      )
      assert.deepEqual(doc, { recompoe_id: ataA, situacao: 'pendente', valido_de: posseParcial, valido_ate: null })
      assert.equal((await linhaDoCargo(parcial, 'Tesoureiro')).substitui_id, jonas.id)
      assert.ok((await queVale(igrejaA)).some((m) => m.nome === 'Jonas Fictício Batista Lima'))
      assert.equal(await mandatoAte(igrejaA), fimA)
    })

    it('a ata nova da diretoria toda, mandada com a mesma data, não troca a parcial que espera (nem o contrário)', async () => {
      const nova = await mandarAta(pastorA, igrejaA, [{ cargo: 'Presidente', pessoa_id: pessoa[pastorA], inicio: posseParcial, fim: anos(posseParcial, 4) }], false)
      const situacoes = await db.query<{ id: string; arquivado: boolean }>('select id, arquivado_em is not null as arquivado from public.igreja_documentos where id = any($1)', [[parcial, nova]])
      assert.deepEqual(situacoes.rows.map((r) => r.arquivado), [false, false])
      await conferir(secretaria, nova, false, 'Teste: a ata nova não é desta eleição')
    })

    it('a secretaria aceita: quem sai deixa o cargo na véspera da posse, quem entra fica até o fim da diretoria, e a validade continua a da principal', async () => {
      await conferir(secretaria, parcial, true)
      const jonas = await linhaDoCargo(ataA, 'Tesoureiro')
      assert.equal(jonas.encerrado_em, somar(posseParcial, -1))
      assert.equal(jonas.fim, fimA, 'o fim de quem sai não muda: só o encerramento')
      const nomes = (await queVale(igrejaA)).map((m) => m.nome)
      assert.ok(nomes.includes('Marcos Fictício Vieira Lopes'))
      assert.ok(!nomes.includes('Jonas Fictício Batista Lima'))
      assert.equal((await validade(ataA)).valido_ate, fimA)
      assert.equal(await mandatoAte(igrejaA), fimA)
      assert.match((await avisos(pastorA)).at(-1)?.titulo ?? '', /eleição parcial/i)
    })

    it('o mesmo cargo não é substituído duas vezes; a posse do eleito vem depois da de quem ele substitui', async () => {
      const jonas = await linhaDoCargo(ataA, 'Tesoureiro')
      await assert.rejects(
        mandarAta(pastorA, igrejaA, [{ cargo: 'Tesoureiro', nome: 'Outro Fictício Tesoureiro', inicio: hoje, fim: fimA, substitui_id: jonas.id }], false, { recompoe_id: ataA }),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
      const ana = await linhaDoCargo(ataA, 'Secretária')
      await assert.rejects(
        mandarAta(pastorA, igrejaA, [{ cargo: 'Secretária', nome: 'Outra Fictícia Secretária', inicio: somar(posseA, -1), fim: fimA, substitui_id: ana.id }], false, { recompoe_id: ataA }),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
      // dois envios do mesmo cargo esperando: o segundo aceito para na conferência
      const p1 = await mandarAta(pastorA, igrejaA, [{ cargo: 'Secretária', nome: 'Secretária Fictícia Um', inicio: hoje, fim: fimA, substitui_id: ana.id }], false, { recompoe_id: ataA })
      const p2 = await mandarAta(pastorA, igrejaA, [{ cargo: 'Secretária', nome: 'Secretária Fictícia Dois', inicio: somar(hoje, 1), fim: fimA, substitui_id: ana.id }], false, { recompoe_id: ataA })
      await conferir(secretaria, p1, true)
      await assert.rejects(conferir(secretaria, p2, true), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await conferir(secretaria, p2, false, 'Teste: o cargo já foi substituído')
    })

    it('a parcial só recompõe a ata em vigor da própria igreja, já conferida', async () => {
      const ana = (await queVale(igrejaB))[0]
      assert.ok(ana)
      const linhaB = await linhaDoCargo(ataB, 'Presidente')
      await assert.rejects(
        mandarAta(pastorA, igrejaA, [{ cargo: 'Presidente', nome: 'Pessoa Fictícia Qualquer', inicio: hoje, fim: fimA, substitui_id: linhaB.id }], false, { recompoe_id: ataB }),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
      // a linha de outra ata, numa parcial desta
      await assert.rejects(
        mandarAta(pastorA, igrejaA, [{ cargo: 'Presidente', nome: 'Pessoa Fictícia Qualquer', inicio: hoje, fim: fimA, substitui_id: linhaB.id }], false, { recompoe_id: ataA }),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
      // a parcial não recompõe outra parcial
      await assert.rejects(
        mandarAta(pastorA, igrejaA, [{ cargo: 'Vogal', nome: 'Pessoa Fictícia Vogal', inicio: hoje, fim: fimA }], false, { recompoe_id: parcial }),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
    })

    it('o eleito que termina antes: ao aceitar, a diretoria toda passa a valer só até esse dia (o menor mandato)', async () => {
      const fimMenor = somar(fimA, -60)
      const tes = (await linhasDaAta(parcial)).find((l) => l.cargo === 'Tesoureiro')!
      const p = await mandarAta(pastorA, igrejaA, [{ cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício Interino', inicio: hoje, fim: fimMenor, substitui_id: tes.id }], false, {
        recompoe_id: ataA,
      })
      assert.equal((await validade(ataA)).valido_ate, fimA, 'até a conferência, nada muda')
      await conferir(secretaria, p, true)
      assert.equal((await validade(ataA)).valido_ate, fimMenor)
      assert.equal(await mandatoAte(igrejaA), fimMenor)
    })

    it('o eleito que vai além do fim da diretoria não estende a validade', async () => {
      const antes = (await validade(ataA)).valido_ate
      const p = await mandarAta(pastorA, igrejaA, [{ cargo: 'Conselheiro', nome: 'Conselheiro Fictício Novo', inicio: hoje, fim: anos(hoje, 6) }], false, { recompoe_id: ataA })
      await conferir(secretaria, p, true)
      assert.equal((await validade(ataA)).valido_ate, antes)
      assert.equal(await mandatoAte(igrejaA), antes)
      assert.ok((await queVale(igrejaA)).some((m) => m.cargo === 'Conselheiro'))
    })

    it('o interino substituído não segura a validade: eleito o tesoureiro até o fim da ata, a diretoria volta a valer até ele', async () => {
      // o interino de "o eleito que termina antes" encurtou a diretoria; o eleito depois dele vai até o fim da ata (M5)
      const interino = await um<{ id: string }>("select id from public.igreja_diretoria where nome = 'Tesoureiro Fictício Interino'")
      assert.equal((await validade(ataA)).valido_ate, somar(fimA, -60))
      const p = await mandarAta(pastorA, igrejaA, [{ cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício Eleito', inicio: somar(hoje, 1), fim: fimA, substitui_id: interino.id }], false, {
        recompoe_id: ataA,
      })
      await conferir(secretaria, p, true)
      assert.equal((await validade(ataA)).valido_ate, fimA)
      assert.equal(await mandatoAte(igrejaA), fimA)
    })
  })

  // -------------------------------------------------------------------
  // 3. A eleição parcial do presidente da igreja (pergunta 3)
  // -------------------------------------------------------------------
  describe('a eleição parcial do presidente da igreja: o acesso passa ao conferir', () => {
    it('com a posse ainda por vir, a conferência espera o dia da posse (o acesso passa nesse dia)', async () => {
      const presidente = await linhaDoCargo(ataA, 'Presidente')
      const p = await mandarAta(pastorA, igrejaA, [{ cargo: 'Presidente', pessoa_id: pessoa[ministroA], inicio: somar(hoje, 5), fim: (await validade(ataA)).valido_ate!, substitui_id: presidente.id }], false, {
        recompoe_id: ataA,
      })
      await assert.rejects(conferir(secretaria, p, true), erroComCodigo(BLOQUEADO_PELO_BANCO))
      assert.equal(await presideA(pastorA), true)
      await conferir(secretaria, p, false, 'Teste: a posse ainda não chegou')
    })

    it('aceita, o eleito associado passa a presidir a igreja e quem saiu perde o acesso', async () => {
      const presidente = await linhaDoCargo(ataA, 'Presidente')
      const p = await mandarAta(pastorA, igrejaA, [{ cargo: 'Presidente', pessoa_id: pessoa[ministroA], inicio: somar(hoje, -1), fim: (await validade(ataA)).valido_ate!, substitui_id: presidente.id }], false, {
        recompoe_id: ataA,
      })
      await conferir(secretaria, p, true)
      assert.equal(await presideA(ministroA), true)
      assert.equal(await presideA(pastorA), false)
      assert.equal(await temPerfil(ministroA, 'presidente_igreja'), true)
      assert.equal(await temPerfil(pastorA, 'presidente_igreja'), false)
      // quem saiu continua ministro da igreja
      assert.equal(
        (await um<{ n: number }>('select count(*)::int as n from public.vinculos_igreja where pessoa_id = $1 and igreja_id = $2 and fim is null and arquivado_em is null', [pessoa[pastorA], igrejaA])).n,
        1,
      )
    })

    it('o eleito pelo nome (não associado): quem saiu perde o acesso e a igreja fica sem ele até o eleito se associar', async () => {
      const presidente = (await queVale(igrejaA)).find((m) => m.cargo === 'Presidente')
      assert.equal(presidente?.nome, 'Ministro Fictício da Igreja A')
      const linha = (await db.query<{ id: string }>("select id from interno.diretoria_que_vale($1) where cargo = 'Presidente'", [igrejaA])).rows[0]
      const p = await enviar(ministroA, igrejaA, {
        tipo: 'ata_diretoria',
        recompoe_id: ataA,
        diretoria: [{ cargo: 'Presidente', nome: 'Presidente Fictício Não Associado', inicio: hoje, fim: (await validade(ataA)).valido_ate, substitui_id: linha.id }],
        partes: [await arquivo(ministroA, igrejaA)],
        pela_secretaria: false,
      })
      await conferir(secretaria, p, true)
      assert.equal(await presideA(ministroA), false)
      const ninguem = await um<{ n: number }>(
        'select count(*)::int as n from public.vinculos_igreja where igreja_id = $1 and pastor_presidente and fim is null and arquivado_em is null',
        [igrejaA],
      )
      assert.equal(ninguem.n, 0)
      // a secretaria devolve o acesso (para os testes seguintes)
      await db.query('update public.vinculos_igreja set pastor_presidente = true where pessoa_id = $1 and igreja_id = $2 and fim is null', [pessoa[pastorA], igrejaA])
    })

    it('o cargo "Presidente da igreja" escrito pelo nome também passa o acesso; o "Presidente do conselho fiscal", não', async () => {
      // a ata lançada com quem preside pelo nome e o cargo com outro texto (M7 do portão de 09/12/2026)
      const igrejaC = await igreja('Igreja Missão Fictícia C')
      const pastorC = await ministro('pastor.c@diretoria.local', 'Presidente Fictício da Igreja C', igrejaC, true)
      const eleitoC = await ministro('eleito.c@diretoria.local', 'Eleito Fictício da Igreja C', igrejaC)
      const fiscalC = await ministro('fiscal.c@diretoria.local', 'Fiscal Fictício Novo da Igreja C', igrejaC)
      const ataC = await mandarAta(
        secretaria,
        igrejaC,
        [
          { cargo: 'Presidente da igreja', nome: 'Presidente Fictício da Igreja C', inicio: posseA, fim: fimA },
          { cargo: 'Presidente do conselho fiscal', nome: 'Fiscal Fictício Antigo da Igreja C', inicio: posseA, fim: fimA },
        ],
        true,
      )
      const fiscal = await linhaDoCargo(ataC, 'Presidente do conselho fiscal')
      const p1 = await mandarAta(pastorC, igrejaC, [{ cargo: 'Presidente do conselho fiscal', pessoa_id: pessoa[fiscalC], inicio: somar(hoje, -2), fim: fimA, substitui_id: fiscal.id }], false, {
        recompoe_id: ataC,
      })
      await conferir(secretaria, p1, true)
      assert.equal(await preside(pastorC, igrejaC), true)
      assert.equal(await preside(fiscalC, igrejaC), false)
      const presidente = await linhaDoCargo(ataC, 'Presidente da igreja')
      const p2 = await mandarAta(pastorC, igrejaC, [{ cargo: 'Presidente da igreja', pessoa_id: pessoa[eleitoC], inicio: somar(hoje, -1), fim: fimA, substitui_id: presidente.id }], false, {
        recompoe_id: ataC,
      })
      await conferir(secretaria, p2, true)
      assert.equal(await preside(eleitoC, igrejaC), true)
      assert.equal(await preside(pastorC, igrejaC), false)
    })

    it('quem saiu estava só pelo nome e o eleito também: quem presidia perde o acesso, e a igreja fica sem ele até o eleito se associar', async () => {
      const igrejaD = await igreja('Igreja Missão Fictícia D')
      const pastorD = await ministro('pastor.d@diretoria.local', 'Presidente Fictício da Igreja D', igrejaD, true)
      const ataD = await mandarAta(secretaria, igrejaD, [{ cargo: 'Pastor presidente', nome: 'Presidente Fictício da Igreja D', inicio: posseA, fim: fimA }], true)
      const presidente = await linhaDoCargo(ataD, 'Pastor presidente')
      const p = await mandarAta(pastorD, igrejaD, [{ cargo: 'Pastor presidente', nome: 'Eleito Fictício Não Associado D', inicio: somar(hoje, -1), fim: fimA, substitui_id: presidente.id }], false, {
        recompoe_id: ataD,
      })
      await conferir(secretaria, p, true)
      assert.equal(await preside(pastorD, igrejaD), false)
    })
  })

  // -------------------------------------------------------------------
  // 4. O limite do mandato pelo estatuto (pergunta 1)
  // -------------------------------------------------------------------
  describe('o limite do mandato pelo estatuto de cada igreja', () => {
    const salvar = (quem: string, igreja: string, n: number | null) => chamar(quem, 'select public.salvar_mandato_do_estatuto($1, $2)', [igreja, n])
    const limite = async (igreja: string) => (await um<{ m: number | null }>('select mandato_max_anos as m from public.igrejas where id = $1', [igreja])).m

    it('só a secretaria e a presidência informam; de 1 a 20 anos; vazio apaga', async () => {
      await salvar(secretaria, igrejaB, 4)
      assert.equal(await limite(igrejaB), 4)
      await salvar(presidencia, igrejaB, 5)
      assert.equal(await limite(igrejaB), 5)
      await assert.rejects(salvar(pastorB, igrejaB, 10), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(salvar(secretaria, igrejaB, 0), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(salvar(secretaria, igrejaB, 21), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(chamar(null, 'select public.salvar_mandato_do_estatuto($1, 4)', [igrejaB]), erroComCodigo(SEM_PERMISSAO))
      await salvar(secretaria, igrejaB, null)
      assert.equal(await limite(igrejaB), null)
      await salvar(secretaria, igrejaB, 4)
    })

    it('quem preside lê o limite na ficha da própria igreja e não muda a coluna direto', async () => {
      const ficha = await linhas<{ mandato_max_anos: number | null }>(pastorB, 'select mandato_max_anos from public.fichas_das_igrejas($1)', [igrejaB])
      assert.deepEqual(ficha, [{ mandato_max_anos: 4 }])
      await assert.rejects(chamar(pastorB, 'update public.igrejas set mandato_max_anos = 10 where id = $1', [igrejaB]), erroComCodigo(SEM_PERMISSAO))
    })

    it('não barra: a ata de 5 anos numa igreja de estatuto de 4 entra (a tela avisa)', async () => {
      const posse = somar(fimA, 1)
      const id = await mandarAta(secretaria, igrejaB, [{ cargo: 'Presidente', pessoa_id: pessoa[pastorB], inicio: posse, fim: anos(posse, 5) }], true)
      assert.ok(id)
    })
  })
})

// #160 (21/12/2026, migração 20261221160000): a dúvida sobre quem preside a igreja vira pendência da secretaria. Rodar: npm test
//   - a eleição parcial conferida que deixa a dúvida (o acesso continua com quem tem) abre a pendência, com o prazo de 7 dias
//     contados da posse escrita na ata (R2: a posse antiga já nasce em atraso); lançada pela secretaria na ficha, também
//     (R4b); nada muda sozinho (R1): o acesso continua com quem tem, mesmo em atraso;
//   - a igreja sem ninguém com o acesso não abre (R4a); os nomes que só diferem por "Filho", "Júnior", "Jr." ou "Neto" são de
//     pessoas diferentes (R5): não abrem quando assim ninguém muda, e abrem quando o eleito para presidente é o outro
//     (decisão de 22/12/2026); uma igreja = uma pendência, com os dados da parcial de posse mais nova;
//   - "Continua com ..." acerta (R3) e deixa na auditoria quem confirmou, quando e como conferiu, e ninguém confirma o próprio
//     acesso (decisão de 22/12/2026); marcar ou desmarcar o presidente na ficha do ministro também acerta;
//   - só a secretaria e a presidência do COMEP veem e acertam, com o mesmo erro para a pendência que existe e a que não existe.
// #254 (28/12/2026, migração 20261228150000): a mesma pendência na ata da diretoria toda. Abre quando a ata traz outro
// presidente; fecha quando a ata em vigor traz, ligado ao cadastro, quem já tem o acesso e quem conferiu foi outra pessoa.
// O acesso nunca muda sozinho. O cargo de nome composto ("Presidente e Pastor Titular") abre, mas não fecha; e a ata do mandato que
// ainda vai começar só é conferida no dia da posse, pela rotina da madrugada (portão de 28/12/2026). A ata sem ninguém como
// presidente abre quando quem tem o acesso não aparece nela em cargo nenhum (decisão da coordenação de 29/12/2026).

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo, hojeEmBelem } from './ambiente.ts'

/** A data de N dias a partir de uma data aaaa-mm-dd. */
function somar(data: string, dias: number): string {
  return new Date(Date.parse(`${data}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)
}

type Membro = { cargo: string; pessoa_id?: string | null; nome?: string; inicio: string; fim: string; substitui_id?: string }
type Linha = Omit<Membro, 'inicio' | 'fim'>
type Duvida = {
  id: string
  documento_id: string
  igreja_id: string
  igreja: string
  /** nulos quando a ata não traz ninguém como presidente (#254) */
  cargo: string | null
  eleito: string | null
  eleito_ligado: boolean
  posse: string
  prazo: string
  conferida_em: string
  quem_tem_id: string
  quem_tem: string
  quem_tem_numero: number
}
/** Como a igreja é montada: quem tem o acesso, a ata e a eleição parcial que troca um cargo. */
type Cenario = {
  /** o nome do cadastro de quem tem o acesso (senão, "Presidente Fictício <rótulo>") */
  nome?: string
  /** o cargo dele na ata (senão, "Presidente") e se a linha é ligada ao cadastro (senão, sim) */
  cargoDele?: string
  ligado?: boolean
  /** as outras linhas da ata (senão, um tesoureiro leigo) */
  outras?: Linha[]
  /** o cargo que a parcial troca (senão, o dele) e o eleito, só pelo nome (senão, o nome dele: reeleito escrito à mão) */
  sai?: string
  eleito?: string
  /** o eleito é um ministro associado com esse nome (a linha ligada ao cadastro dele) */
  eleitoLigado?: boolean
  /** a posse do eleito, em dias a contar de hoje (senão, anteontem) */
  posseEm?: number
  /** a secretaria lança a parcial pela ficha, já conferida (senão, quem preside manda e a secretaria confere) */
  pelaFicha?: boolean
  /** ninguém tem o acesso de presidente da igreja (a secretaria lança pela ficha) */
  semAcesso?: boolean
}

/** A migração da espera pela posse na eleição parcial (#261). */
const MIGRACAO_261 = '20261228210000'
const COMO = 'Liguei para a igreja e conferi a ata: ele continua presidindo.'

describe('#160: a dúvida sobre quem preside a igreja vira pendência da secretaria', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let tesouraria: string
  const pessoa: Record<string, string> = {}
  const hoje = hojeEmBelem()
  const posseDaAta = somar(hoje, -100)
  const fim = somar(hoje, 1300)
  let arquivos = 0

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const arquivo = async (quem: string, igreja: string) => {
    const caminho = `${igreja}/quem-preside-${++arquivos}.pdf`
    await chamar(quem, "insert into storage.objects (bucket_id, name) values ('igrejas', $1)", [caminho])
    return { caminho, nome: `ata-${arquivos}.pdf`, tamanho: 1000 }
  }
  const enviar = async (quem: string, igreja: string, dados: Record<string, unknown>) =>
    (
      (await chamar(quem, 'select public.enviar_documento_igreja($1, $2::jsonb) as id', [igreja, JSON.stringify({ partes: [await arquivo(quem, igreja)], ...dados })]))
        .rows as { id: string }[]
    )[0].id
  const mandarAta = (quem: string, igreja: string, diretoria: Membro[], pelaSecretaria: boolean, extra: Record<string, unknown> = {}) =>
    enviar(quem, igreja, { tipo: 'ata_diretoria', diretoria, pela_secretaria: pelaSecretaria, ...extra })
  const conferir = (quem: string, doc: string) => chamar(quem, 'select public.conferir_documento_igreja($1, true, null)', [doc])
  /** A linha do cargo que vale hoje (a da ata ou a da parcial conferida mais nova). */
  const linhaAtual = async (igreja: string, cargo: string) =>
    (
      await um<{ id: string }>(
        `select g.id from public.igreja_diretoria g join public.igreja_documentos d on d.id = g.documento_id
         where d.igreja_id = $1 and g.cargo = $2 and g.arquivado_em is null and g.encerrado_em is null and d.situacao = 'conferido'
         order by d.criado_em desc limit 1`,
        [igreja, cargo],
      )
    ).id
  const quemPreside = async (igreja: string) =>
    (
      await db.query<{ nome: string }>(
        `select p.nome from public.vinculos_igreja v join public.pessoas p on p.id = v.pessoa_id
         where v.igreja_id = $1 and v.pastor_presidente and v.fim is null and v.arquivado_em is null order by p.nome`,
        [igreja],
      )
    ).rows.map((r) => r.nome)
  /** O aviso "Eleição parcial conferida" mais novo da pessoa. */
  const avisoDaParcial = async (usuario: string) =>
    (
      await um<{ texto: string }>(
        "select texto from public.notificacoes where pessoa_id = $1 and titulo = 'Eleição parcial conferida' order by quando desc limit 1",
        [pessoa[usuario]],
      )
    )?.texto ?? ''
  const DUVIDA = (quem: string) => new RegExp(`O acesso de presidente da igreja continua com ${quem}: pela ata, não dá para saber se quem preside a igreja mudou\\.`)
  /** As pendências abertas, como a secretaria vê (de uma igreja, ou de todas). */
  const pendencias = async (igreja: string | null = null, quem = secretaria) =>
    (
      await chamar(
        quem,
        `select id, documento_id, igreja_id, igreja, cargo, eleito, eleito_ligado, posse::text as posse, prazo::text as prazo,
                conferida_em::text as conferida_em, quem_tem_id, quem_tem, quem_tem_numero
         from public.listar_duvidas_quem_preside($1)`,
        [igreja],
      )
    ).rows as Duvida[]
  /** Todas as linhas da igreja na tabela (abertas e acertadas), pelo dono do banco. */
  const linhas = async (igreja: string) =>
    (
      await db.query<{ id: string; acerto: string | null; acertada_por: string | null; acertada_em: string | null; motivo_acerto: string | null; prazo: string }>(
        `select id, acerto, acertada_por, acertada_em::text as acertada_em, motivo_acerto, prazo::text as prazo
         from public.duvidas_quem_preside where igreja_id = $1 order by criado_em`,
        [igreja],
      )
    ).rows
  /** O "Continua com ...": com a parcial que a tela mostrou (senão, a que a pendência tem agora). */
  const continua = async (quem: string | null, id: string, comoConferiu: string | null = COMO, mostrada?: string | null) => {
    const daPendencia = async () => (await um<{ d: string } | undefined>('select documento_id as d from public.duvidas_quem_preside where id::text = $1', [id]))?.d ?? null
    return chamar(quem, 'select public.continua_quem_preside($1, $2, $3)', [id, mostrada === undefined ? await daPendencia() : mostrada, comoConferiu])
  }

  async function ministro(email: string, nome: string, igreja: string, presidente = false) {
    const usuario = await criarUsuario(db, email, nome)
    pessoa[usuario] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[usuario]])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, $3)', [pessoa[usuario], igreja, presidente])
    return usuario
  }
  async function igreja(nome: string) {
    return (await um<{ id: string }>("insert into public.igrejas (nome, natureza_juridica, ativada_em) values ($1, 'organizacao_religiosa', $2) returning id", [nome, hoje])).id
  }

  /** Monta a igreja, a ata e a eleição parcial (veja `Cenario`). Devolve a igreja, a ata, a parcial e quem tem o acesso. */
  async function cenario(rotulo: string, o: Cenario = {}) {
    const chave = rotulo.toLowerCase()
    const ig = await igreja(`Igreja Missão Fictícia ${rotulo}`)
    const nome = o.nome ?? `Presidente Fictício ${rotulo}`
    const pastor = await ministro(`pastor.${chave}@quem-preside.local`, nome, ig, !o.semAcesso)
    const cargoDele = o.cargoDele ?? 'Presidente'
    const dele: Linha = o.ligado === false ? { cargo: cargoDele, nome } : { cargo: cargoDele, pessoa_id: pessoa[pastor] }
    const outras = o.outras ?? [{ cargo: 'Tesoureiro', nome: `Leigo Fictício ${rotulo}` }]
    const ata = await mandarAta(secretaria, ig, [dele, ...outras].map((l) => ({ ...l, inicio: posseDaAta, fim })), true)
    const escrito = o.eleito ?? nome
    const eleito: Linha = o.eleitoLigado
      ? { cargo: o.sai ?? cargoDele, pessoa_id: pessoa[await ministro(`eleito.${chave}@quem-preside.local`, escrito, ig)] }
      : { cargo: o.sai ?? cargoDele, nome: escrito }
    const membro: Membro = { ...eleito, inicio: somar(hoje, o.posseEm ?? -2), fim, substitui_id: await linhaAtual(ig, o.sai ?? cargoDele) }
    let parcial: string
    if (o.pelaFicha || o.semAcesso) {
      parcial = await mandarAta(secretaria, ig, [membro], true, { recompoe_id: ata })
    } else {
      parcial = await mandarAta(pastor, ig, [membro], false, { recompoe_id: ata })
      await conferir(secretaria, parcial)
    }
    return { ig, ata, parcial, pastor, nome }
  }

  const criarAsPessoas = async () => {
    const comPerfil = async (email: string, nome: string, perfil: string) => {
      const usuario = await criarUsuario(db, email, nome)
      await darPerfil(db, usuario, perfil)
      pessoa[usuario] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
      return usuario
    }
    secretaria = await comPerfil('secretaria@quem-preside.local', 'Secretária Fictícia de Quem Preside', 'secretaria')
    presidencia = await comPerfil('presidencia@quem-preside.local', 'Presidente Fictício do COMEP', 'presidencia')
    tesouraria = await comPerfil('tesouraria@quem-preside.local', 'Tesoureira Fictícia de Quem Preside', 'tesouraria')
  }
  before(async () => {
    db = await criarBanco()
    await criarAsPessoas()
  })

  // -------------------------------------------------------------------
  // Quando a pendência abre (R1, R2, R4a, R4b)
  // -------------------------------------------------------------------
  describe('a pendência abre na dúvida, com o prazo de 7 dias da posse', () => {
    it('a parcial conferida que deixa a dúvida abre a pendência; nada muda sozinho (R1, R2)', async () => {
      const { ig, parcial, pastor, nome } = await cenario('Abre')
      // o que já era: o acesso continua com quem tem, e o aviso diz a dúvida
      assert.deepEqual(await quemPreside(ig), [nome])
      assert.match(await avisoDaParcial(pastor), DUVIDA(nome))
      const [d, ...resto] = await pendencias(ig)
      assert.deepEqual(resto, [])
      const numero = (await um<{ n: number }>('select numero_registro as n from public.associados where pessoa_id = $1', [pessoa[pastor]])).n
      const conferida = (await um<{ d: string }>("select (conferido_em at time zone 'America/Belem')::date::text as d from public.igreja_documentos where id = $1", [parcial])).d
      assert.deepEqual(
        { ...d, id: typeof d.id },
        {
          id: 'string',
          documento_id: parcial,
          igreja_id: ig,
          igreja: 'Igreja Missão Fictícia Abre',
          cargo: 'Presidente',
          eleito: nome,
          eleito_ligado: false,
          posse: somar(hoje, -2),
          prazo: somar(hoje, 5),
          conferida_em: conferida,
          quem_tem_id: pessoa[pastor],
          quem_tem: nome,
          quem_tem_numero: numero,
        },
      )
      // a presidência do COMEP vê a mesma pendência
      assert.deepEqual(await pendencias(ig, presidencia), [d])
    })

    it('a posse antiga já nasce em atraso: o prazo é 7 dias depois da posse escrita na ata, não da conferência (R2)', async () => {
      const { ig } = await cenario('PosseAntiga', { posseEm: -20 })
      assert.deepEqual((await pendencias(ig)).map((d) => [d.posse, d.prazo]), [[somar(hoje, -20), somar(hoje, -13)]])
    })

    it('a posse de hoje abre na hora, com os 7 dias inteiros (a que ainda vem espera: #261)', async () => {
      const { ig } = await cenario('PosseHoje', { posseEm: 0 })
      assert.deepEqual((await pendencias(ig)).map((d) => [d.posse, d.prazo]), [[hoje, somar(hoje, 7)]])
    })

    it('lançada pela secretaria na ficha (já conferida), também abre (R4b)', async () => {
      const { ig, nome } = await cenario('PelaFicha', { pelaFicha: true })
      assert.deepEqual((await pendencias(ig)).map((d) => [d.quem_tem, d.prazo]), [[nome, somar(hoje, 5)]])
    })

    it('a dúvida de outro jeito (quem tem o acesso é "Pastor titular" escrito só pelo nome e sai): o eleito associado vem ligado', async () => {
      const { ig } = await cenario('Titular', { cargoDele: 'Pastor titular', ligado: false, eleito: 'Eleito Fictício Titular', eleitoLigado: true })
      assert.deepEqual((await pendencias(ig)).map((d) => [d.cargo, d.eleito, d.eleito_ligado]), [['Pastor titular', 'Eleito Fictício Titular', true]])
    })

    it('a igreja sem ninguém com o acesso e o eleito só pelo nome: não abre, fica como hoje (R4a)', async () => {
      const { ig } = await cenario('SemAcesso', { semAcesso: true, eleito: 'Eleito Fictício SemAcesso' })
      assert.deepEqual(await linhas(ig), [])
      assert.deepEqual(await quemPreside(ig), [])
    })

    it('a parcial que passa o acesso (o eleito associado) não abre: não há dúvida', async () => {
      const { ig } = await cenario('Passa', { eleito: 'Eleito Fictício Passa', eleitoLigado: true })
      assert.deepEqual(await quemPreside(ig), ['Eleito Fictício Passa'])
      assert.deepEqual(await linhas(ig), [])
    })

    it('a parcial de outro cargo, sem nada a ver com quem preside, não abre', async () => {
      const { ig, nome } = await cenario('Outro', { sai: 'Tesoureiro', eleito: 'Tesoureiro Novo Fictício' })
      assert.deepEqual(await quemPreside(ig), [nome])
      assert.deepEqual(await linhas(ig), [])
    })

    /** A segunda parcial da mesma ata, mandada por quem preside e conferida pela secretaria: troca o cargo pelo nome escrito. */
    const segundaParcial = async (c: { ig: string; ata: string; pastor: string }, cargo: string, eleito: string, posseEm: number) => {
      const doc = await mandarAta(c.pastor, c.ig, [{ cargo, nome: eleito, inicio: somar(hoje, posseEm), fim, substitui_id: await linhaAtual(c.ig, cargo) }], false, { recompoe_id: c.ata })
      await conferir(secretaria, doc)
      return doc
    }

    it('uma igreja = uma pendência: a segunda parcial em dúvida atualiza a aberta, sem adiar o prazo, e o acerto vale para as duas', async () => {
      const c = await cenario('Uma')
      const [primeira] = await pendencias(c.ig)
      const segunda = await segundaParcial(c, 'Presidente', `Pr. ${c.nome}`, -1)
      assert.match(await avisoDaParcial(c.pastor), DUVIDA(c.nome))
      const abertas = await pendencias(c.ig)
      // o eleito, o cargo e a posse são os da parcial mais nova; o prazo continua o da primeira
      assert.deepEqual(abertas, [{ ...primeira, documento_id: segunda, eleito: `Pr. ${c.nome}`, posse: somar(hoje, -1), prazo: somar(hoje, 5), conferida_em: abertas[0].conferida_em }])
      // quem abriu a tela com a primeira não acerta a segunda, que não viu
      for (const mostrada of [primeira.documento_id, null]) {
        await assert.rejects(continua(secretaria, primeira.id, COMO, mostrada), (e: Error & { code?: string }) => {
          assert.equal(`${e.code} ${e.message}`, 'P0001 Chegou outra ata desta igreja, e esta pendência mudou. Confira de novo.')
          return true
        })
      }
      assert.deepEqual(await pendencias(c.ig), abertas)
      await continua(secretaria, abertas[0].id)
      assert.deepEqual(await pendencias(c.ig), [])
      assert.deepEqual((await linhas(c.ig)).map((l) => l.acerto), ['continua'])
    })

    it('a segunda parcial em dúvida com a posse mais antiga: ficam os dados da posse mais nova, e o prazo encurta', async () => {
      const nome = 'Presidente Fictício Antiga'
      const c = await cenario('Antiga', { nome, outras: [{ cargo: 'Pastor titular', nome }] })
      const [primeira] = await pendencias(c.ig)
      await segundaParcial(c, 'Pastor titular', 'Titular Novo Fictício Antiga', -10)
      assert.match(await avisoDaParcial(c.pastor), DUVIDA(nome))
      assert.deepEqual(await pendencias(c.ig), [{ ...primeira, prazo: somar(hoje, -3) }])
    })
  })

  // -------------------------------------------------------------------
  // R5: pai e filho com o mesmo nome
  // -------------------------------------------------------------------
  describe('R5: os nomes que só diferem por "Filho", "Júnior", "Jr." ou "Neto" são de pessoas diferentes', () => {
    const PAI = 'Elias Barbosa Fictício'
    const FILHOS: [string, string][] = [
      ['Filho', `${PAI} Filho`],
      ['Junior', `${PAI} Júnior`],
      ['JuniorSem', 'ELIAS BARBOSA FICTÍCIO JUNIOR'],
      ['Jr', `${PAI} Jr.`],
      ['JrSemPonto', `${PAI} jr`],
      ['Neto', `${PAI} Neto`],
    ]

    it('o filho é o tesoureiro (só pelo nome) e a parcial troca o cargo dele: o pai "Pastor titular" ligado', async () => {
      for (const [rotulo, filho] of FILHOS) {
        const { ig, pastor } = await cenario(`R5Tit${rotulo}`, {
          nome: PAI,
          cargoDele: 'Pastor titular',
          outras: [{ cargo: 'Tesoureiro', nome: filho }],
          sai: 'Tesoureiro',
          eleito: `Tesoureiro Novo Fictício ${rotulo}`,
        })
        // o acesso e o aviso, como já eram (a dúvida continua no aviso); só a pendência não abre
        assert.deepEqual(await quemPreside(ig), [PAI], rotulo)
        assert.match(await avisoDaParcial(pastor), DUVIDA(PAI), rotulo)
        assert.deepEqual(await linhas(ig), [], rotulo)
      }
    })

    it('o pai "Presidente" escrito só pelo nome e o filho tesoureiro: também não abre', async () => {
      const { ig } = await cenario('R5Nome', { nome: PAI, ligado: false, outras: [{ cargo: 'Tesoureiro', nome: `${PAI} Filho` }], sai: 'Tesoureiro', eleito: 'Tesoureiro Novo Fictício R5Nome' })
      assert.deepEqual(await quemPreside(ig), [PAI])
      assert.deepEqual(await linhas(ig), [])
    })

    it('o pai é "Filho" no cadastro e o tesoureiro é o "Neto": também não abre', async () => {
      const { ig } = await cenario('R5PaiFilho', {
        nome: `${PAI} Filho`,
        cargoDele: 'Pastor titular',
        outras: [{ cargo: 'Tesoureiro', nome: `${PAI} Neto` }],
        sai: 'Tesoureiro',
        eleito: 'Tesoureiro Novo Fictício R5PaiFilho',
      })
      assert.deepEqual(await linhas(ig), [])
    })

    // a decisão da coordenação de 22/12/2026: contando o "Filho" como outra pessoa, quem preside mudou, e isso não se perde
    it('o filho eleito presidente só pelo nome abre a pendência (o caso da tela 9.32); o acesso continua com o pai (#176)', async () => {
      for (const [rotulo, filho] of FILHOS) {
        const { ig, pastor } = await cenario(`R5Eleito${rotulo}`, { nome: PAI, eleito: filho })
        assert.deepEqual(await quemPreside(ig), [PAI], rotulo)
        assert.match(await avisoDaParcial(pastor), DUVIDA(PAI), rotulo)
        assert.deepEqual((await pendencias(ig)).map((d) => [d.cargo, d.eleito, d.eleito_ligado, d.quem_tem]), [['Presidente', filho, false, PAI]], rotulo)
      }
    })

    it('ao contrário, o cadastro é o "Filho" e a ata elege o nome do pai: também abre', async () => {
      const { ig } = await cenario('R5Contrario', { nome: `${PAI} Filho`, eleito: PAI })
      assert.deepEqual(await quemPreside(ig), [`${PAI} Filho`])
      assert.deepEqual((await pendencias(ig)).map((d) => [d.eleito, d.quem_tem]), [[PAI, `${PAI} Filho`]])
    })

    it('o pai "Pastor titular" escrito só pelo nome sai para um associado: abre, com o filho tesoureiro na diretoria ou não', async () => {
      const { ig } = await cenario('R5Titular', {
        nome: PAI,
        cargoDele: 'Pastor titular',
        outras: [{ cargo: 'Tesoureiro', nome: `${PAI} Filho` }],
        eleito: 'Eleito Fictício R5Titular',
        eleitoLigado: true,
      })
      assert.deepEqual(await quemPreside(ig), [PAI])
      assert.deepEqual((await pendencias(ig)).map((d) => [d.eleito, d.quem_tem]), [['Eleito Fictício R5Titular', PAI]])
    })

    it('"Neto", "Filho" e "Júnior" só são sufixo no fim do nome: no meio, são sobrenome, e a dúvida abre', async () => {
      const { ig } = await cenario('R5Meio', {
        nome: 'Antônio Neto Fictício',
        cargoDele: 'Pastor titular',
        outras: [{ cargo: 'Tesoureiro', nome: 'Antônio Fictício' }],
        sai: 'Tesoureiro',
        eleito: 'Tesoureiro Novo Fictício R5Meio',
      })
      assert.equal((await pendencias(ig)).length, 1)
    })

    it('o controle: um sobrenome a mais de verdade ou o mesmo "Filho" dos dois lados abrem a pendência', async () => {
      const sobrenome = await cenario('R5Sobrenome', {
        nome: PAI,
        cargoDele: 'Pastor titular',
        outras: [{ cargo: 'Tesoureiro', nome: `${PAI} Costa` }],
        sai: 'Tesoureiro',
        eleito: 'Tesoureiro Novo Fictício R5Sobrenome',
      })
      assert.equal((await pendencias(sobrenome.ig)).length, 1)
      // o pai "Filho" reeleito com o nome escrito à mão, também "Filho": é o mesmo nome
      const mesmo = await cenario('R5Mesmo', { nome: `${PAI} Filho`, eleito: `Pr. ${PAI} FILHO` })
      assert.equal((await pendencias(mesmo.ig)).length, 1)
      // o título na frente não é sufixo
      const titulo = await cenario('R5Titulo', { nome: PAI, eleito: `Pastor ${PAI}` })
      assert.equal((await pendencias(titulo.ig)).length, 1)
    })

    it('o sufixo é a palavra inteira: "Filhos" e "Juniores" não são "Filho" nem "Júnior"', async () => {
      for (const [rotulo, filho] of [
        ['Filhos', `${PAI} Filhos`],
        ['Juniores', `${PAI} Juniores`],
      ]) {
        const { ig } = await cenario(`R5Palavra${rotulo}`, {
          nome: PAI,
          cargoDele: 'Pastor titular',
          outras: [{ cargo: 'Tesoureiro', nome: filho }],
          sai: 'Tesoureiro',
          eleito: `Tesoureiro Novo Fictício ${rotulo}`,
        })
        assert.equal((await pendencias(ig)).length, 1, rotulo)
      }
    })
  })

  // -------------------------------------------------------------------
  // O acerto: "Continua com ..." (R3) e a ficha do ministro
  // -------------------------------------------------------------------
  describe('"Continua com ..." acerta, e fica na auditoria', () => {
    it('a secretaria confirma: a pendência some, o acesso continua, e a auditoria guarda quem, quando e como conferiu', async () => {
      const { ig, nome } = await cenario('Continua')
      const [d] = await pendencias(ig)
      await continua(secretaria, d.id, `  ${COMO}  `)
      assert.deepEqual(await pendencias(ig), [])
      assert.deepEqual(await quemPreside(ig), [nome])
      const [linha] = await linhas(ig)
      assert.equal(linha.acerto, 'continua')
      assert.equal(linha.motivo_acerto, COMO)
      assert.equal(linha.acertada_por, pessoa[secretaria])
      assert.ok(linha.acertada_em)
      const auditoria = await um<{ usuario_id: string; como: string; acerto: string }>(
        "select usuario_id, dados_depois ->> 'motivo_acerto' as como, dados_depois ->> 'acerto' as acerto from public.auditoria where tabela = 'duvidas_quem_preside' and registro_id = $1 and operacao = 'UPDATE'",
        [d.id],
      )
      assert.deepEqual(auditoria, { usuario_id: secretaria, como: COMO, acerto: 'continua' })
    })

    it('a presidência do COMEP também confirma', async () => {
      const { ig } = await cenario('ContinuaPresidencia')
      const [d] = await pendencias(ig, presidencia)
      await continua(presidencia, d.id)
      assert.deepEqual(await pendencias(ig, presidencia), [])
      assert.equal((await linhas(ig))[0].acertada_por, pessoa[presidencia])
    })

    it('"como você conferiu" é obrigatório: de 3 a 500 letras, sem contar o que não aparece', async () => {
      const { ig } = await cenario('Como')
      const [d] = await pendencias(ig)
      for (const lixo of [null, '', '   ', 'ok', '\u200b\u200b\u200b\u200b', 'a'.repeat(501)]) {
        await assert.rejects(continua(secretaria, d.id, lixo), /Escreva como você conferiu \(de 3 a 500 letras\): fica na auditoria\./, String(lixo))
      }
      assert.equal((await pendencias(ig)).length, 1)
      await continua(secretaria, d.id, 'a'.repeat(500))
      assert.deepEqual(await pendencias(ig), [])
    })

    it('a pendência já acertada (ou que não existe) não se acerta de novo', async () => {
      const { ig } = await cenario('DuasVezes')
      const [d] = await pendencias(ig)
      await continua(secretaria, d.id)
      await assert.rejects(continua(presidencia, d.id), /Esta pendência já foi acertada\. Atualize a página\./)
      await assert.rejects(continua(secretaria, '00000000-0000-4000-8000-000000000000'), /Esta pendência já foi acertada\. Atualize a página\./)
      assert.equal((await linhas(ig))[0].acertada_por, pessoa[secretaria])
    })

    it('ninguém confirma o próprio acesso: quem é da secretaria e preside a igreja não acerta a dela, e outra pessoa acerta', async () => {
      for (const perfil of ['secretaria', 'presidencia']) {
        const { ig, pastor } = await cenario(`Proprio${perfil}`)
        await darPerfil(db, pastor, perfil)
        const [d] = await pendencias(ig, pastor)
        assert.equal(d.quem_tem_id, pessoa[pastor])
        await assert.rejects(continua(pastor, d.id), (e: Error & { code?: string }) => {
          assert.equal(`${e.code} ${e.message}`, '42501 Ninguém confirma o próprio acesso: outra pessoa da secretaria ou da presidência precisa fazer isso.')
          return true
        })
        assert.deepEqual(await pendencias(ig), [d])
        // a pendência de outra igreja, a mesma pessoa acerta
        const outra = await cenario(`Proprio${perfil}Outra`)
        await continua(pastor, (await pendencias(outra.ig))[0].id)
        await continua(secretaria, d.id)
        assert.deepEqual((await linhas(ig)).map((l) => [l.acerto, l.acertada_por]), [['continua', pessoa[secretaria]]])
      }
    })

    it('quem não é da secretaria nem da presidência recebe o mesmo erro, a pendência existindo ou não', async () => {
      const { ig, pastor } = await cenario('Barrado')
      const outra = await cenario('BarradoOutra')
      const ministroComum = await ministro('ministro.barrado@quem-preside.local', 'Ministro Fictício Barrado', outra.ig)
      const [d] = await pendencias(ig)
      const NAO_EXISTE = '00000000-0000-4000-8000-000000000000'
      // o próprio presidente da igreja, o ministro de outra igreja, o presidente de outra igreja e a tesouraria
      for (const quem of [pastor, ministroComum, outra.pastor, tesouraria]) {
        const erros: string[] = []
        for (const id of [d.id, NAO_EXISTE]) {
          await assert.rejects(continua(quem, id), (e: Error & { code?: string }) => {
            erros.push(`${e.code} ${e.message}`)
            return true
          })
        }
        assert.deepEqual(erros, Array(2).fill('42501 Só a secretaria ou a presidência do COMEP acertam quem preside a igreja.'))
      }
      // quem não entrou nem chega à função
      for (const id of [d.id, NAO_EXISTE]) await assert.rejects(continua(null, id), erroComCodigo('42501'))
      assert.equal((await pendencias(ig)).length, 1)
    })

    it('o lixo e a injeção no número da pendência param no tipo (uuid)', async () => {
      for (const lixo of ['lixo', "'; update public.duvidas_quem_preside set acerto = 'continua'; --", '']) {
        await assert.rejects(continua(secretaria, lixo), erroComCodigo('22P02'), lixo)
      }
    })

    it('a injeção em "como você conferiu" fica gravada como texto, sem rodar', async () => {
      const { ig } = await cenario('Injecao')
      const [d] = await pendencias(ig)
      const texto = "x'); update public.vinculos_igreja set pastor_presidente = false; --"
      await continua(secretaria, d.id, texto)
      assert.equal((await linhas(ig))[0].motivo_acerto, texto)
      assert.deepEqual(await quemPreside(ig), ['Presidente Fictício Injecao'])
    })
  })

  describe('marcar ou desmarcar o presidente na ficha do ministro também acerta', () => {
    it('desmarcar quem tinha o acesso (o novo presidente ainda não é associado): a pendência some, como "mudou"', async () => {
      const { ig, pastor } = await cenario('Desmarca')
      const [d] = await pendencias(ig)
      await chamar(secretaria, 'update public.vinculos_igreja set pastor_presidente = false where pessoa_id = $1 and igreja_id = $2', [pessoa[pastor], ig])
      assert.deepEqual(await pendencias(ig), [])
      const [linha] = await linhas(ig)
      assert.deepEqual([linha.id, linha.acerto, linha.acertada_por, linha.motivo_acerto], [d.id, 'mudou', pessoa[secretaria], null])
    })

    it('marcar o novo presidente (já associado), depois de desmarcar o anterior: acerta', async () => {
      const { ig, pastor } = await cenario('Marca')
      const novo = await ministro('novo.marca@quem-preside.local', 'Pastor Novo Fictício Marca', ig)
      await chamar(secretaria, 'update public.vinculos_igreja set pastor_presidente = false where pessoa_id = $1 and igreja_id = $2', [pessoa[pastor], ig])
      await chamar(secretaria, 'update public.vinculos_igreja set pastor_presidente = true where pessoa_id = $1 and igreja_id = $2', [pessoa[novo], ig])
      assert.deepEqual(await quemPreside(ig), ['Pastor Novo Fictício Marca'])
      assert.deepEqual((await linhas(ig)).map((l) => l.acerto), ['mudou'])
    })

    it('quem tinha o acesso deixa a igreja (o vínculo termina) ou deixa de ser associado ativo: acerta', async () => {
      const saiu = await cenario('SaiDaIgreja')
      await db.query('update public.vinculos_igreja set fim = $3 where pessoa_id = $1 and igreja_id = $2', [pessoa[saiu.pastor], saiu.ig, hoje])
      assert.deepEqual((await linhas(saiu.ig)).map((l) => l.acerto), ['mudou'])
      const inativo = await cenario('Inativo')
      await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [pessoa[inativo.pastor]])
      assert.deepEqual(await quemPreside(inativo.ig), [])
      assert.deepEqual((await linhas(inativo.ig)).map((l) => l.acerto), ['mudou'])
    })

    it('o que não mexe em quem preside não acerta: outra igreja, outro ministro, o mesmo valor de novo', async () => {
      const { ig, pastor } = await cenario('NaoMexe')
      const outra = await cenario('NaoMexeOutra')
      const comum = await ministro('comum.naomexe@quem-preside.local', 'Ministro Fictício NaoMexe', ig)
      await chamar(secretaria, 'update public.vinculos_igreja set pastor_presidente = false where pessoa_id = $1 and igreja_id = $2', [pessoa[outra.pastor], outra.ig])
      await chamar(secretaria, 'update public.vinculos_igreja set pastor_presidente = true where pessoa_id = $1 and igreja_id = $2', [pessoa[pastor], ig])
      await chamar(secretaria, 'update public.vinculos_igreja set fim = $3 where pessoa_id = $1 and igreja_id = $2', [pessoa[comum], ig, hoje])
      assert.equal((await pendencias(ig)).length, 1)
      assert.deepEqual((await linhas(outra.ig)).map((l) => l.acerto), ['mudou'])
    })

    it('a parcial seguinte que passa o acesso ao eleito associado também acerta', async () => {
      const { ig, ata, pastor } = await cenario('Seguinte')
      const eleito = await ministro('eleito.seguinte@quem-preside.local', 'Eleito Fictício Seguinte', ig)
      const p2 = await mandarAta(
        pastor,
        ig,
        [{ cargo: 'Presidente', pessoa_id: pessoa[eleito], inicio: somar(hoje, -1), fim, substitui_id: await linhaAtual(ig, 'Presidente') }],
        false,
        { recompoe_id: ata },
      )
      await conferir(secretaria, p2)
      assert.deepEqual(await quemPreside(ig), ['Eleito Fictício Seguinte'])
      assert.deepEqual(await pendencias(ig), [])
      assert.deepEqual((await linhas(ig)).map((l) => l.acerto), ['mudou'])
    })
  })

  // -------------------------------------------------------------------
  // #254: a ata da diretoria toda
  // -------------------------------------------------------------------
  describe('#254: a ata da diretoria toda', () => {
    const ADAO = 'Adão Fictício da Ata'
    const linhaDe = (l: Linha, posseEm: number, ate = fim): Membro => ({ ...l, inicio: somar(hoje, posseEm), fim: ate })
    /** A ata da diretoria toda: a secretaria lança pela ficha, já conferida; ou a igreja manda, e `quem` confere. */
    const ataNova = async (c: { ig: string; pastor: string }, presidentes: Linha[], o: { posseEm?: number; ate?: string; pelaIgreja?: boolean; quem?: string } = {}) => {
      const diretoria = [...presidentes, { cargo: 'Tesoureiro', nome: 'Leigo Fictício da Ata Nova' }].map((l) => linhaDe(l, o.posseEm ?? -1, o.ate))
      const doc = await mandarAta(o.pelaIgreja ? c.pastor : (o.quem ?? secretaria), c.ig, diretoria, !o.pelaIgreja)
      if (o.pelaIgreja) await conferir(o.quem ?? secretaria, doc)
      assert.equal((await um<{ s: string }>('select situacao as s from public.igreja_documentos where id = $1', [doc])).s, 'conferido')
      return doc
    }
    /** A igreja com quem tem o acesso, sem ata nenhuma. */
    const igrejaCom = async (rotulo: string, presidente = true) => {
      const ig = await igreja(`Igreja Fictícia da Ata ${rotulo}`)
      const nome = `Presidente da Ata ${rotulo}`
      return { ig, nome, pastor: await ministro(`ata.${rotulo.toLowerCase()}@quem-preside.local`, nome, ig, presidente) }
    }
    const ehParcial = async (ig: string) =>
      ((await chamar(secretaria, 'select parcial from public.listar_duvidas_quem_preside($1)', [ig])).rows as { parcial: boolean }[]).map((r) => r.parcial)
    const rotina = async () => (await um<{ n: number }>('select interno.conferir_quem_preside_na_posse() as n')).n
    const espera = async (doc: string) => (await um<{ d: string | null }>('select conferir_quem_preside_em::text as d from public.igreja_documentos where id = $1', [doc])).d
    /** Passam os dias: a ata que tomaria posse daqui a 30 dias toma posse hoje. */
    const chegaAPosse = async (doc: string, dias = 30) => {
      // na eleição parcial, quem sai deixa o cargo na véspera da posse
      await db.query('update public.igreja_diretoria s set encerrado_em = s.encerrado_em - $2::int from public.igreja_diretoria e where e.documento_id = $1 and e.substitui_id = s.id', [doc, dias])
      await db.query('update public.igreja_diretoria set inicio = inicio - $2::int where documento_id = $1', [doc, dias])
      await db.query('update public.igreja_documentos set valido_de = valido_de - $2::int, conferir_quem_preside_em = conferir_quem_preside_em - $2::int where id = $1', [doc, dias])
    }
    const presidir = (p: string, ig: string, sim: boolean) => chamar(secretaria, 'update public.vinculos_igreja set pastor_presidente = $3 where pessoa_id = $1 and igreja_id = $2', [pessoa[p], ig, sim])

    describe('a ata traz outro presidente: abre, e o acesso continua com quem tem', () => {
      it('lançada pela secretaria na ficha ou mandada pela igreja e conferida; o presidente novo só pelo nome', async () => {
        for (const pelaIgreja of [false, true]) {
          const c = await igrejaCom(`Outro${pelaIgreja}`)
          const doc = await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }], { pelaIgreja })
          assert.deepEqual(await quemPreside(c.ig), [c.nome])
          const abertas = await pendencias(c.ig)
          assert.deepEqual(
            abertas.map((d) => [d.documento_id, d.cargo, d.eleito, d.eleito_ligado, d.posse, d.prazo, d.quem_tem_id]),
            [[doc, 'Presidente', ADAO, false, somar(hoje, -1), somar(hoje, 6), pessoa[c.pastor]]],
          )
          assert.deepEqual(await pendencias(c.ig, presidencia), abertas)
        }
      })

      it('o presidente novo é ministro associado: também só abre, o acesso não passa para ele', async () => {
        const c = await igrejaCom('Ligado')
        const novo = await ministro('novo.ligado@quem-preside.local', 'Presidente Novo Ligado', c.ig)
        await ataNova(c, [{ cargo: 'Pastor Presidente', pessoa_id: pessoa[novo] }])
        assert.deepEqual(await quemPreside(c.ig), [c.nome])
        assert.deepEqual((await pendencias(c.ig)).map((d) => [d.cargo, d.eleito, d.eleito_ligado]), [['Pastor Presidente', 'Presidente Novo Ligado', true]])
      })

      it('o filho com o nome do pai é outra pessoa (a decisão de 22/12/2026), e o nome parecido também abre', async () => {
        for (const [rotulo, escrito] of [
          ['Filho', 'Presidente da Ata Filho Filho'],
          ['Parecido', 'Presidente Fictício Parecido'],
        ]) {
          const c = await igrejaCom(rotulo)
          await ataNova(c, [{ cargo: 'Presidente', nome: escrito }])
          assert.deepEqual((await pendencias(c.ig)).map((d) => d.eleito), [escrito], rotulo)
        }
      })

      it('dois cargos de presidente, o de quem tem o acesso e o de outra pessoa: é dúvida, abre', async () => {
        const c = await igrejaCom('Dois')
        await ataNova(c, [
          { cargo: 'Presidente', pessoa_id: pessoa[c.pastor] },
          { cargo: 'Presidente da diretoria', nome: ADAO },
        ])
        assert.deepEqual((await pendencias(c.ig)).map((d) => [d.cargo, d.eleito]), [['Presidente da diretoria', ADAO]])
      })

      it('as respostas são as da #160: "Continua com ..." e desmarcar na ficha do ministro acertam', async () => {
        const fica = await igrejaCom('RespFica')
        await ataNova(fica, [{ cargo: 'Presidente', nome: ADAO }])
        const [d] = await pendencias(fica.ig)
        await assert.rejects(continua(fica.pastor, d.id), erroComCodigo('42501'))
        await continua(secretaria, d.id)
        assert.deepEqual((await linhas(fica.ig)).map((l) => [l.acerto, l.motivo_acerto]), [['continua', COMO]])
        const sai = await igrejaCom('RespSai')
        await ataNova(sai, [{ cargo: 'Presidente', nome: ADAO }])
        await chamar(secretaria, 'update public.vinculos_igreja set pastor_presidente = false where pessoa_id = $1 and igreja_id = $2', [pessoa[sai.pastor], sai.ig])
        assert.deepEqual((await linhas(sai.ig)).map((l) => l.acerto), ['mudou'])
      })

      it('a lista diz se a dúvida é da eleição parcial ou da ata da diretoria toda', async () => {
        const c = await igrejaCom('Tipo')
        await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }])
        assert.deepEqual(await ehParcial(c.ig), [false])
        assert.deepEqual(await ehParcial((await cenario('TipoParcial')).ig), [true])
      })
    })

    describe('a ata confirma quem tem o acesso, ligado ao cadastro: a pendência aberta fecha', () => {
      it('a pendência da eleição parcial fecha como "continua", com quem conferiu a ata e o texto do sistema', async () => {
        for (const pelaIgreja of [false, true]) {
          const c = await cenario(`Confirma${pelaIgreja}`)
          assert.equal((await pendencias(c.ig)).length, 1)
          await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }], { pelaIgreja })
          assert.deepEqual(await pendencias(c.ig), [])
          assert.deepEqual(await quemPreside(c.ig), [c.nome])
          assert.deepEqual(
            (await linhas(c.ig)).map((l) => [l.acerto, l.acertada_por, l.motivo_acerto]),
            [['continua', pessoa[secretaria], `Pela ata nova da diretoria, conferida em ${hoje.split('-').reverse().join('/')}.`]],
          )
        }
      })

      it('quem conferiu é a própria pessoa: não fecha (ninguém confirma o próprio acesso); outra pessoa ainda acerta', async () => {
        const c = await cenario('ConfirmaProprio')
        await darPerfil(db, c.pastor, 'secretaria')
        const antes = await pendencias(c.ig)
        await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }], { quem: c.pastor })
        assert.deepEqual(await pendencias(c.ig), antes)
        await continua(secretaria, antes[0].id)
      })

      it('duas atas seguidas: a primeira traz outro e abre; a segunda, da mesma posse, traz quem tem o acesso e fecha', async () => {
        const c = await igrejaCom('Corrigida')
        await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }])
        await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }])
        assert.deepEqual((await linhas(c.ig)).map((l) => l.acerto), ['continua'])
      })

      it('sem pendência aberta, a ata que confirma não grava nada', async () => {
        const c = await igrejaCom('Limpa')
        await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }])
        assert.deepEqual(await linhas(c.ig), [])
      })

      it('a posse da ata é mais antiga que a da pendência: não fecha', async () => {
        const c = await cenario('ConfirmaAntes')
        await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }], { posseEm: -50 })
        assert.equal((await pendencias(c.ig)).length, 1)
      })
    })

    describe('uma igreja = uma pendência: a ata e a eleição parcial atualizam a mesma', () => {
      it('a ata com outro presidente atualiza a da parcial: a posse mais nova, no prazo que vence antes', async () => {
        const c = await cenario('Junta')
        const [daParcial] = await pendencias(c.ig)
        const doc = await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }])
        assert.deepEqual((await pendencias(c.ig)).map((d) => [d.id, d.documento_id, d.eleito, d.posse, d.prazo]), [[daParcial.id, doc, ADAO, somar(hoje, -1), daParcial.prazo]])
        assert.deepEqual(await ehParcial(c.ig), [false])
        // quem abriu a tela com a parcial não acerta a da ata, que não viu
        await assert.rejects(continua(secretaria, daParcial.id, COMO, daParcial.documento_id), erroComCodigo('P0001'))
      })

      it('a parcial em dúvida, depois, atualiza a da ata', async () => {
        const c = await igrejaCom('JuntaParcial')
        const ata = await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }], { posseEm: -20 })
        const parcial = await mandarAta(
          secretaria,
          c.ig,
          [{ ...linhaDe({ cargo: 'Presidente', nome: c.nome }, -3), substitui_id: await linhaAtual(c.ig, 'Presidente') }],
          true,
          { recompoe_id: ata },
        )
        assert.deepEqual((await pendencias(c.ig)).map((d) => [d.documento_id, d.eleito, d.prazo]), [[parcial, c.nome, somar(hoje, -13)]])
      })
    })

    // Os casos em que nada muda no acesso nem na pendência (decisões da coordenação de 29/12/2026)
    describe('os casos que nem abrem nem fecham', () => {
      const presidentesDe = (c: { pastor: string; nome: string }): [string, Linha[]][] => [
        ['quem tem o acesso num cargo de outro nome', [{ cargo: 'Pastor titular', pessoa_id: pessoa[c.pastor] }]],
        ['quem tem o acesso num cargo de outro nome, escrito à mão', [{ cargo: 'Conselheiro', nome: `Pr. ${c.nome.toUpperCase()}` }]],
        ['o mesmo nome do cadastro, escrito à mão', [{ cargo: 'Presidente', nome: `Pr. ${c.nome.toUpperCase()}` }]],
      ]

      it('a ata com quem tem o acesso noutro cargo, ou como presidente com o nome igual escrito à mão, sem a ligação com o cadastro', async () => {
        const livre = await igrejaCom('Sem')
        const aberta = await cenario('SemAberta')
        const antes = await pendencias(aberta.ig)
        for (const [i] of presidentesDe(livre).entries()) {
          const [caso, nada] = presidentesDe(livre)[i]
          await ataNova(livre, nada)
          assert.deepEqual(await linhas(livre.ig), [], caso)
          await ataNova(aberta, presidentesDe(aberta)[i][1])
          assert.deepEqual(await pendencias(aberta.ig), antes, caso)
        }
      })

      it('a igreja sem ninguém com o acesso (R4a), com o presidente da ata ligado ao cadastro ou não: o acesso não é dado', async () => {
        const c = await igrejaCom('Vazia', false)
        await ataNova({ ...c, pastor: secretaria }, [{ cargo: 'Presidente', nome: ADAO }])
        await ataNova({ ...c, pastor: secretaria }, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }])
        assert.deepEqual(await linhas(c.ig), [])
        assert.deepEqual(await quemPreside(c.ig), [])
      })

      it('a ata que já venceu (o histórico) e a mais antiga que outra em vigor não abrem', async () => {
        const c = await igrejaCom('Antigas')
        await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }], { posseEm: -900, ate: somar(hoje, -1) })
        assert.deepEqual(await linhas(c.ig), [])
        await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }], { posseEm: -10 })
        await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }], { posseEm: -11 })
        assert.deepEqual(await linhas(c.ig), [])
      })

      it('o cargo de presidente acrescentado depois à mesma ata não abre', async () => {
        const c = await igrejaCom('Acrescenta')
        const ata = await ataNova(c, [{ cargo: 'Pastor titular', pessoa_id: pessoa[c.pastor] }])
        await chamar(secretaria, 'select public.acrescentar_cargos($1, $2::jsonb)', [ata, JSON.stringify({ diretoria: [linhaDe({ cargo: 'Presidente', nome: ADAO }, -1)], pela_secretaria: true })])
        assert.equal((await um<{ n: number }>("select count(*)::int as n from public.igreja_diretoria where documento_id = $1 and cargo = 'Presidente'", [ata])).n, 1)
        assert.deepEqual(await linhas(c.ig), [])
      })
    })

    // -----------------------------------------------------------------
    // A ata sem ninguém como presidente (decisão da coordenação de 29/12/2026): a pergunta abre quando quem tem o acesso não está nela
    // -----------------------------------------------------------------
    describe('a ata não traz ninguém como presidente, e quem tem o acesso não aparece nela', () => {
      const SEM_PRESIDENTE: Linha[] = [{ cargo: 'Pastor titular', nome: ADAO }, { cargo: '1º Vice-presidente', nome: ADAO }, { cargo: 'Presidente de honra', nome: ADAO }]

      it('abre, sem nome nem cargo de eleito, com 7 dias da posse; o acesso não muda, e as respostas são as mesmas', async () => {
        for (const pelaIgreja of [false, true]) {
          const c = await igrejaCom(`Ninguem${pelaIgreja}`)
          const doc = await ataNova(c, SEM_PRESIDENTE, { pelaIgreja })
          const abertas = await pendencias(c.ig)
          assert.deepEqual(
            abertas.map((d) => [d.documento_id, d.eleito, d.cargo, d.eleito_ligado, d.posse, d.prazo, d.quem_tem]),
            [[doc, null, null, false, somar(hoje, -1), somar(hoje, 6), c.nome]],
          )
          assert.deepEqual(await ehParcial(c.ig), [false])
          assert.deepEqual(await quemPreside(c.ig), [c.nome])
          if (pelaIgreja) await chamar(secretaria, 'update public.vinculos_igreja set pastor_presidente = false where pessoa_id = $1 and igreja_id = $2', [pessoa[c.pastor], c.ig])
          else await continua(secretaria, abertas[0].id)
          assert.deepEqual((await linhas(c.ig)).map((l) => l.acerto), [pelaIgreja ? 'mudou' : 'continua'])
        }
      })

      it('o nome abreviado, e o de outra pessoa do cadastro com o mesmo nome, não dão certeza de que é ele: abre', async () => {
        const c = await igrejaCom('NinguemAbreviado')
        await ataNova(c, [{ cargo: 'Pastor titular', nome: 'Pr. P. NinguemAbreviado' }])
        assert.deepEqual((await pendencias(c.ig)).map((d) => d.eleito), [null])
        const h = await igrejaCom('NinguemHomonimo')
        const outro = await ministro('homonimo.ninguem@quem-preside.local', h.nome, h.ig)
        await ataNova(h, [{ cargo: 'Secretário', pessoa_id: pessoa[outro] }])
        assert.deepEqual((await pendencias(h.ig)).map((d) => d.eleito), [null])
      })

      it('a posse por vir: a pergunta só abre no dia dela, e só se quem tem o acesso nesse dia não está na ata', async () => {
        const [c, d] = [await igrejaCom('NinguemSeguinte'), await igrejaCom('NinguemSeguinteDois')]
        const novo = await ministro('novo.ninguem@quem-preside.local', 'Presidente Fictício Novo', d.ig)
        const docs = [await ataNova(c, SEM_PRESIDENTE, { posseEm: 30 }), await ataNova(d, [{ cargo: 'Pastor titular', pessoa_id: pessoa[novo] }], { posseEm: 30 })]
        assert.deepEqual([await espera(docs[0]), await linhas(c.ig), await linhas(d.ig)], [somar(hoje, 30), [], []])
        await presidir(d.pastor, d.ig, false)
        await presidir(novo, d.ig, true)
        for (const doc of docs) await chegaAPosse(doc)
        assert.equal(await rotina(), 2)
        assert.deepEqual((await pendencias(c.ig)).map((p) => [p.eleito, p.posse, p.prazo]), [[null, hoje, somar(hoje, 7)]])
        assert.deepEqual(await linhas(d.ig), [])
        assert.equal(await espera(docs[0]), null)
      })

      it('a ata traz um presidente com posse por vir: não é uma ata sem presidente, espera o dia dele', async () => {
        const c = await igrejaCom('NinguemPorVir')
        await mandarAta(secretaria, c.ig, [linhaDe({ cargo: 'Vice-presidente', nome: ADAO }, -1), linhaDe({ cargo: 'Presidente', nome: ADAO }, 30)], true)
        assert.deepEqual(await linhas(c.ig), [])
      })

      it('uma igreja = uma pendência: atualiza a que já está aberta, e a ata que traz quem tem o acesso como presidente fecha', async () => {
        const c = await cenario('NinguemAberta')
        const doc = await ataNova(c, SEM_PRESIDENTE)
        assert.deepEqual((await pendencias(c.ig)).map((d) => [d.documento_id, d.eleito, d.cargo]), [[doc, null, null]])
        await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }])
        assert.deepEqual((await linhas(c.ig)).map((l) => l.acerto), ['continua'])
      })
    })

    // -----------------------------------------------------------------
    // O cargo de nome composto (importante 1 do portão): abrir nunca muda o acesso; não abrir pode esconder a troca
    // -----------------------------------------------------------------
    describe('o cargo que pode ser o de presidente, escrito de outro jeito', () => {
      const PODE = [
        'Presidente', 'PRESIDENTA', 'Pastor Presidente', 'Presidente da Igreja Fictícia', 'Presidente e Pastor Titular', 'Pastor Titular e Presidente',
        'Presidente/Pastor', 'Pastor-Presidente e Fundador', 'Presidente Executivo', 'Presidente do Conselho', '1º Presidente', 'Presidente em exercício',
        'Presidente interino', 'Pres. e Pr. titular', 'Presid.', 'Presidente (a)', 'Presidente do Ministério Fictício', 'Presidente da Comissão Executiva',
        'Presidente e Vice-presidente do Conselho Fiscal', 'Membro do Conselho Fiscal e Presidente', 'Vice-presidente e Presidente em exercício',
      ]
      const NAO_PODE = [
        'Vice-presidente', '1º Vice-Presidente', 'Vice Pastor Presidente', 'Vice-Pres.', 'Vice-Presid.', 'Vice-presidente Executivo', 'Presidente de honra', 'Presidente Honorário',
        'Pastor Presidente Emérito', 'Presidente Jubilado', 'Ex-presidente', 'Ex-Pastor Presidente', 'Presidente suplente', 'Suplente do Presidente',
        'Secretária do Presidente', 'Presidente do Conselho Fiscal', 'Presidenta do Cons. Fiscal', 'Conselho Fiscal - Presidente', 'Presidente da Comissão Eleitoral',
        'Presidente da Mocidade', 'Presidente da associação de jovens', 'Presidente da União Feminina', 'Presidente do Departamento Infantil',
        'Presidente do Círculo de Oração', 'Presidente do grupo de senhoras', 'Pastor titular', 'Dirigente', 'Secretário da presidência', '', null,
      ]

      it('a lista dos que abrem e a dos que ficam de fora', async () => {
        const quais = async (cargos: (string | null)[]) =>
          (await db.query<{ c: string | null }>('select c from unnest($1::text[]) with ordinality u(c, i) where interno.pode_ser_cargo_de_presidente(c) order by i', [cargos])).rows.map((r) => r.c)
        assert.deepEqual(await quais(PODE), PODE)
        assert.deepEqual(await quais(NAO_PODE), [])
      })

      it('com outra pessoa num cargo assim, abre; o acesso não muda. Os que ficam de fora não abrem', async () => {
        for (const [i, cargo] of ['Presidente e Pastor Titular', 'Presidente em exercício'].entries()) {
          const c = await igrejaCom(`Composto${i}`)
          await ataNova(c, [{ cargo, nome: ADAO }])
          assert.deepEqual((await pendencias(c.ig)).map((d) => [d.cargo, d.eleito]), [[cargo, ADAO]])
          assert.deepEqual(await quemPreside(c.ig), [c.nome])
        }
        const fora = await igrejaCom('CompostoFora')
        await ataNova(fora, [
          { cargo: 'Presidente', pessoa_id: pessoa[fora.pastor] },
          ...['1º Vice-presidente', 'Presidente de honra', 'Presidente do Conselho Fiscal'].map((cargo) => ({ cargo, nome: ADAO })),
        ])
        assert.deepEqual(await linhas(fora.ig), [])
      })

      it('com quem tem o acesso num cargo assim, não fecha: só o cargo escrito como presidente confirma', async () => {
        const c = await cenario('CompostoDele')
        await ataNova(c, [{ cargo: 'Presidente e Pastor Titular', pessoa_id: pessoa[c.pastor] }])
        assert.equal((await pendencias(c.ig)).length, 1)
      })

      it('a ata com o "Presidente" e um cargo composto, os dois de outras pessoas: a pergunta mostra o "Presidente"', async () => {
        const c = await igrejaCom('CompostoOrdem')
        await ataNova(c, [{ cargo: 'Presidente do Conselho', nome: 'Outro Fictício do Conselho' }, { cargo: 'Presidente', nome: ADAO }])
        assert.deepEqual((await pendencias(c.ig)).map((d) => d.eleito), [ADAO])
      })
    })

    // -----------------------------------------------------------------
    // O mandato que ainda vai começar (importante 2 do portão): a ata é conferida no dia da posse, com quem tem o acesso nesse dia
    // -----------------------------------------------------------------
    describe('a ata do mandato que ainda vai começar', () => {
      const br = (d: string) => d.split('-').reverse().join('/')

      it('com outro presidente: antes da posse, nenhuma pergunta e nada a responder; no dia, ela abre com os 7 dias inteiros', async () => {
        for (const pelaIgreja of [false, true]) {
          const c = await igrejaCom(`Seguinte${pelaIgreja}`)
          const doc = await ataNova(c, [{ cargo: 'Presidente e Pastor Titular', nome: ADAO }], { posseEm: 30, pelaIgreja })
          assert.equal(await espera(doc), somar(hoje, 30))
          await rotina()
          assert.deepEqual(await linhas(c.ig), [])
          await chegaAPosse(doc)
          assert.equal(await rotina(), 1)
          assert.deepEqual((await pendencias(c.ig)).map((d) => [d.documento_id, d.eleito, d.posse, d.prazo]), [[doc, ADAO, hoje, somar(hoje, 7)]])
          assert.deepEqual(await quemPreside(c.ig), [c.nome])
          // respondida, não volta na noite seguinte
          await continua(secretaria, (await pendencias(c.ig))[0].id)
          assert.equal(await espera(doc), null)
          assert.equal(await rotina(), 0)
          assert.deepEqual((await linhas(c.ig)).map((l) => l.acerto), ['continua'])
        }
      })

      it('a pergunta de hoje segue com as respostas dela, e a do próximo mandato abre no dia, com quem tem o acesso nesse dia', async () => {
        const c = await cenario('SeguinteTroca')
        const antes = await pendencias(c.ig)
        const doc = await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }], { posseEm: 30 })
        assert.deepEqual(await pendencias(c.ig), antes)
        // hoje, a igreja troca o presidente: a pergunta de hoje se acerta, e a ata do próximo mandato continua esperando
        const outro = await ministro('outro.seguinte@quem-preside.local', 'Presidente Fictício do Meio', c.ig)
        await presidir(c.pastor, c.ig, false)
        await presidir(outro, c.ig, true)
        assert.deepEqual((await linhas(c.ig)).map((l) => l.acerto), ['mudou'])
        await chegaAPosse(doc)
        await rotina()
        assert.deepEqual((await pendencias(c.ig)).map((d) => [d.eleito, d.quem_tem]), [[ADAO, 'Presidente Fictício do Meio']])
      })

      it('quem tomou posse já tem o acesso no dia: nada abre', async () => {
        const c = await igrejaCom('SeguintePronto')
        const novo = await ministro('novo.seguinte@quem-preside.local', 'Presidente Fictício Seguinte', c.ig)
        const doc = await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[novo] }], { posseEm: 30 })
        await presidir(c.pastor, c.ig, false)
        await presidir(novo, c.ig, true)
        await chegaAPosse(doc)
        await rotina()
        assert.deepEqual(await linhas(c.ig), [])
      })

      it('com o mesmo presidente: a pergunta de hoje só fecha no dia da posse, pela rotina, com a ata de onde veio, e não em nome de quem a conferiu', async () => {
        const c = await cenario('SeguinteMesmo')
        const doc = await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }], { posseEm: 30 })
        await rotina()
        assert.equal((await pendencias(c.ig)).length, 1)
        await chegaAPosse(doc)
        await rotina()
        assert.deepEqual((await linhas(c.ig)).map((l) => [l.acerto, l.acertada_por, l.motivo_acerto]), [
          ['continua', null, `Pela rotina do dia da posse: a ata da diretoria conferida em ${br(hoje)}, com posse em ${br(hoje)}, confirma quem já tinha o acesso.`],
        ])
      })

      it('a dúvida que chegou depois de a ata ser conferida, nova ou na pergunta já aberta: a rotina não fecha, fica para a secretaria', async () => {
        for (const jaAberta of [false, true]) {
          const c = jaAberta ? await cenario('SeguinteDepois') : await igrejaCom('SeguinteDepois')
          const doc = await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }], { posseEm: 30 })
          await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }])
          const antes = await pendencias(c.ig)
          assert.deepEqual(antes.map((d) => d.eleito), [ADAO])
          await chegaAPosse(doc)
          assert.equal(await rotina(), 1)
          assert.deepEqual(await pendencias(c.ig), antes, `já aberta: ${jaAberta}`)
          assert.equal(await espera(doc), null)
          await continua(secretaria, antes[0].id)
        }
      })

      it('duas atas esperando a mesma posse, a de outro presidente e a de quem tem o acesso: a pergunta abre no dia e fica para a secretaria', async () => {
        const c = await igrejaCom('SeguinteDuas')
        const docs = [await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }], { posseEm: 30 }), await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }], { posseEm: 30 })]
        for (const d of docs) await chegaAPosse(d)
        assert.equal(await rotina(), 2)
        assert.deepEqual((await pendencias(c.ig)).map((d) => d.eleito), [ADAO])
      })

      it('a ata arquivada antes da posse: a rotina passa por cima', async () => {
        const c = await igrejaCom('SeguinteArquivada')
        const doc = await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }], { posseEm: 30 })
        await db.query('update public.igreja_documentos set arquivado_em = now() where id = $1', [doc])
        await chegaAPosse(doc)
        assert.equal(await rotina(), 0)
        assert.deepEqual(await linhas(c.ig), [])
      })

      it('dois presidentes na mesma ata, um agora e outro depois: cada posse no seu dia', async () => {
        const c = await igrejaCom('SeguinteDois')
        const doc = await mandarAta(secretaria, c.ig, [linhaDe({ cargo: 'Presidente', nome: ADAO }, -1), linhaDe({ cargo: 'Presidente', nome: 'Eva Fictícia da Ata' }, 30)], true)
        assert.deepEqual((await pendencias(c.ig)).map((d) => d.eleito), [ADAO])
        assert.equal(await espera(doc), somar(hoje, 30))
        await chegaAPosse(doc)
        await rotina()
        assert.deepEqual((await pendencias(c.ig)).map((d) => [d.eleito, d.posse]), [['Eva Fictícia da Ata', hoje]])
      })

      it('a falha numa igreja não para as outras: a ata dela espera a noite seguinte, e o administrador técnico e a secretaria são avisados', async () => {
        const avisos = async () =>
          (await db.query<{ p: string; titulo: string; texto: string }>("select pessoa_id as p, titulo, texto from public.notificacoes where chave = 'quem-preside-falhou:' || $1", [hoje])).rows
        const admin = await criarUsuario(db, 'admin@quem-preside.local', 'Administrador Técnico Fictício')
        await darPerfil(db, admin, 'admin_tecnico')
        pessoa[admin] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [admin])).id
        await rotina()
        assert.deepEqual(await avisos(), [])
        const [ruim, boa] = [await igrejaCom('FalhaRuim'), await igrejaCom('FalhaBoa')]
        const docs = [await ataNova(ruim, [{ cargo: 'Presidente', nome: ADAO }], { posseEm: 30 }), await ataNova(boa, [{ cargo: 'Presidente', nome: ADAO }], { posseEm: 30 })]
        for (const d of docs) await chegaAPosse(d)
        await db.exec(`create function interno.falha_de_mentira() returns trigger language plpgsql as $$ begin if new.igreja_id = '${ruim.ig}' then raise exception 'falha de mentira'; end if; return new; end; $$;
          create function interno.falha_do_aviso() returns trigger language plpgsql as $$ begin raise exception 'falha de mentira'; end; $$;
          create trigger falha_de_mentira before insert on public.duvidas_quem_preside for each row execute function interno.falha_de_mentira();`)
        try {
          // o aviso também falha: o que a rotina conferiu fica
          await db.exec(`create trigger falha_do_aviso before insert on public.notificacoes for each row when (new.chave like 'quem-preside-falhou:%') execute function interno.falha_do_aviso()`)
          assert.equal(await rotina(), 1)
          assert.equal((await pendencias(boa.ig)).length, 1)
          assert.deepEqual(await avisos(), [])
          await db.exec('drop trigger falha_do_aviso on public.notificacoes')
          assert.equal(await rotina(), 0)
          // de novo no mesmo dia: não repete o aviso
          assert.equal(await rotina(), 0)
          const recebidos = await avisos()
          const quem = recebidos.map((a) => a.p)
          assert.equal(new Set(quem).size, quem.length)
          assert.ok(quem.includes(pessoa[admin]) && quem.includes(pessoa[secretaria]) && !quem.includes(pessoa[tesouraria]))
          assert.deepEqual([...new Set(recebidos.map((a) => `${a.titulo} | ${a.texto}`))], [
            'A conferência de quem preside falhou | No dia da posse, o sistema confere pela ata da diretoria quem preside a igreja. Hoje, isso falhou com 1 ata. Ele tenta de novo na próxima madrugada. O administrador técnico confere o erro; enquanto isso, a pergunta "Quem preside a igreja?" pode não ter aparecido.',
          ])
        } finally {
          await db.exec('drop trigger falha_de_mentira on public.duvidas_quem_preside; drop function interno.falha_de_mentira(); drop function interno.falha_do_aviso() cascade;')
        }
        assert.deepEqual([(await pendencias(ruim.ig)).length, (await pendencias(boa.ig)).length], [0, 1])
        assert.equal(await rotina(), 1)
        assert.equal((await pendencias(ruim.ig)).length, 1)
      })

      it('a rotina é só do banco: não se chama de fora', async () => {
        for (const quem of [secretaria, null]) await assert.rejects(chamar(quem, 'select interno.conferir_quem_preside_na_posse()'), erroComCodigo('42501'))
      })
    })

    // -----------------------------------------------------------------
    // #261: a eleição parcial mandada antes da posse espera o dia dela
    // -----------------------------------------------------------------
    describe('#261: a eleição parcial conferida antes da posse', () => {
      const br = (d: string) => d.split('-').reverse().join('/')
      const ESPERA = (quem: string, posse: string) =>
        `O acesso de presidente da igreja continua com ${quem}: pela ata, não dá para saber se quem preside a igreja vai mudar na posse, em ${br(posse)}. Se mudar, peça à secretaria do COMEP que passe o acesso a partir desse dia.`

      it('antes da posse, nenhuma pergunta e nada a responder; no dia, ela abre com os 7 dias inteiros; o acesso não muda', async () => {
        for (const pelaFicha of [false, true]) {
          const c = await cenario(`ParcialEspera${pelaFicha}`, { posseEm: 30, pelaFicha })
          assert.equal(await espera(c.parcial), somar(hoje, 30))
          await rotina()
          assert.deepEqual(await linhas(c.ig), [])
          const aviso = await avisoDaParcial(c.pastor)
          assert.ok(aviso.includes(ESPERA(c.nome, somar(hoje, 30))), aviso)
          await chegaAPosse(c.parcial)
          assert.equal(await rotina(), 1)
          assert.deepEqual((await pendencias(c.ig)).map((d) => [d.documento_id, d.cargo, d.eleito, d.quem_tem, d.posse, d.prazo]), [[c.parcial, 'Presidente', c.nome, c.nome, hoje, somar(hoje, 7)]])
          assert.deepEqual(await ehParcial(c.ig), [true])
          assert.deepEqual(await quemPreside(c.ig), [c.nome])
          // respondida, não volta na noite seguinte
          await continua(secretaria, (await pendencias(c.ig))[0].id)
          assert.equal(await espera(c.parcial), null)
          assert.equal(await rotina(), 0)
          assert.deepEqual((await linhas(c.ig)).map((l) => l.acerto), ['continua'])
        }
      })

      it('com a posse de hoje ou já passada, nada espera; a de outro cargo também não', async () => {
        for (const o of [{ posseEm: 0 }, { posseEm: -2 }, { posseEm: 30, sai: 'Tesoureiro', eleito: 'Tesoureiro Novo Fictício' }]) {
          const c = await cenario(`ParcialAgora${o.posseEm}`, o)
          assert.equal(await espera(c.parcial), null)
          assert.equal((await pendencias(c.ig)).length, o.sai ? 0 : 1)
          await rotina()
          assert.equal((await linhas(c.ig)).length, o.sai ? 0 : 1)
        }
      })

      it('a pergunta que já estava aberta segue com as respostas dela; o "Continua com ..." dado cedo não esconde a da posse', async () => {
        const c = await igrejaCom('ParcialAberta')
        const ata = await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }], { posseEm: -5 })
        const antes = await pendencias(c.ig)
        const parcial = await mandarAta(secretaria, c.ig, [{ ...linhaDe({ cargo: 'Presidente', nome: c.nome }, 30), substitui_id: await linhaAtual(c.ig, 'Presidente') }], true, { recompoe_id: ata })
        assert.deepEqual(await pendencias(c.ig), antes)
        await continua(secretaria, antes[0].id)
        await chegaAPosse(parcial)
        await rotina()
        assert.deepEqual((await linhas(c.ig)).map((l) => l.acerto), ['continua', null])
        assert.deepEqual((await pendencias(c.ig)).map((d) => [d.documento_id, d.prazo]), [[parcial, somar(hoje, 7)]])
      })

      it('no dia, com outra pergunta aberta: é a mesma pendência, com a posse mais nova e o prazo que vence antes', async () => {
        const c = await igrejaCom('ParcialJunta')
        const ata = await ataNova(c, [{ cargo: 'Presidente', nome: ADAO }], { posseEm: -5 })
        const [antes] = await pendencias(c.ig)
        const parcial = await mandarAta(secretaria, c.ig, [{ ...linhaDe({ cargo: 'Presidente', nome: c.nome }, 30), substitui_id: await linhaAtual(c.ig, 'Presidente') }], true, { recompoe_id: ata })
        await chegaAPosse(parcial)
        await rotina()
        assert.deepEqual((await pendencias(c.ig)).map((d) => [d.id, d.documento_id, d.eleito, d.posse, d.prazo]), [[antes.id, parcial, c.nome, hoje, antes.prazo]])
      })

      /** A ata com dois cargos de presidente, os dois de quem tem o acesso, e o eleito já tesoureiro dela. */
      const doisCargos = async (rotulo: string) => {
        const c = await igrejaCom(rotulo)
        const novo = await ministro(`novo.${rotulo.toLowerCase()}@quem-preside.local`, `Eleito Fictício ${rotulo}`, c.ig)
        const meu = { pessoa_id: pessoa[c.pastor] }
        const ata = await mandarAta(secretaria, c.ig, [{ cargo: 'Presidente', ...meu }, { cargo: 'Presidente da Diretoria', ...meu }, { cargo: 'Tesoureiro', pessoa_id: pessoa[novo] }].map((l) => linhaDe(l, -100)), true)
        const eleger = async (eleitos: Linha[]) => {
          const membros: Membro[] = []
          for (const l of eleitos) membros.push({ ...linhaDe(l, 30), substitui_id: await linhaAtual(c.ig, l.cargo) })
          return mandarAta(secretaria, c.ig, membros, true, { recompoe_id: ata })
        }
        return { ...c, novo, eleger }
      }

      it('no dia, quem tomou posse já tem o acesso: nada abre; se ainda não tem, abre', async () => {
        for (const marcou of [true, false]) {
          const c = await doisCargos(`ParcialPronto${marcou}`)
          const parcial = await c.eleger([{ cargo: 'Presidente', pessoa_id: pessoa[c.novo] }])
          assert.equal(await espera(parcial), somar(hoje, 30))
          if (marcou) {
            await presidir(c.pastor, c.ig, false)
            await presidir(c.novo, c.ig, true)
          }
          await chegaAPosse(parcial)
          assert.equal(await rotina(), 1)
          assert.equal((await linhas(c.ig)).length, marcou ? 0 : 1)
        }
      })

      it('dois presidentes eleitos, quem tem o acesso e outro: a pergunta abre no dia', async () => {
        const c = await doisCargos('ParcialDois')
        const parcial = await c.eleger([{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }, { cargo: 'Presidente da Diretoria', nome: ADAO }])
        assert.deepEqual(await linhas(c.ig), [])
        await chegaAPosse(parcial)
        await rotina()
        assert.equal((await pendencias(c.ig)).length, 1)
      })

      // refeita no dia, a conta diria que o acesso passa ao eleito ligado ao cadastro, ou que sai de quem o tem: nenhum dos dois acontece
      it('a igreja trocou o presidente enquanto a ata esperava: no dia, a pergunta é sobre quem tem o acesso agora, e ele não muda sozinho', async () => {
        for (const ligado of [true, false]) {
          const c = await doisCargos(`ParcialTroca${ligado}`)
          const parcial = await c.eleger([ligado ? { cargo: 'Presidente', pessoa_id: pessoa[c.novo] } : { cargo: 'Presidente', nome: ADAO }])
          const outro = await ministro(`outro.parcial${ligado}@quem-preside.local`, 'Carlos Pereira de Mentira', c.ig)
          // o segundo cargo de presidente também saiu: quem tinha o acesso deixou a diretoria
          await db.query("update public.igreja_diretoria set encerrado_em = $2 where igreja_id = $1 and cargo = 'Presidente da Diretoria'", [c.ig, somar(hoje, -1)])
          await presidir(c.pastor, c.ig, false)
          await presidir(outro, c.ig, true)
          await chegaAPosse(parcial)
          assert.equal((await um<{ e: string }>("select interno.acesso_na_parcial(d, false) ->> 'efeito' as e from public.igreja_documentos d where id = $1", [parcial])).e, ligado ? 'passa' : 'sai')
          await rotina()
          assert.deepEqual(await quemPreside(c.ig), ['Carlos Pereira de Mentira'])
          assert.deepEqual((await pendencias(c.ig)).map((d) => [d.eleito, d.quem_tem]), [[ligado ? `Eleito Fictício ParcialTroca${ligado}` : ADAO, 'Carlos Pereira de Mentira']])
        }
      })

      // o portão de 30/12/2026 (F-1): a conta refeita no dia não achava cargo de quem recebeu o acesso no intervalo, e a dúvida sumia calada
      it('o cargo trocado não tem o nome de presidente ("Pastor titular"), e o acesso passou a outro no intervalo: no dia, a pergunta abre', async () => {
        for (const [rotulo, noIntervalo, abre] of [
          ['TitularOutro', 'outro', true],
          // quem recebeu o acesso preside também pela ata, noutro cargo: a parcial continua sem resposta
          ['TitularDaAta', 'daAta', true],
          ['TitularEleito', 'eleito', false],
        ] as const) {
          const c = await igrejaCom(rotulo)
          const [eleito, outro] = [await ministro(`eleito.${rotulo.toLowerCase()}@quem-preside.local`, `Eleito Fictício ${rotulo}`, c.ig), await ministro(`outro.${rotulo.toLowerCase()}@quem-preside.local`, `Outro Fictício ${rotulo}`, c.ig)]
          const ata = await mandarAta(
            secretaria,
            c.ig,
            [{ cargo: 'Tesoureiro', nome: 'Leigo Fictício da Ata' }, { cargo: 'Pastor titular', nome: c.nome }, ...(noIntervalo === 'daAta' ? [{ cargo: 'Presidente', pessoa_id: pessoa[outro] }] : [])].map((l) => linhaDe(l, -100)),
            true,
          )
          for (const d of await pendencias(c.ig)) await continua(secretaria, d.id)
          const deAntes = (await linhas(c.ig)).length
          // o tesoureiro, trocado na mesma parcial e antes na lista, não é quem a pergunta mostra
          const parcial = await mandarAta(
            secretaria,
            c.ig,
            [
              { ...linhaDe({ cargo: 'Tesoureiro', nome: 'Tesoureiro Novo Fictício' }, 30), substitui_id: await linhaAtual(c.ig, 'Tesoureiro') },
              { ...linhaDe({ cargo: 'Pastor titular', pessoa_id: pessoa[eleito] }, 30), substitui_id: await linhaAtual(c.ig, 'Pastor titular') },
            ],
            true,
            { recompoe_id: ata },
          )
          assert.equal(await espera(parcial), somar(hoje, 30), rotulo)
          const novo = noIntervalo === 'eleito' ? eleito : outro
          await presidir(c.pastor, c.ig, false)
          await presidir(novo, c.ig, true)
          await chegaAPosse(parcial)
          assert.equal(await rotina(), 1)
          const nome = `${noIntervalo === 'eleito' ? 'Eleito' : 'Outro'} Fictício ${rotulo}`
          assert.deepEqual(
            (await pendencias(c.ig)).map((d) => [d.documento_id, d.cargo, d.eleito, d.quem_tem, d.posse, d.prazo]),
            abre ? [[parcial, 'Pastor titular', `Eleito Fictício ${rotulo}`, nome, hoje, somar(hoje, 7)]] : [],
            rotulo,
          )
          assert.equal((await linhas(c.ig)).length, deAntes + (abre ? 1 : 0), rotulo)
          assert.deepEqual(await quemPreside(c.ig), [nome])
        }
      })

      it('acrescentar cargo: à parcial, o banco recusa; à ata dela, no intervalo, a pergunta abre no dia do mesmo jeito', async () => {
        const c = await cenario('ParcialCargo', { cargoDele: 'Pastor titular', ligado: false, eleito: 'Eleito Fictício ParcialCargo', posseEm: 30 })
        const acrescentar = (doc: string) =>
          chamar(secretaria, 'select public.acrescentar_cargos($1, $2::jsonb)', [doc, JSON.stringify({ pela_secretaria: true, diretoria: [linhaDe({ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }, -1)] })])
        await assert.rejects(acrescentar(c.parcial), /Os cargos se acrescentam à ata da diretoria já conferida/)
        // agora, quem tem o acesso é presidente pela ata, ligado ao cadastro
        await acrescentar(c.ata)
        assert.equal(await espera(c.parcial), somar(hoje, 30))
        await chegaAPosse(c.parcial)
        assert.equal(await rotina(), 1)
        assert.deepEqual((await pendencias(c.ig)).map((d) => [d.documento_id, d.eleito, d.quem_tem]), [[c.parcial, 'Eleito Fictício ParcialCargo', c.nome]])
      })

      it('a posse corrigida por outra parcial, que troca o eleito da que espera: cada uma abre no seu dia, e a resposta da primeira não esconde a segunda', async () => {
        for (const cargo of ['Pastor titular', 'Presidente']) {
          const c = await cenario(`ParcialCorrigida${cargo.slice(0, 3)}`, { cargoDele: cargo, ligado: cargo === 'Presidente', eleito: cargo === 'Presidente' ? undefined : 'Eleito Fictício Corrigido', posseEm: 30 })
          const eleito = cargo === 'Presidente' ? c.nome : 'Eleito Fictício Corrigido'
          // conferida, a parcial não muda: conferir de novo é recusado, e a data só se corrige com outra ata
          await assert.rejects(conferir(secretaria, c.parcial), /Este documento já foi conferido/)
          const corrigida = await mandarAta(c.pastor, c.ig, [{ ...linhaDe({ cargo, nome: eleito }, 45), substitui_id: await linhaAtual(c.ig, cargo) }], false, { recompoe_id: c.ata })
          const [acesso] = ((await chamar(secretaria, 'select public.acesso_ao_aceitar_parcial($1) as a', [corrigida])).rows as { a: Record<string, string>[] }[])[0].a
          assert.deepEqual(acesso, { efeito: 'duvida', de: c.nome, para: eleito, posse_por_vir: somar(hoje, 45) }, cargo)
          await conferir(secretaria, corrigida)
          const aviso = await avisoDaParcial(c.pastor)
          assert.ok(aviso.includes(ESPERA(c.nome, somar(hoje, 45))), aviso)
          assert.deepEqual([await espera(c.parcial), await espera(corrigida)], [somar(hoje, 30), somar(hoje, 45)], cargo)
          assert.deepEqual(await linhas(c.ig), [])
          for (const [doc, dias] of [[c.parcial, 30], [corrigida, 45]] as const) {
            // para a segunda, a primeira também já tem 15 dias
            if (doc === corrigida) await chegaAPosse(c.parcial, 15)
            await chegaAPosse(doc, dias)
            assert.equal(await rotina(), 1, cargo)
            const [d, ...resto] = await pendencias(c.ig)
            assert.deepEqual([d?.documento_id, d?.eleito, d?.prazo, resto], [doc, eleito, somar(hoje, 7), []], cargo)
            await continua(secretaria, d.id)
          }
          assert.deepEqual(await quemPreside(c.ig), [c.nome])
        }
      })

      it('duas parciais esperando na mesma igreja, de cargos diferentes: cada uma no seu dia; no mesmo dia, uma pergunta só', async () => {
        for (const juntas of [false, true]) {
          const c = await igrejaCom(`ParcialDuas${juntas}`)
          const ata = await mandarAta(secretaria, c.ig, [{ cargo: 'Presidente', nome: c.nome }, { cargo: 'Pastor titular', nome: c.nome }].map((l) => linhaDe(l, -100)), true)
          const eleger = async (cargo: string, nome: string, posseEm: number) =>
            mandarAta(secretaria, c.ig, [{ ...linhaDe({ cargo, nome }, posseEm), substitui_id: await linhaAtual(c.ig, cargo) }], true, { recompoe_id: ata })
          const primeira = await eleger('Presidente', ADAO, 30)
          const segunda = await eleger('Pastor titular', 'Eva Fictícia da Ata', 45)
          assert.deepEqual([await espera(primeira), await espera(segunda)], [somar(hoje, 30), somar(hoje, 45)])
          assert.deepEqual(await linhas(c.ig), [])
          await chegaAPosse(primeira)
          if (juntas) await chegaAPosse(segunda, 45)
          assert.equal(await rotina(), juntas ? 2 : 1)
          if (!juntas) {
            const [d] = await pendencias(c.ig)
            assert.deepEqual([d.documento_id, d.eleito], [primeira, ADAO])
            await continua(secretaria, d.id)
            await chegaAPosse(segunda, 45)
            assert.equal(await rotina(), 1)
            assert.deepEqual((await pendencias(c.ig)).map((x) => [x.documento_id, x.eleito, x.prazo]), [[segunda, 'Eva Fictícia da Ata', somar(hoje, 7)]])
          }
          assert.equal((await pendencias(c.ig)).length, 1)
          assert.deepEqual(await quemPreside(c.ig), [c.nome])
        }
      })

      // o portão de 30/12/2026 (F-3)
      it('com duas posses na mesma parcial, a página de conferir recebe o dia que o banco vai esperar, e só quando ele ainda vem', async () => {
        for (const posseEm of [30, 0]) {
          const c = await igrejaCom(`ParcialPosses${posseEm}`)
          const ata = await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }], { posseEm: -100 })
          const parcial = await mandarAta(
            c.pastor,
            c.ig,
            [
              { ...linhaDe({ cargo: 'Tesoureiro', nome: 'Tesoureiro Novo Fictício' }, 0), substitui_id: await linhaAtual(c.ig, 'Tesoureiro') },
              { ...linhaDe({ cargo: 'Presidente', nome: c.nome }, posseEm), substitui_id: await linhaAtual(c.ig, 'Presidente') },
            ],
            false,
            { recompoe_id: ata },
          )
          const { a } = ((await chamar(secretaria, 'select public.acesso_ao_aceitar_parcial($1) as a', [parcial])).rows as { a: unknown[] }[])[0]
          await conferir(secretaria, parcial)
          const dia = await espera(parcial)
          assert.equal(dia, posseEm ? somar(hoje, 30) : null)
          assert.deepEqual(a, [{ efeito: 'duvida', de: c.nome, para: c.nome, ...(dia ? { posse_por_vir: dia } : {}) }])
          assert.equal((await linhas(c.ig)).length, dia ? 0 : 1)
        }
      })

      it('o que não abriria a pergunta na hora (o cargo era do "Filho", R5) também não fica esperando a posse', async () => {
        const pai = 'Davi Fictício da Espera'
        const c = await cenario('ParcialFilho', { nome: pai, ligado: false, outras: [{ cargo: 'Tesoureiro', nome: `${pai} Filho` }], sai: 'Tesoureiro', eleito: 'Tesoureiro Novo Fictício', posseEm: 30 })
        assert.equal(await espera(c.parcial), null)
        await chegaAPosse(c.parcial)
        assert.equal(await rotina(), 0)
        assert.deepEqual(await linhas(c.ig), [])
      })

      it('a igreja ficou sem ninguém com o acesso: nada abre, como na R4a, e o eleito ligado ao cadastro não o recebe sozinho', async () => {
        for (const ligado of [true, false]) {
          const c = await doisCargos(`ParcialVazia${ligado}`)
          const parcial = await c.eleger([ligado ? { cargo: 'Presidente', pessoa_id: pessoa[c.novo] } : { cargo: 'Presidente', nome: ADAO }])
          await presidir(c.pastor, c.ig, false)
          await chegaAPosse(parcial)
          assert.equal(await rotina(), 1)
          assert.deepEqual(await linhas(c.ig), [])
          assert.deepEqual(await quemPreside(c.ig), [])
        }
      })

      it('a parcial arquivada, a ata dela arquivada ou vencida, e outra ata da diretoria toda em vigor: nada abre no dia', async () => {
        const casos: [string, number, (c: { ig: string; ata: string; parcial: string; pastor: string }) => Promise<unknown>][] = [
          ['Arquivada', 0, (c) => db.query('update public.igreja_documentos set arquivado_em = now() where id = $1', [c.parcial])],
          ['AtaArquivada', 1, (c) => db.query('update public.igreja_documentos set arquivado_em = now() where id = $1', [c.ata])],
          ['AtaVencida', 1, (c) => db.query('update public.igreja_documentos set valido_ate = $2 where id = $1', [c.ata, somar(hoje, -1)])],
          ['OutraAta', 1, (c) => ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }])],
        ]
        for (const [rotulo, conferidas, mudar] of casos) {
          const c = await cenario(`Parcial${rotulo}`, { posseEm: 30 })
          await mudar(c)
          await chegaAPosse(c.parcial)
          assert.equal(await rotina(), conferidas, rotulo)
          assert.deepEqual(await linhas(c.ig), [], rotulo)
          assert.equal(await rotina(), 0, rotulo)
        }
      })

      it('a outra ata que ainda não está em vigor não atrapalha: a parcial abre no dia dela', async () => {
        const c = await cenario('ParcialProxima', { posseEm: 30 })
        await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }], { posseEm: 60 })
        await chegaAPosse(c.parcial)
        await rotina()
        assert.deepEqual((await pendencias(c.ig)).map((d) => d.documento_id), [c.parcial])
      })

      it('a pergunta aberta antes desta mudança, com a posse por vir, fica como está: a mesma, com o mesmo prazo, e a rotina não mexe nela', async () => {
        const daqui = { db, secretaria, presidencia, tesouraria }
        db = await criarBanco({ antesDe: MIGRACAO_261 })
        try {
          await criarAsPessoas()
          const c = await cenario('ParcialDeAntes', { posseEm: 30 })
          const antes = await pendencias(c.ig)
          assert.deepEqual(antes.map((d) => [d.posse, d.prazo]), [[somar(hoje, 30), somar(hoje, 37)]])
          await aplicarMigracao(db, MIGRACAO_261)
          assert.equal(await rotina(), 0)
          assert.deepEqual(await pendencias(c.ig), antes)
          assert.equal(await espera(c.parcial), null)
          await continua(secretaria, antes[0].id)
          assert.deepEqual(await pendencias(c.ig), [])
        } finally {
          await db.close()
          ;({ db, secretaria, presidencia, tesouraria } = daqui)
        }
      })

      // -------------------------------------------------------------
      // O portão de 31/12/2026: cada posse no seu dia, também na ata corrigida que chega tarde
      // -------------------------------------------------------------
      /** Passam os dias na igreja inteira: as posses das parciais, as vésperas de quem saiu, os dias esperados e as perguntas. */
      const passam = async (ig: string, dias: number) => {
        // numa instrução só: a linha trocada por outra tem a posse e a véspera, e o banco compara as duas
        await db.query(
          `update public.igreja_diretoria g
           set inicio = case when d.recompoe_id is null then g.inicio else g.inicio - $2::int end, encerrado_em = g.encerrado_em - $2::int
           from public.igreja_documentos d where d.id = g.documento_id and d.igreja_id = $1`,
          [ig, dias],
        )
        await db.query('update public.igreja_documentos set valido_de = valido_de - $2::int, conferir_quem_preside_em = conferir_quem_preside_em - $2::int where igreja_id = $1 and recompoe_id is not null', [ig, dias])
        await db.query('update public.duvidas_quem_preside set posse = posse - $2::int, prazo = prazo - $2::int where igreja_id = $1', [ig, dias])
      }
      type Eleito = Linha & { posseEm: number }
      /** A igreja com a ata já conferida, sem pergunta aberta. */
      const comAta = async (rotulo: string, cargos: (quem: { id: string; nome: string }) => Linha[], nome?: string) => {
        const c = await igrejaCom(rotulo)
        if (nome) await db.query('update public.pessoas set nome = $2 where id = $1', [pessoa[c.pastor], nome])
        const quem = nome ?? c.nome
        const ata = await mandarAta(secretaria, c.ig, cargos({ id: pessoa[c.pastor], nome: quem }).map((l) => linhaDe(l, -100)), true)
        for (const d of await pendencias(c.ig)) await continua(secretaria, d.id)
        return { ...c, nome: quem, ata }
      }
      /** A igreja manda a parcial e a secretaria confere: o que a página de conferir recebeu e o que o aviso à igreja diz. */
      const eleger = async (c: { ig: string; ata: string; pastor: string }, eleitos: Eleito[]) => {
        const membros: Membro[] = []
        for (const { posseEm, ...l } of eleitos) membros.push({ ...linhaDe(l, posseEm), substitui_id: await linhaAtual(c.ig, l.cargo) })
        const doc = await mandarAta(c.pastor, c.ig, membros, false, { recompoe_id: c.ata })
        const { a } = ((await chamar(secretaria, 'select public.acesso_ao_aceitar_parcial($1) as a', [doc])).rows as { a: Record<string, string>[] }[])[0]
        await conferir(secretaria, doc)
        return { doc, tela: a, aviso: await avisoDaParcial(c.pastor) }
      }
      const abertas = async (ig: string) => (await pendencias(ig)).map((d) => [d.documento_id, d.cargo, d.eleito, d.posse, d.prazo])

      it('a posse corrigida por outra ata, conferida DEPOIS do dia da primeira: a pergunta abre no dia certo, respondida ou não a primeira', async () => {
        for (const cargo of ['Pastor titular', 'Presidente']) {
          for (const respondida of [true, false]) {
            const c = await comAta(`Tarde${cargo.slice(0, 3)}${respondida}`, ({ nome }) => [{ cargo, nome }, { cargo: 'Tesoureiro', nome: 'Leigo Fictício da Ata' }])
            // no cargo de presidente, a dúvida é o reeleito escrito à mão
            const eleito = cargo === 'Presidente' ? c.nome : 'Eleito Fictício Adiado'
            const primeira = await eleger(c, [{ cargo, nome: eleito, posseEm: 30 }])
            await passam(c.ig, 30)
            assert.equal(await rotina(), 1)
            assert.deepEqual(await abertas(c.ig), [[primeira.doc, cargo, eleito, hoje, somar(hoje, 7)]], cargo)
            if (respondida) await continua(secretaria, (await pendencias(c.ig))[0].id)

            // a posse foi adiada: a corrigida, e depois a corrigida da corrigida, chegam com o dia da primeira já passado
            let antes = primeira.doc
            for (const vez of [1, 2]) {
              const corrigida = await eleger(c, [{ cargo, nome: eleito, posseEm: 15 }])
              assert.deepEqual(corrigida.tela, [{ efeito: 'duvida', de: c.nome, para: eleito, posse_por_vir: somar(hoje, 15) }], `${cargo} ${vez}`)
              assert.ok(corrigida.aviso.includes(ESPERA(c.nome, somar(hoje, 15))), corrigida.aviso)
              assert.equal(await espera(corrigida.doc), somar(hoje, 15))
              // a pergunta que estava aberta é a mesma, e a resposta dela não esconde a do dia certo
              assert.deepEqual((await abertas(c.ig)).map(([doc]) => doc), respondida ? [] : [antes])
              if (!respondida) await continua(secretaria, (await pendencias(c.ig))[0].id)
              await passam(c.ig, 15)
              assert.equal(await rotina(), 1)
              assert.deepEqual(await abertas(c.ig), [[corrigida.doc, cargo, eleito, hoje, somar(hoje, 7)]], `${cargo} ${vez}`)
              if (respondida) await continua(secretaria, (await pendencias(c.ig))[0].id)
              antes = corrigida.doc
            }
            assert.deepEqual(await quemPreside(c.ig), [c.nome])
          }
        }
      })

      it('a corrigida que chega depois da própria posse abre na hora, com o prazo da posse; com o acesso já no eleito, nada', async () => {
        for (const comOEleito of [false, true]) {
          const c = await comAta(`TardePassada${comOEleito}`, ({ nome }) => [{ cargo: 'Pastor titular', nome }])
          const eleito = await ministro(`eleito.tardepassada${comOEleito}@quem-preside.local`, `Eleito Fictício TardePassada${comOEleito}`, c.ig)
          await eleger(c, [{ cargo: 'Pastor titular', pessoa_id: pessoa[eleito], posseEm: 30 }])
          await passam(c.ig, 30)
          await rotina()
          await continua(secretaria, (await pendencias(c.ig))[0].id)
          await passam(c.ig, 20)
          if (comOEleito) {
            await presidir(c.pastor, c.ig, false)
            await presidir(eleito, c.ig, true)
          }
          const corrigida = await eleger({ ...c, pastor: comOEleito ? eleito : c.pastor }, [{ cargo: 'Pastor titular', pessoa_id: pessoa[eleito], posseEm: -5 }])
          assert.equal(corrigida.tela.length, comOEleito ? 0 : 1)
          assert.equal(await espera(corrigida.doc), null)
          assert.deepEqual(await abertas(c.ig), comOEleito ? [] : [[corrigida.doc, 'Pastor titular', `Eleito Fictício TardePassada${comOEleito}`, somar(hoje, -5), somar(hoje, 2)]])
        }
      })

      it('a corrigida que chega depois do dia da primeira, com o acesso já em outro ministro: também abre no dia', async () => {
        const c = await comAta('TardeOutro', ({ nome }) => [{ cargo: 'Pastor titular', nome }])
        const outro = await ministro('outro.tardeoutro@quem-preside.local', 'Outro Fictício TardeOutro', c.ig)
        await eleger(c, [{ cargo: 'Pastor titular', nome: ADAO, posseEm: 30 }])
        await presidir(c.pastor, c.ig, false)
        await presidir(outro, c.ig, true)
        await passam(c.ig, 30)
        await rotina()
        await continua(secretaria, (await pendencias(c.ig))[0].id)
        const corrigida = await eleger({ ...c, pastor: outro }, [{ cargo: 'Pastor titular', nome: ADAO, posseEm: 15 }])
        await passam(c.ig, 15)
        await rotina()
        assert.deepEqual((await pendencias(c.ig)).map((d) => [d.documento_id, d.eleito, d.quem_tem]), [[corrigida.doc, ADAO, 'Outro Fictício TardeOutro']])
      })

      it('a primeira, com a pergunta aberta antes desta mudança: a corrigida que chega depois também abre no dia', async () => {
        const c = await comAta('TardeDeAntes', ({ nome }) => [{ cargo: 'Pastor titular', nome }])
        const { doc } = await eleger(c, [{ cargo: 'Pastor titular', nome: ADAO, posseEm: 0 }])
        // como a conferência de antes a deixou: só a pergunta, sem a marca na linha
        await db.query('update public.igreja_diretoria set decide_quem_preside = false where documento_id = $1', [doc])
        await continua(secretaria, (await pendencias(c.ig))[0].id)
        const corrigida = await eleger(c, [{ cargo: 'Pastor titular', nome: ADAO, posseEm: 15 }])
        await passam(c.ig, 15)
        await rotina()
        assert.deepEqual(await abertas(c.ig), [[corrigida.doc, 'Pastor titular', ADAO, hoje, somar(hoje, 7)]])
      })

      it('dois cargos que decidem, com posses diferentes, na mesma parcial: a pergunta abre em cada posse, em qualquer ordem da ata', async () => {
        const casos: [string, string, number, number][] = [
          ['CedoPrimeiro', 'Presidente da Diretoria', 15, 45],
          ['TardePrimeiro', 'Presidente da Diretoria', 45, 15],
          ['HojeEDepois', 'Presidente da Diretoria', 0, 30],
          ['DepoisEHoje', 'Presidente da Diretoria', 30, 0],
          // o segundo cargo não tem o nome de presidente: é o de quem tem o acesso
          ['TitularDepois', 'Pastor titular', 15, 45],
          ['TitularAntes', 'Pastor titular', 45, 15],
        ]
        for (const [rotulo, segundo, umEm, doisEm] of casos) {
          const c = await comAta(`Duas${rotulo}`, ({ nome }) => [{ cargo: 'Presidente', nome }, { cargo: segundo, nome: segundo === 'Pastor titular' ? nome : 'Outro Presidente Fictício' }, { cargo: 'Tesoureiro', nome: 'Leigo Fictício da Ata' }])
          const posses = [
            { cargo: 'Presidente', nome: 'Eleito Um Fictício', posseEm: umEm },
            { cargo: segundo, nome: 'Eleito Dois Fictício', posseEm: doisEm },
          ]
          // o tesoureiro, com a posse no meio, não decide nada
          const parcial = await eleger(c, [{ cargo: 'Tesoureiro', nome: 'Tesoureiro Novo Fictício', posseEm: 20 }, ...posses])
          const [cedo, tarde] = [...posses].sort((a, b) => a.posseEm - b.posseEm)
          assert.deepEqual(parcial.tela, [{ efeito: 'duvida', de: c.nome, para: cedo.nome, ...(cedo.posseEm ? { posse_por_vir: somar(hoje, cedo.posseEm) } : {}) }], rotulo)
          if (cedo.posseEm) assert.ok(parcial.aviso.includes(ESPERA(c.nome, somar(hoje, cedo.posseEm))), parcial.aviso)
          else assert.match(parcial.aviso, DUVIDA(c.nome))
          assert.equal(await espera(parcial.doc), somar(hoje, cedo.posseEm || tarde.posseEm), rotulo)
          let passados = 0
          for (const p of [cedo, tarde]) {
            if (p.posseEm > passados) {
              assert.deepEqual(await abertas(c.ig), [], rotulo)
              await passam(c.ig, p.posseEm - passados)
              passados = p.posseEm
              assert.equal(await rotina(), 1, rotulo)
            }
            assert.deepEqual(await abertas(c.ig), [[parcial.doc, p.cargo, p.nome, hoje, somar(hoje, 7)]], rotulo)
            assert.equal(await espera(parcial.doc), p === cedo ? somar(hoje, tarde.posseEm - cedo.posseEm) : null, rotulo)
            await continua(secretaria, (await pendencias(c.ig))[0].id)
          }
          assert.equal(await rotina(), 0)
          assert.deepEqual(await quemPreside(c.ig), [c.nome])
        }
      })

      it('dois cargos que decidem, com a mesma posse: uma pergunta só, sobre o cargo com o nome de presidente, mesmo com o outro primeiro na ata', async () => {
        for (const posseEm of [0, 30]) {
          const c = await comAta(`MesmaPosse${posseEm}`, ({ nome }) => [{ cargo: 'Pastor titular', nome }, { cargo: 'Presidente', nome }])
          const { doc, tela } = await eleger(c, [{ cargo: 'Pastor titular', nome: ADAO, posseEm }, { cargo: 'Presidente', nome: c.nome, posseEm }])
          assert.deepEqual(tela.map((a) => a.para), [c.nome])
          if (posseEm) {
            await passam(c.ig, posseEm)
            assert.equal(await rotina(), 1)
          }
          assert.deepEqual(await abertas(c.ig), [[doc, 'Presidente', c.nome, hoje, somar(hoje, 7)]])
          assert.equal(await espera(doc), null)
        }
      })

      it('a rotina que ficou dias sem rodar: a pergunta da posse perdida abre, e a posse seguinte continua esperando', async () => {
        const c = await comAta('Atrasada', ({ nome }) => [{ cargo: 'Presidente', nome }, { cargo: 'Presidente da Diretoria', nome: 'Outro Presidente Fictício' }])
        const { doc } = await eleger(c, [{ cargo: 'Presidente', nome: 'Eleito Um Fictício', posseEm: 15 }, { cargo: 'Presidente da Diretoria', nome: 'Eleito Dois Fictício', posseEm: 45 }])
        await passam(c.ig, 18)
        assert.equal(await rotina(), 1)
        assert.deepEqual(await abertas(c.ig), [[doc, 'Presidente', 'Eleito Um Fictício', somar(hoje, -3), somar(hoje, 4)]])
        assert.equal(await espera(doc), somar(hoje, 27))
      })

      it('a segunda parcial que só troca o tesoureiro eleito pela primeira não herda a dúvida do "Pastor titular"', async () => {
        for (const depoisDoDia of [false, true]) {
          const c = await comAta(`SoTesoureiro${depoisDoDia}`, ({ nome }) => [{ cargo: 'Pastor titular', nome }, { cargo: 'Tesoureiro', nome: 'Leigo Fictício da Ata' }])
          const primeira = await eleger(c, [{ cargo: 'Tesoureiro', nome: 'Tesoureiro Novo Fictício', posseEm: 30 }, { cargo: 'Pastor titular', nome: ADAO, posseEm: 30 }])
          assert.deepEqual(primeira.tela.map((a) => a.para), [ADAO])
          if (depoisDoDia) {
            await passam(c.ig, 30)
            await rotina()
          }
          const segunda = await eleger(c, [{ cargo: 'Tesoureiro', nome: 'Tesoureiro Certo Fictício', posseEm: 40 }])
          assert.deepEqual([segunda.tela, await espera(segunda.doc), segunda.aviso.includes('O acesso de presidente')], [[], null, false])
          if (!depoisDoDia) {
            await passam(c.ig, 30)
            assert.equal(await rotina(), 1)
          }
          assert.deepEqual((await abertas(c.ig)).map(([doc, cargo]) => [doc, cargo]), [[primeira.doc, 'Pastor titular']])
          await continua(secretaria, (await pendencias(c.ig))[0].id)
          await passam(c.ig, 40)
          assert.equal(await rotina(), 0)
          assert.deepEqual(await abertas(c.ig), [])
        }
      })

      it('o caso do "Filho" (R5) com a posse por vir: a tela e o aviso não prometem dia nenhum, porque nada abre', async () => {
        const pai = 'Davi Fictício do Aviso'
        const c = await comAta('FilhoTela', ({ nome }) => [{ cargo: 'Presidente', nome }, { cargo: 'Tesoureiro', nome: `${nome} Filho` }], pai)
        const { doc, tela, aviso } = await eleger(c, [{ cargo: 'Tesoureiro', nome: 'Tesoureiro Novo Fictício', posseEm: 30 }])
        assert.deepEqual(tela, [{ efeito: 'duvida', de: pai, para: 'Tesoureiro Novo Fictício' }])
        assert.match(aviso, DUVIDA(pai))
        assert.equal(await espera(doc), null)
        await passam(c.ig, 30)
        assert.equal(await rotina(), 0)
        assert.deepEqual(await abertas(c.ig), [])
      })

      it('o "Filho" preside noutro cargo, e o pai é reeleito, ligado ao cadastro: pela R5 nada muda, e nada abre nem espera', async () => {
        for (const posseEm of [0, 30]) {
          const pai = `Davi Fictício Reeleito ${posseEm}`
          const c = await comAta(`FilhoPreside${posseEm}`, ({ nome }) => [{ cargo: 'Presidente', nome }, { cargo: 'Presidente da Diretoria', nome: `${nome} Filho` }], pai)
          const { doc, tela } = await eleger(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor], posseEm }])
          assert.deepEqual(tela, [{ efeito: 'duvida', de: pai, para: pai }])
          assert.equal(await espera(doc), null)
          assert.deepEqual(await abertas(c.ig), [])
        }
      })

      it('o "Filho" trocado na mesma parcial, com outra posse: só o cargo do pai abre a pergunta', async () => {
        const pai = 'Davi Fictício das Duas Posses'
        const c = await comAta('FilhoJunto', ({ nome }) => [{ cargo: 'Presidente', nome }, { cargo: 'Tesoureiro', nome: `${nome} Filho` }], pai)
        const { doc } = await eleger(c, [{ cargo: 'Tesoureiro', nome: 'Tesoureiro Novo Fictício', posseEm: 15 }, { cargo: 'Presidente', nome: pai, posseEm: 30 }])
        assert.equal(await espera(doc), somar(hoje, 30))
        await passam(c.ig, 30)
        await rotina()
        assert.deepEqual((await abertas(c.ig)).map(([, cargo]) => cargo), ['Presidente'])
        assert.equal(await espera(doc), null)
      })

      it('o acesso passa ao ministro que era o tesoureiro, trocado na mesma parcial com a posse antes: a pergunta é sobre o "Pastor titular"', async () => {
        const c = await igrejaCom('ExTesoureiro')
        const outro = await ministro('outro.extesoureiro@quem-preside.local', 'Tesoureiro Antigo Fictício', c.ig)
        const ata = await mandarAta(secretaria, c.ig, [{ cargo: 'Tesoureiro', pessoa_id: pessoa[outro] }, { cargo: 'Pastor titular', nome: c.nome }].map((l) => linhaDe(l, -100)), true)
        for (const d of await pendencias(c.ig)) await continua(secretaria, d.id)
        const { doc } = await eleger({ ...c, ata }, [{ cargo: 'Tesoureiro', nome: 'Tesoureiro Novo Fictício', posseEm: 10 }, { cargo: 'Pastor titular', nome: ADAO, posseEm: 30 }])
        await presidir(c.pastor, c.ig, false)
        await presidir(outro, c.ig, true)
        await passam(c.ig, 30)
        assert.equal(await rotina(), 1)
        assert.deepEqual(await abertas(c.ig), [[doc, 'Pastor titular', ADAO, hoje, somar(hoje, 7)]])
      })

      it('o eleito presidente já com o acesso: a pergunta não abre por causa do tesoureiro, primeiro na ata e com a mesma posse', async () => {
        const c = await igrejaCom('EleitoPronto')
        const eleito = await ministro('eleito.pronto@quem-preside.local', 'Eleito Fictício Pronto', c.ig)
        const ata = await mandarAta(
          secretaria,
          c.ig,
          [{ cargo: 'Tesoureiro', nome: 'Leigo Fictício da Ata' }, { cargo: 'Presidente', nome: 'Presidente Antigo Fictício' }, { cargo: 'Secretário', pessoa_id: pessoa[c.pastor] }].map((l) => linhaDe(l, -100)),
          true,
        )
        for (const d of await pendencias(c.ig)) await continua(secretaria, d.id)
        const { doc } = await eleger({ ...c, ata }, [{ cargo: 'Tesoureiro', nome: 'Tesoureiro Novo Fictício', posseEm: 30 }, { cargo: 'Presidente', pessoa_id: pessoa[eleito], posseEm: 30 }])
        assert.equal(await espera(doc), somar(hoje, 30))
        await presidir(c.pastor, c.ig, false)
        await presidir(eleito, c.ig, true)
        await passam(c.ig, 30)
        assert.equal(await rotina(), 1)
        assert.deepEqual(await abertas(c.ig), [])
      })

      it('o presidente eleito já tem o acesso, e o "Pastor titular" dele vai a outro no mesmo dia: a ata confirma quem preside, e nada abre', async () => {
        const c = await comAta('Confirmado', ({ nome }) => [{ cargo: 'Pastor titular', nome }, { cargo: 'Presidente', nome }])
        const { doc } = await eleger(c, [{ cargo: 'Pastor titular', nome: ADAO, posseEm: 30 }, { cargo: 'Presidente', pessoa_id: pessoa[c.pastor], posseEm: 30 }])
        assert.equal(await espera(doc), somar(hoje, 30))
        await passam(c.ig, 30)
        assert.equal(await rotina(), 1)
        assert.deepEqual(await abertas(c.ig), [])
      })

      it('conferir a parcial na posse é só do banco: não se chama de fora', async () => {
        const c = await cenario('ParcialFora', { posseEm: 30 })
        for (const quem of [secretaria, c.pastor, null]) {
          await assert.rejects(chamar(quem, 'select interno.conferir_parcial_na_posse(d) from public.igreja_documentos d where d.id = $1', [c.parcial]), erroComCodigo('42501'))
        }
      })
    })

    it('a ata recusada ou esperando a conferência não mexe em nada', async () => {
      const c = await igrejaCom('Recusada')
      const doc = await mandarAta(c.pastor, c.ig, [linhaDe({ cargo: 'Presidente', nome: ADAO }, -1)], false)
      assert.deepEqual(await linhas(c.ig), [])
      await chamar(secretaria, "select public.conferir_documento_igreja($1, false, 'Ata ilegível.')", [doc])
      assert.deepEqual(await linhas(c.ig), [])
    })

    it('conferir quem preside pela ata é só do banco: não se chama de fora', async () => {
      const c = await igrejaCom('Fora')
      const doc = await ataNova(c, [{ cargo: 'Presidente', pessoa_id: pessoa[c.pastor] }])
      for (const quem of [secretaria, c.pastor, null]) {
        await assert.rejects(chamar(quem, 'select interno.conferir_quem_preside(d) from public.igreja_documentos d where d.id = $1', [doc]), erroComCodigo('42501'))
      }
    })
  })

  // -------------------------------------------------------------------
  // Quem vê e quem mexe
  // -------------------------------------------------------------------
  describe('só a secretaria e a presidência do COMEP veem; ninguém mexe direto na tabela', () => {
    it('a lista: a secretaria vê todas (ou as de uma igreja); os outros recebem o mesmo erro', async () => {
      const a = await cenario('ListaA')
      const b = await cenario('ListaB')
      const todas = (await pendencias()).map((d) => d.igreja_id)
      assert.ok(todas.includes(a.ig) && todas.includes(b.ig))
      assert.deepEqual((await pendencias(a.ig)).map((d) => d.igreja_id), [a.ig])
      const ministroComum = await ministro('ministro.lista@quem-preside.local', 'Ministro Fictício Lista', a.ig)
      for (const quem of [a.pastor, ministroComum, tesouraria]) {
        for (const ig of [a.ig, null, '00000000-0000-4000-8000-000000000000']) {
          await assert.rejects(pendencias(ig, quem), (e: Error & { code?: string }) => {
            assert.equal(`${e.code} ${e.message}`, '42501 Só a secretaria ou a presidência do COMEP veem quem preside as igrejas.')
            return true
          })
        }
      }
      await assert.rejects(pendencias(a.ig, null as unknown as string), erroComCodigo('42501'))
    })

    it('a lista em ordem de prazo, só as abertas e das igrejas que não saíram', async () => {
      const tarde = await cenario('OrdemTarde', { posseEm: -1 })
      const cedo = await cenario('OrdemCedo', { posseEm: -30 })
      const saiu = await cenario('OrdemSaiu', { posseEm: -40 })
      await db.query('update public.igrejas set arquivado_em = now() where id = $1', [saiu.ig])
      const ordem = (await pendencias()).map((d) => d.igreja_id).filter((id) => [tarde.ig, cedo.ig, saiu.ig].includes(id))
      assert.deepEqual(ordem, [cedo.ig, tarde.ig])
    })

    it('direto na tabela: a secretaria lê, mas não cria, não muda e não apaga; os outros não leem nada', async () => {
      const { ig, pastor } = await cenario('Tabela')
      const [d] = await pendencias(ig)
      assert.equal((await chamar(secretaria, 'select id from public.duvidas_quem_preside where id = $1', [d.id])).rows.length, 1)
      for (const quem of [pastor, tesouraria]) {
        assert.equal((await chamar(quem, 'select id from public.duvidas_quem_preside where id = $1', [d.id])).rows.length, 0)
      }
      await assert.rejects(chamar(null, 'select id from public.duvidas_quem_preside'), erroComCodigo('42501'))
      for (const quem of [secretaria, presidencia, pastor]) {
        await assert.rejects(chamar(quem, "update public.duvidas_quem_preside set acerto = 'continua', acertada_em = now() where id = $1", [d.id]), erroComCodigo('42501'))
        await assert.rejects(chamar(quem, 'delete from public.duvidas_quem_preside where id = $1', [d.id]), erroComCodigo('42501'))
        await assert.rejects(
          chamar(quem, 'insert into public.duvidas_quem_preside (igreja_id, documento_id, quem_tem_id, eleito_nome, cargo, posse, prazo) select igreja_id, documento_id, quem_tem_id, eleito_nome, cargo, posse, prazo from public.duvidas_quem_preside where id = $1', [d.id]),
          erroComCodigo('42501'),
        )
      }
      // nem o dono do banco apaga
      await assert.rejects(db.query('delete from public.duvidas_quem_preside where id = $1', [d.id]))
      assert.equal((await pendencias(ig)).length, 1)
    })

    it('abrir a pendência é só do banco: não se chama de fora', async () => {
      const { ig, parcial } = await cenario('Dentro')
      for (const quem of [secretaria, presidencia, null]) {
        await assert.rejects(
          chamar(quem, 'select interno.abrir_duvida_quem_preside(d, null) from public.igreja_documentos d where d.id = $1', [parcial]),
          erroComCodigo('42501'),
        )
      }
      assert.equal((await linhas(ig)).length, 1)
    })
  })
})

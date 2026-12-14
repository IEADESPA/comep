// A diretoria das igrejas: as correções da reconferência de 09/12/2026 (migração 20261209110000). Rodar: npm test
//   M4: a eleição parcial (a ata que recompõe a principal) não conta como "mandou a ata" na regularização: esperando a
//       conferência, não segura o bloqueio do perfil; recusada depois do prazo, não dá mais dias para mandar.
//   N1, N2 e N3: só o cargo de presidente da igreja passa o acesso de presidente na eleição parcial. O padrão do nome não
//       pega "Presidente da associação de jovens" nem o vice, e pega "Pastor-presidente" e "Diretor Presidente"; o banco
//       e a tela dão a mesma resposta. Quem preside e ocupa outro cargo também não perde o acesso pela parcial desse outro.
//   N4: o aviso da eleição parcial conferida diz quem deixou o acesso de presidente e para quem ele passou.
//   N8: recusado um de dois cargos que vieram juntos, a página que veio com eles fica na ata (o outro ainda pode valer).

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { ehCargoDePresidente } from '../../src/utilitarios/diretoria.ts'
import { como, criarBanco, criarUsuario, darPerfil, hojeEmBelem } from './ambiente.ts'

/** A data de N dias a partir de uma data aaaa-mm-dd. */
function somar(data: string, dias: number): string {
  return new Date(Date.parse(`${data}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)
}

type Membro = { cargo: string; pessoa_id?: string | null; nome?: string; inicio: string; fim: string; substitui_id?: string }
type Situacao = { situacao: string; vencidos: string[]; perfil_bloqueado: boolean; prazo_ate: string | null }

describe('A diretoria das igrejas: as correções da reconferência de 09/12/2026', () => {
  let db: PGlite
  let secretaria: string
  const pessoa: Record<string, string> = {}
  const hoje = hojeEmBelem()
  const posse = somar(hoje, -100)
  const fim = somar(hoje, 1300)
  let arquivos = 0

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const arquivo = async (quem: string, igreja: string) => {
    const caminho = `${igreja}/reconferencia-${++arquivos}.pdf`
    await chamar(quem, "insert into storage.objects (bucket_id, name) values ('igrejas', $1)", [caminho])
    return { caminho, nome: `ata-${arquivos}.pdf`, tamanho: 1000 }
  }
  const enviar = async (quem: string, igreja: string, dados: Record<string, unknown>) =>
    ((await chamar(quem, 'select public.enviar_documento_igreja($1, $2::jsonb) as id', [igreja, JSON.stringify({ partes: [await arquivo(quem, igreja)], ...dados })])).rows as { id: string }[])[0].id
  const mandarAta = (quem: string, igreja: string, diretoria: Membro[], pelaSecretaria: boolean, extra: Record<string, unknown> = {}) =>
    enviar(quem, igreja, { tipo: 'ata_diretoria', diretoria, pela_secretaria: pelaSecretaria, ...extra })
  const conferir = (quem: string, doc: string, aceito = true, motivo: string | null = null) =>
    chamar(quem, 'select public.conferir_documento_igreja($1, $2, $3)', [doc, aceito, motivo])
  const linhaDoCargo = async (ata: string, cargo: string) =>
    (await um<{ id: string }>('select id from public.igreja_diretoria where documento_id = $1 and cargo = $2 and arquivado_em is null', [ata, cargo])).id
  /** A eleição parcial de um cargo, mandada por quem preside e conferida pela secretaria. */
  const parcialConferida = async (quemManda: string, igreja: string, ata: string, cargo: string, eleito: Omit<Membro, 'cargo' | 'inicio' | 'fim'>) => {
    const p = await mandarAta(quemManda, igreja, [{ cargo, ...eleito, inicio: somar(hoje, -2), fim, substitui_id: await linhaDoCargo(ata, cargo) }], false, { recompoe_id: ata })
    await conferir(secretaria, p, true)
    return p
  }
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

  async function ministro(email: string, nome: string, igreja: string, presidente = false) {
    const usuario = await criarUsuario(db, email, nome)
    pessoa[usuario] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[usuario]])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, $3)', [pessoa[usuario], igreja, presidente])
    return usuario
  }
  /** A igreja nova (ativada hoje); `antiga`: ativada em 2020, para só a ata da diretoria contar na regularização. */
  async function igreja(nome: string, antiga = false) {
    return (
      await um<{ id: string }>("insert into public.igrejas (nome, natureza_juridica, ativada_em) values ($1, 'organizacao_religiosa', $2) returning id", [
        nome,
        antiga ? '2020-01-01' : hoje,
      ])
    ).id
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@reconferencia.local', 'Secretaria Fictícia da Reconferência')
    await darPerfil(db, secretaria, 'secretaria')
    pessoa[secretaria] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [secretaria])).id
  })

  // -------------------------------------------------------------------
  // M4: a eleição parcial não é "mandou a ata" na regularização
  // -------------------------------------------------------------------
  describe('M4: a eleição parcial não conta como a ata da diretoria mandada', () => {
    let ig: string
    let pastor: string
    let ata: string
    let parcial: string
    const venceEm = somar(hoje, 10)
    // a ata vence no dia +10: a igreja fica suspensa no +11, e o prazo para mandar a nova é o +40 (30 dias)
    const prazo = somar(hoje, 40)
    const situacao = async (dia: string) => (await um<{ s: Situacao }>('select interno.situacao_igreja($1, $2::date) as s', [ig, dia])).s

    before(async () => {
      ig = await igreja('Igreja Missão Fictícia M4', true)
      pastor = await ministro('pastor.m4@reconferencia.local', 'Presidente Fictício M4', ig, true)
      await enviar(secretaria, ig, { tipo: 'estatuto', pela_secretaria: true })
      await enviar(secretaria, ig, { tipo: 'cartao_cnpj', natureza: 'organizacao_religiosa', pela_secretaria: true })
      await enviar(secretaria, ig, { tipo: 'alvara', valido_de: somar(hoje, -10), valido_ate: somar(hoje, 1000), pela_secretaria: true })
      ata = await mandarAta(
        secretaria,
        ig,
        [
          { cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: somar(hoje, -300), fim: venceEm },
          { cargo: 'Tesoureiro', nome: 'Jonas Fictício da Ata M4', inicio: somar(hoje, -300), fim: venceEm },
        ],
        true,
      )
    })

    it('sem nada mandado, a ata vencida bloqueia o perfil depois do prazo', async () => {
      const s = await situacao(somar(hoje, 60))
      assert.deepEqual([s.situacao, s.vencidos, s.perfil_bloqueado, s.prazo_ate], ['suspensa', ['ata_diretoria'], true, prazo])
    })

    it('a eleição parcial esperando a conferência não segura o bloqueio do perfil', async () => {
      parcial = await mandarAta(pastor, ig, [{ cargo: 'Tesoureiro', nome: 'Paulo Fictício da Parcial M4', inicio: somar(hoje, -5), fim: venceEm, substitui_id: await linhaDoCargo(ata, 'Tesoureiro') }], false, {
        recompoe_id: ata,
      })
      for (const dia of [somar(hoje, 41), somar(hoje, 60), somar(hoje, 180)]) {
        const s = await situacao(dia)
        assert.equal(s.perfil_bloqueado, true, dia)
        assert.equal(s.prazo_ate, prazo, dia)
      }
    })

    it('recusada depois do prazo, a eleição parcial não dá os dias depois da recusa', async () => {
      // a recusa no dia +180 (a função de conferir usa a hora de agora: aqui, a linha recebe o dia da recusa)
      await db.query(
        "update public.igreja_documentos set situacao = 'recusado', motivo_recusa = 'Ata ilegível.', conferido_em = ($2::date + time '12:00') at time zone 'America/Belem' where id = $1",
        [parcial, somar(hoje, 180)],
      )
      for (const dia of [somar(hoje, 60), somar(hoje, 186)]) {
        const s = await situacao(dia)
        assert.equal(s.perfil_bloqueado, true, dia)
        assert.equal(s.prazo_ate, prazo, dia)
      }
    })

    it('a ata nova da diretoria toda, esperando a conferência, continua contando (o perfil não é bloqueado)', async () => {
      await mandarAta(pastor, ig, [{ cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: somar(venceEm, 1), fim: somar(venceEm, 1460) }], false)
      const s = await situacao(somar(hoje, 60))
      assert.deepEqual([s.situacao, s.perfil_bloqueado], ['suspensa', false])
    })
  })

  // -------------------------------------------------------------------
  // N1, N2 e N3: o cargo de presidente da igreja
  // -------------------------------------------------------------------
  describe('N1, N2 e N3: só o cargo de presidente da igreja passa o acesso', () => {
    // [o nome do cargo como a ata escreve, é o de presidente da igreja?]
    const nomes: [string, boolean][] = [
      ['Presidente', true],
      [' presidente ', true],
      ['PRESIDENTE', true],
      ['Presidente da igreja', true],
      ['Presidente  da   igreja', true],
      ['Presidente desta igreja', true],
      ['Presidente da Igreja Missão Fictícia do Bairro', true],
      ['Pastor presidente', true],
      ['Pastora Presidente', true],
      ['Pr. Presidente', true],
      ['Pra. Presidente', true],
      ['Pr Presidente', true],
      ['Pastor presidente da igreja', true],
      ['Presidente geral', true],
      ['Presidente da diretoria', true],
      ['Presidente da Diretoria Executiva', true],
      ['Presidente da Associação', true],
      ['Presidente da instituição', true],
      // N3: com hífen (ou travessão) e o "Diretor Presidente"
      ['Pastor-presidente', true],
      ['Pastor – presidente', true],
      ['Diretor Presidente', true],
      ['Diretor-presidente', true],
      ['Diretora-Presidente', true],
      // N1: o presidente de um grupo da igreja não é o da igreja
      ['Presidente da associação de jovens', false],
      ['Presidente da diretoria do círculo de oração', false],
      ['Presidente da diretoria de missões', false],
      ['Presidente da mocidade', false],
      // pelo nome, a associação que é a própria igreja não se separa da "associação de jovens": a secretaria passa o
      // acesso à mão, se quem saiu não era quem preside
      ['Presidente da Associação Evangélica Fictícia', false],
      ['Presidente do conselho fiscal', false],
      ['Presidente de honra', false],
      ['Presidente executivo', false],
      // N2: o vice e o ex-presidente (o "^" do padrão)
      ['Vice-presidente', false],
      ['1º Vice-presidente', false],
      ['Vice presidente', false],
      ['Ex-presidente', false],
      ['Diretor', false],
      ['Secretário', false],
      ['Tesoureiro', false],
      ['', false],
    ]

    it('o padrão do nome: a mesma resposta no banco e na tela', async () => {
      const errados: string[] = []
      for (const [cargo, esperado] of nomes) {
        const banco = (await um<{ r: boolean }>('select interno.cargo_de_presidente($1) as r', [cargo])).r
        const tela = ehCargoDePresidente(cargo)
        if (banco !== esperado || tela !== esperado) errados.push(`${JSON.stringify(cargo)}: banco ${banco}, tela ${tela}, esperado ${esperado}`)
      }
      assert.deepEqual(errados, [])
      assert.equal((await um<{ r: boolean }>('select interno.cargo_de_presidente(null) as r')).r, false)
    })

    it('N1: a parcial do "Presidente da associação de jovens" não mexe no acesso de quem preside a igreja', async () => {
      const ig = await igreja('Igreja Missão Fictícia N1')
      const pastor = await ministro('pastor.n1@reconferencia.local', 'Presidente Fictício N1', ig, true)
      const jovem = await ministro('jovem.n1@reconferencia.local', 'Líder Fictício dos Jovens N1', ig)
      const ata = await mandarAta(
        secretaria,
        ig,
        [
          { cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim },
          { cargo: 'Presidente da associação de jovens', nome: 'Líder Fictício Antigo N1', inicio: posse, fim },
        ],
        true,
      )
      await parcialConferida(pastor, ig, ata, 'Presidente da associação de jovens', { pessoa_id: pessoa[jovem] })
      assert.deepEqual(await quemPreside(ig), ['Presidente Fictício N1'])
    })

    it('N1: quem preside e também ocupa outro cargo não perde o acesso pela parcial desse outro cargo', async () => {
      const ig = await igreja('Igreja Missão Fictícia N1b')
      const pastor = await ministro('pastor.n1b@reconferencia.local', 'Presidente Fictício N1b', ig, true)
      const jovem = await ministro('jovem.n1b@reconferencia.local', 'Líder Fictício dos Jovens N1b', ig)
      const ata = await mandarAta(
        secretaria,
        ig,
        [
          { cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim },
          { cargo: 'Presidente da associação de jovens', pessoa_id: pessoa[pastor], inicio: posse, fim },
        ],
        true,
      )
      await parcialConferida(pastor, ig, ata, 'Presidente da associação de jovens', { pessoa_id: pessoa[jovem] })
      assert.deepEqual(await quemPreside(ig), ['Presidente Fictício N1b'])
    })

    it('N2: a parcial do "1º Vice-presidente" pelo nome não mexe no acesso', async () => {
      const ig = await igreja('Igreja Missão Fictícia N2')
      const pastor = await ministro('pastor.n2@reconferencia.local', 'Presidente Fictício N2', ig, true)
      const novo = await ministro('vice.n2@reconferencia.local', 'Vice Eleito Fictício N2', ig)
      const ata = await mandarAta(
        secretaria,
        ig,
        [
          { cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim },
          { cargo: '1º Vice-presidente', nome: 'Vice Fictício Antigo N2', inicio: posse, fim },
        ],
        true,
      )
      await parcialConferida(pastor, ig, ata, '1º Vice-presidente', { pessoa_id: pessoa[novo] })
      assert.deepEqual(await quemPreside(ig), ['Presidente Fictício N2'])
    })

    for (const cargo of ['Pastor-presidente', 'Diretor Presidente']) {
      it(`N3 e N4: o "${cargo}" pelo nome passa o acesso ao eleito associado, e o aviso diz de quem para quem`, async () => {
        const n = cargo.startsWith('Pastor') ? 'N3a' : 'N3b'
        const ig = await igreja(`Igreja Missão Fictícia ${n}`)
        const pastor = await ministro(`pastor.${n.toLowerCase()}@reconferencia.local`, `Presidente Fictício ${n}`, ig, true)
        const eleito = await ministro(`eleito.${n.toLowerCase()}@reconferencia.local`, `Eleito Fictício ${n}`, ig)
        // quem preside está na ata só pelo nome
        const ata = await mandarAta(secretaria, ig, [{ cargo, nome: `Presidente Fictício ${n}`, inicio: posse, fim }], true)
        await parcialConferida(pastor, ig, ata, cargo, { pessoa_id: pessoa[eleito] })
        assert.deepEqual(await quemPreside(ig), [`Eleito Fictício ${n}`])
        assert.match(await avisoDaParcial(pastor), new RegExp(`O acesso de presidente da igreja passou de Presidente Fictício ${n} para Eleito Fictício ${n}\\.`))
      })
    }

    it('N4: o eleito não é associado: o aviso diz a quem preside que ele deixou o acesso, e até quando a igreja fica sem ele', async () => {
      const ig = await igreja('Igreja Missão Fictícia N4')
      const pastor = await ministro('pastor.n4@reconferencia.local', 'Presidente Fictício N4', ig, true)
      const ata = await mandarAta(secretaria, ig, [{ cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim }], true)
      await parcialConferida(pastor, ig, ata, 'Presidente', { nome: 'Eleito Fictício Não Associado N4' })
      assert.deepEqual(await quemPreside(ig), [])
      assert.match(
        await avisoDaParcial(pastor),
        /Presidente Fictício N4 deixou o acesso de presidente da igreja, e a igreja fica sem esse acesso até Eleito Fictício Não Associado N4 se associar ao COMEP\./,
      )
    })

    it('N4: a parcial de outro cargo não fala do acesso', async () => {
      const ig = await igreja('Igreja Missão Fictícia N4b')
      const pastor = await ministro('pastor.n4b@reconferencia.local', 'Presidente Fictício N4b', ig, true)
      const ata = await mandarAta(
        secretaria,
        ig,
        [
          { cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim },
          { cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício Antigo N4b', inicio: posse, fim },
        ],
        true,
      )
      await parcialConferida(pastor, ig, ata, 'Tesoureiro', { nome: 'Tesoureiro Fictício Novo N4b' })
      const aviso = await avisoDaParcial(pastor)
      assert.match(aviso, /foi conferida/)
      assert.doesNotMatch(aviso, /acesso/)
    })
  })

  // -------------------------------------------------------------------
  // N8: a página que veio com dois cargos
  // -------------------------------------------------------------------
  describe('N8: a página que veio com os cargos acrescentados', () => {
    it('recusado um de dois cargos que vieram juntos, a página fica; recusado o outro também, ela sai (guardada)', async () => {
      const ig = await igreja('Igreja Missão Fictícia N8')
      const pastor = await ministro('pastor.n8@reconferencia.local', 'Presidente Fictício N8', ig, true)
      const ata = await mandarAta(secretaria, ig, [{ cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim }], true)
      const pagina = await arquivo(pastor, ig)
      await chamar(pastor, 'select public.acrescentar_cargos($1, $2::jsonb)', [
        ata,
        JSON.stringify({
          diretoria: [
            { cargo: '1º Vice-presidente', nome: 'Vice Fictício Um N8', inicio: posse, fim },
            { cargo: '2º Vice-presidente', nome: 'Vice Fictício Dois N8', inicio: posse, fim },
          ],
          partes: [pagina],
          pela_secretaria: false,
        }),
      ])
      const arquivada = async () =>
        (await um<{ sim: boolean }>('select arquivado_em is not null as sim from public.igreja_documento_partes where arquivo_caminho = $1', [pagina.caminho])).sim
      const recusar = async (cargo: string) =>
        chamar(secretaria, 'select public.conferir_cargos_acrescentados($1, $2::uuid[], false, $3)', [ata, [await linhaDoCargo(ata, cargo)], 'Teste: este vice não está na página'])
      await recusar('1º Vice-presidente')
      assert.equal(await arquivada(), false)
      await recusar('2º Vice-presidente')
      assert.equal(await arquivada(), true)
    })

    it('aceito um e recusado o outro depois, a página fica na ata (o cargo aceito segura a página)', async () => {
      const ig = await igreja('Igreja Missão Fictícia N8b')
      const pastor = await ministro('pastor.n8b@reconferencia.local', 'Presidente Fictício N8b', ig, true)
      const ata = await mandarAta(secretaria, ig, [{ cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim }], true)
      const pagina = await arquivo(pastor, ig)
      await chamar(pastor, 'select public.acrescentar_cargos($1, $2::jsonb)', [
        ata,
        JSON.stringify({
          diretoria: [
            { cargo: 'Secretário', nome: 'Secretário Fictício N8b', inicio: posse, fim },
            { cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício N8b', inicio: posse, fim },
          ],
          partes: [pagina],
          pela_secretaria: false,
        }),
      ])
      await chamar(secretaria, 'select public.conferir_cargos_acrescentados($1, $2::uuid[], true, null)', [ata, [await linhaDoCargo(ata, 'Tesoureiro')]])
      await chamar(secretaria, 'select public.conferir_cargos_acrescentados($1, $2::uuid[], false, $3)', [ata, [await linhaDoCargo(ata, 'Secretário')], 'Teste: o secretário não está na página'])
      const parte = await um<{ arquivada: boolean }>('select arquivado_em is not null as arquivada from public.igreja_documento_partes where arquivo_caminho = $1', [pagina.caminho])
      assert.equal(parte.arquivada, false)
    })
  })
})

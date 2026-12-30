// A diretoria das igrejas: as correções da reconferência de 09/12/2026 (migração 20261209110000). Rodar: npm test
//   M4: a eleição parcial (a ata que recompõe a principal) não conta como "mandou a ata" na regularização: esperando a
//       conferência, não segura o bloqueio do perfil; recusada depois do prazo, não dá mais dias para mandar.
//   N1, N2 e N3: só o cargo de presidente da igreja passa o acesso de presidente na eleição parcial. O padrão do nome não
//       pega "Presidente da associação de jovens" nem o vice, e pega "Pastor-presidente" e "Diretor Presidente"; o banco
//       e a tela dão a mesma resposta. Quem preside e ocupa outro cargo também não perde o acesso pela parcial desse outro.
//   N4: o aviso da eleição parcial conferida diz quem deixou o acesso de presidente e para quem ele passou.
//   N8: recusado um de dois cargos que vieram juntos, a página que veio com eles fica na ata (o outro ainda pode valer).
//
// E os menores da reconferência 2 (issue #147, migração 20261214120000):
//   N10 e N13: o banco e a tela tratam o nome do cargo do mesmo jeito (o espaço que não quebra, a letra acentuada
//       decomposta, "Presidenta"), em milhares de combinações.
//   N11, N12 e N14: quando quem preside sai por um cargo de outro nome ("Pastor titular"), o acesso passa ao eleito só
//       quando a ata deixa claro que esse era o cargo de presidente; na dúvida, ele não muda e o aviso diz isso.
//   N15: a 1ª consulta da situação da igreja não conta a eleição parcial esperando como a ata que "nunca veio".
//   N16: o que a página de conferir mostra do acesso é o que a conferência faz (a mesma função do banco).
//
// E a reconferência do portão (14/12/2026): R-B1 (a linha de quem tem o acesso escrita só pelo nome conta como dele, para
//   ficar na dúvida), R-I1 (o "Pastor titular" dele e o "Presidente da diretoria" de outra pessoa, trocados juntos, um
//   depois do outro ou com a linha dele só pelo nome, ficam na dúvida) e as guardas que nenhum teste segurava (Q2, R5,
//   R8, R9, R10, R11, R17 e R18).

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { ehCargoDePresidente } from '../../src/utilitarios/diretoria.ts'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo, hojeEmBelem } from './ambiente.ts'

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
  /** A eleição parcial de um cargo, mandada por quem preside, esperando a secretaria (o eleito pode ir com outro nome de cargo). */
  const parcialEsperando = async (quemManda: string, igreja: string, ata: string, cargo: string, eleito: Omit<Membro, 'cargo' | 'inicio' | 'fim'>, cargoNovo = cargo) =>
    mandarAta(quemManda, igreja, [{ cargo: cargoNovo, ...eleito, inicio: somar(hoje, -2), fim, substitui_id: await linhaDoCargo(ata, cargo) }], false, { recompoe_id: ata })
  /** A eleição parcial de um cargo, mandada por quem preside e conferida pela secretaria. */
  const parcialConferida = async (quemManda: string, igreja: string, ata: string, cargo: string, eleito: Omit<Membro, 'cargo' | 'inicio' | 'fim'>) => {
    const p = await parcialEsperando(quemManda, igreja, ata, cargo, eleito)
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

  // -------------------------------------------------------------------
  // Os menores da reconferência 2 (#147): N10 e N13, o nome do cargo
  // -------------------------------------------------------------------
  describe('N10 e N13: o nome do cargo, igual no banco e na tela', () => {
    const banco = async (nomes: string[]) =>
      (await db.query<{ r: boolean }>('select interno.cargo_de_presidente(n) as r from unnest($1::text[]) with ordinality as t (n, i) order by i', [nomes])).rows.map((x) => x.r)

    it('o espaço que não quebra, a letra decomposta e a forma feminina', async () => {
      // [o nome do cargo como a ata escreve, é o de presidente da igreja?]
      const nomes: [string, boolean][] = [
        // N10: o espaço que não quebra (o texto colado do Word ou do PDF) e os outros espaços largos ou estreitos
        ['Presidente\u00a0da igreja', true],
        ['\u00a0Presidente\u00a0', true],
        ['Pastor\u00a0presidente', true],
        ['Pr.\u00a0Presidente', true],
        ['Diretor\u00a0Presidente', true],
        ['Presidente\u202fgeral', true],
        ['Presidente\u2003da\u2003diretoria', true],
        ['Vice\u00a0presidente', false],
        ['Presidente\u00a0da associação de jovens', false],
        // o espaço de largura zero não é espaço (nos dois lados): fica de fora
        ['Presidente\u200bgeral', false],
        // N10: a letra acentuada decomposta (a letra e o acento separados, como alguns programas gravam)
        ['Presidente da associac\u0327a\u0303o', true],
        ['Presidente da instituic\u0327a\u0303o', true],
        ['Pre\u0301sidente', true],
        ['Presidente da associac\u0327a\u0303o de jovens', false],
        // N13: a forma feminina
        ['Presidenta', true],
        ['Pastora presidenta', true],
        ['Pra. Presidenta', true],
        ['Diretora-presidenta', true],
        ['Presidenta da igreja', true],
        ['Vice-presidenta', false],
        ['Presidenta da associação de jovens', false],
        ['Presidenta executiva', false],
      ]
      const noBanco = await banco(nomes.map(([n]) => n))
      const errados = nomes.flatMap(([cargo, esperado], i) =>
        noBanco[i] !== esperado || ehCargoDePresidente(cargo) !== esperado ? [`${JSON.stringify(cargo)}: banco ${noBanco[i]}, tela ${ehCargoDePresidente(cargo)}, esperado ${esperado}`] : [],
      )
      assert.deepEqual(errados, [])
    })

    it('o banco e a tela dão a mesma resposta em milhares de combinações (espaços de todo tipo, hífens, acento composto ou decomposto)', async () => {
      const antes = ['', 'Pastor', 'Pastora', 'Pr.', 'Pra', 'Diretor', 'Diretora', 'Vice', 'Ex', '1º']
      const juntas = [' ', '-', '–', '  ', '\t', '\u00a0', '\u202f', '\u2003', '\u3000', '\ufeff', '\u200b', '\u2212']
      const nucleos = ['Presidente', 'presidenta', 'PRESIDENTE', 'Pre\u0301sidente', 'Présidente']
      const depois = [
        '',
        ' geral',
        ' da igreja',
        ' da Igreja Missão Fictícia',
        ' desta igreja',
        ' da diretoria',
        ' da diretoria executiva',
        ' da diretoria de jovens',
        ' da associação',
        ' da associac\u0327a\u0303o',
        ' da associação de jovens',
        ' da instituição',
        ' da instituic\u0327a\u0303o',
        ' do conselho fiscal',
        '-geral',
        ' de honra',
        ' executivo',
        '\u00a0da\u00a0igreja',
        '\u00a0',
      ]
      const nomes: string[] = []
      for (const a of antes) for (const j of a ? juntas : ['']) for (const n of nucleos) for (const d of depois) nomes.push(`${a}${j}${n}${d}`)
      const noBanco = await banco(nomes)
      const diferentes = nomes.filter((n, i) => noBanco[i] !== ehCargoDePresidente(n)).map((n) => JSON.stringify(n))
      assert.ok(nomes.length > 5000, `${nomes.length} nomes`)
      assert.deepEqual(diferentes.slice(0, 20), [])
      // e as duas respostas aparecem (o teste não passa só porque tudo é "não")
      assert.ok(noBanco.filter(Boolean).length > 500)
    })
  })

  // -------------------------------------------------------------------
  // Os menores da reconferência 2 (#147): N11, N12, N14 e N16, quem fica com o acesso
  // -------------------------------------------------------------------
  describe('N11, N12, N14 e N16: o acesso de presidente quando quem preside sai por um cargo de outro nome', () => {
    type Acesso = { efeito: string; de: string | null; para: string }
    /** O que a página de conferir mostra do acesso, antes de aceitar (N16). */
    const previa = async (parcial: string, quem = secretaria) =>
      ((await chamar(quem, 'select public.acesso_ao_aceitar_parcial($1) as a', [parcial])).rows as { a: Acesso[] }[])[0].a
    /**
     * A igreja com a ata `linhas` (quem preside, o ministro com o acesso, entra como `p`); a eleição parcial troca o
     * cargo `sai` pelo eleito (associado, ou só pelo nome), com o nome de cargo `cargoNovo`. Devolve o que a página de
     * conferir mostrou antes, quem tem o acesso depois de aceitar, o aviso que quem presidia recebeu e o que a página
     * mostraria depois de conferida (nada: só a parcial esperando a conferência tem o que mostrar).
     */
    async function cenario(rotulo: string, linhas: (p: string) => Omit<Membro, 'inicio' | 'fim'>[], sai: string, cargoNovo = sai, associado = true) {
      const ig = await igreja(`Igreja Missão Fictícia ${rotulo}`)
      const chave = rotulo.toLowerCase()
      const pastor = await ministro(`pastor.${chave}@menores.local`, `Presidente Fictício ${rotulo}`, ig, true)
      const eleito = associado ? { pessoa_id: pessoa[await ministro(`eleito.${chave}@menores.local`, `Eleito Fictício ${rotulo}`, ig)] } : { nome: `Eleito Fictício ${rotulo}` }
      const ata = await mandarAta(secretaria, ig, linhas(pessoa[pastor]).map((l) => ({ ...l, inicio: posse, fim })), true)
      const parcial = await parcialEsperando(pastor, ig, ata, sai, eleito, cargoNovo)
      // o erro da página não para o cenário: o que a conferência faz é conferido do mesmo jeito
      const antes = await previa(parcial).catch((e: Error) => e.message)
      await conferir(secretaria, parcial, true)
      return { antes, depois: await quemPreside(ig), aviso: await avisoDaParcial(pastor), aposConferir: await previa(parcial) }
    }
    const DUVIDA = (quem: string) =>
      new RegExp(`O acesso de presidente da igreja continua com ${quem}: pela ata, não dá para saber se quem preside a igreja mudou\\. Se mudou, peça à secretaria do COMEP que passe o acesso\\.`)

    it('N14: quem preside é o "Pastor titular" e nenhum cargo tem o nome de presidente: o acesso passa ao eleito', async () => {
      const r = await cenario('N14', (p) => [{ cargo: 'Pastor titular', pessoa_id: p }, { cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício N14' }], 'Pastor titular')
      assert.deepEqual(r.depois, ['Eleito Fictício N14'])
      assert.match(r.aviso, /O acesso de presidente da igreja passou de Presidente Fictício N14 para Eleito Fictício N14\./)
      assert.deepEqual(r.antes, [{ efeito: 'passa', de: 'Presidente Fictício N14', para: 'Eleito Fictício N14' }])
    })

    it('N12: o eleito entra com o cargo escrito "Presidente" no lugar do "Pastor titular" de quem preside: o acesso passa', async () => {
      const r = await cenario('N12', (p) => [{ cargo: 'Pastor titular', pessoa_id: p }], 'Pastor titular', 'Presidente')
      assert.deepEqual(r.depois, ['Eleito Fictício N12'])
      assert.match(r.aviso, /O acesso de presidente da igreja passou de Presidente Fictício N12 para Eleito Fictício N12\./)
      assert.deepEqual(r.antes, [{ efeito: 'passa', de: 'Presidente Fictício N12', para: 'Eleito Fictício N12' }])
    })

    it('N11: quem preside é o "Pastor titular" e outra pessoa é o "Presidente da diretoria": o acesso não muda, e o aviso diz isso', async () => {
      const r = await cenario('N11', (p) => [{ cargo: 'Pastor titular', pessoa_id: p }, { cargo: 'Presidente da diretoria', nome: 'Leigo Fictício N11' }], 'Pastor titular')
      assert.deepEqual(r.depois, ['Presidente Fictício N11'])
      assert.match(r.aviso, DUVIDA('Presidente Fictício N11'))
      assert.deepEqual(r.antes, [{ efeito: 'duvida', de: 'Presidente Fictício N11', para: 'Eleito Fictício N11' }])
      // conferida, a dúvida continua na diretoria, mas a página não tem mais o que mostrar
      assert.deepEqual(r.aposConferir, [])
    })

    it('quem preside é o "Pastor titular" e também o tesoureiro: a parcial do tesoureiro não passa o acesso ao novo tesoureiro', async () => {
      const r = await cenario('N11b', (p) => [{ cargo: 'Pastor titular', pessoa_id: p }, { cargo: 'Tesoureiro', pessoa_id: p }], 'Tesoureiro')
      assert.deepEqual(r.depois, ['Presidente Fictício N11b'])
      assert.match(r.aviso, DUVIDA('Presidente Fictício N11b'))
      assert.deepEqual(r.antes, [{ efeito: 'duvida', de: 'Presidente Fictício N11b', para: 'Eleito Fictício N11b' }])
    })

    it('dois cargos com o nome de presidente: a parcial do outro não tira o acesso de quem preside pelo seu', async () => {
      const r = await cenario('N11c', (p) => [{ cargo: 'Pastor presidente', pessoa_id: p }, { cargo: 'Presidente da diretoria', nome: 'Leigo Fictício N11c' }], 'Presidente da diretoria')
      assert.deepEqual(r.depois, ['Presidente Fictício N11c'])
      assert.match(r.aviso, DUVIDA('Presidente Fictício N11c'))
      assert.deepEqual(r.antes, [{ efeito: 'duvida', de: 'Presidente Fictício N11c', para: 'Eleito Fictício N11c' }])
    })

    it('N16: o eleito só pelo nome: a página diz que quem preside deixa o acesso, e a conferência faz isso', async () => {
      const r = await cenario('N16a', (p) => [{ cargo: 'Presidente', pessoa_id: p }], 'Presidente', 'Presidente', false)
      assert.deepEqual(r.depois, [])
      assert.deepEqual(r.antes, [{ efeito: 'sai', de: 'Presidente Fictício N16a', para: 'Eleito Fictício N16a' }])
    })

    it('N16: a parcial de outro cargo: a página não fala do acesso, e ele não muda', async () => {
      const r = await cenario('N16b', (p) => [{ cargo: 'Presidente', pessoa_id: p }, { cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício N16b' }], 'Tesoureiro')
      assert.deepEqual(r.depois, ['Presidente Fictício N16b'])
      assert.doesNotMatch(r.aviso, /acesso/)
      assert.deepEqual(r.antes, [])
    })

    it('N16: a parcial recusada não tem o que mostrar, e o acesso não muda', async () => {
      const ig = await igreja('Igreja Missão Fictícia N16d')
      const pastor = await ministro('pastor.n16d@menores.local', 'Presidente Fictício N16d', ig, true)
      const eleito = await ministro('eleito.n16d@menores.local', 'Eleito Fictício N16d', ig)
      const ata = await mandarAta(secretaria, ig, [{ cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim }], true)
      const parcial = await parcialEsperando(pastor, ig, ata, 'Presidente', { pessoa_id: pessoa[eleito] })
      assert.deepEqual(await previa(parcial), [{ efeito: 'passa', de: 'Presidente Fictício N16d', para: 'Eleito Fictício N16d' }])
      await conferir(secretaria, parcial, false, 'A ata fictícia veio sem a assinatura.')
      assert.deepEqual(await previa(parcial), [])
      assert.deepEqual(await quemPreside(ig), ['Presidente Fictício N16d'])
    })

    describe('N16: quem pode ver o que a página de conferir mostra do acesso', () => {
      let parcial: string
      let pastor: string
      let presidencia: string
      let qualquer: string
      const outro = '00000000-0000-4000-8000-000000000001'
      before(async () => {
        const ig = await igreja('Igreja Missão Fictícia N16c')
        pastor = await ministro('pastor.n16c@menores.local', 'Presidente Fictício N16c', ig, true)
        const eleito = await ministro('eleito.n16c@menores.local', 'Eleito Fictício N16c', ig)
        const ata = await mandarAta(secretaria, ig, [{ cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim }], true)
        parcial = await parcialEsperando(pastor, ig, ata, 'Presidente', { pessoa_id: pessoa[eleito] })
        presidencia = await criarUsuario(db, 'presidencia.n16c@menores.local', 'Presidência Fictícia N16c')
        await darPerfil(db, presidencia, 'presidencia')
        qualquer = await criarUsuario(db, 'qualquer.n16c@menores.local', 'Pessoa Fictícia N16c')
      })

      it('a secretaria e a presidência veem; a ata principal, a que não existe e a já conferida não têm nada', async () => {
        const esperado = [{ efeito: 'passa', de: 'Presidente Fictício N16c', para: 'Eleito Fictício N16c' }]
        assert.deepEqual(await previa(parcial), esperado)
        assert.deepEqual(await previa(parcial, presidencia), esperado)
        assert.deepEqual(await previa(outro), [])
        const principal = (await um<{ recompoe_id: string }>('select recompoe_id from public.igreja_documentos where id = $1', [parcial])).recompoe_id
        assert.deepEqual(await previa(principal), [])
      })

      it('quem preside a igreja, outra pessoa com login e o visitante não veem: a mesma recusa para a que existe e a que não existe', async () => {
        for (const quem of [pastor, qualquer, null]) {
          for (const id of [parcial, outro]) {
            await assert.rejects(chamar(quem, 'select public.acesso_ao_aceitar_parcial($1)', [id]), erroComCodigo('42501'), `${quem ?? 'visitante'} ${id}`)
          }
        }
        const recusa = async (id: string) => chamar(qualquer, 'select public.acesso_ao_aceitar_parcial($1)', [id]).then(() => '', (e: Error) => e.message)
        assert.equal(await recusa(parcial), await recusa(outro))
      })

      it('o lixo e a injeção no número da ata param no tipo (uuid), antes de ler qualquer coisa', async () => {
        for (const lixo of ['lixo', "'; drop table public.igrejas; --", '']) {
          await assert.rejects(chamar(secretaria, 'select public.acesso_ao_aceitar_parcial($1)', [lixo]), erroComCodigo('22P02'), lixo)
        }
        assert.ok((await um<{ n: number }>('select count(*)::int as n from public.igrejas')).n > 0)
      })

      it('depois de conferida, a página não tem mais o que mostrar', async () => {
        await conferir(secretaria, parcial, true)
        assert.deepEqual(await previa(parcial), [])
        assert.deepEqual(await quemPreside((await um<{ igreja_id: string }>('select igreja_id from public.igreja_documentos where id = $1', [parcial])).igreja_id), ['Eleito Fictício N16c'])
      })
    })
  })

  // -------------------------------------------------------------------
  // O portão da #147 (14/12/2026): B1, I1 e I2. A decisão é da parcial inteira, não de cada linha
  // -------------------------------------------------------------------
  describe('Portão da #147 (B1, I1 e I2): a parcial que troca mais de um cargo, a parcial seguinte e o espelho do N11', () => {
    type Acesso = { efeito: string; de: string | null; para: string }
    const previa = async (parcial: string) =>
      ((await chamar(secretaria, 'select public.acesso_ao_aceitar_parcial($1) as a', [parcial])).rows as { a: Acesso[] }[])[0].a
    const DUVIDA = (quem: string) => new RegExp(`O acesso de presidente da igreja continua com ${quem}: pela ata, não dá para saber se quem preside a igreja mudou\\.`)
    /** Com a posse por vir, o aviso diz o dia dela (#261). */
    const ESPERA = (quem: string, posse: string) =>
      new RegExp(`O acesso de presidente da igreja continua com ${quem}: pela ata, não dá para saber se quem preside a igreja vai mudar na posse, em ${posse.split('-').reverse().join('/')}\\.`)
    /** Quem tem o acesso é "Pastor titular" e "Tesoureiro"; o secretário é outra pessoa. */
    const DOIS_CARGOS = (p: string) => [{ cargo: 'Pastor titular', pessoa_id: p }, { cargo: 'Tesoureiro', pessoa_id: p }, { cargo: 'Secretário', nome: 'Secretário Fictício do Portão' }]
    type Troca = { sai: string; quem: string; associado?: boolean; escrito?: string; como?: string }
    /**
     * A igreja com a ata `linhas` (quem tem o acesso entra como `p`); a eleição parcial troca os cargos de `trocas`, NA
     * ORDEM DADA (a tela manda na ordem do peso do cargo: o tesoureiro antes do "Pastor titular"). Trocas com o mesmo
     * `quem` vão para a mesma pessoa. `escrito`: o eleito só pelo nome, escrito assim. `como`: o nome do cargo do eleito, se
     * não é o que sai. `pelaFicha`: a secretaria lança a parcial já conferida, sem a página de conferir.
     * `semAcesso`: ninguém tem o acesso quando a página abre (tirado depois de quem preside mandar a parcial).
     * `nome`: o nome do cadastro de quem tem o acesso. `homonimo`: outro ministro da igreja com esse mesmo nome, sem o
     * acesso, que entra em `linhas` como `h`. `posseEm`: a posse do eleito, em dias a contar de hoje (senão, anteontem).
     * Devolve o que a página mostrou antes ([efeito, de] de cada frase), quem tem o acesso depois e o aviso.
     */
    async function varios(
      rotulo: string,
      linhas: (p: string, h: string) => Omit<Membro, 'inicio' | 'fim'>[],
      trocas: Troca[],
      opcoes: { pelaFicha?: boolean; semAcesso?: boolean; nome?: string; homonimo?: boolean; posseEm?: number } = {},
    ) {
      const ig = await igreja(`Igreja Missão Fictícia ${rotulo}`)
      const chave = rotulo.toLowerCase()
      const nome = opcoes.nome ?? `Presidente Fictício ${rotulo}`
      const pastor = await ministro(`pastor.${chave}@portao.local`, nome, ig, true)
      const homonimo = opcoes.homonimo ? pessoa[await ministro(`homonimo.${chave}@portao.local`, nome, ig)] : ''
      const ata = await mandarAta(secretaria, ig, linhas(pessoa[pastor], homonimo).map((l) => ({ ...l, inicio: posse, fim })), true)
      const eleitos: Record<string, Omit<Membro, 'cargo' | 'inicio' | 'fim'>> = {}
      const membros: Membro[] = []
      for (const t of trocas) {
        if (!eleitos[t.quem]) {
          eleitos[t.quem] =
            t.escrito || t.associado === false
              ? { nome: t.escrito ?? `Eleito Fictício ${rotulo} ${t.quem}` }
              : { pessoa_id: pessoa[await ministro(`${t.quem.toLowerCase()}.${chave}@portao.local`, `Eleito Fictício ${rotulo} ${t.quem}`, ig)] }
        }
        membros.push({ cargo: t.como ?? t.sai, ...eleitos[t.quem], inicio: somar(hoje, opcoes.posseEm ?? -2), fim, substitui_id: await linhaDoCargo(ata, t.sai) })
      }
      let antes: [string, string | null][] | string = 'lançada pela ficha'
      if (opcoes.pelaFicha) {
        await mandarAta(secretaria, ig, membros, true, { recompoe_id: ata })
      } else {
        const parcial = await mandarAta(pastor, ig, membros, false, { recompoe_id: ata })
        if (opcoes.semAcesso) await db.query('update public.vinculos_igreja set pastor_presidente = false where igreja_id = $1', [ig])
        antes = await previa(parcial).then(
          (a) => a.map((x) => [x.efeito, x.de] as [string, string | null]),
          (e: Error) => e.message,
        )
        await conferir(secretaria, parcial, true)
      }
      return { ig, ata, pastor, antes, depois: await quemPreside(ig), aviso: await avisoDaParcial(pastor) }
    }

    it('B1: quem preside é "Pastor titular" e "Tesoureiro" e sai dos dois: o acesso não vai ao novo tesoureiro (fica a dúvida), na ordem da tela e na outra', async () => {
      for (const [rotulo, ordem] of [
        ['B1tela', ['Tesoureiro', 'Pastor titular']],
        ['B1inv', ['Pastor titular', 'Tesoureiro']],
      ] as const) {
        const r = await varios(rotulo, DOIS_CARGOS, ordem.map((sai) => ({ sai, quem: sai === 'Tesoureiro' ? 'Tes' : 'Tit' })))
        assert.deepEqual(r.depois, [`Presidente Fictício ${rotulo}`], rotulo)
        assert.match(r.aviso, DUVIDA(`Presidente Fictício ${rotulo}`), rotulo)
        assert.doesNotMatch(r.aviso, /passou/, rotulo)
        // uma frase só, a mesma da conferência (antes eram duas, que se contradiziam)
        assert.deepEqual(r.antes, [['duvida', `Presidente Fictício ${rotulo}`]], rotulo)
      }
    })

    it('B1: lançada pela secretaria na ficha (sem a página de conferir), o mesmo', async () => {
      const r = await varios('B1ficha', DOIS_CARGOS, [{ sai: 'Tesoureiro', quem: 'Tes' }, { sai: 'Pastor titular', quem: 'Tit' }], { pelaFicha: true })
      assert.deepEqual(r.depois, ['Presidente Fictício B1ficha'])
      assert.match(r.aviso, DUVIDA('Presidente Fictício B1ficha'))
    })

    it('B1: os dois cargos para a mesma pessoa: o acesso passa a ela', async () => {
      const r = await varios('B1mesmo', DOIS_CARGOS, [{ sai: 'Tesoureiro', quem: 'Novo' }, { sai: 'Pastor titular', quem: 'Novo' }])
      assert.deepEqual(r.depois, ['Eleito Fictício B1mesmo Novo'])
      assert.match(r.aviso, /O acesso de presidente da igreja passou de Presidente Fictício B1mesmo para Eleito Fictício B1mesmo Novo\./)
      assert.deepEqual(r.antes, [['passa', 'Presidente Fictício B1mesmo']])
    })

    it('B1: "Pastor presidente" e "Tesoureiro" trocados juntos: o acesso segue o cargo com o nome de presidente, e a página diz só isso', async () => {
      for (const [rotulo, ordem] of [
        ['B1pres', ['Tesoureiro', 'Pastor presidente']],
        ['B1presinv', ['Pastor presidente', 'Tesoureiro']],
      ] as const) {
        const r = await varios(
          rotulo,
          (p) => [{ cargo: 'Pastor presidente', pessoa_id: p }, { cargo: 'Tesoureiro', pessoa_id: p }],
          ordem.map((sai) => ({ sai, quem: sai === 'Tesoureiro' ? 'Tes' : 'Pres' })),
        )
        assert.deepEqual(r.depois, [`Eleito Fictício ${rotulo} Pres`], rotulo)
        assert.deepEqual(r.antes, [['passa', `Presidente Fictício ${rotulo}`]], rotulo)
      }
    })

    it('B1: dois cargos com o nome de presidente trocados juntos, para pessoas diferentes: fica a dúvida', async () => {
      const r = await varios('B1dois', (p) => [{ cargo: 'Pastor presidente', pessoa_id: p }, { cargo: 'Presidente da diretoria', nome: 'Leigo Fictício B1dois' }], [
        { sai: 'Pastor presidente', quem: 'Pastor' },
        { sai: 'Presidente da diretoria', quem: 'Dir' },
      ])
      assert.deepEqual(r.depois, ['Presidente Fictício B1dois'])
      assert.match(r.aviso, DUVIDA('Presidente Fictício B1dois'))
      assert.deepEqual(r.antes, [['duvida', 'Presidente Fictício B1dois']])
    })

    it('I1: depois da dúvida do "Pastor titular", a parcial do tesoureiro (o outro cargo de quem tem o acesso) não passa o acesso', async () => {
      const r = await varios('I1', DOIS_CARGOS, [{ sai: 'Pastor titular', quem: 'Tit' }])
      assert.match(r.aviso, DUVIDA('Presidente Fictício I1'))
      const novo = pessoa[await ministro('tes.i1@portao.local', 'Eleito Fictício I1 Tes', r.ig)]
      const segunda = await mandarAta(r.pastor, r.ig, [{ cargo: 'Tesoureiro', pessoa_id: novo, inicio: somar(hoje, -1), fim, substitui_id: await linhaDoCargo(r.ata, 'Tesoureiro') }], false, {
        recompoe_id: r.ata,
      })
      const antes = (await previa(segunda)).map((x) => [x.efeito, x.de])
      await conferir(secretaria, segunda, true)
      assert.deepEqual(await quemPreside(r.ig), ['Presidente Fictício I1'])
      assert.match(await avisoDaParcial(r.pastor), DUVIDA('Presidente Fictício I1'))
      assert.deepEqual(antes, [['duvida', 'Presidente Fictício I1']])
    })

    it('I2: o espelho do N11: a parcial do "Presidente da diretoria" (de outra pessoa) não tira o acesso do "Pastor titular" que fica', async () => {
      for (const [rotulo, associado] of [
        ['I2', true],
        ['I2nome', false],
      ] as const) {
        const r = await varios(rotulo, (p) => [{ cargo: 'Pastor titular', pessoa_id: p }, { cargo: 'Presidente da diretoria', nome: `Leigo Fictício ${rotulo}` }], [
          { sai: 'Presidente da diretoria', quem: 'Dir', associado },
        ])
        assert.deepEqual(r.depois, [`Presidente Fictício ${rotulo}`], rotulo)
        assert.match(r.aviso, DUVIDA(`Presidente Fictício ${rotulo}`), rotulo)
        assert.deepEqual(r.antes, [['duvida', `Presidente Fictício ${rotulo}`]], rotulo)
      }
    })

    it('quem tem o acesso é "Pastor presidente" e "Presidente da diretoria": a parcial de um dos dois não tira o acesso (ele continua no outro)', async () => {
      const r = await varios('DoisDele', (p) => [{ cargo: 'Pastor presidente', pessoa_id: p }, { cargo: 'Presidente da diretoria', pessoa_id: p }], [{ sai: 'Presidente da diretoria', quem: 'Dir' }])
      assert.deepEqual(r.depois, ['Presidente Fictício DoisDele'])
      assert.match(r.aviso, DUVIDA('Presidente Fictício DoisDele'))
      assert.deepEqual(r.antes, [['duvida', 'Presidente Fictício DoisDele']])
    })

    it('a parcial recusada não conta como cargo de quem tem o acesso: depois dela, a do "Pastor titular" passa o acesso (N14)', async () => {
      const ig = await igreja('Igreja Missão Fictícia Recusada')
      const pastor = await ministro('pastor.recusada@portao.local', 'Presidente Fictício Recusada', ig, true)
      const eleito = await ministro('eleito.recusada@portao.local', 'Eleito Fictício Recusada', ig)
      const ata = await mandarAta(
        secretaria,
        ig,
        [
          { cargo: 'Pastor titular', pessoa_id: pessoa[pastor], inicio: posse, fim },
          { cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício Recusada', inicio: posse, fim },
        ],
        true,
      )
      // a parcial do tesoureiro, com quem preside como o eleito, recusada pela secretaria
      const recusada = await parcialEsperando(pastor, ig, ata, 'Tesoureiro', { pessoa_id: pessoa[pastor] })
      await conferir(secretaria, recusada, false, 'A ata fictícia veio sem a assinatura.')
      await parcialConferida(pastor, ig, ata, 'Pastor titular', { pessoa_id: pessoa[eleito] })
      assert.deepEqual(await quemPreside(ig), ['Eleito Fictício Recusada'])
    })

    it('a posse no futuro: o acesso que passa espera o dia da posse; a dúvida confere antes, sem mexer no acesso', async () => {
      const daqui5 = somar(hoje, 5)
      const [ano, mes, dia] = daqui5.split('-')
      const ig = await igreja('Igreja Missão Fictícia Posse')
      const pastor = await ministro('pastor.posse@portao.local', 'Presidente Fictício Posse', ig, true)
      const eleito = await ministro('eleito.posse@portao.local', 'Eleito Fictício Posse', ig)
      const ata = await mandarAta(secretaria, ig, [{ cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim }], true)
      const parcial = await mandarAta(pastor, ig, [{ cargo: 'Presidente', pessoa_id: pessoa[eleito], inicio: daqui5, fim, substitui_id: await linhaDoCargo(ata, 'Presidente') }], false, {
        recompoe_id: ata,
      })
      await assert.rejects(conferir(secretaria, parcial, true), (e: Error & { code?: string }) => e.code === 'P0001' && e.message.includes(`${dia}/${mes}/${ano}`))
      assert.deepEqual(await quemPreside(ig), ['Presidente Fictício Posse'])

      const ig2 = await igreja('Igreja Missão Fictícia Posse Dúvida')
      const pastor2 = await ministro('pastor.posse2@portao.local', 'Presidente Fictício Posse Dois', ig2, true)
      const eleito2 = await ministro('eleito.posse2@portao.local', 'Eleito Fictício Posse Dois', ig2)
      const ata2 = await mandarAta(secretaria, ig2, [{ cargo: 'Pastor titular', pessoa_id: pessoa[pastor2], inicio: posse, fim }, { cargo: 'Presidente da diretoria', nome: 'Leigo Fictício Posse', inicio: posse, fim }], true)
      const parcial2 = await mandarAta(pastor2, ig2, [{ cargo: 'Pastor titular', pessoa_id: pessoa[eleito2], inicio: daqui5, fim, substitui_id: await linhaDoCargo(ata2, 'Pastor titular') }], false, {
        recompoe_id: ata2,
      })
      await conferir(secretaria, parcial2, true)
      assert.deepEqual(await quemPreside(ig2), ['Presidente Fictício Posse Dois'])
      assert.match(await avisoDaParcial(pastor2), ESPERA('Presidente Fictício Posse Dois', daqui5))
    })

    // -----------------------------------------------------------------
    // A reconferência da #147 (14/12/2026): R-B1, R-I1 e as guardas que nenhum teste segurava
    // -----------------------------------------------------------------
    /** Na dúvida, o acesso fica com quem tem, e a página e o aviso dizem isso, numa frase só. */
    function ficaADuvida(r: Pick<Awaited<ReturnType<typeof varios>>, 'antes' | 'depois' | 'aviso'>, rotulo: string, quem = `Presidente Fictício ${rotulo}`, frase = DUVIDA(quem)) {
      assert.deepEqual(r.depois, [quem], rotulo)
      assert.match(r.aviso, frase, rotulo)
      assert.deepEqual(r.antes, [['duvida', quem]], rotulo)
    }

    it('R-B1: quem tem o acesso é "Pastor titular" escrito só pelo nome e "Tesoureiro" ligado a ele; sai do tesoureiro: fica a dúvida', async () => {
      for (const [rotulo, nome] of [
        ['RBum', 'Presidente Fictício RBum'],
        // o nome escrito de outro jeito: o título na frente, sem o nome do meio, em maiúsculas, com o ponto no fim
        ['RBpr', 'Pr. PRESIDENTE RBpr.'],
      ] as const) {
        ficaADuvida(await varios(rotulo, (p) => [{ cargo: 'Pastor titular', nome }, { cargo: 'Tesoureiro', pessoa_id: p }], [{ sai: 'Tesoureiro', quem: 'Tes' }]), rotulo)
      }
    })

    it('R-B1: a linha de quem tem o acesso só pelo nome, e a parcial troca esse cargo: fica a dúvida, com o aviso (antes, nada se dizia)', async () => {
      const r = await varios('RBso', () => [{ cargo: 'Pastor titular', nome: 'Presidente Fictício RBso' }, { cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício RBso' }], [{ sai: 'Pastor titular', quem: 'Tit' }])
      ficaADuvida(r, 'RBso')
    })

    it('R-B1: o nome igual ao de quem tem o acesso não passa o acesso: "Presidente da diretoria" só pelo nome (pode ser outra pessoa) e o "Pastor titular" dele, trocados juntos', async () => {
      const r = await varios('RBhomonimo', (p) => [{ cargo: 'Presidente da diretoria', nome: 'Presidente Fictício RBhomonimo' }, { cargo: 'Pastor titular', pessoa_id: p }], [
        { sai: 'Presidente da diretoria', quem: 'Dir' },
        { sai: 'Pastor titular', quem: 'Tit' },
      ])
      ficaADuvida(r, 'RBhomonimo')
    })

    it('R-B1: o caso de todo dia continua: o "Presidente" escrito só pelo nome de quem tem o acesso, trocado: o acesso passa ao eleito', async () => {
      // os outros só têm o primeiro nome dele, ou só o último: não são ele
      const r = await varios(
        'RBpres',
        () => [
          { cargo: 'Presidente', nome: 'Presidente Fictício RBpres' },
          { cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício RBpres' },
          { cargo: 'Secretário', nome: 'Presidente Pereira Secretário' },
        ],
        [{ sai: 'Presidente', quem: 'Pres' }],
      )
      assert.deepEqual(r.depois, ['Eleito Fictício RBpres Pres'])
      assert.deepEqual(r.antes, [['passa', 'Presidente Fictício RBpres']])
    })

    it('R-B1: o nome com o acento separado da letra (colado do PDF) ou com hífen, na ata ou no cadastro, é o mesmo nome', async () => {
      const agudo = String.fromCharCode(0x301)
      for (const [rotulo, cadastro, naAta] of [
        ['Ata', 'Érico Fictício Acento Ata', `E${agudo}rico Fictício Acento Ata`],
        ['Cadastro', `E${agudo}rico Fictício Acento Cadastro`, 'Érico Fictício Acento Cadastro'],
        ['Hifen', 'Ana-Clara Fictícia Acento Hifen', 'Ana Clara Fictícia Acento Hifen'],
      ]) {
        const ig = await igreja(`Igreja Missão Fictícia Acento ${rotulo}`)
        const pastor = await ministro(`pastor.acento.${rotulo.toLowerCase()}@portao.local`, cadastro, ig, true)
        const eleito = await ministro(`eleito.acento.${rotulo.toLowerCase()}@portao.local`, `Eleito Fictício Acento ${rotulo}`, ig)
        const ata = await mandarAta(secretaria, ig, [{ cargo: 'Pastor titular', nome: naAta, inicio: posse, fim }, { cargo: 'Tesoureiro', pessoa_id: pessoa[pastor], inicio: posse, fim }], true)
        const parcial = await parcialEsperando(pastor, ig, ata, 'Tesoureiro', { pessoa_id: pessoa[eleito] })
        assert.deepEqual((await previa(parcial)).map((x) => x.efeito), ['duvida'], rotulo)
        await conferir(secretaria, parcial, true)
        assert.deepEqual(await quemPreside(ig), [cadastro], rotulo)
      }
    })

    it('R-B1: quem tem o acesso é "Pastor presidente" (ligado) e "Presidente da diretoria" só pelo nome; sai do primeiro: fica a dúvida', async () => {
      const r = await varios('DoisDeleNome', (p) => [{ cargo: 'Pastor presidente', pessoa_id: p }, { cargo: 'Presidente da diretoria', nome: 'Presidente Fictício DoisDeleNome' }], [{ sai: 'Pastor presidente', quem: 'Pres' }])
      ficaADuvida(r, 'DoisDeleNome')
    })

    it('R-I1: o "Pastor titular" (quem tem o acesso) e o "Presidente da diretoria" (outra pessoa) trocados na mesma parcial: fica a dúvida, seja quem for eleito', async () => {
      for (const [rotulo, trocas] of [
        ['RIjunto', [{ sai: 'Presidente da diretoria', quem: 'Dir' }, { sai: 'Pastor titular', quem: 'Tit' }]],
        ['RIjuntonome', [{ sai: 'Presidente da diretoria', quem: 'Dir', associado: false }, { sai: 'Pastor titular', quem: 'Tit' }]],
        ['RIjuntomesmo', [{ sai: 'Presidente da diretoria', quem: 'Novo' }, { sai: 'Pastor titular', quem: 'Novo' }]],
      ] as const) {
        const linhas = (p: string) => [
          { cargo: 'Pastor titular', pessoa_id: p },
          { cargo: 'Presidente da diretoria', nome: `Leigo Fictício ${rotulo}` },
          { cargo: 'Tesoureiro', nome: `Tesoureiro Fictício ${rotulo}` },
        ]
        ficaADuvida(await varios(rotulo, linhas, [...trocas]), rotulo)
      }
    })

    it('R-I1: em sequência: depois da dúvida do "Pastor titular", a parcial do "Presidente da diretoria" (de outra pessoa) também fica na dúvida', async () => {
      const r = await varios('RIseq', (p) => [{ cargo: 'Pastor titular', pessoa_id: p }, { cargo: 'Presidente da diretoria', nome: 'Leigo Fictício RIseq' }], [{ sai: 'Pastor titular', quem: 'Tit' }])
      ficaADuvida(r, 'RIseq')
      const novo = pessoa[await ministro('dir.riseq@portao.local', 'Eleito Fictício RIseq Dir', r.ig)]
      const segunda = await mandarAta(
        r.pastor,
        r.ig,
        [{ cargo: 'Presidente da diretoria', pessoa_id: novo, inicio: somar(hoje, -1), fim, substitui_id: await linhaDoCargo(r.ata, 'Presidente da diretoria') }],
        false,
        { recompoe_id: r.ata },
      )
      const antes = (await previa(segunda)).map((x) => [x.efeito, x.de] as [string, string | null])
      await conferir(secretaria, segunda, true)
      ficaADuvida({ antes, depois: await quemPreside(r.ig), aviso: await avisoDaParcial(r.pastor) }, 'RIseq')
    })

    it('R-I1: a linha do "Pastor titular" (quem tem o acesso) só pelo nome; a parcial do "Presidente da diretoria" de outra pessoa (com ele ou sem): fica a dúvida', async () => {
      for (const [rotulo, trocas] of [
        ['RInome', [{ sai: 'Presidente da diretoria', quem: 'Dir' }]],
        ['RInomeleigo', [{ sai: 'Presidente da diretoria', quem: 'Dir', associado: false }]],
        ['RInomejunto', [{ sai: 'Presidente da diretoria', quem: 'Dir' }, { sai: 'Pastor titular', quem: 'Tit' }]],
      ] as const) {
        const r = await varios(rotulo, () => [{ cargo: 'Pastor titular', nome: `Presidente Fictício ${rotulo}` }, { cargo: 'Presidente da diretoria', nome: `Leigo Fictício ${rotulo}` }], [...trocas])
        ficaADuvida(r, rotulo)
      }
    })

    /**
     * Duas atas principais em vigor (a de antes não sai quando a nova é conferida): na de antes, ele é "Tesoureiro"
     * (ligado ou só pelo nome); a parcial troca `sai` da nova. Devolve o que a página mostrou e quem tem o acesso depois.
     */
    async function duasAtas(rotulo: string, pelaLigacao: boolean, nova: (p: string) => Omit<Membro, 'inicio' | 'fim'>[], sai: string) {
      const ig = await igreja(`Igreja Missão Fictícia ${rotulo}`)
      const pastor = await ministro(`pastor.${rotulo.toLowerCase()}@portao.local`, `Presidente Fictício ${rotulo}`, ig, true)
      const eleito = await ministro(`eleito.${rotulo.toLowerCase()}@portao.local`, `Eleito Fictício ${rotulo}`, ig)
      const tesoureiro = pelaLigacao ? { pessoa_id: pessoa[pastor] } : { nome: `Presidente Fictício ${rotulo}` }
      await mandarAta(secretaria, ig, [{ cargo: 'Tesoureiro', ...tesoureiro, inicio: somar(hoje, -400), fim: somar(hoje, 300) }], true)
      const ata = await mandarAta(secretaria, ig, nova(pessoa[pastor]).map((l) => ({ ...l, inicio: posse, fim })), true)
      const parcial = await parcialEsperando(pastor, ig, ata, sai, { pessoa_id: pessoa[eleito] })
      const efeitos = (await previa(parcial)).map((x) => x.efeito)
      await conferir(secretaria, parcial, true)
      return { efeitos, depois: await quemPreside(ig) }
    }

    it('Q2: duas atas principais em vigor; ele é "Tesoureiro" na de antes (ligado ou só pelo nome) e "Pastor titular" na nova; a parcial do Pastor titular fica na dúvida', async () => {
      for (const [rotulo, pelaLigacao] of [
        ['DuasAtas', true],
        ['DuasAtasNome', false],
      ] as const) {
        const r = await duasAtas(rotulo, pelaLigacao, (p) => [{ cargo: 'Pastor titular', pessoa_id: p }, { cargo: 'Secretário', nome: `Secretário Fictício ${rotulo}` }], 'Pastor titular')
        assert.deepEqual(r, { efeitos: ['duvida'], depois: [`Presidente Fictício ${rotulo}`] }, rotulo)
      }
    })

    it('I2 com duas atas principais em vigor: ele é "Tesoureiro" na de antes; a parcial troca o "Presidente da diretoria" (de outra pessoa) da nova: fica a dúvida', async () => {
      const r = await duasAtas('DuasAtasDir', true, () => [{ cargo: 'Presidente da diretoria', nome: 'Leigo Fictício DuasAtasDir' }, { cargo: 'Secretário', nome: 'Secretário Fictício DuasAtasDir' }], 'Presidente da diretoria')
      assert.deepEqual(r, { efeitos: ['duvida'], depois: ['Presidente Fictício DuasAtasDir'] })
    })

    it('R17: a corrente: ele entra de "Tesoureiro" por uma parcial, sai do "Pastor titular" (dúvida) e depois do "Tesoureiro": o acesso não vai ao novo tesoureiro', async () => {
      const ig = await igreja('Igreja Missão Fictícia Corrente')
      const pastor = await ministro('pastor.corrente@portao.local', 'Presidente Fictício Corrente', ig, true)
      const ata = await mandarAta(secretaria, ig, [{ cargo: 'Pastor titular', pessoa_id: pessoa[pastor], inicio: posse, fim }, { cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício Corrente', inicio: posse, fim }], true)
      const passo = async (membro: Membro) => {
        const p = await mandarAta(pastor, ig, [membro], false, { recompoe_id: ata })
        const efeitos = (await previa(p)).map((x) => x.efeito)
        await conferir(secretaria, p, true)
        return { p, efeitos }
      }
      const entra = await passo({ cargo: 'Tesoureiro', pessoa_id: pessoa[pastor], inicio: somar(hoje, -30), fim, substitui_id: await linhaDoCargo(ata, 'Tesoureiro') })
      const titular = pessoa[await ministro('tit.corrente@portao.local', 'Eleito Fictício Corrente Tit', ig)]
      const saiTitular = await passo({ cargo: 'Pastor titular', pessoa_id: titular, inicio: somar(hoje, -20), fim, substitui_id: await linhaDoCargo(ata, 'Pastor titular') })
      const tesoureiro = pessoa[await ministro('tes.corrente@portao.local', 'Eleito Fictício Corrente Tes', ig)]
      const saiTesoureiro = await passo({ cargo: 'Tesoureiro', pessoa_id: tesoureiro, inicio: somar(hoje, -10), fim, substitui_id: await linhaDoCargo(entra.p, 'Tesoureiro') })
      assert.deepEqual([entra.efeitos, saiTitular.efeitos, saiTesoureiro.efeitos], [[], ['duvida'], ['duvida']])
      assert.deepEqual(await quemPreside(ig), ['Presidente Fictício Corrente'])
    })

    it('R8: dois cargos de nome presidente trocados para pessoas diferentes, sem ninguém com o acesso: a conferência passa, e o aviso não fala do acesso', async () => {
      const r = await varios(
        'SemAcesso',
        (p) => [{ cargo: 'Pastor presidente', pessoa_id: p }, { cargo: 'Presidente da diretoria', nome: 'Leigo Fictício SemAcesso' }],
        [
          { sai: 'Pastor presidente', quem: 'Pastor' },
          { sai: 'Presidente da diretoria', quem: 'Dir' },
        ],
        { semAcesso: true },
      )
      assert.deepEqual(r.antes, [])
      assert.deepEqual(r.depois, [])
      assert.match(r.aviso, /foi conferida/)
      assert.doesNotMatch(r.aviso, /acesso/)
    })

    it('R5: a parcial do cargo de outra pessoa (o "Tesoureiro") não fala do acesso de quem é "Pastor titular"', async () => {
      const r = await varios('Alheio', (p) => [{ cargo: 'Pastor titular', pessoa_id: p }, { cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício Alheio' }], [{ sai: 'Tesoureiro', quem: 'Tes' }])
      assert.deepEqual(r.antes, [])
      assert.deepEqual(r.depois, ['Presidente Fictício Alheio'])
      assert.doesNotMatch(r.aviso, /acesso/)
    })

    it('R9: quem tem o acesso é reeleito "Presidente" pela parcial: nada muda, e nem a página nem o aviso falam do acesso', async () => {
      const ig = await igreja('Igreja Missão Fictícia Reeleito')
      const pastor = await ministro('pastor.reeleito@portao.local', 'Presidente Fictício Reeleito', ig, true)
      const ata = await mandarAta(secretaria, ig, [{ cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim }], true)
      const parcial = await parcialEsperando(pastor, ig, ata, 'Presidente', { pessoa_id: pessoa[pastor] })
      assert.deepEqual(await previa(parcial), [])
      await conferir(secretaria, parcial, true)
      assert.deepEqual(await quemPreside(ig), ['Presidente Fictício Reeleito'])
      assert.doesNotMatch(await avisoDaParcial(pastor), /acesso/)
    })

    it('R10: a posse no futuro também espera quando o eleito não é associado (senão, o acesso sairia antes do dia)', async () => {
      const ig = await igreja('Igreja Missão Fictícia Posse Sai')
      const pastor = await ministro('pastor.possesai@portao.local', 'Presidente Fictício Posse Sai', ig, true)
      const ata = await mandarAta(secretaria, ig, [{ cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim }], true)
      const parcial = await mandarAta(pastor, ig, [{ cargo: 'Presidente', nome: 'Eleito Fictício Posse Sai', inicio: somar(hoje, 5), fim, substitui_id: await linhaDoCargo(ata, 'Presidente') }], false, {
        recompoe_id: ata,
      })
      assert.deepEqual((await previa(parcial)).map((x) => x.efeito), ['sai'])
      await assert.rejects(conferir(secretaria, parcial, true), (e: Error & { code?: string }) => e.code === 'P0001' && /A posse do novo presidente/.test(e.message))
      assert.deepEqual(await quemPreside(ig), ['Presidente Fictício Posse Sai'])
    })

    it('R11: a página não mostra nada da parcial arquivada', async () => {
      const ig = await igreja('Igreja Missão Fictícia Arquivada')
      const pastor = await ministro('pastor.arquivada@portao.local', 'Presidente Fictício Arquivada', ig, true)
      const eleito = await ministro('eleito.arquivada@portao.local', 'Eleito Fictício Arquivada', ig)
      const ata = await mandarAta(secretaria, ig, [{ cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim }], true)
      const parcial = await parcialEsperando(pastor, ig, ata, 'Presidente', { pessoa_id: pessoa[eleito] })
      assert.deepEqual((await previa(parcial)).map((x) => x.efeito), ['passa'])
      await db.query('update public.igreja_documentos set arquivado_em = now() where id = $1', [parcial])
      assert.deepEqual(await previa(parcial), [])
    })

    it('R18: o cargo acrescentado que ainda espera a secretaria não conta como outro cargo dele: a parcial do "Pastor titular" passa o acesso (N14)', async () => {
      const ig = await igreja('Igreja Missão Fictícia Acrescentado')
      const pastor = await ministro('pastor.acrescentado@portao.local', 'Presidente Fictício Acrescentado', ig, true)
      const eleito = await ministro('eleito.acrescentado@portao.local', 'Eleito Fictício Acrescentado', ig)
      const ata = await mandarAta(secretaria, ig, [{ cargo: 'Pastor titular', pessoa_id: pessoa[pastor], inicio: posse, fim }, { cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício Acrescentado', inicio: posse, fim }], true)
      await chamar(pastor, 'select public.acrescentar_cargos($1, $2::jsonb)', [
        ata,
        JSON.stringify({ diretoria: [{ cargo: 'Vogal', pessoa_id: pessoa[pastor], inicio: posse, fim }], partes: [], pela_secretaria: false }),
      ])
      const parcial = await parcialEsperando(pastor, ig, ata, 'Pastor titular', { pessoa_id: pessoa[eleito] })
      assert.deepEqual((await previa(parcial)).map((x) => x.efeito), ['passa'])
      await conferir(secretaria, parcial, true)
      assert.deepEqual(await quemPreside(ig), ['Eleito Fictício Acrescentado'])
    })

    // -----------------------------------------------------------------
    // A reconferência 2 da #147 (14/12/2026): as duas guardas do nome que nenhum teste segurava (R2-m2)
    // -----------------------------------------------------------------
    it('R2-m2 (N6): a linha ligada a OUTRO ministro com o mesmo nome do cadastro não é de quem tem o acesso: a parcial dela não fala do acesso', async () => {
      for (const [rotulo, linhas] of [
        // quem tem o acesso não está na ata, e o homônimo é o "Tesoureiro" (no erro, o acesso iria ao novo tesoureiro)
        ['N6fora', (_p: string, h: string) => [{ cargo: 'Pastor titular', nome: 'Pastor Fictício Outro N6fora' }, { cargo: 'Tesoureiro', pessoa_id: h }]],
        // quem tem o acesso é o "Pastor titular", e o homônimo, o "Tesoureiro" (no erro, a dúvida)
        ['N6dele', (p: string, h: string) => [{ cargo: 'Pastor titular', pessoa_id: p }, { cargo: 'Tesoureiro', pessoa_id: h }]],
      ] as const) {
        const r = await varios(rotulo, linhas, [{ sai: 'Tesoureiro', quem: 'Tes' }], { homonimo: true })
        assert.deepEqual(r.antes, [], rotulo)
        assert.deepEqual(r.depois, [`Presidente Fictício ${rotulo}`], rotulo)
        assert.doesNotMatch(r.aviso, /acesso/, rotulo)
      }
    })

    it('R2-m2 (N3): o primeiro nome dentro de outro nome ("Ana" em "Mariana") não é ele: o "Presidente da diretoria" de outra pessoa não impede o acesso de passar', async () => {
      const r = await varios('N3', (p) => [{ cargo: 'Pastor presidente', pessoa_id: p }, { cargo: 'Presidente da diretoria', nome: 'Mariana Fictícia N3' }], [{ sai: 'Pastor presidente', quem: 'Pres' }], {
        nome: 'Ana Fictícia N3',
      })
      assert.deepEqual(r.antes, [['passa', 'Ana Fictícia N3']])
      assert.deepEqual(r.depois, ['Eleito Fictício N3 Pres'])
    })

    // -----------------------------------------------------------------
    // #161: o nome escrito à mão na ata que não é igual ao do cadastro (migração 20261216110000)
    // -----------------------------------------------------------------
    // [rótulo, o nome do cadastro, o nome como a ata escreve]
    const NOMES_DIFERENTES: [string, string, string][] = [
      ['Semultimo', 'Presidente Fictício Semultimo', 'Pr. Presidente Fictício'],
      ['Filho', 'José Fictício dos Santos Filho', 'José dos Santos'],
      ['Junior', 'Antônio Fictício de Souza Júnior', 'PR. ANTONIO DE SOUZA'],
      ['Neto', 'Pedro Fictício Pereira Neto', 'Pedro Pereira'],
      ['Primeiro', 'João Fictício da Costa', 'Pr. João'],
    ]

    it('#161: o nome na ata diferente do cadastro, e a parcial de outro cargo de quem tem o acesso: na dúvida, nada muda', async () => {
      for (const [rotulo, cadastro, naAta] of NOMES_DIFERENTES) {
        const r = await varios(`Nome${rotulo}`, (p) => [{ cargo: 'Pastor titular', nome: naAta }, { cargo: 'Tesoureiro', pessoa_id: p }], [{ sai: 'Tesoureiro', quem: 'Tes' }], { nome: cadastro })
        ficaADuvida(r, rotulo, cadastro)
      }
    })

    it('#161: o nome na ata diferente do cadastro, e a parcial do "Presidente da diretoria" de outra pessoa: na dúvida, nada muda', async () => {
      for (const [rotulo, cadastro, naAta] of NOMES_DIFERENTES) {
        const r = await varios(
          `NomeDir${rotulo}`,
          () => [{ cargo: 'Pastor titular', nome: naAta }, { cargo: 'Presidente da diretoria', nome: `Leigo Fictício ${rotulo}` }],
          [{ sai: 'Presidente da diretoria', quem: 'Dir' }],
          { nome: cadastro },
        )
        ficaADuvida(r, rotulo, cadastro)
      }
    })

    it('#161: os parentes e quem só tem um nome em comum não são quem tem o acesso: o acesso passa ao eleito', async () => {
      const r = await varios(
        'NomeOutros',
        (p) => [
          { cargo: 'Pastor titular', pessoa_id: p },
          { cargo: 'Tesoureiro', nome: 'Maria Batista da Silva' }, // os mesmos sobrenomes
          { cargo: 'Secretário', nome: 'João Pereira da Costa' }, // o primeiro nome (e o "da")
          { cargo: 'Vice-presidente', nome: 'Pr. Silva' }, // só o último
        ],
        [{ sai: 'Pastor titular', quem: 'Tit' }],
        { nome: 'João Batista da Silva' },
      )
      assert.deepEqual(r.antes, [['passa', 'João Batista da Silva']])
      assert.deepEqual(r.depois, ['Eleito Fictício NomeOutros Tit'])
    })

    it('#161: interno.linha_pode_ser_de, nome a nome', async () => {
      // [o nome na ata, o nome do cadastro, pode ser a mesma pessoa?]
      const casos: [string | null, string | null, boolean][] = [
        ['João Batista da Silva', 'João Batista da Silva', true],
        ['Pr. JOÃO SILVA.', 'João Batista da Silva', true],
        ['João Batista', 'João Batista da Silva', true],
        ['João Batista da Sliva', 'João Batista da Silva', true],
        ['Pr. João', 'João Batista da Silva', true],
        ['José dos Santos', 'José dos Santos Filho', true],
        ['José dos Santos Filho', 'José dos Santos', true],
        ['Maria Aparecida de Souza', 'Maria', true], // o cadastro com um nome só
        ['João Pereira da Costa', 'João Batista da Silva', false], // em comum, só o primeiro nome e o "da"
        ['Ana Costa e Lima', 'Ana Souza e Silva', false],
        ['Ana de Lima', 'Ana de Souza', false],
        ['Ana do Carmo', 'Ana do Nascimento', false],
        ['Ana das Neves', 'Ana das Dores', false],
        ['Ana dos Reis', 'Ana dos Santos', false],
        ['Maria Batista da Silva', 'João Batista da Silva', false],
        ['Pr. Silva', 'João Batista da Silva', false],
        ['Joãozinho Silvano', 'João Batista da Silva', false], // pedaço de palavra não conta
        ['João Batistela', 'João Batista da Silva', false],
        ['Mariana Souza', 'Maria', false],
        ['   ', 'João Batista da Silva', false],
        [null, 'João Batista da Silva', false],
        ['João Silva', '', false],
        ['João Silva', null, false],
      ]
      for (const [naAta, cadastro, esperado] of casos) {
        const r = await um<{ r: boolean }>('select interno.linha_pode_ser_de(null, $1, $2, $3) as r', [naAta, pessoa[secretaria], cadastro])
        assert.equal(r.r, esperado, `${naAta} / ${cadastro}`)
      }
    })

    // -----------------------------------------------------------------
    // #171: "ele continua presidente" só pelo nome escrito na ata também é dúvida, com o aviso (migração 20261216140000)
    // -----------------------------------------------------------------
    it('#171: quem tem o acesso sai do "Pastor titular", e o cargo de presidente que fica só tem o nome parecido com o dele: nada muda, e a página e o aviso dizem', async () => {
      // [rótulo, o cargo de presidente que fica, o nome dele na ata, o "Pastor titular" que sai é ligado ao cadastro?]
      const FICA: [string, string, string, boolean][] = [
        ['FicaSobrenome', 'Presidente da diretoria', 'João Batista Pereira', true],
        ['FicaPrimeiro', 'Presidente', 'Pr. Carlos João', true],
        ['FicaUltimo', 'Presidente da diretoria', 'João Pereira Silva', true],
        ['FicaIgual', 'Presidente', 'João Batista da Silva', true],
        ['FicaSemLigacao', 'Presidente', 'João Batista da Silva', false],
      ]
      for (const [rotulo, cargo, naAta, ligado] of FICA) {
        const r = await varios(
          rotulo,
          (p) => [{ cargo: 'Pastor titular', ...(ligado ? { pessoa_id: p } : { nome: 'Pr. João Batista' }) }, { cargo, nome: naAta }, { cargo: 'Tesoureiro', nome: `Leigo Fictício ${rotulo}` }],
          [{ sai: 'Pastor titular', quem: 'Tit' }],
          { nome: 'João Batista da Silva' },
        )
        ficaADuvida(r, rotulo, 'João Batista da Silva')
      }
    })

    it('#171: lançada pela secretaria na ficha (sem a página de conferir), o aviso chega também a quem lançou', async () => {
      const r = await varios(
        'FicaFicha',
        (p) => [{ cargo: 'Pastor titular', pessoa_id: p }, { cargo: 'Presidente da diretoria', nome: 'João Pereira Silva' }],
        [{ sai: 'Pastor titular', quem: 'Tit' }],
        { nome: 'João Batista da Silva', pelaFicha: true },
      )
      assert.deepEqual(r.depois, ['João Batista da Silva'])
      assert.match(r.aviso, DUVIDA('João Batista da Silva'))
      assert.match(await avisoDaParcial(secretaria), /^Igreja Missão Fictícia FicaFicha: .*O acesso de presidente da igreja continua com João Batista da Silva: pela ata/)
    })

    it('#171: ele continua num cargo de presidente ligado ao cadastro: nada muda, e nem a página nem o aviso falam do acesso (mesmo com outro nome parecido na ata)', async () => {
      const r = await varios(
        'FicaLigado',
        (p) => [{ cargo: 'Pastor titular', pessoa_id: p }, { cargo: 'Presidente da diretoria', pessoa_id: p }, { cargo: 'Pastor presidente', nome: 'João Pereira Silva' }],
        [{ sai: 'Pastor titular', quem: 'Tit' }],
        { nome: 'João Batista da Silva' },
      )
      assert.deepEqual(r.antes, [])
      assert.deepEqual(r.depois, ['João Batista da Silva'])
      assert.match(r.aviso, /foi conferida/)
      assert.doesNotMatch(r.aviso, /acesso/)
    })

    it('#171: o cargo de presidente que fica é ligado a OUTRO ministro com o mesmo nome: não é ele que continua presidente, e fica a dúvida', async () => {
      const r = await varios('FicaOutro', (p, h) => [{ cargo: 'Pastor titular', pessoa_id: p }, { cargo: 'Presidente da diretoria', pessoa_id: h }], [{ sai: 'Pastor titular', quem: 'Tit' }], { homonimo: true })
      ficaADuvida(r, 'FicaOutro')
    })

    // -----------------------------------------------------------------
    // #176: quem tem o acesso reeleito com o nome escrito à mão (na mesma migração 20261216140000)
    // -----------------------------------------------------------------
    const CADASTRO = 'João Batista da Silva'

    it('#176: quem tem o acesso é reeleito com o nome escrito à mão, igual ou parecido com o do cadastro: na dúvida, o acesso continua com ele', async () => {
      // [rótulo, o cargo dele na ata, ligado ao cadastro?, o nome do eleito na ata, o cargo do eleito]
      const REELEITO: [string, string, boolean, string, string][] = [
        ['ReIgual', 'Presidente', true, CADASTRO, 'Presidente'],
        ['ReParecido', 'Presidente', true, 'Pr. JOÃO SILVA.', 'Presidente'],
        ['RePrimeiro', 'Pastor presidente', true, 'Pr. João', 'Pastor presidente'],
        ['ReSemLigacao', 'Presidente', false, CADASTRO, 'Presidente'],
        ['RePresidenta', 'Presidenta da igreja', true, CADASTRO, 'Presidenta da igreja'],
        ['ReTitular', 'Pastor titular', true, CADASTRO, 'Pastor titular'],
        ['ReTitularPres', 'Pastor titular', true, 'João Batista', 'Presidente'],
      ]
      for (const [rotulo, sai, ligado, escrito, como] of REELEITO) {
        const r = await varios(
          rotulo,
          (p) => [{ cargo: sai, ...(ligado ? { pessoa_id: p } : { nome: CADASTRO }) }, { cargo: 'Tesoureiro', nome: `Leigo Fictício ${rotulo}` }],
          [{ sai, quem: 'Re', escrito, como }],
          { nome: CADASTRO },
        )
        ficaADuvida(r, rotulo, CADASTRO)
      }
    })

    it('#176: com outro cargo dele na diretoria ("Tesoureiro"), que fica ou vai para outra pessoa, o mesmo', async () => {
      const dele = (p: string) => [{ cargo: 'Presidente', pessoa_id: p }, { cargo: 'Tesoureiro', pessoa_id: p }]
      ficaADuvida(await varios('ReFicaTes', dele, [{ sai: 'Presidente', quem: 'Re', escrito: CADASTRO }], { nome: CADASTRO }), 'ReFicaTes', CADASTRO)
      ficaADuvida(await varios('ReSaiTes', dele, [{ sai: 'Tesoureiro', quem: 'Tes' }, { sai: 'Presidente', quem: 'Re', escrito: CADASTRO }], { nome: CADASTRO }), 'ReSaiTes', CADASTRO)
    })

    it('#176: lançada pela secretaria na ficha (sem a página de conferir), o mesmo, e o aviso chega também a quem lançou', async () => {
      const r = await varios('ReFicha', (p) => [{ cargo: 'Presidente', pessoa_id: p }], [{ sai: 'Presidente', quem: 'Re', escrito: CADASTRO }], { nome: CADASTRO, pelaFicha: true })
      assert.deepEqual(r.depois, [CADASTRO])
      assert.match(r.aviso, DUVIDA(CADASTRO))
      assert.match(await avisoDaParcial(secretaria), /^Igreja Missão Fictícia ReFicha: .*O acesso de presidente da igreja continua com João Batista da Silva: pela ata/)
    })

    it('#176: o sucessor de nome parecido (o filho com o nome do pai), escrito à mão: também é a dúvida, e o acesso espera a secretaria', async () => {
      for (const [rotulo, sai, escrito] of [
        ['ReFilho', 'Presidente', `${CADASTRO} Filho`],
        ['ReFilhoTit', 'Pastor titular', `${CADASTRO} Filho`],
        ['RePrimo', 'Presidente', 'João Gomes Silva'],
      ] as const) {
        const r = await varios(rotulo, (p) => [{ cargo: sai, pessoa_id: p }], [{ sai, quem: 'Novo', escrito }], { nome: CADASTRO })
        ficaADuvida(r, rotulo, CADASTRO)
      }
    })

    it('#176: na dúvida, a conferência não espera o dia da posse: nenhum acesso muda', async () => {
      const r = await varios('RePosse', (p) => [{ cargo: 'Presidente', pessoa_id: p }], [{ sai: 'Presidente', quem: 'Re', escrito: CADASTRO }], { nome: CADASTRO, posseEm: 5 })
      ficaADuvida(r, 'RePosse', CADASTRO, ESPERA(CADASTRO, somar(hoje, 5)))
    })

    it('#176: o eleito escrito à mão que não pode ser quem tem o acesso: continua como era (quem presidia deixa o acesso)', async () => {
      for (const [rotulo, escrito] of [
        ['ReOutro', 'Carlos Fictício Pereira'],
        ['ReParente', 'Maria Batista da Silva'], // os mesmos sobrenomes
        ['ReXara', 'João Pereira da Costa'], // só o primeiro nome (e o "da")
      ] as const) {
        const r = await varios(rotulo, (p) => [{ cargo: 'Presidente', pessoa_id: p }], [{ sai: 'Presidente', quem: 'Novo', escrito }], { nome: CADASTRO })
        assert.deepEqual(r.antes, [['sai', CADASTRO]], rotulo)
        assert.deepEqual(r.depois, [], rotulo)
        assert.match(r.aviso, new RegExp(`${CADASTRO} deixou o acesso de presidente da igreja, e a igreja fica sem esse acesso até ${escrito} se associar ao COMEP\\.`), rotulo)
      }
    })

    it('#176: o eleito ligado ao cadastro de OUTRO ministro com o mesmo nome: o acesso passa a ele; sem a associação em vigor, quem presidia o deixa, como era', async () => {
      for (const [rotulo, ativo] of [
        ['LigOutro', true],
        ['LigOutroInativo', false],
      ] as const) {
        const ig = await igreja(`Igreja Missão Fictícia ${rotulo}`)
        const pastor = await ministro(`pastor.${rotulo.toLowerCase()}@portao.local`, CADASTRO, ig, true)
        const outro = pessoa[await ministro(`outro.${rotulo.toLowerCase()}@portao.local`, CADASTRO, ig)]
        const ata = await mandarAta(secretaria, ig, [{ cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: posse, fim }], true)
        const parcial = await parcialEsperando(pastor, ig, ata, 'Presidente', { pessoa_id: outro })
        // desligado do COMEP depois de mandada a ata (o envio só aceita o associado ativo)
        if (!ativo) await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [outro])
        assert.deepEqual((await previa(parcial)).map((x) => x.efeito), [ativo ? 'passa' : 'sai'], rotulo)
        await conferir(secretaria, parcial, true)
        const tem = await db.query<{ pessoa_id: string }>('select pessoa_id from public.vinculos_igreja where igreja_id = $1 and pastor_presidente and fim is null and arquivado_em is null', [ig])
        assert.deepEqual(tem.rows.map((x) => x.pessoa_id), ativo ? [outro] : [], rotulo)
      }
    })
  })

  // -------------------------------------------------------------------
  // Os menores da reconferência 2 (#147): N15, a 1ª consulta da situação da igreja
  // -------------------------------------------------------------------
  describe('N15: a eleição parcial esperando não conta como a ata que nunca veio', () => {
    it('com a ata principal só no futuro e a parcial dela mandada dentro do prazo, a ata continua vencida', async () => {
      // a igreja de 2020 que nunca mandou a ata da diretoria até hoje: a ata principal, conferida, começa daqui a 10
      // dias; no dia de hoje, a ata "nunca veio", e o prazo para mandar terminou em 2020. Ela é ativada hoje (para quem
      // preside poder mandar a parcial) e passa a 2020 depois.
      const ig = await igreja('Igreja Missão Fictícia N15')
      const pastor = await ministro('pastor.n15@menores.local', 'Presidente Fictício N15', ig, true)
      await enviar(secretaria, ig, { tipo: 'estatuto', pela_secretaria: true })
      await enviar(secretaria, ig, { tipo: 'cartao_cnpj', natureza: 'organizacao_religiosa', pela_secretaria: true })
      await enviar(secretaria, ig, { tipo: 'alvara', valido_de: somar(hoje, -10), valido_ate: somar(hoje, 1000), pela_secretaria: true })
      const ata = await mandarAta(
        secretaria,
        ig,
        [
          { cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: somar(hoje, 10), fim: somar(hoje, 1400) },
          { cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício N15', inicio: somar(hoje, 10), fim: somar(hoje, 1400) },
        ],
        true,
      )
      const parcial = await mandarAta(
        pastor,
        ig,
        [{ cargo: 'Tesoureiro', nome: 'Tesoureiro Fictício Novo N15', inicio: somar(hoje, 20), fim: somar(hoje, 1400), substitui_id: await linhaDoCargo(ata, 'Tesoureiro') }],
        false,
        { recompoe_id: ata },
      )
      // a igreja ativada em 2020 e a parcial "mandada" dentro dos 30 dias de lá (a consulta olha o dia do envio)
      await db.query("update public.igrejas set ativada_em = '2020-01-01' where id = $1", [ig])
      await db.query("update public.igreja_documentos set criado_em = '2020-01-15 12:00:00-03' where id = $1", [parcial])
      const s = (await um<{ s: Situacao & { pendencias: string[] } }>('select interno.situacao_igreja($1, $2::date) as s', [ig, hoje])).s
      assert.deepEqual([s.situacao, s.vencidos, s.pendencias, s.perfil_bloqueado], ['suspensa', ['ata_diretoria'], [], true])
    })
  })
})

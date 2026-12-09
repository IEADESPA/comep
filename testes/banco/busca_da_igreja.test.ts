// A busca da igreja (rodada 39, tela 9.26, aprovada pelo presidente em 08/12/2026). Rodar: npm test
//   * Uma busca só, no servidor, para qualquer login: pelo CNPJ (só inteiro, com ou sem pontos), pela sigla, pelo nome
//     (a razão social) e pelos nomes conhecidos ("Também conhecida como"), com ou sem acento, por um pedaço; "parecido"
//     quando as palavras batem pelo começo ("água viva" acha "Águas Vivas"). O texto comprido do pedido ("AD Água Viva
//     Cidade Nova") acha com parte das palavras (M1 do portão de 08/12/2026).
//   * Devolve só o nome, a sigla, o bairro e por onde achou (S1-02 e a pergunta 2 da rodada: sem a denominação). O CNPJ
//     e a situação, só para a secretaria e a presidência. O CNPJ que alguém digita nunca volta para ele.
//   * Os nomes conhecidos (pergunta 1): quem muda é a secretaria, a presidência e quem preside a igreja, sem
//     conferência, com a auditoria; ninguém grava direto na tabela.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'

// CNPJs fictícios com os dígitos certos (a regra da Receita, sem ligação com ninguém)
function cnpjFicticio(base: string): string {
  const v = base.split('').map((c) => c.charCodeAt(0) - 48)
  const dv = (pesos: number[]) => {
    const soma = pesos.reduce((s, p, i) => s + v[i] * p, 0)
    return soma % 11 < 2 ? 0 : 11 - (soma % 11)
  }
  v.push(dv([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
  v.push(dv([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
  return base + v.slice(12).join('')
}
const comPontos = (c: string) => `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`

type Achada = {
  id: string
  nome: string
  sigla: string | null
  bairro: string | null
  achada_por: string
  parecido: boolean
  nome_conhecido: string | null
  cnpj: string | null
  situacao: string | null
}

describe('A busca da igreja (9.26)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let comum: string
  let pastorA: string
  let ministroA: string
  let pastorB: string
  let bairroCidadeNova: string
  let igrejaA: string
  let igrejaB: string
  let igrejaC: string
  let igrejaEmAnalise: string
  let igrejaArquivada: string
  const CNPJ_A = cnpjFicticio('123456780001')
  const CNPJ_B = cnpjFicticio('234567890001')

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const linhas = async <T>(quem: string | null, sql: string, params: unknown[] = []) => (await chamar(quem, sql, params)).rows as T[]
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const buscar = (quem: string | null, texto: string) => linhas<Achada>(quem, 'select * from public.buscar_igrejas($1)', [texto])
  const salvar = (quem: string, igreja: string, nomes: string[]) =>
    chamar(quem, 'select public.salvar_nomes_conhecidos($1, $2::text[])', [igreja, nomes])
  const nomesDe = async (igreja: string) =>
    (await um<{ n: string[] }>('select nomes_conhecidos as n from public.igrejas where id = $1', [igreja])).n

  async function ministro(email: string, nome: string, igreja: string, presidente = false) {
    const usuario = await criarUsuario(db, email, nome)
    const pessoa = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, $3)', [pessoa, igreja, presidente])
    return usuario
  }
  async function igreja(nome: string, sigla: string | null, bairro: string | null, cnpj: string | null, cadastro = 'completo') {
    return (
      await um<{ id: string }>(
        `insert into public.igrejas (nome, sigla, bairro_id, cnpj, cadastro, natureza_juridica)
         values ($1, $2, $3, $4, $5, case when $5 = 'completo' then 'organizacao_religiosa' end)
         returning id`,
        [nome, sigla, bairro, cnpj, cadastro],
      )
    ).id
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@busca.local', 'Secretaria da Busca')
    await darPerfil(db, secretaria, 'secretaria')
    presidencia = await criarUsuario(db, 'presidencia@busca.local', 'Presidência da Busca')
    await darPerfil(db, presidencia, 'presidencia')
    comum = await criarUsuario(db, 'comum@busca.local', 'Candidato Fictício da Busca')
    bairroCidadeNova = (await um<{ id: string }>("insert into public.bairros (nome) values ('Cidade Nova Fictícia') returning id")).id
    const bairroRio = (await um<{ id: string }>("insert into public.bairros (nome) values ('Rio Verde Fictício') returning id")).id
    const denominacao = (await um<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação Fictícia da Busca') returning id")).id
    igrejaA = await igreja('Igreja Evangélica Assembleia de Deus Missão Água Viva', 'IEADMAV', bairroCidadeNova, CNPJ_A)
    igrejaB = await igreja('Igreja Batista Fonte de Água Viva', 'IBFAV', bairroRio, CNPJ_B)
    igrejaC = await igreja('Comunidade Cristã Águas Vivas', 'CCAV', null, null, 'sem_registro')
    igrejaArquivada = await igreja('Igreja Arquivada da Água Viva', 'IAAV', null, cnpjFicticio('345678900001'))
    await db.query('update public.igrejas set arquivado_em = now() where id = $1', [igrejaArquivada])
    pastorA = await ministro('pastor.a@busca.local', 'Presidente Fictício da Água Viva', igrejaA, true)
    ministroA = await ministro('ministro.a@busca.local', 'Ministro Fictício da Água Viva', igrejaA)
    pastorB = await ministro('pastor.b@busca.local', 'Presidente Fictício da Fonte', igrejaB, true)
    // a igreja que um ministro cadastrou e a secretaria ainda confere: fica fora da busca
    igrejaEmAnalise = (
      await linhas<{ id: string }>(ministroA, 'select public.pedir_cadastro_igreja($1::jsonb) as id', [
        JSON.stringify({ nome: 'Igreja Água Viva em Análise', sigla: 'IAVA', denominacao_id: denominacao, cnpj: cnpjFicticio('456789010001'), natureza_juridica: 'organizacao_religiosa' }),
      ])
    )[0].id
    // os nomes conhecidos da igreja A, gravados pela secretaria
    await salvar(secretaria, igrejaA, ['Ministério Água Viva', 'AD Água Viva'])
  })

  describe('quem busca e o que recebe', () => {
    it('o visitante (sem login) não busca', async () => {
      await assert.rejects(buscar(null, 'água viva'), erroComCodigo(SEM_PERMISSAO))
    })

    it('o prazo para ligar a igreja: qualquer login lê só a data (o "Seguir com o nome que escrevi"); o visitante não', async () => {
      const [{ prazo }] = await linhas<{ prazo: string }>(comum, 'select public.prazo_ligar_igreja()::text as prazo')
      assert.equal(prazo, '2027-04-28')
      await assert.rejects(chamar(null, 'select public.prazo_ligar_igreja()'), erroComCodigo(SEM_PERMISSAO))
      // a configuração continua fechada para quem não é do COMEP
      assert.deepEqual(await linhas(comum, 'select prazo_ligar_igreja from public.config_carga_inicial'), [])
    })

    it('qualquer login acha pelo pedaço do nome: só o nome, a sigla, o bairro e por onde achou', async () => {
      const achadas = await buscar(comum, 'água viva')
      const ids = achadas.map((a) => a.id)
      assert.ok(ids.includes(igrejaA) && ids.includes(igrejaB) && ids.includes(igrejaC), JSON.stringify(achadas))
      const a = achadas.find((x) => x.id === igrejaA)!
      assert.equal(a.sigla, 'IEADMAV')
      assert.equal(a.bairro, 'Cidade Nova Fictícia')
      assert.equal(a.achada_por, 'nome')
      assert.equal(a.parecido, false)
      for (const x of achadas) {
        assert.equal(x.cnpj, null, 'o CNPJ não sai para a conta comum')
        assert.equal(x.situacao, null, 'a situação não sai para a conta comum')
        assert.equal('denominacao' in x, false, 'sem a denominação (pergunta 2)')
      }
    })

    it('nunca a igreja arquivada nem a que está em análise', async () => {
      const ids = (await buscar(secretaria, 'água viva')).map((a) => a.id)
      assert.ok(!ids.includes(igrejaArquivada))
      assert.ok(!ids.includes(igrejaEmAnalise))
      assert.deepEqual(await buscar(secretaria, 'IAVA'), [])
    })

    it('a secretaria e a presidência recebem também o CNPJ e a situação', async () => {
      for (const quem of [secretaria, presidencia]) {
        const achadas = await buscar(quem, 'água viva')
        const a = achadas.find((x) => x.id === igrejaA)!
        assert.equal(a.cnpj, CNPJ_A)
        assert.ok(a.situacao, 'a situação da igreja')
        const c = achadas.find((x) => x.id === igrejaC)!
        assert.equal(c.cnpj, null)
        assert.equal(c.situacao, 'sem_registro')
      }
    })

    // B2 do portão (08/12/2026): a lista de quem vê é fechada; a tesouraria, o Conselho Fiscal e quem preside (a
    // própria igreja ou outra) não recebem o CNPJ nem a situação, nem buscando pelo CNPJ
    it('a tesouraria, o Conselho Fiscal e quem preside igreja NÃO recebem o CNPJ nem a situação', async () => {
      const tesouraria = await criarUsuario(db, 'tesouraria@busca.local', 'Tesouraria Fictícia da Busca')
      await darPerfil(db, tesouraria, 'tesouraria')
      const fiscal = await criarUsuario(db, 'fiscal@busca.local', 'Conselho Fiscal Fictício da Busca')
      await darPerfil(db, fiscal, 'conselho_fiscal')
      for (const [quem, rotulo] of [[tesouraria, 'tesouraria'], [fiscal, 'Conselho Fiscal'], [pastorA, 'quem preside a A'], [pastorB, 'quem preside a B']]) {
        for (const texto of ['água viva', CNPJ_A]) {
          const achadas = await buscar(quem, texto)
          assert.ok(achadas.some((x) => x.id === igrejaA), `${rotulo} acha a igreja A por "${texto}"`)
          for (const x of achadas) {
            assert.equal(x.cnpj, null, `${rotulo}: o CNPJ de ${x.nome}`)
            assert.equal(x.situacao, null, `${rotulo}: a situação de ${x.nome}`)
          }
        }
      }
    })

    it('com ou sem acento, em maiúscula ou minúscula', async () => {
      for (const texto of ['agua viva', 'ÁGUA VIVA', 'Agua Viva']) {
        const ids = (await buscar(comum, texto)).map((a) => a.id)
        assert.ok(ids.includes(igrejaA) && ids.includes(igrejaB), texto)
      }
    })

    it('"parecido": as palavras batem pelo começo (água viva acha Águas Vivas)', async () => {
      const c = (await buscar(comum, 'água viva')).find((x) => x.id === igrejaC)!
      assert.equal(c.achada_por, 'nome')
      assert.equal(c.parecido, true)
      // as palavras que não distinguem ("igreja", "de") não atrapalham
      const ids = (await buscar(comum, 'igreja de aguas vivas')).map((a) => a.id)
      assert.ok(ids.includes(igrejaC))
    })

    // M1 do portão (08/12/2026): a secretaria abre o "Ligar à igreja" com o que o ministro escreveu no pedido, que
    // traz o bairro ou o "AD". Para a secretaria e a presidência (que ligam o ministro e veem o CNPJ e a situação para
    // distinguir), com três palavras ou mais basta que duas batam (a palavra de uma ou duas letras, só inteira), e as
    // que mais batem vêm primeiro; com uma ou duas palavras, continuam todas. A sigla inteira entre as palavras acha
    // para qualquer login.
    it('o que o ministro escreveu no pedido ("AD Água Viva Cidade Nova") acha a igreja: basta parte das palavras', async () => {
      const adventista = await igreja('Igreja Adventista Nova Esperança Fictícia', null, null, null, 'sem_registro')
      const achadas = await buscar(secretaria, 'AD Água Viva Cidade Nova')
      const ids = achadas.map((a) => a.id)
      assert.ok(ids.includes(igrejaA) && ids.includes(igrejaB) && ids.includes(igrejaC), JSON.stringify(achadas))
      // a que mais bate vem primeiro: o nome conhecido "AD Água Viva" tem três das palavras
      assert.equal(achadas[0].id, igrejaA)
      assert.equal(achadas[0].achada_por, 'nome_conhecido')
      assert.equal(achadas[0].nome_conhecido, 'AD Água Viva')
      for (const a of achadas) assert.equal(a.parecido, true, a.nome)
      // "ad" não vale como começo de "Adventista", e só "Nova" não basta
      assert.ok(!ids.includes(adventista), 'uma palavra só não basta')

      const porExtenso = await buscar(secretaria, 'Assembleia de Deus Agua Viva Cidade Nova')
      assert.equal(porExtenso[0].id, igrejaA, JSON.stringify(porExtenso))
      assert.equal(porExtenso[0].achada_por, 'nome')

      const pelaSigla = await buscar(secretaria, 'ieadmav cidade nova')
      assert.equal(pelaSigla[0]?.id, igrejaA, JSON.stringify(pelaSigla))
      assert.equal(pelaSigla[0].achada_por, 'sigla')

      // com duas palavras, as duas têm de bater (quem digita "água esp" não vê toda igreja com "água")
      assert.deepEqual(await buscar(secretaria, 'água esperança'), [])
    })

    it('o ministro (no pedido e na troca) continua com todas as palavras: o texto comprido não lhe mostra outras igrejas', async () => {
      // senão quem tem a igreja fora do sistema veria as que só dividem duas palavras com a dele, e marcaria a errada
      for (const quem of [comum, pastorA]) {
        assert.deepEqual(await buscar(quem, 'AD Água Viva Cidade Nova'), [])
        assert.deepEqual(await buscar(quem, 'Assembleia de Deus Agua Viva Cidade Nova'), [])
      }
      // a sigla inteira entre as palavras acha para qualquer login
      const pelaSigla = await buscar(comum, 'ieadmav cidade nova')
      assert.deepEqual(pelaSigla.map((a) => [a.id, a.achada_por]), [[igrejaA, 'sigla']])
    })

    // R2 da reconferência (08/12/2026): a palavra repetida conta uma vez só
    it('a palavra repetida conta uma vez: "nova nova batista" não acha a igreja em que só "nova" bate', async () => {
      const novaAlianca = await igreja('Comunidade Fictícia Nova Aliança', null, null, null, 'sem_registro')
      const deusProvera = await igreja('Comunidade Fictícia Deus Proverá', null, null, null, 'sem_registro')
      const ids = async (texto: string) => (await buscar(secretaria, texto)).map((a) => a.id)
      assert.ok(!(await ids('nova nova batista')).includes(novaAlianca), 'só "nova" bate')
      assert.ok(!(await ids('Igreja de Deus Deus é Amor')).includes(deusProvera), 'só "deus" bate')
      // e com duas palavras diferentes batendo, acha (o teste não passa à toa)
      assert.ok((await ids('nova nova aliança batista')).includes(novaAlianca))
    })

    // R3 da reconferência (08/12/2026): as duas guardas que nenhum teste segurava
    it('o nome conhecido com uma palavra só batendo não traz a igreja; com duas, traz', async () => {
      const rocha = await igreja('Igreja Fictícia da Pedra Eterna', null, null, null, 'sem_registro')
      await salvar(secretaria, rocha, ['Rocha Firme'])
      const ids = async (texto: string) => (await buscar(secretaria, texto)).map((a) => a.id)
      assert.ok(!(await ids('rocha viva cidade')).includes(rocha), 'só "rocha" bate no nome conhecido')
      const achadas = await buscar(secretaria, 'rocha firme cidade')
      const r = achadas.find((a) => a.id === rocha)
      assert.equal(r?.achada_por, 'nome_conhecido', JSON.stringify(achadas))
      assert.equal(r?.nome_conhecido, 'Rocha Firme')
    })

    it('a sigla de uma ou duas letras no meio do texto não acha a igreja (o "AD" de "AD Parauapebas Centro")', async () => {
      const siglaCurta = await igreja('Congregação Fictícia de Sigla Curta', 'AD', null, null, 'sem_registro')
      for (const quem of [secretaria, comum]) {
        assert.ok(!(await buscar(quem, 'AD Parauapebas Centro')).some((a) => a.id === siglaCurta))
      }
      // sozinha, a sigla curta acha (a busca pela sigla de sempre)
      assert.ok((await buscar(comum, 'AD')).some((a) => a.id === siglaCurta && a.achada_por === 'sigla'))
    })

    it('a busca do texto curto, vazio ou só de sinais não devolve nada', async () => {
      assert.deepEqual(await buscar(comum, ''), [])
      assert.deepEqual(await buscar(comum, 'a'), [])
      assert.deepEqual(await buscar(comum, '  .-/  '), [])
    })

    it('o lixo e a tentativa de injeção não quebram nem acham nada', async () => {
      assert.deepEqual(await buscar(comum, "'; drop table public.igrejas; --"), [])
      assert.deepEqual(await buscar(comum, '%'), [])
      assert.deepEqual(await buscar(comum, '_ _'), [])
      assert.deepEqual(await buscar(comum, 'x'.repeat(5000)), [])
      assert.ok((await um<{ n: number }>('select count(*)::int as n from public.igrejas')).n >= 5)
    })

    it('no máximo 20 igrejas', async () => {
      for (let i = 0; i < 25; i++) await igreja(`Igreja Fictícia Lote ${String(i).padStart(2, '0')}`, null, null, null, 'sem_registro')
      assert.equal((await buscar(comum, 'lote')).length, 20)
    })
  })

  describe('pelo CNPJ: só o inteiro, e ele não volta para quem digitou', () => {
    it('acha pelo CNPJ completo, com ou sem pontos', async () => {
      for (const texto of [CNPJ_A, comPontos(CNPJ_A), ` ${comPontos(CNPJ_A)} `]) {
        const achadas = await buscar(comum, texto)
        assert.deepEqual(achadas.map((a) => a.id), [igrejaA], texto)
        assert.equal(achadas[0].achada_por, 'cnpj')
        assert.equal(achadas[0].cnpj, null)
      }
    })

    it('o CNPJ inteiro acha só a igreja dele, não a outra da mesma raiz (a filial)', async () => {
      const filial = await igreja('Congregação Fictícia da Mesma Raiz', 'CFMR', null, cnpjFicticio('123456780002'))
      assert.deepEqual((await buscar(comum, CNPJ_A)).map((a) => a.id), [igrejaA])
      assert.deepEqual((await buscar(comum, cnpjFicticio('123456780002'))).map((a) => a.id), [filial])
    })

    it('não acha por um pedaço do CNPJ (8 dígitos, 13 dígitos)', async () => {
      assert.deepEqual(await buscar(comum, CNPJ_A.slice(0, 8)), [])
      assert.deepEqual(await buscar(comum, comPontos(CNPJ_A).slice(0, 10)), [])
      assert.deepEqual(await buscar(comum, CNPJ_A.slice(0, 13)), [])
      assert.deepEqual(await buscar(comum, CNPJ_A.slice(1)), [])
    })
  })

  describe('pela sigla e pelos nomes conhecidos', () => {
    it('acha pela sigla, em minúsculas e por um pedaço', async () => {
      const [a] = await buscar(comum, 'ieadmav')
      assert.equal(a.id, igrejaA)
      assert.equal(a.achada_por, 'sigla')
      assert.ok((await buscar(comum, 'ibfa')).some((x) => x.id === igrejaB && x.achada_por === 'sigla'))
    })

    it('acha pelo nome conhecido e diz qual', async () => {
      const achadas = await buscar(comum, 'ministério água')
      const a = achadas.find((x) => x.id === igrejaA)!
      assert.equal(a.achada_por, 'nome_conhecido')
      assert.equal(a.nome_conhecido, 'Ministério Água Viva')
      assert.ok(!achadas.some((x) => x.id === igrejaB))
    })

    it('duas igrejas com o mesmo nome conhecido: a busca devolve as duas', async () => {
      await salvar(secretaria, igrejaB, ['Ministério do Seta'])
      await salvar(secretaria, igrejaC, ['Ministério do Seta', 'Seta'])
      const ids = (await buscar(comum, 'ministério do seta')).map((a) => a.id)
      assert.ok(ids.includes(igrejaB) && ids.includes(igrejaC))
    })
  })

  describe('"Também conhecida como": quem muda e as regras', () => {
    it('a secretaria e a presidência gravam; os nomes repetidos (com outro acento) ficam uma vez só', async () => {
      await salvar(presidencia, igrejaA, ['Ministério Água Viva', '  AD   Água Viva ', 'ministerio agua viva'])
      assert.deepEqual(await nomesDe(igrejaA), ['Ministério Água Viva', 'AD Água Viva'])
    })

    it('quem preside a igreja grava os da igreja dele, sem a secretaria conferir', async () => {
      await salvar(pastorA, igrejaA, ['Ministério Água Viva', 'AD Água Viva', 'Água Viva da Cidade Nova'])
      assert.deepEqual(await nomesDe(igrejaA), ['Ministério Água Viva', 'AD Água Viva', 'Água Viva da Cidade Nova'])
    })

    it('o ministro comum da igreja, quem preside outra igreja e a conta comum não mudam', async () => {
      for (const quem of [ministroA, pastorB, comum]) {
        await assert.rejects(salvar(quem, igrejaA, ['Outro Nome']), erroComCodigo(SEM_PERMISSAO))
      }
      assert.deepEqual(await nomesDe(igrejaA), ['Ministério Água Viva', 'AD Água Viva', 'Água Viva da Cidade Nova'])
    })

    it('ninguém grava direto na tabela, nem lê a coluna sem a ficha', async () => {
      for (const quem of [secretaria, pastorA, comum]) {
        await assert.rejects(
          chamar(quem, "update public.igrejas set nomes_conhecidos = '{Direto}' where id = $1", [igrejaA]),
          erroComCodigo(SEM_PERMISSAO),
        )
      }
      await assert.rejects(chamar(comum, 'select nomes_conhecidos from public.igrejas'), erroComCodigo(SEM_PERMISSAO))
      const [ficha] = await linhas<{ nomes_conhecidos: string[] }>(secretaria, 'select nomes_conhecidos from public.fichas_das_igrejas($1)', [igrejaA])
      assert.deepEqual(ficha.nomes_conhecidos, ['Ministério Água Viva', 'AD Água Viva', 'Água Viva da Cidade Nova'])
    })

    it('barra o nome com caractere invisível, com uma letra, com mais de 80 e o 21º nome', async () => {
      const ruins = [['Água​Viva'], ['A'], ['x'.repeat(81)], Array.from({ length: 21 }, (_, i) => `Nome Fictício ${i}`)]
      for (const nomes of ruins) {
        await assert.rejects(salvar(secretaria, igrejaA, nomes), erroComCodigo(BLOQUEADO_PELO_BANCO), JSON.stringify(nomes).slice(0, 40))
      }
      await salvar(secretaria, igrejaB, Array.from({ length: 20 }, (_, i) => `Nome Fictício ${i}`))
      assert.equal((await nomesDe(igrejaB)).length, 20)
    })

    it('tirar todos os nomes vale (a lista vazia), e o antigo fica na auditoria', async () => {
      await salvar(secretaria, igrejaC, [])
      assert.deepEqual(await nomesDe(igrejaC), [])
      const r = await um<{ n: number }>(
        `select count(*)::int as n from public.auditoria
         where tabela = 'igrejas' and registro_id = $1 and operacao = 'UPDATE'
           and dados_antes -> 'nomes_conhecidos' ? 'Seta' and dados_depois -> 'nomes_conhecidos' = '[]'::jsonb`,
        [igrejaC],
      )
      assert.equal(r.n, 1)
    })

    it('a igreja que não existe ou foi arquivada: o mesmo "sem permissão" para quem não é da secretaria', async () => {
      await assert.rejects(salvar(pastorA, '00000000-0000-0000-0000-000000000000', ['X Fictício']), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(salvar(pastorA, igrejaArquivada, ['X Fictício']), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(salvar(secretaria, igrejaArquivada, ['X Fictício']), erroComCodigo(BLOQUEADO_PELO_BANCO))
    })

    // A resposta do presidente às perguntas do PR #140 (08/12/2026): o nome conhecido igual à SIGLA de outra igreja é
    // proibido (a mensagem não diz qual igreja); igual ao NOME de outra, pode (há três "Ministério do Céu" na cidade)
    it('barra o nome conhecido igual à sigla de outra igreja (com ou sem pontos, espaço ou maiúscula), sem dizer qual', async () => {
      const antes = await nomesDe(igrejaA)
      // a B (IBFAV) e a C (CCAV) estão na busca; a que está em análise (IAVA) já tem a sigla guardada (o índice único)
      for (const nome of ['IBFAV', 'ibfav', 'I.B.F.A.V.', 'IBF AV', 'CCAV', 'iava']) {
        for (const quem of [secretaria, presidencia, pastorA]) {
          await assert.rejects(
            salvar(quem, igrejaA, [...antes, nome]),
            (erro: { code?: string; message?: string }) =>
              erro.code === BLOQUEADO_PELO_BANCO &&
              erro.message === `"${nome}" é a sigla de outra igreja e não pode ficar em "Também conhecida como".`,
            `${nome} (${quem === pastorA ? 'quem preside' : 'secretaria ou presidência'})`,
          )
        }
      }
      assert.deepEqual(await nomesDe(igrejaA), antes, 'nada foi gravado')
    })

    it('pode a própria sigla, a sigla da igreja arquivada e o NOME de outra igreja (há três "Ministério do Céu")', async () => {
      const ceuA = await igreja('Ministério do Céu', 'MCEUF', null, null, 'sem_registro')
      const ceuB = await igreja('Ministério do Céu', 'MDCF', null, null, 'sem_registro')
      await salvar(pastorB, igrejaB, ['Ministério do Céu', 'IBFAV', 'IAAV'])
      assert.deepEqual(await nomesDe(igrejaB), ['Ministério do Céu', 'IBFAV', 'IAAV'])
      const ids = (await buscar(comum, 'ministério do céu')).map((a) => a.id)
      for (const id of [ceuA, ceuB, igrejaB]) assert.ok(ids.includes(id), JSON.stringify(ids))
    })
  })
})

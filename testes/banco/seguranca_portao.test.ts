// Revisão do portão do ramo fase-5.5/seguranca-modulo1 (25/11/2026): um teste para cada ressalva corrigida.
// Cada bloco falha sem a migração da sua correção. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'

/** Recusado pelo banco (P0001) com a mensagem que casa com o padrão. */
const recusadoCom = (padrao: RegExp) => (erro: unknown) =>
  (erro as { code?: string }).code === BLOQUEADO_PELO_BANCO && padrao.test((erro as { message?: string }).message ?? '')

describe('Revisão do portão — segurança do banco, módulo 1', () => {
  let db: PGlite

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const pessoaDe = async (usuario: string) => (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id

  before(async () => {
    db = await criarBanco()
  })

  describe('Portão 1 — os caminhos de arquivo têm tamanho, e a troca da própria foto tem teto por dia', () => {
    let tituloPastor: string
    let secretaria: string

    before(async () => {
      tituloPastor = (await um<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Pastor(a)'")).id
      secretaria = await criarUsuario(db, 'secretaria.caminhos@teste.local', 'Secretaria Fictícia dos Caminhos')
      await darPerfil(db, secretaria, 'secretaria')
    })

    /** Um caminho da pasta da pessoa com o tamanho pedido (o nome do arquivo completa). */
    const caminhoCom = (pessoa: string, tamanho: number) => {
      const pasta = `pessoas/${pessoa}/`
      return `${pasta}${'a'.repeat(tamanho - pasta.length - 4)}.jpg`
    }

    it('o pedido de associação: a foto e o comprovante com caminho gigante são recusados', async () => {
      const candidato = await criarUsuario(db, 'candidato.caminho@teste.local', 'Candidato Fictício do Caminho')
      const pessoa = await pessoaDe(candidato)
      const pedir = (foto: string, comprovante: string) =>
        chamar(
          candidato,
          `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_informada, foto_caminho, comprovante_caminho,
             declara_principios_fe, declara_estatuto, consente_lgpd)
           values ($1, $2, 'Igreja Fictícia', $3, $4, true, true, true) returning id`,
          [pessoa, tituloPastor, foto, comprovante],
        )
      const normal = `pessoas/${pessoa}/foto-1764000000000.jpg`
      await assert.rejects(pedir(caminhoCom(pessoa, 201), normal), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(pedir(normal, caminhoCom(pessoa, 500_000)), erroComCodigo(BLOQUEADO_PELO_BANCO))
      // até 200 vale (os caminhos das telas têm uns 80); a foto tem a regra do nome dela (foto_pela_secretaria.test.ts)
      await pedir(normal, caminhoCom(pessoa, 200))
    })

    it('a foto da pessoa: caminho gigante recusado; a própria pessoa troca até 10 vezes por dia', async () => {
      const ministro = await criarUsuario(db, 'ministro.foto@teste.local', 'Ministro Fictício da Foto')
      const pessoa = await pessoaDe(ministro)
      const trocar = (quem: string, vez: number) =>
        chamar(quem, 'update public.pessoas set foto_caminho = $1 where id = $2', [`pessoas/${pessoa}/foto-${vez}.jpg`, pessoa])

      await assert.rejects(
        chamar(ministro, 'update public.pessoas set foto_caminho = $1 where id = $2', [caminhoCom(pessoa, 201), pessoa]),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
      // as trocas de ontem não contam
      await db.query(
        `insert into public.auditoria (tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id, ocorrido_em)
         select 'pessoas', $1, 'UPDATE', jsonb_build_object('foto_caminho', 'a' || g), jsonb_build_object('foto_caminho', 'b' || g), $2,
                now() - interval '1 day'
         from generate_series(1, 20) g`,
        [pessoa, ministro],
      )
      for (let vez = 1; vez <= 10; vez++) await trocar(ministro, vez)
      await assert.rejects(trocar(ministro, 11), recusadoCom(/hoje/))
      // mudar o telefone não conta como troca de foto
      await chamar(ministro, "update public.pessoas set telefone = '(94) 99999-0000' where id = $1", [pessoa])
      // a secretaria, que corrige a ficha, não tem esse teto (ela só envia a foto de associado ativo, desde a #170)
      await db.query("insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [pessoa])
      await trocar(secretaria, 12)
      const agora = await um<{ foto_caminho: string }>('select foto_caminho from public.pessoas where id = $1', [pessoa])
      assert.equal(agora.foto_caminho, `pessoas/${pessoa}/foto-12.jpg`)
    })

    it('o informe de pagamento: o comprovante com caminho gigante é recusado', async () => {
      const associado = await criarUsuario(db, 'associado.caminho@teste.local', 'Associado Fictício do Caminho')
      const pessoa = await pessoaDe(associado)
      await db.query("insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [pessoa])
      const cobranca = (
        await um<{ id: string }>(
          `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
           values ($1, 2030, 'mensal', '2030-04-01', '2030-04-10', 'nao_presidente', 1) returning id`,
          [pessoa],
        )
      ).id
      await assert.rejects(
        chamar(associado, "select public.informar_pagamento($1, current_date, 'PIX', $2, null)", [[cobranca], caminhoCom(pessoa, 201)]),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
      await chamar(associado, "select public.informar_pagamento($1, current_date, 'PIX', $2, null)", [[cobranca], caminhoCom(pessoa, 200)])
    })
  })

  describe('Portão 2 — o nome e o telefone: o invisível colado sai, e o limite tem mensagem clara', () => {
    let secretaria: string
    let igreja: string

    // caracteres que não aparecem (escritos por código, para quem lê ver o que é cada um)
    const TAB = '\t'
    const ESPACO_DURO = '\u00a0'
    const HIFEN_INVISIVEL = '\u00ad'
    const ESPACO_ZERO = '\u200b'
    const MARCA_ESQ_DIR = '\u200e'
    const DIRECAO = ['\u202a', '\u202c'] as const
    const PREENCHE_HANGUL = '\u3164'
    const PREENCHE_JAMO = '\u115f'
    const SEPARADOR_MONGOL = '\u180e'
    const ETIQUETA = '\u{e0001}'
    const ACENTO_AGUDO = '\u0301'
    const CIRCUNFLEXO = '\u0302'
    const PONTO_EMBAIXO = '\u0323'

    async function associado(email: string, nome: string) {
      const usuario = await criarUsuario(db, email, nome)
      const pessoa = await pessoaDe(usuario)
      await db.query("insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [pessoa])
      await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao) values ($1, $2, $3)', [pessoa, igreja, 'Pastor auxiliar'])
      return { usuario, pessoa }
    }
    const gravar = (quem: string, pessoa: string, coluna: 'nome' | 'telefone', valor: string) =>
      chamar(quem, `update public.pessoas set ${coluna} = $1 where id = $2`, [valor, pessoa])
    const lido = async (pessoa: string) => um<{ nome: string; telefone: string | null }>('select nome, telefone from public.pessoas where id = $1', [pessoa])

    before(async () => {
      secretaria = await criarUsuario(db, 'secretaria.nomes@teste.local', 'Secretaria Fictícia dos Nomes')
      await darPerfil(db, secretaria, 'secretaria')
      igreja = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia dos Nomes') returning id")).id
    })

    it('a lista do que não aparece está completa, e os nomes reais (até com acento decomposto) continuam valendo', async () => {
      const proibido = async (texto: string) =>
        (await um<{ sim: boolean }>('select interno.tem_caractere_invisivel($1) as sim', [texto])).sim
      for (const ruim of [ESPACO_DURO, HIFEN_INVISIVEL, PREENCHE_HANGUL, PREENCHE_JAMO, SEPARADOR_MONGOL, ETIQUETA, '\u2800', '\ufe0f']) {
        assert.equal(await proibido(`Nome${ruim}Fictício`), true, `U+${ruim.codePointAt(0)!.toString(16)}`)
      }
      assert.equal(await proibido(`Ana${ACENTO_AGUDO.repeat(140)}`), true, '140 acentos empilhados')
      for (const bom of ['José Antônio de Araújo', `Jose${ACENTO_AGUDO} Anto${CIRCUNFLEXO}nio`, `Nguye${PONTO_EMBAIXO}${CIRCUNFLEXO}n Fictício`, "D'Ávila D’Ávila João-Paulo"]) {
        assert.equal(await proibido(bom), false, bom)
      }
    })

    it('o telefone colado com marcas de direção e o nome com tabulação são gravados limpos, pelo próprio e pela secretaria', async () => {
      const { usuario, pessoa } = await associado('ministro.colado@teste.local', 'Ministro Fictício Colado')
      await gravar(usuario, pessoa, 'telefone', `${DIRECAO[0]}(94) 99999-0000${DIRECAO[1]}${MARCA_ESQ_DIR}`)
      // o nome do associado, quem corrige é a secretaria (ele vai na credencial)
      await gravar(secretaria, pessoa, 'nome', `Ministro${TAB}Fictício${ESPACO_ZERO} Colado${ESPACO_DURO}da Silva${PREENCHE_HANGUL}`)
      assert.deepEqual(await lido(pessoa), { nome: 'Ministro Fictício Colado da Silva', telefone: '(94) 99999-0000' })
      // a secretaria cola na ficha: o mesmo
      await gravar(secretaria, pessoa, 'telefone', `94 98888-0000${ESPACO_ZERO}`)
      assert.equal((await lido(pessoa)).telefone, '94 98888-0000')
      // só invisível no telefone: fica sem telefone
      await gravar(usuario, pessoa, 'telefone', `${MARCA_ESQ_DIR}${ESPACO_ZERO}`)
      assert.equal((await lido(pessoa)).telefone, null)
    })

    it('o telefone vai até 40 (dois números cabem); o que passa do limite recebe a mensagem do campo', async () => {
      const { usuario, pessoa } = await associado('ministro.limites@teste.local', 'Ministro Fictício dos Limites')
      await gravar(usuario, pessoa, 'telefone', '(94) 99999-0000 / (94) 98888-0000 recado')
      assert.equal((await lido(pessoa)).telefone, '(94) 99999-0000 / (94) 98888-0000 recado')
      await assert.rejects(gravar(usuario, pessoa, 'telefone', '9'.repeat(41)), recusadoCom(/telefone.*40/))
      await assert.rejects(gravar(secretaria, pessoa, 'nome', 'N'.repeat(151)), recusadoCom(/nome.*150/))
      await assert.rejects(gravar(secretaria, pessoa, 'nome', `${ESPACO_ZERO}${PREENCHE_HANGUL} ${TAB}`), recusadoCom(/nome/i))
    })

    it('o pedido de correção do nome e do telefone já recusa na hora o que o aceite recusaria, e guarda o valor limpo', async () => {
      const { usuario, pessoa } = await associado('ministro.correcao@teste.local', 'Ministro Fictício da Correção')
      const pedir = (campo: string, valor: string) =>
        // a API é a de 5 argumentos (com o anexo, rodada 35); o tamanho é conferido antes do documento
        chamar(usuario, 'select public.pedir_correcao_dado($1, $2, $3, null, null) as id', [pessoa, campo, valor]).then((r) => (r.rows[0] as { id: string }).id)
      await assert.rejects(pedir('telefone', '(94) 99999-0000, falar com a secretária da igreja'), recusadoCom(/telefone.*40/))
      await assert.rejects(pedir('nome', `Ministro Fictício ${'Sobrenome '.repeat(15)}`), recusadoCom(/nome.*150/))
      const id = await pedir('telefone', `${DIRECAO[0]}(94) 97777-0000${DIRECAO[1]}`)
      const pedido = await um<{ valor_pedido: string; texto: string }>('select valor_pedido, texto from public.pedidos_correcao where id = $1', [id])
      assert.equal(pedido.valor_pedido, '(94) 97777-0000')
      assert.doesNotMatch(pedido.texto, /[\u202a-\u202e]/)
      // a secretaria aceita e o cadastro fica com o número limpo
      await chamar(secretaria, 'select public.responder_correcao($1, true, null)', [id])
      assert.equal((await lido(pessoa)).telefone, '(94) 97777-0000')
    })

    it('o cadastro aberto do site também tira o espaço duro e o preenchimento invisível', async () => {
      const conta = await criarUsuario(db, 'nome.duro@teste.local', `Nome${ESPACO_DURO}Fictício${PREENCHE_HANGUL} Duro`)
      assert.equal((await lido(await pessoaDe(conta))).nome, 'Nome Fictício Duro')
    })
  })

  describe('Portão 3 (S5-06) — o nome, o endereço e o telefone da igreja têm tamanho', () => {
    let denominacao: string
    let igreja: string
    let secretaria: string
    let pastor: string
    let ministroNovo: string

    /** CNPJ fictício com os dígitos verificadores certos (12 números de base). */
    const cnpjFicticio = (base: string) => {
      const v = base.split('').map((c) => c.charCodeAt(0) - 48)
      const dv = (pesos: number[]) => {
        const soma = pesos.reduce((s, p, i) => s + v[i] * p, 0)
        return soma % 11 < 2 ? 0 : 11 - (soma % 11)
      }
      v.push(dv([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
      v.push(dv([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
      return base + v.slice(12).join('')
    }
    const daIgreja = (id: string) =>
      um<{ nome: string; endereco: string | null; telefone: string | null }>('select nome, endereco, telefone from public.igrejas where id = $1', [id])

    before(async () => {
      denominacao = (await um<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação Fictícia do Portão') returning id")).id
      igreja = (
        await um<{ id: string }>("insert into public.igrejas (nome, denominacao_id) values ('Igreja Fictícia do Portão', $1) returning id", [denominacao])
      ).id
      secretaria = await criarUsuario(db, 'secretaria.igreja@teste.local', 'Secretaria Fictícia da Igreja')
      await darPerfil(db, secretaria, 'secretaria')
      pastor = await criarUsuario(db, 'pastor.portao@teste.local', 'Pastor Fictício do Portão')
      ministroNovo = await criarUsuario(db, 'ministro.igreja.nova@teste.local', 'Ministro Fictício da Igreja Nova')
      for (const usuario of [pastor, ministroNovo]) {
        await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [
          await pessoaDe(usuario),
        ])
      }
      await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, true)', [await pessoaDe(pastor), igreja])
    })

    it('o pastor presidente grava o endereço até 300 e o telefone até 40; o que passa recebe a mensagem do campo', async () => {
      const gravar = (coluna: 'endereco' | 'telefone', valor: string) =>
        chamar(pastor, `update public.igrejas set ${coluna} = $1 where id = $2`, [valor, igreja])
      await assert.rejects(gravar('endereco', 'R'.repeat(301)), recusadoCom(/endereço.*300/))
      await assert.rejects(gravar('endereco', 'R'.repeat(1_000_000)), recusadoCom(/endereço.*300/))
      await assert.rejects(gravar('telefone', '9'.repeat(41)), recusadoCom(/telefone.*40/))
      await assert.rejects(gravar('telefone', '9'.repeat(1_000_000)), recusadoCom(/telefone.*40/))
      // no limite, vale
      await gravar('endereco', `Rua Fictícia, ${'R'.repeat(286)}`)
      await gravar('telefone', '(94) 99999-0000 / (94) 98888-0000 recado')
      const g = await daIgreja(igreja)
      assert.equal(g.endereco?.length, 300)
      assert.equal(g.telefone, '(94) 99999-0000 / (94) 98888-0000 recado')
    })

    it('o nome da igreja vai até 200, no cadastro pela secretaria e na tabela', async () => {
      const cadastrar = (nome: string) =>
        chamar(secretaria, 'select public.cadastrar_igreja($1::jsonb) as id', [JSON.stringify({ tem_registro: false, nome, denominacao_id: denominacao })])
      await assert.rejects(cadastrar(`Igreja Fictícia ${'I'.repeat(185)}`), recusadoCom(/nome.*200/))
      await assert.rejects(cadastrar('I'.repeat(1_000_000)), recusadoCom(/nome.*200/))
      const nome200 = `Igreja Fictícia ${'I'.repeat(184)}`
      const id = ((await cadastrar(nome200)).rows[0] as { id: string }).id
      assert.equal((await daIgreja(id)).nome, nome200)
      await assert.rejects(
        chamar(secretaria, 'update public.igrejas set nome = $1 where id = $2', [`${nome200}I`, id]),
        recusadoCom(/nome.*200/),
      )
    })

    it('o ministro que cadastra a própria igreja também fica no limite, no pedido e na correção', async () => {
      const dados = {
        nome: 'Igreja Nova Fictícia do Portão',
        denominacao_id: '',
        cnpj: cnpjFicticio('778889990001'),
        natureza_juridica: 'organizacao_religiosa',
      }
      dados.denominacao_id = denominacao
      const pedir = (nome: string) =>
        chamar(ministroNovo, 'select public.pedir_cadastro_igreja($1::jsonb) as id', [JSON.stringify({ ...dados, nome })])
      await assert.rejects(pedir('I'.repeat(201)), recusadoCom(/nome.*200/))
      const nova = ((await pedir(dados.nome)).rows[0] as { id: string }).id
      await assert.rejects(
        chamar(ministroNovo, 'select public.corrigir_cadastro_igreja($1, $2, $3::jsonb)', [nova, 'dados', JSON.stringify({ ...dados, nome: 'I'.repeat(1_000_000) })]),
        recusadoCom(/nome.*200/),
      )
      assert.equal((await daIgreja(nova)).nome, dados.nome)
    })
  })

  describe('Portão 4 (S1-05) — cada conta tenta poucos CPFs por dia', () => {
    // CPFs fictícios válidos (nenhum é de gente de verdade cadastrada aqui)
    const CPF_DE_OUTRO = '52998224725'
    const CPF_PROPRIO = '11144477735'
    const CPF_LIVRE = '12345678909'
    const CPF_LIVRE_2 = '98765432100'
    let secretaria: string

    const gravar = (quem: string, pessoa: string, cpf: string) =>
      chamar(quem, 'select public.gravar_identidade($1, $2::jsonb) as r', [pessoa, JSON.stringify({ cpf })]).then(
        (r) => (r.rows[0] as { r: string }).r,
      )
    const cpfDe = async (pessoa: string) => (await um<{ cpf: string | null }>('select cpf from public.pessoas where id = $1', [pessoa])).cpf
    const tentativasDeHoje = async (pessoa: string) =>
      Number(
        (await um<{ n: string }>('select count(*) as n from public.tentativas_cpf where pessoa_id = $1 and criado_em >= current_date', [pessoa]))
          .n,
      )

    before(async () => {
      secretaria = await criarUsuario(db, 'secretaria.cpf@teste.local', 'Secretaria Fictícia do CPF')
      await darPerfil(db, secretaria, 'secretaria')
      const outro = await criarUsuario(db, 'dono.do.cpf@teste.local', 'Pessoa Fictícia Dona do CPF')
      await db.query('update public.pessoas set cpf = $1 where id = $2', [CPF_DE_OUTRO, await pessoaDe(outro)])
    })

    it('quem já tem CPF não sonda: o CPF de outra pessoa e o CPF livre recebem a mesma resposta', async () => {
      const conta = await criarUsuario(db, 'ja.tem.cpf@teste.local', 'Conta Fictícia Com CPF')
      const pessoa = await pessoaDe(conta)
      assert.equal(await gravar(conta, pessoa, CPF_PROPRIO), 'ok')
      const resposta = (cpf: string) =>
        gravar(conta, pessoa, cpf).then(
          (r) => `devolveu ${r}`,
          (e: { code?: string; message?: string }) => `${e.code} ${e.message}`,
        )
      const deOutro = await resposta(CPF_DE_OUTRO)
      assert.match(deOutro, /^42501 .*secretaria corrige/)
      assert.equal(await resposta(CPF_LIVRE), deOutro)
      assert.equal(await cpfDe(pessoa), CPF_PROPRIO)
    })

    it('sem CPF: até 10 tentativas por dia (o CPF livre e o de outra pessoa contam); as de ontem não contam', async () => {
      const conta = await criarUsuario(db, 'sem.cpf@teste.local', 'Conta Fictícia Sem CPF')
      const pessoa = await pessoaDe(conta)
      // 8 tentativas hoje e 3 ontem, com CPF que estava livre (o CPF tentado não é guardado)
      await db.query(
        `insert into public.tentativas_cpf (pessoa_id, encontrado, criado_em)
         select $1, false, case when g <= 8 then now() else now() - interval '1 day' end from generate_series(1, 11) g`,
        [pessoa],
      )
      // o aviso do CPF repetido continua (a 9ª e a 10ª de hoje)
      assert.equal(await gravar(conta, pessoa, CPF_DE_OUTRO), 'cpf_repetido')
      assert.equal(await gravar(conta, pessoa, CPF_DE_OUTRO), 'cpf_repetido')
      assert.equal(await tentativasDeHoje(pessoa), 10)
      // a 11ª de hoje é barrada, mesmo com o CPF livre, e nada é gravado
      await assert.rejects(gravar(conta, pessoa, CPF_LIVRE), recusadoCom(/10 CPFs hoje/))
      assert.equal(await cpfDe(pessoa), null)
      // a secretaria continua gravando
      assert.equal(await gravar(secretaria, pessoa, CPF_LIVRE), 'ok')
      // a tabela das tentativas não guarda o CPF tentado
      const colunas = await db.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'tentativas_cpf'",
      )
      assert.ok(!colunas.rows.some((c) => c.column_name.includes('cpf')), JSON.stringify(colunas.rows))
    })

    it('o CPF livre gravado pela própria pessoa também conta como tentativa', async () => {
      const conta = await criarUsuario(db, 'cpf.livre@teste.local', 'Conta Fictícia do CPF Livre')
      const pessoa = await pessoaDe(conta)
      assert.equal(await gravar(conta, pessoa, CPF_LIVRE_2), 'ok')
      assert.equal(await tentativasDeHoje(pessoa), 1)
      // regravar o mesmo CPF não é tentativa nova
      assert.equal(await gravar(conta, pessoa, CPF_LIVRE_2), 'ok')
      assert.equal(await tentativasDeHoje(pessoa), 1)
    })
  })

  describe('Portão 5 — o domínio reservado dos testes (.invalid) só vale no banco marcado como de teste', () => {
    const FALSO = 'https://e2e.invalid/comep/inscricao-falsa'
    const CHAVE = `B${'A'.repeat(86)}`
    const SEGREDO = 'A'.repeat(22)
    const inscrever = (quem: string, endereco: string) =>
      chamar(quem, "select public.registrar_inscricao_push($1, $2, $3, 'Celular · Chrome') as id", [endereco, CHAVE, SEGREDO])
    const marcarDeTeste = (sim: boolean) => db.query('update interno.ambiente set de_teste = $1', [sim])

    it('fora do banco de teste (o padrão, como na produção) o endereço .invalid é recusado, pela função e pela tabela', async () => {
      const conta = await criarUsuario(db, 'aparelho.falso@teste.local', 'Conta Fictícia do Aparelho Falso')
      assert.equal((await um<{ de_teste: boolean }>('select de_teste from interno.ambiente')).de_teste, false)
      await assert.rejects(inscrever(conta, FALSO), recusadoCom(/não reconhece/))
      await assert.rejects(
        db.query('insert into public.inscricoes_push (pessoa_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)', [
          await pessoaDe(conta),
          FALSO,
          CHAVE,
          SEGREDO,
        ]),
        recusadoCom(/não reconhece/),
      )
      // o serviço de verdade continua valendo
      await inscrever(conta, 'https://fcm.googleapis.com/fcm/send/aparelho-ficticio-portao')
    })

    it('no banco marcado como de teste, o .invalid vale (a inscrição falsa do ponta a ponta); só o dono do banco marca', async () => {
      const conta = await criarUsuario(db, 'aparelho.teste@teste.local', 'Conta Fictícia do Banco de Teste')
      await assert.rejects(chamar(conta, 'update interno.ambiente set de_teste = true'), erroComCodigo('42501'))
      await marcarDeTeste(true)
      try {
        await inscrever(conta, FALSO)
        const ativo = await um<{ n: number }>(
          'select count(*)::int as n from public.inscricoes_push where pessoa_id = $1 and endpoint = $2 and arquivado_em is null',
          [await pessoaDe(conta), FALSO],
        )
        assert.equal(ativo.n, 1)
      } finally {
        await marcarDeTeste(false)
      }
    })
  })
})

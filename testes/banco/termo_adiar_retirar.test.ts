// Rodada 38, termo-lgpd-3 (aprovada em 27/11/2026): o "Agora não" do termo vale por 7 dias e, depois, só aceitando;
// "Retirar o consentimento" é pedir o desligamento e a exclusão, que a secretaria responde em até 15 dias. Com
// mensalidade em aberto, a pessoa é orientada a procurar a secretaria, mas o pedido NÃO é barrado pela dívida (LGPD,
// art. 8º, § 5º): a retirada atendida registra o desligamento a pedido (Estatuto, Art. 8º, I), e a dívida continua
// registrada. Decisões de 28/11/2026: a retirada atendida também tira os perfis de acesso da pessoa (associada ou não),
// com o motivo na linha e na auditoria (o Administrador técnico fica: só a IEADESPA o tira); "A pessoa desistiu" é a
// situação própria `desistiu` ("Você desistiu do pedido"), e não "Não atendido". O portão de 28/11/2026 pediu um teste
// para cada regra que uma mutação deixava passar: a presidência não responde o próprio pedido, a resposta não fica em
// claro na auditoria, o administrador técnico não vê o valor em aberto, quem pediu não recebe o próprio aviso e a versão
// já aceita não se adia. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'
const REGRA_DA_TABELA = '23514'
const MOTIVO_DA_RETIRADA = /^Retirada do consentimento \(LGPD, art\. 8º, § 5º\): pedido atendido em \d\d\/\d\d\/\d{4}\.$/

type MeuTermo = { pedir: { id: string; versao: number } | null; adiar_ate: string | null; pode_adiar: boolean | null }
type Retirada = {
  nome: string
  numero: number | null
  em_aberto: number
  pedido: { id: string; criado_em: string; responder_ate: string } | null
}
type PedidoDaSecretaria = { id: string; tipo: string; texto: string | null; responder_ate: string; em_aberto: number; situacao: string }

describe('Rodada 38 (termo-lgpd-3) — o "Agora não" por 7 dias e retirar o consentimento', () => {
  let db: PGlite
  let secretaria: string
  let pessoaSecretaria: string
  let devedor: string
  let pessoaDevedor: string
  let emDia: string
  let pessoaEmDia: string
  let candidato: string
  let presidente: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const hoje = async (dias = 0) => (await um<{ d: string }>('select to_char(current_date + $1::int, \'YYYY-MM-DD\') as d', [dias])).d
  const meuTermo = async (quem: string) => ((await chamar(quem, 'select public.meu_termo() as t')).rows[0] as { t: MeuTermo }).t
  const adiar = async (quem: string, termo: string) =>
    ((await chamar(quem, "select to_char(public.adiar_termo($1), 'YYYY-MM-DD') as d", [termo])).rows[0] as { d: string }).d
  const minhaRetirada = async (quem: string) => ((await chamar(quem, 'select public.minha_retirada() as r')).rows[0] as { r: Retirada }).r
  const pedirRetirada = async (quem: string, motivo: string | null, entendi: boolean) =>
    ((await chamar(quem, 'select public.pedir_retirada($1, $2) as id', [motivo, entendi])).rows[0] as { id: string }).id
  const pedidosDaSecretaria = async () =>
    ((await chamar(secretaria, 'select public.versoes_do_termo() as v')).rows[0] as { v: { pedidos: PedidoDaSecretaria[] } }).v.pedidos
  /** o primeiro adiamento, N dias atrás (o tempo passou) */
  const adiouHaDias = async (pessoa: string, dias: number) => {
    await db.exec('alter table public.termo_adiamentos disable trigger proteger_adiamento')
    await db.query("update public.termo_adiamentos set primeiro_em = now() - make_interval(days => $2) where pessoa_id = $1", [pessoa, dias])
    await db.exec('alter table public.termo_adiamentos enable trigger proteger_adiamento')
  }
  const pessoaDe = async (usuario: string) => (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
  /** os perfis da pessoa: os que valem e o motivo de cada um que saiu */
  const perfisDe = async (pessoa: string) =>
    (
      await db.query<{ perfil: string; vale: boolean; motivo: string | null }>(
        'select perfil::text as perfil, arquivado_em is null as vale, motivo_retirada as motivo from public.perfis_acesso where pessoa_id = $1 order by perfil',
        [pessoa],
      )
    ).rows
  /** as linhas da auditoria que registram a saída de um perfil da pessoa com o motivo da retirada */
  const saidasNaAuditoria = async (pessoa: string) =>
    (
      await um<{ n: number }>(
        `select count(*)::int as n from public.auditoria a
         where a.tabela = 'perfis_acesso' and a.operacao = 'UPDATE'
           and a.registro_id in (select id::text from public.perfis_acesso where pessoa_id = $1)
           and a.dados_depois ->> 'arquivado_em' is not null
           and a.dados_depois ->> 'motivo_retirada' like 'Retirada do consentimento%'`,
        [pessoa],
      )
    ).n
  const associar = (pessoa: string) =>
    db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa])

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretaria de Teste')
    devedor = await criarUsuario(db, 'devedor@teste.local', 'Ministro Devedor de Teste')
    emDia = await criarUsuario(db, 'emdia@teste.local', 'Ministro em Dia de Teste')
    candidato = await criarUsuario(db, 'candidato@teste.local', 'Candidato Fictício')
    presidente = await criarUsuario(db, 'presidente@teste.local', 'Presidência de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidente, 'presidencia')
    pessoaSecretaria = await pessoaDe(secretaria)
    pessoaDevedor = await pessoaDe(devedor)
    pessoaEmDia = await pessoaDe(emDia)
    await associar(pessoaDevedor)
    await associar(pessoaEmDia)
    // a versão 1 vale desde 30 dias atrás (no banco do teste, ela nasce valendo de hoje)
    await db.exec('alter table public.termos_uso disable trigger proteger_termo')
    await db.query('update public.termos_uso set vale_a_partir = current_date - 30 where versao = 1')
    await db.exec('alter table public.termos_uso enable trigger proteger_termo')
    // o devedor tem duas mensalidades vencidas e não pagas (R$ 20,00 e R$ 30,00) e uma que ainda vai vencer
    await db.query(
      `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor) values
         ($1, 2025, 'mensal', '2025-05-01', '2025-05-10', 'nao_presidente', 20),
         ($1, 2025, 'mensal', '2025-06-01', '2025-06-10', 'nao_presidente', 30),
         ($1, 2099, 'mensal', '2099-05-01', '2099-05-10', 'nao_presidente', 40)`,
      [pessoaDevedor],
    )
  })

  describe('o "Agora não" por 7 dias', () => {
    it('antes de adiar, o prazo é hoje + 7; o primeiro "Agora não" marca o começo, e adiar de novo não estica', async () => {
      let t = await meuTermo(devedor)
      assert.equal(t.pedir?.versao, 1)
      assert.equal(t.adiar_ate, await hoje(7))
      assert.equal(t.pode_adiar, true)
      assert.equal(await adiar(devedor, t.pedir!.id), await hoje(7))
      await adiouHaDias(pessoaDevedor, 3)
      // três dias depois: adiar de novo não muda o prazo (até o 4º dia daqui)
      assert.equal(await adiar(devedor, t.pedir!.id), await hoje(4))
      t = await meuTermo(devedor)
      assert.equal(t.adiar_ate, await hoje(4))
      assert.equal(t.pode_adiar, true)
    })

    it('no 7º dia ainda pode; no 8º, só aceitando (o banco recusa o "Agora não")', async () => {
      const id = (await meuTermo(devedor)).pedir!.id
      await adiouHaDias(pessoaDevedor, 7)
      let t = await meuTermo(devedor)
      assert.equal(t.adiar_ate, await hoje(0))
      assert.equal(t.pode_adiar, true)
      await adiouHaDias(pessoaDevedor, 8)
      t = await meuTermo(devedor)
      assert.equal(t.adiar_ate, await hoje(-1))
      assert.equal(t.pode_adiar, false)
      await assert.rejects(adiar(devedor, id), erroComCodigo(BLOQUEADO_PELO_BANCO))
      // aceitar continua valendo, e aí não há mais nada a adiar
      await chamar(devedor, "select public.aceitar_termo($1, 'Celular · Chrome', true, false, false)", [id])
      t = await meuTermo(devedor)
      assert.equal(t.pedir, null)
      assert.equal(t.adiar_ate, null)
      assert.equal(t.pode_adiar, null)
      await assert.rejects(adiar(devedor, id), erroComCodigo(BLOQUEADO_PELO_BANCO))
    })

    it('a versão nova publicada para depois só começa a contar quando passa a valer', async () => {
      await chamar(secretaria, "select public.salvar_rascunho_termo(jsonb_build_object('vale_a_partir', current_date + 10, 'mudancas', jsonb_build_array('Uma mudança fictícia.')))")
      const v2 = (await um<{ id: string }>('select id from public.termos_uso where versao = 2')).id
      await chamar(secretaria, 'select public.publicar_termo($1)', [v2])
      const t = await meuTermo(devedor)
      assert.equal(t.pedir?.versao, 2)
      assert.equal(t.adiar_ate, await hoje(17))
      assert.equal(await adiar(devedor, v2), await hoje(17))
      assert.equal((await meuTermo(devedor)).pode_adiar, true)
    })

    it('ninguém grava o adiamento direto, nem muda, nem apaga; cada um vê só o seu', async () => {
      const v1 = (await um<{ id: string }>('select id from public.termos_uso where versao = 1')).id
      await adiar(emDia, v1)
      await assert.rejects(
        chamar(emDia, 'insert into public.termo_adiamentos (termo_id, pessoa_id) values ($1, $2)', [v1, pessoaEmDia]),
        erroComCodigo(SEM_PERMISSAO),
      )
      await assert.rejects(db.query("update public.termo_adiamentos set primeiro_em = now() + interval '30 days'"), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(db.query('delete from public.termo_adiamentos'), erroComCodigo(BLOQUEADO_PELO_BANCO))
      const meus = (await chamar(emDia, 'select pessoa_id from public.termo_adiamentos')).rows as { pessoa_id: string }[]
      assert.ok(meus.length > 0 && meus.every((x) => x.pessoa_id === pessoaEmDia), 'vê só os próprios adiamentos')
      // o visitante não adia nem lê
      await assert.rejects(chamar(null, 'select public.adiar_termo($1)', [v1]), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(null, 'select 1 from public.termo_adiamentos'), erroComCodigo(SEM_PERMISSAO))
      // versão que não existe: a mesma recusa de uma versão aceita
      await assert.rejects(adiar(emDia, '00000000-0000-0000-0000-000000000000'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    })

    it('a versão já aceita não se adia, mesmo dentro dos 7 dias', async () => {
      const aceitou = await criarUsuario(db, 'aceitou@teste.local', 'Ministro que Aceitou de Teste')
      await associar(await pessoaDe(aceitou))
      const t = await meuTermo(aceitou)
      assert.equal(t.pode_adiar, true, 'ainda está dentro dos 7 dias')
      await chamar(aceitou, "select public.aceitar_termo($1, 'Computador · Edge', true, false, false)", [t.pedir!.id])
      await assert.rejects(adiar(aceitou, t.pedir!.id), erroComCodigo(BLOQUEADO_PELO_BANCO))
      assert.equal(
        (await um<{ n: number }>('select count(*)::int as n from public.termo_adiamentos where pessoa_id = $1', [await pessoaDe(aceitou)])).n,
        0,
      )
    })
  })

  describe('retirar o consentimento', () => {
    let pedidoDevedor: string
    let pedidoEmDia: string

    it('a situação antes de pedir: o nome, o número e só o que já venceu e não foi pago', async () => {
      const r = await minhaRetirada(devedor)
      assert.equal(r.nome, 'Ministro Devedor de Teste')
      assert.equal(typeof r.numero, 'number')
      assert.equal(Number(r.em_aberto), 50)
      assert.equal(r.pedido, null)
      assert.equal(Number((await minhaRetirada(emDia)).em_aberto), 0)
      // quem não é associado não tem número
      assert.equal((await minhaRetirada(candidato)).numero, null)
      await assert.rejects(chamar(null, 'select public.minha_retirada()'), erroComCodigo(SEM_PERMISSAO))
    })

    it('a dívida não barra o pedido; sem o "Entendi", não vai; o prazo da resposta é de 15 dias', async () => {
      await assert.rejects(pedirRetirada(devedor, 'Vou mudar de cidade.', false), erroComCodigo(BLOQUEADO_PELO_BANCO))
      pedidoDevedor = await pedirRetirada(devedor, '  Vou mudar de cidade.  ', true)
      const p = await um<{ tipo: string; texto: string; situacao: string; responder_ate: string }>(
        "select tipo, texto, situacao, to_char(responder_ate, 'YYYY-MM-DD') as responder_ate from public.pedidos_titular where id = $1",
        [pedidoDevedor],
      )
      assert.deepEqual(p, { tipo: 'retirada', texto: 'Vou mudar de cidade.', situacao: 'pendente', responder_ate: await hoje(15) })
      // um pedido por vez
      await assert.rejects(pedirRetirada(devedor, null, true), erroComCodigo(BLOQUEADO_PELO_BANCO))
      const r = await minhaRetirada(devedor)
      assert.equal(r.pedido?.id, pedidoDevedor)
      assert.equal(r.pedido?.responder_ate, await hoje(15))
      // o motivo é opcional (o espaço em branco fica vazio)
      pedidoEmDia = await pedirRetirada(emDia, '   ', true)
      assert.equal((await um<{ texto: string | null }>('select texto from public.pedidos_titular where id = $1', [pedidoEmDia])).texto, null)
      await assert.rejects(chamar(null, 'select public.pedir_retirada(null, true)'), erroComCodigo(SEM_PERMISSAO))
    })

    it('o motivo é guardado como foi escrito (sem virar comando) e tem limite', async () => {
      const id = await pedirRetirada(candidato, "'); drop table public.pessoas; --", true)
      assert.equal((await um<{ texto: string }>('select texto from public.pedidos_titular where id = $1', [id])).texto, "'); drop table public.pessoas; --")
      assert.ok((await um<{ n: number }>('select count(*)::int as n from public.pessoas')).n > 0)
      await assert.rejects(pedirRetirada(secretaria, 'x'.repeat(2001), true), erroComCodigo(BLOQUEADO_PELO_BANCO))
    })

    it('a secretaria e a presidência recebem o aviso no sino, sem o motivo', async () => {
      const aviso = await um<{ tipo: string; titulo: string; texto: string; link: string }>(
        'select tipo, titulo, texto, link from public.notificacoes where pessoa_id = $1 and chave = $2',
        [pessoaSecretaria, `retirada:${pedidoDevedor}`],
      )
      assert.equal(aviso.tipo, 'pedido')
      assert.equal(aviso.link, '/configuracoes/termo')
      assert.match(aviso.texto, /Ministro Devedor de Teste/)
      assert.doesNotMatch(aviso.texto, /cidade/, 'o motivo não vai no aviso')
      // quem pediu não recebe o aviso da secretaria
      assert.equal((await um<{ n: number }>('select count(*)::int as n from public.notificacoes where pessoa_id = $1', [pessoaDevedor])).n, 0)
    })

    it('a secretaria vê o tipo, o prazo e o valor em aberto; a pessoa vê o pedido em Privacidade', async () => {
      const pedidos = await pedidosDaSecretaria()
      const doDevedor = pedidos.find((x) => x.id === pedidoDevedor)!
      assert.equal(doDevedor.tipo, 'retirada')
      assert.equal(doDevedor.responder_ate, await hoje(15))
      assert.equal(Number(doDevedor.em_aberto), 50)
      assert.equal(Number(pedidos.find((x) => x.id === pedidoEmDia)!.em_aberto), 0)
      // o administrador técnico vê os pedidos, mas não o valor em aberto (o dado financeiro é de quem responde)
      const tecnicoLeitor = await criarUsuario(db, 'tecnico-leitor@teste.local', 'Técnico Leitor de Teste')
      await darPerfil(db, tecnicoLeitor, 'admin_tecnico')
      const vistos = ((await chamar(tecnicoLeitor, 'select public.versoes_do_termo() as v')).rows[0] as { v: { pedidos: PedidoDaSecretaria[] } }).v.pedidos
      const doDevedorParaOTecnico = vistos.find((x) => x.id === pedidoDevedor)
      assert.ok(doDevedorParaOTecnico, 'o técnico vê o pedido')
      assert.equal(doDevedorParaOTecnico.em_aberto, null)
      const privacidade = ((await chamar(devedor, 'select public.minha_privacidade() as p')).rows[0] as {
        p: { pedidos: { id: string; tipo: string; responder_ate: string }[] }
      }).p
      assert.deepEqual(
        privacidade.pedidos.map((x) => [x.id, x.tipo, x.responder_ate]),
        [[pedidoDevedor, 'retirada', await hoje(15)]],
      )
    })

    it('a auditoria não guarda o motivo em claro', async () => {
      const a = await um<{ texto: string }>(
        "select dados_depois ->> 'texto' as texto from public.auditoria where tabela = 'pedidos_titular' and registro_id = $1 and operacao = 'INSERT'",
        [pedidoDevedor],
      )
      assert.equal(a.texto, '(protegido)')
    })

    it('quem não é da secretaria não responde: a mesma recusa para o pedido que existe e o que não existe', async () => {
      await assert.rejects(chamar(devedor, "select public.responder_pedido_titular($1, true, 'Feito.')", [pedidoDevedor]), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(
        chamar(devedor, "select public.responder_pedido_titular('00000000-0000-0000-0000-000000000000', true, 'Feito.')"),
        erroComCodigo(SEM_PERMISSAO),
      )
      await assert.rejects(
        chamar(secretaria, "select public.responder_pedido_titular('00000000-0000-0000-0000-000000000000', true, 'Feito.')"),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
    })

    it('atendida, a retirada registra o desligamento a pedido (Art. 8º, I) e tira os perfis de acesso; a dívida fica', async () => {
      // o devedor também é da tesouraria: quem dirige tem a retirada respondida pela presidência
      await darPerfil(db, devedor, 'tesouraria')
      await chamar(presidente, "select public.responder_pedido_titular($1, true, 'Desligamento registrado.')", [pedidoDevedor])
      const a = await um<{ situacao: string }>('select situacao from public.associados where pessoa_id = $1', [pessoaDevedor])
      assert.equal(a.situacao, 'desligado')
      const d = await um<{ inciso: string; data: string; observacao: string }>(
        "select d.inciso, to_char(d.data, 'YYYY-MM-DD') as data, d.observacao from public.desligamentos d join public.associados a on a.id = d.associado_id where a.pessoa_id = $1",
        [pessoaDevedor],
      )
      assert.equal(d.inciso, 'I')
      assert.equal(d.data, await hoje(0))
      assert.match(d.observacao, /retirada do consentimento/)
      assert.equal(
        (await um<{ n: number }>("select count(*)::int as n from public.perfis_acesso where pessoa_id = $1 and perfil = 'ministro' and arquivado_em is null", [pessoaDevedor])).n,
        0,
      )
      // a dívida continua registrada
      assert.equal(
        (await um<{ n: number }>("select count(*)::int as n from public.cobrancas where pessoa_id = $1 and situacao = 'aberta' and arquivado_em is null", [pessoaDevedor])).n,
        3,
      )
      assert.equal((await um<{ situacao: string }>('select situacao from public.pedidos_titular where id = $1', [pedidoDevedor])).situacao, 'atendido')
      // os perfis de acesso saem todos, com o motivo da retirada na linha e na auditoria (decisão de 28/11/2026)
      const perfis = await perfisDe(pessoaDevedor)
      assert.deepEqual(
        perfis.map((p) => [p.perfil, p.vale]),
        [
          ['ministro', false],
          ['tesouraria', false],
        ],
      )
      for (const p of perfis) assert.match(p.motivo ?? '', MOTIVO_DA_RETIRADA)
      assert.equal(await saidasNaAuditoria(pessoaDevedor), 2)
    })

    it('a auditoria também não guarda a resposta em claro', async () => {
      const linhas = (
        await db.query<{ depois: string | null; texto: string }>(
          `select dados_depois ->> 'resposta' as depois, coalesce(dados_antes::text, '') || coalesce(dados_depois::text, '') as texto
           from public.auditoria where tabela = 'pedidos_titular' and registro_id = $1 and operacao = 'UPDATE'`,
          [pedidoDevedor],
        )
      ).rows
      assert.ok(linhas.length > 0, 'a resposta passou pela auditoria')
      assert.ok(linhas.some((l) => l.depois === '(protegido — alterado)'), 'a resposta aparece só como "(protegido — alterado)"')
      for (const l of linhas) assert.doesNotMatch(l.texto, /Desligamento registrado/, 'a resposta não fica em claro')
    })

    it('a pessoa desistiu: a secretaria fecha o pedido como "desistiu", e ela continua no COMEP, com os perfis', async () => {
      await chamar(secretaria, "select public.responder_pedido_titular($1, false, 'Desistiu do pedido na conversa com a secretaria.')", [pedidoEmDia])
      assert.equal((await um<{ situacao: string }>('select situacao from public.associados where pessoa_id = $1', [pessoaEmDia])).situacao, 'ativo')
      assert.equal((await um<{ situacao: string }>('select situacao from public.pedidos_titular where id = $1', [pedidoEmDia])).situacao, 'desistiu')
      assert.deepEqual(
        (await perfisDe(pessoaEmDia)).map((p) => [p.perfil, p.vale]),
        [['ministro', true]],
      )
      // a pessoa vê a situação própria em Privacidade (a tela mostra "Você desistiu do pedido")
      const privacidade = ((await chamar(emDia, 'select public.minha_privacidade() as p')).rows[0] as { p: { pedidos: { id: string; situacao: string }[] } }).p
      assert.equal(privacidade.pedidos.find((x) => x.id === pedidoEmDia)?.situacao, 'desistiu')
      // e pode pedir de novo quando quiser
      await pedirRetirada(emDia, null, true)
    })

    it('a retirada de quem dirige o COMEP só a presidência atende; ninguém atende a própria', async () => {
      const outraSecretaria = await criarUsuario(db, 'secretaria2@teste.local', 'Outra Secretaria de Teste')
      await darPerfil(db, outraSecretaria, 'secretaria')
      const id = await pedirRetirada(secretaria, null, true)
      // o aviso vai para a outra secretaria e a presidência, e não para quem pediu
      const avisos = async (pessoa: string) =>
        (await um<{ n: number }>('select count(*)::int as n from public.notificacoes where pessoa_id = $1 and chave = $2', [pessoa, `retirada:${id}`])).n
      assert.equal(await avisos(pessoaSecretaria), 0)
      assert.equal(await avisos(await pessoaDe(outraSecretaria)), 1)
      assert.equal(await avisos(await pessoaDe(presidente)), 1)
      await assert.rejects(chamar(secretaria, "select public.responder_pedido_titular($1, true, 'Feito.')", [id]), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(outraSecretaria, "select public.responder_pedido_titular($1, true, 'Feito.')", [id]), erroComCodigo(SEM_PERMISSAO))
      await chamar(presidente, "select public.responder_pedido_titular($1, true, 'Feito pela presidência.')", [id])
      assert.equal((await um<{ situacao: string }>('select situacao from public.pedidos_titular where id = $1', [id])).situacao, 'atendido')
      // quem tem perfil sem ser associado (uma funcionária da secretaria): não há desligamento, mas o perfil sai
      assert.equal((await um<{ n: number }>('select count(*)::int as n from public.associados where pessoa_id = $1', [pessoaSecretaria])).n, 0)
      const perfis = await perfisDe(pessoaSecretaria)
      assert.deepEqual(perfis.map((p) => [p.perfil, p.vale]), [['secretaria', false]])
      assert.match(perfis[0].motivo ?? '', MOTIVO_DA_RETIRADA)
      assert.equal(await saidasNaAuditoria(pessoaSecretaria), 1)
    })

    it('o Administrador técnico não sai com a retirada: só a IEADESPA, que cuida do banco, tira esse perfil', async () => {
      const tecnico = await criarUsuario(db, 'tecnico@teste.local', 'Técnico de Teste')
      await darPerfil(db, tecnico, 'admin_tecnico')
      await darPerfil(db, tecnico, 'tesouraria')
      const id = await pedirRetirada(tecnico, null, true)
      await chamar(presidente, "select public.responder_pedido_titular($1, true, 'Feito pela presidência.')", [id])
      assert.deepEqual(
        (await perfisDe(await pessoaDe(tecnico))).map((p) => [p.perfil, p.vale]),
        [
          ['admin_tecnico', true],
          ['tesouraria', false],
        ],
      )
    })

    it('o pedido de exclusão antigo continua valendo, agora também com o prazo de 15 dias', async () => {
      const outro = await criarUsuario(db, 'outro@teste.local', 'Outro Ministro de Teste')
      await associar(await pessoaDe(outro))
      const id = ((await chamar(outro, "select public.pedir_exclusao('Quero que apaguem o meu telefone antigo.') as id")).rows[0] as { id: string }).id
      const p = await um<{ tipo: string; responder_ate: string }>("select tipo, to_char(responder_ate, 'YYYY-MM-DD') as responder_ate from public.pedidos_titular where id = $1", [id])
      assert.deepEqual(p, { tipo: 'exclusao', responder_ate: await hoje(15) })
      // a exclusão que não dá para atender continua "recusado"; "desistiu" é só da retirada
      await chamar(presidente, "select public.responder_pedido_titular($1, false, 'A lei manda guardar este telefone.')", [id])
      assert.equal((await um<{ situacao: string }>('select situacao from public.pedidos_titular where id = $1', [id])).situacao, 'recusado')
      await assert.rejects(db.query("update public.pedidos_titular set situacao = 'desistiu' where id = $1", [id]), erroComCodigo(REGRA_DA_TABELA))
    })

    it('a presidência também não responde o próprio pedido: nem atender, nem "desistiu"', async () => {
      const pessoaPresidente = await pessoaDe(presidente)
      const id = await pedirRetirada(presidente, null, true)
      // ela não recebe o aviso do próprio pedido
      assert.equal(
        (await um<{ n: number }>('select count(*)::int as n from public.notificacoes where pessoa_id = $1 and chave = $2', [pessoaPresidente, `retirada:${id}`])).n,
        0,
      )
      await assert.rejects(chamar(presidente, "select public.responder_pedido_titular($1, false, 'Desisti.')", [id]), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(presidente, "select public.responder_pedido_titular($1, true, 'Feito por mim.')", [id]), erroComCodigo(SEM_PERMISSAO))
      assert.equal((await um<{ situacao: string }>('select situacao from public.pedidos_titular where id = $1', [id])).situacao, 'pendente')
      assert.deepEqual(
        (await perfisDe(pessoaPresidente)).map((p) => [p.perfil, p.vale]),
        [['presidencia', true]],
      )
    })
  })
})

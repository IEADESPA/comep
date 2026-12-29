// A Auditoria em português (#180): a frase do que cada um fez e o painel "O antes e o depois". Os exemplos são os do desenho
// aprovado em 21/11/2026 e os defeitos da issue (o motivo de dar e de tirar um perfil, o desarquivar, o que fica protegido).
import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import type * as Frase from '../../src/telas/administracao/fraseDaAuditoria'
import { montar } from './apoio/montar.ts'

let m: typeof Frase
before(async () => {
  m = await montar('fraseDaAuditoria', `export * from './src/telas/administracao/fraseDaAuditoria'`, {
    VITE_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_de_mentira',
  })
})

const LUCAS = '11111111-1111-4111-8111-111111111111'
const PAULO = '22222222-2222-4222-8222-222222222222'
const IGREJA = '33333333-3333-4333-8333-333333333333'
const NOMES = { [LUCAS]: 'Lucas Moraes', [PAULO]: 'Paulo Pereira', [IGREJA]: 'Igreja Vida Nova' }
type Dados = Record<string, unknown>
const criou = (tabela: string, depois: Dados) => ({ tabela, operacao: 'INSERT' as const, dados_antes: null, dados_depois: depois })
const mudou = (tabela: string, linha: Dados, antes: Dados, depois: Dados) => ({
  tabela,
  operacao: 'UPDATE' as const,
  dados_antes: { ...linha, atualizado_em: '2026-11-17T10:00:00Z', ...antes },
  dados_depois: { ...linha, atualizado_em: '2026-11-18T10:00:00Z', ...depois },
})
const frase = (r: Parameters<typeof m.fraseDoRegistro>[0], nomes: Record<string, string> = NOMES) => m.fraseDoRegistro(r, nomes)

test('um número que mudou: a unidade só no fim, como no desenho ("de 30 para 45 dias"), e as duas caixas com a unidade', () => {
  const r = mudou('config_assembleias', { id: true }, { prazo_pedido_age_dias: 30 }, { prazo_pedido_age_dias: 45 })
  assert.equal(frase(r), 'Mudou o prazo do pedido de assembleia de 30 para 45 dias')
  assert.deepEqual(m.antesEDepois(r, NOMES).pares, [{ campo: 'Prazo do pedido de assembleia', antes: '30 dias', depois: '45 dias' }])
  assert.equal(m.ondeFoi(r.tabela), 'Configurações')
  const um = mudou('config_assembleias', { id: true }, { antecedencia_dias: 8 }, { antecedencia_dias: 1 })
  assert.equal(frase(um), 'Mudou a antecedência da convocação de 8 dias para 1 dia')
})

test('as outras frases do desenho: a despesa autorizada, o pagamento da inscrição, o perfil dado e o termo publicado', () => {
  const despesa = { tipo: 'saida', descricao: 'Conta de luz', valor: 380, conta_id: PAULO }
  assert.equal(
    frase(mudou('lancamentos', despesa, { situacao: 'aguardando_autorizacao', autorizado_em: null }, { situacao: 'efetivado', autorizado_em: '2026-11-18T12:15:00Z' })),
    'Autorizou a despesa “Conta de luz” (R$\u00a0380,00)',
  )
  assert.equal(
    frase(mudou('evento_inscricoes', { numero: 231, evento_id: LUCAS, situacao: 'aguardando_pagamento' }, { pago_em: null }, { pago_em: '2026-11-17', situacao: 'confirmada' }), { [LUCAS]: 'Retiro de líderes' }),
    'Registrou o pagamento da inscrição nº 231 em “Retiro de líderes”',
  )
  assert.equal(frase(criou('perfis_acesso', { perfil: 'secretaria', pessoa_id: LUCAS, motivo: 'Substitui a secretária' })), 'Deu o perfil Secretaria a Lucas Moraes')
  assert.equal(frase(mudou('termos_uso', { versao: 2 }, { publicado_em: null }, { publicado_em: '2026-11-16T11:47:00Z' })), 'Publicou a versão 2 do termo de uso de dados')
})

test('o motivo de dar e de tirar um perfil aparece à parte', () => {
  const dado = m.antesEDepois(criou('perfis_acesso', { id: PAULO, perfil: 'secretaria', pessoa_id: LUCAS, motivo: 'Substitui a secretária', criado_por: PAULO }), NOMES)
  assert.deepEqual(dado.motivos, [{ campo: 'Motivo', valor: 'Substitui a secretária' }])
  assert.deepEqual(dado.pares, [{ campo: null, antes: 'Ainda não existia.', depois: [{ campo: 'Pessoa', valor: 'Lucas Moraes' }, { campo: 'Perfil', valor: 'Secretaria' }] }])

  const tirou = mudou('perfis_acesso', { perfil: 'secretaria', pessoa_id: LUCAS, motivo: 'Substitui a secretária' }, { arquivado_em: null, motivo_retirada: null }, { arquivado_em: '2026-12-01T12:00:00Z', motivo_retirada: 'Voltou a secretária' })
  assert.equal(frase(tirou), 'Tirou o perfil Secretaria de Lucas Moraes')
  assert.deepEqual(m.antesEDepois(tirou, NOMES), { pares: [{ campo: null, antes: 'Em uso', depois: 'Arquivado' }], motivos: [{ campo: 'Motivo da retirada', valor: 'Voltou a secretária' }] })
})

test('devolver um perfil é "a" alguém, como dar; tirar é "de" alguém', () => {
  // a data (#102): dar com data, mudar a data e a data que o sistema marcou
  assert.equal(frase(criou('perfis_acesso', { perfil: 'secretaria', pessoa_id: LUCAS, valido_ate: '2027-05-01' })), 'Deu o perfil Secretaria a Lucas Moraes, até 01/05/2027')
  assert.equal(frase(mudou('perfis_acesso', { perfil: 'secretaria', pessoa_id: LUCAS }, { valido_ate: null }, { valido_ate: '2027-02-28' })), 'Mudou a data do perfil Secretaria de Lucas Moraes para 28/02/2027')
  const volta = mudou('perfis_acesso', { perfil: 'secretaria', pessoa_id: LUCAS }, { arquivado_em: '2026-12-01T12:00:00Z' }, { arquivado_em: null })
  assert.equal(frase(volta), 'Devolveu o perfil Secretaria a Lucas Moraes')
  assert.equal(frase(volta, {}), 'Devolveu o perfil Secretaria')
})

test('arquivar e desarquivar são coisas diferentes', () => {
  const ida = mudou('igrejas', { nome: 'Igreja Vida Nova' }, { arquivado_em: null }, { arquivado_em: '2026-12-01T12:00:00Z' })
  const volta = mudou('igrejas', { nome: 'Igreja Vida Nova' }, { arquivado_em: '2026-12-01T12:00:00Z' }, { arquivado_em: null })
  assert.equal(frase(ida), 'Arquivou a ficha da Igreja Vida Nova')
  assert.equal(frase(volta), 'Desarquivou a ficha da Igreja Vida Nova')
  assert.deepEqual(m.antesEDepois(volta, NOMES).pares, [{ campo: null, antes: 'Arquivado', depois: 'Em uso' }])
})

test('o que o registro guarda protegido continua protegido, na frase e no painel', () => {
  const r = mudou('pessoas', { nome: 'Lucas Moraes' }, { cpf: '(protegido)' }, { cpf: '(protegido — alterado)' })
  assert.equal(frase(r), 'Mudou o CPF do cadastro de Lucas Moraes')
  assert.deepEqual(m.antesEDepois(r, NOMES).pares, [{ campo: 'CPF', antes: 'Protegido: não aparece aqui', depois: 'Protegido: não aparece aqui' }])
})

test('o motivo protegido também só diz que existe', () => {
  const r = criou('perfis_acesso', { perfil: 'secretaria', pessoa_id: LUCAS, motivo: '(protegido)' })
  assert.deepEqual(m.antesEDepois(r, {}).motivos, [{ campo: 'Motivo', valor: 'Protegido: não aparece aqui' }])
})

test('texto, data, dinheiro, sim e não, ligação, mês e código: cada um como se escreve', () => {
  assert.equal(frase(mudou('pessoas', { nome: 'Lucas Moraes' }, { telefone: '94999990000' }, { telefone: '94988887777' })), 'Mudou o telefone do cadastro de Lucas Moraes de (94) 99999-0000 para (94) 98888-7777')
  assert.equal(frase(mudou('pessoas', { nome: 'Lucas Moraes' }, { telefone: null }, { telefone: '94988887777' })), 'Preencheu o telefone do cadastro de Lucas Moraes: (94) 98888-7777')
  assert.equal(frase(mudou('pessoas', { nome: 'Lucas Moraes' }, { telefone: '94988887777' }, { telefone: null })), 'Tirou o telefone do cadastro de Lucas Moraes')
  assert.equal(frase(mudou('cobrancas', { tipo: 'mensal', competencia: '2027-04-01', exercicio: 2027, pessoa_id: LUCAS }, { vencimento: '2027-04-10' }, { vencimento: '2027-04-15' })), 'Mudou o vencimento da mensalidade de abril de 2027 de Lucas Moraes de 10/04/2027 para 15/04/2027')
  assert.equal(frase(criou('cobrancas', { tipo: 'anual', competencia: '2027-04-01', exercicio: 2027, pessoa_id: LUCAS })), 'Gerou a anuidade de 2027/2028 de Lucas Moraes')
  assert.equal(frase(mudou('associados', { pessoa_id: LUCAS }, { jubilado: false }, { jubilado: true })), 'Marcou “jubilado” na associação de Lucas Moraes')
  assert.equal(frase(mudou('associados', { pessoa_id: LUCAS }, { jubilado: true }, { jubilado: false })), 'Desmarcou “jubilado” na associação de Lucas Moraes')
  assert.equal(frase(mudou('vinculos_igreja', { pessoa_id: LUCAS, igreja_id: IGREJA }, { fim: null }, { fim: '2026-12-01' })), 'Encerrou a ligação de Lucas Moraes com a Igreja Vida Nova')
  assert.equal(frase(mudou('pedidos_associacao', { pessoa_id: LUCAS }, { situacao: 'enviado' }, { situacao: 'pendencia', mensagem_pendencia: 'Falta a foto' })), 'Pediu correção no pedido de associação de Lucas Moraes')
  assert.deepEqual(m.antesEDepois(mudou('pedidos_associacao', { pessoa_id: LUCAS }, { situacao: 'enviado' }, { situacao: 'aprovado' }), NOMES).pares, [{ campo: 'Situação', antes: 'Aguardando análise da diretoria', depois: 'Aprovado em assembleia' }])
  assert.deepEqual(m.antesEDepois(mudou('config_assembleias', {}, { meses_ago: [4] }, { meses_ago: [4, 5] }), NOMES).pares, [{ campo: 'Meses da assembleia ordinária', antes: 'abril', depois: 'abril e maio' }])
})

test('várias mudanças: a frase diz quais, e o painel tem um par para cada uma', () => {
  const r = mudou('pessoas', { nome: 'Lucas Moraes' }, { telefone: '94999990000', email: 'a@exemplo.com' }, { telefone: '94988887777', email: 'b@exemplo.com' })
  assert.equal(frase(r), 'Mudou o telefone e o e-mail do cadastro de Lucas Moraes')
  assert.deepEqual(m.antesEDepois(r, NOMES).pares.map((p) => p.campo), ['Telefone', 'E-mail'])
})

test('texto comprido, arquivo e conteúdo montado: a frase só diz que mudou, e nada técnico aparece', () => {
  const longo = 'x'.repeat(200)
  assert.equal(frase(mudou('avisos', { titulo: 'Reunião' }, { texto: longo }, { texto: longo + 'y' })), 'Mudou o texto do aviso “Reunião”')
  const foto = mudou('pessoas', { nome: 'Lucas Moraes' }, { foto_caminho: 'a/1.jpg' }, { foto_caminho: 'a/2.jpg' })
  assert.equal(frase(foto), 'Mudou a foto do cadastro de Lucas Moraes')
  assert.deepEqual(m.antesEDepois(foto, NOMES).pares, [{ campo: 'Foto', antes: 'O arquivo anterior', depois: 'O arquivo novo' }])
  const regra = mudou('credencial_modelos', { nome: 'Jubilados', em_uso: true }, { regra: { modo: 'todas' } }, { regra: { modo: 'qualquer' } })
  assert.deepEqual(m.antesEDepois(regra, NOMES).pares, [{ campo: 'Regra de quem recebe', antes: 'O conteúdo anterior', depois: 'O conteúdo novo' }])
})

test('o que a pessoa escreveu entra como está, mesmo com chaves e colchetes', () => {
  assert.equal(frase(mudou('avisos', {}, { titulo: 'Culto [sábado]' }, { titulo: 'Culto {} [domingo] {nome}' })), 'Mudou o título do aviso “Culto {} [domingo] {nome}” de “Culto [sábado]” para “Culto {} [domingo] {nome}”')
  assert.equal(frase(mudou('notificacoes', { titulo: 'Veja {} e [isto]' }, { lida_em: null }, { lida_em: '2026-12-01T12:00:00Z' })), 'Leu o aviso “Veja {} e [isto]”')
})

test('só um controle do sistema mudou: a frase continua dizendo o que foi, e o painel avisa', () => {
  const r = mudou('encontros', { titulo: 'AGO 2027', situacao: 'convocado' }, { roteiro_atual: null }, { roteiro_atual: PAULO })
  assert.equal(frase(r), 'Mudou o item em andamento do encontro “AGO 2027”')
  assert.deepEqual(m.antesEDepois(r, NOMES).pares, [])
  assert.equal(frase(mudou('avisos', { titulo: 'Reunião' }, {}, {})), 'Atualizou o aviso “Reunião”')
})

test('quem não pode ver o nome da pessoa não o vê: a frase fica sem ele', () => {
  assert.equal(frase(criou('perfis_acesso', { perfil: 'secretaria', pessoa_id: LUCAS }), {}), 'Deu o perfil Secretaria')
  assert.deepEqual(m.antesEDepois(criou('perfis_acesso', { perfil: 'secretaria', pessoa_id: LUCAS }), {}).pares[0].depois, [{ campo: 'Pessoa', valor: 'Nome não disponível' }, { campo: 'Perfil', valor: 'Secretaria' }])
})

test('a dúvida sobre quem preside a igreja (#160): abrir, a eleição parcial mais nova e os dois acertos', () => {
  const linha = { igreja_id: IGREJA, documento_id: LUCAS, quem_tem_id: PAULO, eleito_nome: 'Eleito Fictício', cargo: 'Presidente', posse: '2026-12-14', prazo: '2026-12-21', acerto: null }
  assert.equal(frase(criou('duvidas_quem_preside', linha)), 'Abriu a dúvida sobre quem preside a Igreja Vida Nova')
  const outra = mudou('duvidas_quem_preside', linha, {}, { documento_id: PAULO, eleito_nome: 'Outro Eleito Fictício', posse: '2026-12-18' })
  assert.equal(frase(outra), 'Atualizou a dúvida sobre quem preside a Igreja Vida Nova com a eleição parcial mais nova')
  const acerto = { acertada_em: '2026-12-22T12:00:00Z', acertada_por: LUCAS }
  assert.equal(frase(mudou('duvidas_quem_preside', linha, {}, { ...acerto, acerto: 'continua', motivo_acerto: 'Conferi com a igreja' })), 'Acertou a dúvida sobre quem preside a Igreja Vida Nova: continua quem tinha o acesso')
  assert.equal(frase(mudou('duvidas_quem_preside', linha, {}, { ...acerto, acerto: 'mudou' })), 'Acertou a dúvida sobre quem preside a Igreja Vida Nova: mudou quem preside')
})

test('os dados guardados por um motivo da lei (#97): soltar uma recusa conferida não é abrir uma guarda', () => {
  const guarda = { pessoa_id: PAULO, motivo: 'Processo em andamento', pedido_id: null, arquivado_em: null }
  assert.equal(frase(criou('limpeza_guardas', guarda)), 'Abriu a guarda dos dados de Paulo Pereira')
  assert.equal(frase(mudou('limpeza_guardas', guarda, {}, { arquivado_em: '2026-12-23T12:00:00Z' })), 'Encerrou a guarda dos dados de Paulo Pereira')
  const recusa = criou('limpeza_guardas', { ...guarda, motivo: 'Exclusão recusada: conferida e solta.', pedido_id: LUCAS, arquivado_em: '2026-12-23T12:00:00Z' })
  assert.equal(frase(recusa), 'Conferiu e soltou a exclusão recusada de Paulo Pereira')
  assert.equal(frase(recusa, {}), 'Conferiu e soltou a exclusão recusada')
})

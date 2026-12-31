// "Baixar os meus dados (PDF)" (#98): o arquivo traz tudo o que o sistema guarda de quem pede, e nada de outra pessoa.
//
// A lista das tabelas não é de memória: o teste lê o catálogo do banco de hoje. Uma tabela nova que aponta para uma pessoa,
// ou uma coluna nova numa tabela dela, faz o teste falhar até entrar no arquivo ou em FORA_DO_ARQUIVO, com o motivo escrito.
// A prova é pela folha que sai no papel (src/telas/privacidade/conteudoDosMeusDados.ts), não só pelo JSON do banco: cada
// coluna é trocada por outro valor, e a folha tem de mudar. Todos os dados são de mentira. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import type { MeusDados } from '../../src/dados/privacidade.ts'
import type { Folha } from '../../src/telas/privacidade/conteudoDosMeusDados.ts'
import { montar } from '../unidade/apoio/montar.ts'
import { como, criarBanco, erroComCodigo } from './ambiente.ts'

/** As tabelas com a pessoa dentro: a coluna que diz de quem é a linha. Entram todas as colunas, menos as de fora. */
const DA_PESSOA: Record<string, string> = {
  'auth.sessions': 'user_id',
  'auth.users': 'id',
  associados: 'pessoa_id',
  cobrancas: 'pessoa_id',
  codigos_acesso: 'pessoa_id',
  comissao_membros: 'pessoa_id',
  conselho_assinaturas: 'pessoa_id',
  credenciais: 'pessoa_id',
  digitais: 'pessoa_id',
  emprestimos: 'solicitante_id',
  encontro_presencas: 'pessoa_id',
  evento_inscricoes: 'pessoa_id',
  igreja_acessos_recibos: 'pessoa_id',
  igreja_diretoria: 'pessoa_id',
  igreja_editores: 'pessoa_id',
  informes_pagamento: 'pessoa_id',
  inscricoes_push: 'pessoa_id',
  justificativas_falta: 'pessoa_id',
  mandatos: 'pessoa_id',
  ministros_a_ligar: 'pessoa_id',
  mudancas_igreja: 'pessoa_id',
  notas_da_secretaria: 'pessoa_id',
  notificacao_preferencias: 'pessoa_id',
  notificacoes: 'pessoa_id',
  pedido_age_assinaturas: 'pessoa_id',
  pedidos_age: 'autor_id',
  pedidos_associacao: 'pessoa_id',
  pedidos_correcao: 'pessoa_id',
  pedidos_titular: 'pessoa_id',
  pedidos_troca_igreja: 'pessoa_id',
  perfis_acesso: 'pessoa_id',
  pessoas: 'id',
  planos_contribuicao: 'pessoa_id',
  privacidade_escolhas: 'pessoa_id',
  recibos: 'pessoa_id',
  tentativas_cpf: 'pessoa_id',
  termo_aceites: 'pessoa_id',
  termo_adiamentos: 'pessoa_id',
  titulos_pessoa: 'pessoa_id',
  vinculos_igreja: 'pessoa_id',
  votacao_votantes: 'pessoa_id',
}

/** O que fica dentro de uma linha da pessoa: a tabela e a coluna que aponta para a linha. */
const DENTRO_DELA: Record<string, string> = {
  cobrancas_reajustadas: 'cobranca_id',
  desligamentos: 'associado_id',
  emprestimo_itens: 'emprestimo_id',
  pedidos_associacao_itens: 'pedido_id',
  pedidos_correcao_anexos: 'pedido_id',
}

/** A linha é de outra coisa (a ata, o evento, a igreja) e cita a pessoa: só estas colunas entram, nas linhas que a citam. */
const CITA_A_PESSOA: Record<string, string[]> = {
  'atas.assinada_presidente_por': ['arquivado_em', 'assinada_presidente_cargo', 'assinada_presidente_em', 'encontro_id'],
  'atas.assinada_secretario_por': ['arquivado_em', 'assinada_secretario_cargo', 'assinada_secretario_em', 'encontro_id'],
  'deliberacoes.desligamento_pessoa_id': [
    'a_favor',
    'abstencoes',
    'aprovada',
    'arquivado_em',
    'contra',
    'desligamento_inciso',
    'encontro_id',
    'maioria',
    'votantes',
  ],
  'encontro_pauta.desligamento_pessoa_id': ['arquivado_em', 'descricao', 'encontro_id', 'titulo'],
  'encontro_pauta.jubilacao_pessoa_id': ['arquivado_em', 'descricao', 'encontro_id', 'titulo'],
  'eventos.responsavel_id': ['inicio', 'publicado_em', 'tipo', 'titulo'],
  'igreja_filiais.responsavel_id': ['arquivado_em', 'igreja_id', 'nome', 'tipo'],
  'igrejas.cadastrada_por': ['criado_em', 'nome'],
}
/** Aqui, a linha arquivada é o rascunho ou a versão errada que outra substituiu: sai da folha (nas outras, continua, com a data). */
const REGRAVADA = new Set(['deliberacoes', 'encontro_pauta'])

const SO_A_SECRETARIA = 'anotação de quem cuida do cadastro: a tela também não mostra à pessoa'
const CHAVE_TECNICA = 'chave ou endereço técnico, sem uso para a pessoa'
const ATO_DO_CARGO = 'o que a pessoa fez pelo cargo, num registro de outro ou da entidade: é dado do registro, não dela'
const NOME_DE_OUTRO = 'nome de outra pessoa'
const JA_VEM = 'repete o que já vem em outro lugar do arquivo'
const SO_NOME = 'nome escrito à mão, sem ligação com um cadastro: o sistema não sabe de quem é'
const RECIBO_DA_IGREJA = 'só no recibo da igreja, que não é de uma pessoa'

/** O que NÃO vai no arquivo, e por quê: a tabela inteira ou a coluna. */
const FORA_DO_ARQUIVO: Record<string, string> = {
  // colunas das tabelas da pessoa
  'associados.observacoes': SO_A_SECRETARIA,
  'auth.users.encrypted_password': 'a senha embaralhada: segredo',
  'auth.users.raw_user_meta_data': JA_VEM,
  'cobrancas.isenta_por': 'qual valor da tabela do COMEP isentou a mensalidade; entra que ela foi isenta',
  'cobrancas.observacao': `${SO_A_SECRETARIA} (o estorno do pagamento, que ela vê, entra: tem teste próprio)`,
  'cobrancas_reajustadas.anual_novo': 'a conta que o banco fez; entram o valor de antes e o de depois',
  'credenciais.motivo_substituicao': SO_A_SECRETARIA,
  'desligamentos.observacao': SO_A_SECRETARIA,
  'digitais.chave_id': CHAVE_TECNICA,
  'digitais.motivo_arquivo': SO_A_SECRETARIA,
  'emprestimos.retirado_por_nome': NOME_DE_OUTRO,
  'emprestimos.termo_texto': 'o texto do termo do COMEP; entra a data em que a pessoa aceitou',
  'evento_inscricoes.aceite_texto': 'o texto do COMEP; entra a data em que a pessoa aceitou',
  'evento_inscricoes.motivo': SO_A_SECRETARIA,
  'evento_inscricoes.origem': CHAVE_TECNICA,
  'igreja_diretoria.acrescentado_em': 'quando a igreja escreveu o cargo na ata: dado da ata',
  'igreja_diretoria.conferido_em': 'a conferência da ata da igreja; entra o resultado dela',
  'igreja_diretoria.motivo_recusa': SO_A_SECRETARIA,
  'igreja_diretoria.ordem': 'a ordem dos cargos na ata: dado da ata',
  'igreja_editores.confirmou_estatuto': 'a declaração é de quem deu o acesso, não de quem recebeu',
  'inscricoes_push.auth': CHAVE_TECNICA,
  'inscricoes_push.endpoint': CHAVE_TECNICA,
  'inscricoes_push.falhas': CHAVE_TECNICA,
  'inscricoes_push.motivo_arquivo': CHAVE_TECNICA,
  'inscricoes_push.p256dh': CHAVE_TECNICA,
  'mandatos.tirado_pela_assembleia_em': 'a hora do registro; o motivo do encerramento, que entra no arquivo, já diz que foi a assembleia (#102)',
  'mudancas_igreja.arquivado_em': 'a mudança arquivada entra do mesmo jeito: é o histórico',
  'mudancas_igreja.motivo_desfazer': SO_A_SECRETARIA,
  'mudancas_igreja.observacao': SO_A_SECRETARIA,
  'mudancas_igreja.papel': 'diz qual pessoa da igreja mudou; o arquivo diz só a igreja',
  'mudancas_igreja.valor_anterior': JA_VEM,
  'mudancas_igreja.valor_novo': JA_VEM,
  'notificacoes.link': CHAVE_TECNICA,
  'notificacoes.push_enviado_em': CHAVE_TECNICA,
  'notificacoes.push_tentativas': CHAVE_TECNICA,
  'notificacoes.tipo': 'a chave que liga e desliga o aviso; entra o título dele',
  'notificacoes.urgente': CHAVE_TECNICA,
  'pedidos_age.atingido_por': 'a conta das assinaturas, que são de outras pessoas',
  'pedidos_age.conta_no_atingimento': 'a conta das assinaturas, que são de outras pessoas',
  'pedidos_associacao.conferindo_desde': 'a fila de trabalho da secretaria',
  'pedidos_correcao_anexos.balde': CHAVE_TECNICA,
  'pedidos_correcao_anexos.caminho': `${CHAVE_TECNICA}; entra o nome do arquivo`,
  'pedidos_correcao_anexos.papel': CHAVE_TECNICA,
  'pedidos_correcao_anexos.tamanho': CHAVE_TECNICA,
  'interno.mandatos_encerrados_vistos': 'a marca de que a rotina já viu o fim do mandato (#102); o mandato entra no arquivo',
  'perfis_acesso.data_antes_da_saida': 'a data que o perfil tinha antes dos 7 dias da saída do cargo; entram o perfil e o mandato (#102)',
  'perfis_acesso.guardada_desde': 'a marca de que a rotina viu a Presidência guardada, para avisar se ela voltar a valer (#102)',
  'perfis_acesso.motivo': SO_A_SECRETARIA,
  'perfis_acesso.motivo_data': SO_A_SECRETARIA,
  'perfis_acesso.motivo_retirada': SO_A_SECRETARIA,
  'perfis_acesso.saida_revista': 'a marca de que a presidência já decidiu; entram o perfil e o mandato',
  'perfis_acesso.valido_ate': 'a data vai no aviso que a pessoa recebe no sino, e o aviso entra no arquivo (#102)',
  'pessoas.arquivado_em': 'com o cadastro arquivado, a pessoa não entra no sistema (tem teste próprio)',
  'recibos.cancelado_por_nome': NOME_DE_OUTRO,
  'recibos.comep_cnpj': RECIBO_DA_IGREJA,
  'recibos.igreja_cnpj': RECIBO_DA_IGREJA,
  'recibos.igreja_id': RECIBO_DA_IGREJA,
  'recibos.modelo_id': RECIBO_DA_IGREJA,
  'recibos.origem': RECIBO_DA_IGREJA,
  'recibos.recebido_por_nome': `${NOME_DE_OUTRO}; entra o papel ("Tesoureiro do COMEP")`,
  'tentativas_cpf.encontrado': 'diria se o CPF digitado é de alguém já cadastrado',
  'titulos_pessoa.observacao': SO_A_SECRETARIA,

  // quem conferiu, decidiu, escreveu ou assinou pelo cargo (nas tabelas da pessoa, é o nome de outra)
  'avisos.autor_id': ATO_DO_CARGO,
  'balanco_eventos.pessoa_id': ATO_DO_CARGO,
  'auth.mfa_amr_claims': `${CHAVE_TECNICA}: como a sessão entrou; a sessão entra`,
  'auth.webauthn_credentials': `${CHAVE_TECNICA}; entram o aparelho e a data, por digitais`,
  'auth.webauthn_credentials.user_id': CHAVE_TECNICA,
  'interno.digital_sessoes': `${CHAVE_TECNICA}: qual sessão passou pela digital`,
  'balancos.analisado_por': ATO_DO_CARGO,
  'balancos.assembleia_registrada_por': ATO_DO_CARGO,
  'balancos.fechado_por': ATO_DO_CARGO,
  'balancos.parecer_por': `${ATO_DO_CARGO} (a assinatura do parecer entra, por conselho_assinaturas)`,
  'cobrancas.confirmado_por': NOME_DE_OUTRO,
  'comissao_registros.autor_id': ATO_DO_CARGO,
  'conselho_meses.decidido_por': `${ATO_DO_CARGO} (a assinatura das contas entra, por conselho_assinaturas)`,
  'credencial_modelos.exclusivo_pedido_por': ATO_DO_CARGO,
  'duvidas_quem_preside.acertada_por': ATO_DO_CARGO,
  'emprestimos.decidido_por': NOME_DE_OUTRO,
  'emprestimos.entregue_por': NOME_DE_OUTRO,
  'emprestimos.recebido_por': NOME_DE_OUTRO,
  'encontro_convidados.registrado_por': ATO_DO_CARGO,
  'encontro_presencas.registrado_por': NOME_DE_OUTRO,
  'encontros.convocado_por': ATO_DO_CARGO,
  'encontros.presenca_encerrada_por': ATO_DO_CARGO,
  'esclarecimentos.perguntado_por': ATO_DO_CARGO,
  'esclarecimentos.respondido_por': ATO_DO_CARGO,
  'igreja_acessos_recibos.dado_por': NOME_DE_OUTRO,
  'igreja_acessos_recibos.retirado_por': NOME_DE_OUTRO,
  'igreja_analise_itens.decidido_por': ATO_DO_CARGO,
  'igreja_diretoria.acrescentado_por': NOME_DE_OUTRO,
  'igreja_diretoria.conferido_por': NOME_DE_OUTRO,
  'igreja_diretoria.documento_id': 'a ata é da igreja; entram o cargo e o mandato',
  'igreja_documentos.conferido_por': ATO_DO_CARGO,
  'igreja_documentos.enviado_por': 'o documento é da igreja; o arquivo que a pessoa mandou entra na lista dos arquivos',
  'igreja_editores.dado_por': NOME_DE_OUTRO,
  'igreja_editores.retirado_por': NOME_DE_OUTRO,
  'informes_pagamento.analisado_por': NOME_DE_OUTRO,
  'justificativas_falta.decidida_por': NOME_DE_OUTRO,
  'lancamentos.autorizado_por': ATO_DO_CARGO,
  'ministros_a_ligar.ligado_por': NOME_DE_OUTRO,
  'mudancas_igreja.desfeita_por': NOME_DE_OUTRO,
  'mudancas_igreja.feito_por': `${NOME_DE_OUTRO}; entra o nome da igreja`,
  'notas_da_secretaria.por': NOME_DE_OUTRO,
  'notificacoes.enviada_por': NOME_DE_OUTRO,
  'orcamentos.aprovacao_registrada_por': ATO_DO_CARGO,
  'orcamentos.enviado_por': ATO_DO_CARGO,
  'pedidos_age.encontro_id': 'a assembleia que saiu do pedido é do COMEP; entra a situação "atendido"',
  'pedidos_associacao.aceite_diretor_por': NOME_DE_OUTRO,
  'pedidos_associacao.conferindo_por': NOME_DE_OUTRO,
  'pedidos_associacao.decisao_por': NOME_DE_OUTRO,
  'pedidos_associacao_itens.conferido_por': NOME_DE_OUTRO,
  'pedidos_correcao.igreja_pedida_id': `${JA_VEM}: o nome da igreja está em "como deve ficar"`,
  'pedidos_correcao.pedido_por': 'entra só "você" ou "a sua igreja" (o pedido que a pessoa fez por outra tem teste próprio)',
  'pedidos_correcao.respondido_por': NOME_DE_OUTRO,
  'pedidos_correcao.titulo_pedido_id': `${JA_VEM}: o nome do título está em "como deve ficar"`,
  'pedidos_titular.como_desistiu': SO_A_SECRETARIA,
  'pedidos_titular.desistiu_por': NOME_DE_OUTRO,
  'pedidos_titular.pedido_associacao_id': `${JA_VEM}: o pedido de associação que fechou junto`,
  'pedidos_titular.respondido_por': NOME_DE_OUTRO,
  'pedidos_titular.situacao_antes': 'o ponto a que o pedido de associação volta: controle do sistema; o pedido entra com a situação dele',
  'pedidos_titular.volta_confirmada_por': NOME_DE_OUTRO,
  'pedidos_troca_igreja.decidido_por': NOME_DE_OUTRO,
  'reajustes_cobrancas.feito_por': ATO_DO_CARGO,
  'recibos.cancelado_por': NOME_DE_OUTRO,
  'recibos.lancamento_id': `a contabilidade do COMEP; ${JA_VEM}`,
  'recibos.recebido_por': `${NOME_DE_OUTRO}; entra o papel ("Tesoureiro do COMEP")`,
  'resolucoes.protocolada_por': ATO_DO_CARGO,
  'termos_uso.publicado_por': ATO_DO_CARGO,
  'titulos_pessoa.suspenso_por': NOME_DE_OUTRO,
  'cobrancas_reajustadas.reajuste_id': 'o reajuste é do COMEP; entram a data e os valores',
  'interno.isencoes.pessoa_id': 'a conta da rotina que isenta a mensalidade: o dia sai da ligação com a igreja, que já vem, e do valor que a assembleia aprovou para todos',
  'desligamentos.deliberacao_id': `${JA_VEM}: a votação sobre o desligamento`,
  'evento_inscricoes.lancamento_id': `a contabilidade do COMEP; ${JA_VEM}`,

  // a dúvida sobre quem preside a igreja (#160): só a secretaria e a presidência do COMEP veem. A pessoa chega a ela pedindo à
  // secretaria: a folha avisa que há anotações de trabalho que não vêm no arquivo (FolhaDosMeusDados.tsx)
  'duvidas_quem_preside.eleito_id': `a fila de trabalho da secretaria; ${JA_VEM}: o cargo da pessoa na diretoria`,
  'duvidas_quem_preside.eleito_nome': `${SO_NOME}; quando há a ligação, vale o motivo de cima`,
  'duvidas_quem_preside.motivo_acerto': `${SO_A_SECRETARIA}; a folha avisa que há anotações assim e como pedir por elas`,
  'duvidas_quem_preside.quem_tem_id': `a fila de trabalho da secretaria; ${JA_VEM}: a pessoa preside a igreja, com as datas`,

  // a conta que a pessoa abriu e a secretaria ligou ao cadastro dela (#112; a prova está em codigo_ligado.test.ts)
  ligacoes_cadastro: `liga dois cadastros da mesma pessoa; ${JA_VEM}: o código, com as datas, e o que a conta tinha`,
  'ligacoes_cadastro.conta_pessoa_id': 'o cadastro da conta vem em cadastros_anteriores',
  'ligacoes_cadastro.pessoa_id': `${JA_VEM}: é o próprio cadastro`,
  'ligacoes_cadastro.usuario_id': `${JA_VEM}: é a própria conta`,
  tentativas_codigo: 'a contagem de códigos errados, só para a espera de 15 minutos: não diz qual código nem de quem',
  'tentativas_codigo.usuario_id': 'a contagem de códigos errados, só para a espera de 15 minutos: não diz qual código nem de quem',

  // tabelas inteiras ligadas a uma linha da pessoa
  'auth.refresh_tokens': 'a chave da conta aberta: segredo (a conta aberta entra)',
  'interno.codigos_segredos': 'o código embaralhado: segredo (o código gerado entra, sem o número)',
  'interno.limpezas_dados': 'o registro de que os dados da pessoa foram apagados: depois dele, o login dela não abre mais',
  'interno.limpezas_dados.pessoa_id': 'a mesma razão da tabela inteira: quem tem uma linha aqui já não entra no sistema',
  'interno.limpeza_guardas.pessoa_id': 'o dever de guardar por um motivo da lei: registro interno da equipe técnica',
  'interno.limpeza_guardas.pedido_id': 'a exclusão recusada que a equipe técnica conferiu e soltou; o pedido e a resposta já vêm nos pedidos da pessoa',
  lancamentos: 'a contabilidade do COMEP; o pagamento da pessoa já vem nas contribuições e nos recibos',
  patrimonio_baixas: 'o estoque do COMEP; o empréstimo entra',

  // identificadores soltos e nomes escritos à mão
  'auditoria.usuario_id': 'entra como "Você", "O COMEP" ou "Outra pessoa com acesso" (tem teste próprio)',
  'dados_pagamento.pix_nome': 'em nome de quem está a chave PIX: é o COMEP, não uma pessoa (a chave do CPF não entra)',
  'encontro_convidados.nome': SO_NOME,
  'encontro_convidados.quem_e': SO_NOME,
  'igrejas.presidente_nome': SO_NOME,
  'lancamentos.transferencia_id': 'liga os dois lados de uma transferência entre contas do COMEP',
  'plano_atividades.responsavel': SO_NOME,
}

/** Aqui, o nome, o telefone e o e-mail são de uma coisa (a igreja, o bairro, a conta, o COMEP), não de uma pessoa. */
const NOME_DE_COISA = new Set([
  'bairros',
  'categorias_financeiras',
  'comissoes',
  'contas_financeiras',
  'credencial_modelos',
  'dados_comep',
  'denominacoes',
  'igreja_filiais',
  'igrejas',
  'patrimonio_itens',
  'titulos_ministeriais',
])

/** O que toda tabela tem e não é dado da pessoa: quem gravou a linha e quando (o histórico conta o que mudou). */
const DE_SERVICO = new Set(['id', 'criado_por', 'atualizado_em', 'updated_at'])
/** Onde o dia em que a linha foi gravada é o próprio dado ("Pedido feito em…"); nas outras, há uma data melhor. */
const MOSTRA_QUANDO_FOI_GRAVADA = [
  'cobrancas_reajustadas',
  'codigos_acesso',
  'credenciais',
  'digitais',
  'emprestimos',
  'evento_inscricoes',
  'igreja_acessos_recibos',
  'igreja_editores',
  'informes_pagamento',
  'inscricoes_push',
  'mudancas_igreja',
  'notas_da_secretaria',
  'pedidos_age',
  'pedidos_correcao',
  'pedidos_correcao_anexos',
  'pedidos_titular',
  'pedidos_troca_igreja',
  'perfis_acesso',
  'pessoas',
  'tentativas_cpf',
  'titulos_pessoa',
]

type Coluna = { tabela: string; coluna: string; tipo: string; alvo: string | null; identidade: string; gerada: string; codigos: string[] | null }
/** A e B são as duas pessoas do teste; 1 e 2, as linhas comuns (igrejas, encontros…). A linha 2 de uma pessoa é a de quem fez. */
type Quem = 'A' | 'B' | '1' | '2'

/** Onde o valor comum esconderia uma parte do arquivo (a anotação, o voto secreto, o aviso automático). */
const VALOR_DE_PARTIDA: Record<string, unknown> = {
  'associados.situacao': 'ativo',
  'cobrancas.tipo': 'mensal',
  'encontros.situacao': 'convocado',
  'igreja_documentos.situacao': 'conferido',
  'notas_da_secretaria.tipo': 'recado',
  'notificacoes.chave': null,
  'pedidos_correcao.campo': 'nome',
  'pedidos_correcao_anexos.apagado_em': null,
  'recibos.tipo': 'mensal',
  'votacoes.secreta': false,
}
/** Os valores que precisam de um formato: [o de partida, o da troca]. */
const COM_FORMATO: Record<string, [unknown, unknown]> = {
  'auth.sessions.ip': ['192.0.2.10', '192.0.2.99'],
  'auth.sessions.user_agent': ['Mozilla/5.0 (Windows NT 10.0) Chrome/140.0', 'Mozilla/5.0 (Linux; Android 14; Mobile) Firefox/140.0'],
  'notificacao_preferencias.tipos_desligados': [['mural'], ['mural', 'votacoes']],
}
const NUMERO = { A: 31, B: 42, 1: 53, 2: 64 } as const
const MES = { A: '03', B: '04', 1: '05', 2: '06' } as const

describe('Baixar os meus dados (#98): tudo da pessoa, nada de outra', () => {
  let db: PGlite
  let folhaDosMeusDados: (d: MeusDados) => Folha
  let colunas: Coluna[]
  /** "tabela:quem" → o id da linha */
  const linhas = new Map<string, string>()
  let usuarioA: string
  let usuarioB: string

  const completo = (tabela: string) => (tabela.includes('.') ? tabela : `public.${tabela}`)
  const colunasDe = (tabela: string) => colunas.filter((c) => c.tabela === tabela)
  const daPessoa = (tabela: string | null) => tabela !== null && (tabela in DA_PESSOA || tabela in DENTRO_DELA)
  const ehPessoa = (c: Coluna) => c.alvo === 'pessoas' || c.alvo === 'auth.users'

  const baixar = async (usuario: string | null = usuarioA): Promise<MeusDados> =>
    (await como(db, usuario, () => db.query<{ d: MeusDados }>('select public.meus_dados() as d'))).rows[0].d
  /** Tudo o que sai escrito no papel, uma linha por registro. */
  const textoDa = (d: MeusDados): string => {
    const f = folhaDosMeusDados({ ...d, gerado_em: '2026-12-17T12:00:00Z' })
    return [
      f.nome,
      f.geradoEm,
      ...f.secoes.flatMap((s) => [
        s.titulo,
        ...(s.fichas ?? []).flatMap((x) => [x.nome, ...x.linhas.map(([r, v]) => `${r}: ${v}`)]),
        ...(s.tabela?.linhas ?? []).map((l) => l.join(' | ')),
      ]),
    ].join('\n')
  }
  const papel = async (usuario: string | null = usuarioA) => textoDa(await baixar(usuario))
  /** Faz a mudança, olha e desfaz. */
  async function seFosse<T>(mudanca: () => Promise<unknown>, ver: () => Promise<T>): Promise<T> {
    await db.exec('begin')
    try {
      await mudanca()
      return await ver()
    } finally {
      await db.exec('rollback')
    }
  }
  /** A linha arquivada continua na folha: com a data em que saiu de uso, ou com "(só no histórico)". */
  const ARQUIVADA = /22\/11\/2026|só no histórico/
  const trocar = (tabela: string, coluna: string, valor: unknown, id: string) =>
    db.query(`update ${completo(tabela)} set ${coluna} = $1 where id = $2`, [valor, id])
  const sql = (texto: string, ...params: unknown[]) => () => db.query(texto, params)

  /** O valor de mentira de uma coluna: diz de onde veio e de quem é, para o teste achar (ou não achar) na folha. */
  function valorDe(c: Coluna, quem: Quem, troca = false): unknown {
    const nome = `${c.tabela}.${c.coluna}`
    if (nome in COM_FORMATO) return COM_FORMATO[nome][troca ? 1 : 0]
    if (!troca && nome in VALOR_DE_PARTIDA) return VALOR_DE_PARTIDA[nome]
    if (c.coluna === 'arquivado_em') return troca ? '2026-11-22 15:00-03' : null
    if (c.codigos) return c.codigos[troca ? 1 : 0]
    const dia = troca ? '2026-09-21' : `2026-${MES[quem]}-11`
    const marca = `«${nome}:${quem}${troca ? '+' : ''}»`
    const numero = NUMERO[quem] + (troca ? 600 : 0)
    if (c.tipo === 'text[]') return [marca]
    if (c.tipo === 'date[]') return [dia]
    if (/^(text|character varying)/.test(c.tipo)) return marca
    if (/^(smallint|integer|bigint|double precision|numeric)/.test(c.tipo)) return numero
    if (c.tipo === 'boolean') return !troca
    if (c.tipo === 'date') return dia
    if (c.tipo === 'timestamp with time zone') return `${dia} 10:00-03`
    if (c.tipo === 'timestamp without time zone') return `${dia} 13:00`
    if (c.tipo === 'jsonb') return JSON.stringify([{ titulo: marca, descricao: marca }])
    throw new Error(`O teste não sabe inventar um valor do tipo ${c.tipo} (${nome}).`)
  }

  /** Para onde aponta uma coluna da linha de `quem`: a pessoa é a dona ou a outra (2); a tabela da pessoa, a linha dela. */
  async function ligacaoDe(c: Coluna, quem: Quem, troca = false): Promise<string> {
    if (ehPessoa(c)) {
      const dona = DA_PESSOA[c.tabela] === c.coluna || c.tabela === 'pessoas'
      return linha(c.alvo!, dona && (quem === 'A' || quem === 'B') ? quem : '2')
    }
    if (daPessoa(c.alvo)) return linha(c.alvo!, quem)
    return linha(c.alvo!, troca || quem === '2' ? '2' : '1')
  }

  /** A linha de `quem` na tabela, com todas as colunas preenchidas (e as linhas a que ela aponta). */
  async function linha(tabela: string, quem: Quem, mudar: Record<string, unknown> = {}, nome = `${tabela}:${quem}`): Promise<string> {
    const feita = linhas.get(nome)
    if (feita) return feita
    const id = crypto.randomUUID()
    linhas.set(nome, id)
    const valores: Record<string, unknown> = {}
    for (const c of colunasDe(tabela)) {
      if (c.gerada || c.identidade || c.coluna === 'criado_por') continue
      if (c.coluna === 'id') valores.id = id
      else if (c.alvo) valores[c.coluna] = await ligacaoDe(c, quem)
      else if (c.tipo === 'uuid') valores[c.coluna] = await linha('auth.users', c.tabela === 'auth.sessions' ? quem : '2')
      else if (c.tipo === 'uuid[]') valores[c.coluna] = [await linha('votacao_opcoes', '1')]
      else valores[c.coluna] = valorDe(c, quem)
    }
    Object.assign(valores, mudar)
    const nomes = Object.keys(valores)
    const { rows } = await db.query<{ id: string | number }>(
      `insert into ${completo(tabela)} (${nomes.join(', ')}) values (${nomes.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      Object.values(valores),
    )
    linhas.set(nome, String(rows[0].id)) // a tabela que numera sozinha
    return String(rows[0].id)
  }

  /** Os valores de troca de uma coluna: todos os códigos que ela aceita, a outra linha comum ou outro valor. */
  async function trocasDe(c: Coluna): Promise<unknown[]> {
    if (c.alvo) return [await ligacaoDe(c, 'A', true)]
    if (c.tipo === 'uuid[]') return [[await linha('votacao_opcoes', '2')]]
    // do arquivo, a folha diz só se existe ("foto enviada: sim"), nunca o caminho
    if (/_caminho$|^foto_publica$/.test(c.coluna)) return [null]
    return c.codigos ?? [valorDe(c, 'A', true)]
  }

  /** Nada que uma pessoa não entenda: nem código, nem data crua, nem "null". */
  function conferirTexto(folha: string, contexto: string) {
    const semMarcas = folha.replace(/«[^»]*»/g, '«»')
    for (const [nome, proibido] of Object.entries({
      'palavra do programa': /\b(null|undefined|NaN|true|false|Invalid)\b|\[object/,
      'código com traço baixo': /[a-z0-9]_[a-z0-9]/i,
      'data do banco': /\d{4}-\d{2}-\d{2}/,
      'número de identificação': /[0-9a-f]{8}-[0-9a-f]{4}-/i,
      'valor com ponto decimal': /R\$\s?\d+\.\d{2}\b/,
      'chaves ou colchetes': /[{}[\]]/,
    })) {
      assert.doesNotMatch(semMarcas, proibido, `${nome}, com ${contexto}`)
    }
  }

  before(async () => {
    ;({ folhaDosMeusDados } = await montar<{ folhaDosMeusDados: typeof folhaDosMeusDados }>(
      'folha-dos-meus-dados',
      `export { folhaDosMeusDados } from './src/telas/privacidade/conteudoDosMeusDados.ts'`,
    ))
    db = await criarBanco()
    colunas = (
      await db.query<Coluna>(`
        select replace(a.attrelid::regclass::text, 'public.', '') as tabela, a.attname as coluna, format_type(a.atttypid, a.atttypmod) as tipo,
               a.attidentity as identidade, a.attgenerated as gerada,
               (select replace(k.confrelid::regclass::text, 'public.', '') from pg_constraint k
                 where k.conrelid = a.attrelid and k.contype = 'f' and k.conkey = array[a.attnum] limit 1) as alvo,
               -- os códigos que a coluna aceita: os do enum ou os da lista do CHECK
               coalesce(
                 (select array_agg(e.enumlabel::text order by e.enumsortorder) from pg_enum e where e.enumtypid = a.atttypid),
                 (select array_agg(r.v[1] order by r.n)
                    from pg_constraint k, regexp_matches(pg_get_constraintdef(k.oid), '''([^'']*)''::', 'g') with ordinality as r(v, n)
                   where k.conrelid = a.attrelid and k.contype = 'c' and k.conkey = array[a.attnum] and a.atttypid = 'text'::regtype
                     and pg_get_constraintdef(k.oid) ~ ('\\m' || a.attname || ' = ANY \\(ARRAY\\['))
               ) as codigos
        from pg_attribute a join pg_class c on c.oid = a.attrelid
        where c.relkind = 'r' and c.relnamespace::regnamespace::text in ('public', 'interno', 'auth') and a.attnum > 0 and not a.attisdropped
        order by 1, a.attnum`)
    ).rows
    // Um banco só de linhas soltas: sem os gatilhos, as chaves estrangeiras, as conferências e os índices únicos, cada coluna
    // pode ser trocada sozinha. As regras que eles guardam têm os testes delas.
    await db.exec(`
      set session_replication_role = replica;
      do $$ declare r record; begin
        for r in select conrelid::regclass t, conname from pg_constraint
                 where contype in ('c', 'u', 'x') and connamespace::regnamespace::text in ('public', 'interno') loop
          execute format('alter table %s drop constraint %I', r.t, r.conname);
        end loop;
        for r in select i.indexrelid::regclass ix from pg_index i join pg_class c on c.oid = i.indrelid
                 where i.indisunique and not i.indisprimary and c.relnamespace::regnamespace::text in ('public', 'interno') loop
          execute format('drop index %s', r.ix);
        end loop;
      end $$`)
    usuarioA = await linha('auth.users', 'A')
    usuarioB = await linha('auth.users', 'B')
    for (const quem of ['A', 'B'] as const) {
      for (const tabela of [...Object.keys(DA_PESSOA), ...Object.keys(DENTRO_DELA)]) await linha(tabela, quem)
    }
    // a inscrição é da própria pessoa: com o nome do cadastro
    await db.query('update public.evento_inscricoes i set nome = p.nome from public.pessoas p where p.id = i.pessoa_id')
    // a ata assinada do encontro 1: é ela que abre as votações
    await linha('atas', '1')
    for (const onde of Object.keys(CITA_A_PESSOA)) {
      const [tabela, coluna] = onde.split('.')
      for (const quem of ['A', 'B'] as const) await linha(tabela, quem, { [coluna]: await linha('pessoas', quem) }, `${onde}:${quem}`)
    }
  })

  it('o catálogo: toda coluna que aponta para uma pessoa está no arquivo, ou fora dele com o motivo', () => {
    const semLugar = colunas.filter((c) => {
      const nome = `${c.tabela}.${c.coluna}`
      if (nome in FORA_DO_ARQUIVO || nome in CITA_A_PESSOA || DA_PESSOA[c.tabela] === c.coluna || DENTRO_DELA[c.tabela] === c.coluna) return false
      if (ehPessoa(c)) return c.tabela !== 'pessoas'
      // a tabela nova pendurada numa tabela da pessoa
      if (daPessoa(c.alvo)) return !daPessoa(c.tabela) && !(c.tabela in FORA_DO_ARQUIVO)
      if (c.alvo || c.tabela in FORA_DO_ARQUIVO || DE_SERVICO.has(c.coluna)) return false
      // o identificador sem ligação declarada
      if (c.tipo === 'uuid') return true
      // nas tabelas da pessoa, o teste de baixo troca cada coluna. Nas outras, o nome, o telefone ou o e-mail escritos à mão.
      // atalho: a coluna nova de texto livre, sem um nome destes, numa tabela que não é da pessoa (a pauta, um aviso) passa
      // sem falhar; quem criar uma assim confere aqui
      if (daPessoa(c.tabela)) return false
      return c.tipo === 'uuid[]' || /_nome$|^(responsavel|quem_e)$|cpf/.test(c.coluna) || (!NOME_DE_COISA.has(c.tabela) && /^nome$|telefone|celular|whatsapp|e_?mail/.test(c.coluna))
    })
    assert.deepEqual(
      semLugar.map((c) => `${c.tabela}.${c.coluna}`),
      [],
    )
  })

  it('as listas deste teste só têm tabela e coluna que existem, e todo "fora" tem o motivo', () => {
    const existe = new Set(colunas.flatMap((c) => [c.tabela, `${c.tabela}.${c.coluna}`]))
    const citadas = [
      ...Object.entries({ ...DA_PESSOA, ...DENTRO_DELA }).map(([t, c]) => `${t}.${c}`),
      ...Object.entries(CITA_A_PESSOA).flatMap(([onde, cs]) => [onde, ...cs.map((c) => `${onde.split('.')[0]}.${c}`)]),
      ...Object.keys(FORA_DO_ARQUIVO),
      ...MOSTRA_QUANDO_FOI_GRAVADA,
    ]
    assert.deepEqual(
      citadas.filter((x) => !existe.has(x)),
      [],
    )
    assert.ok(Object.values(FORA_DO_ARQUIVO).every((motivo) => motivo.length > 15))
  })

  it('cada coluna das tabelas da pessoa, trocada, muda a folha; as de fora não mudam; nenhum código interno aparece', async () => {
    const partida = await papel()
    conferirTexto(partida, 'os valores de partida')
    const faltam: string[] = []
    const sobram: string[] = []
    const quandoFoiGravada: string[] = []
    for (const c of colunas.filter((x) => daPessoa(x.tabela))) {
      const nome = `${c.tabela}.${c.coluna}`
      if (DE_SERVICO.has(c.coluna) || c.gerada || DENTRO_DELA[c.tabela] === c.coluna) continue
      // a ligação com uma pessoa: o teste das outras pessoas prova; entre duas linhas da mesma pessoa, as duas já vêm
      if (ehPessoa(c) || daPessoa(c.alvo) || (c.tipo === 'uuid' && !c.alvo)) continue
      let mudou = false
      for (const valor of await trocasDe(c)) {
        if (nome === 'pessoas.arquivado_em') continue
        const folha = await seFosse(() => trocar(c.tabela, c.coluna, valor, linhas.get(`${c.tabela}:A`)!), papel)
        conferirTexto(folha, `${nome} = ${String(valor)}`)
        mudou ||= folha !== partida
        if (c.coluna === 'arquivado_em' && folha !== partida) assert.match(folha, ARQUIVADA, `${nome}: a linha arquivada some da folha`)
      }
      if (c.coluna === 'criado_em') {
        if (mudou) quandoFoiGravada.push(c.tabela)
      } else if (mudou && nome in FORA_DO_ARQUIVO) sobram.push(nome)
      else if (!mudou && !(nome in FORA_DO_ARQUIVO)) faltam.push(nome)
    }
    assert.deepEqual({ faltam, sobram }, { faltam: [], sobram: [] })
    assert.deepEqual(quandoFoiGravada.sort(), MOSTRA_QUANDO_FOI_GRAVADA)
  })

  it('o registro que cita a pessoa (a ata que assinou, o evento que cuida, a pauta sobre ela) entra só com o que é dela', async () => {
    const partida = await papel()
    for (const [onde, esperadas] of Object.entries(CITA_A_PESSOA)) {
      const [tabela, ligacao] = onde.split('.')
      const id = linhas.get(`${onde}:A`)!
      const semLigacao = await seFosse(() => trocar(tabela, ligacao, linhas.get('pessoas:2'), id), papel)
      assert.notEqual(semLigacao, partida, `${onde}: sem a ligação, sai da folha`)
      const mudaram = new Set<string>()
      for (const c of colunasDe(tabela)) {
        if (DE_SERVICO.has(c.coluna) || c.gerada || ehPessoa(c) || daPessoa(c.alvo) || (c.tipo === 'uuid' && !c.alvo)) continue
        for (const valor of c.coluna === 'publicado_em' ? [null] : await trocasDe(c)) {
          const folha = await seFosse(() => trocar(tabela, c.coluna, valor, id), papel)
          conferirTexto(folha, `${tabela}.${c.coluna} = ${String(valor)}`)
          if (folha !== partida) mudaram.add(c.coluna)
          if (c.coluna !== 'arquivado_em' || folha === partida) continue
          if (REGRAVADA.has(tabela)) assert.equal(folha, semLigacao, `${onde}: a versão substituída ainda sai na folha`)
          else assert.match(folha, ARQUIVADA, `${onde}: a linha arquivada some da folha`)
        }
      }
      assert.deepEqual([...mudaram].sort(), esperadas, onde)
    }
  })

  it('nada de outra pessoa: nem o nome de quem conferiu, nem uma linha de outro cadastro', async () => {
    for (const [usuario, outra] of [
      [usuarioA, 'B'],
      [usuarioB, 'A'],
    ] as const) {
      const marcas = [...new Set(JSON.stringify(await baixar(usuario)).match(/«[^»]*»/g))]
      assert.ok(marcas.length >= 80, `o arquivo veio com os dados (${marcas.length})`)
      assert.deepEqual(
        marcas.filter((m) => m.endsWith(`:${outra}»`) || m.endsWith(':2»')),
        [],
      )
      // das linhas comuns, só o nome das coisas (a igreja, o encontro, o evento), nunca o de quem
      assert.deepEqual(
        marcas
          .filter((m) => m.endsWith(':1»'))
          .map((m) => m.slice(1, -3))
          .sort(),
        [
          'comissoes.nome',
          'encontros.titulo',
          'eventos.titulo',
          'igreja_filiais.nome',
          'igrejas.nome',
          'patrimonio_itens.nome',
          'titulos_ministeriais.nome',
          'votacao_opcoes.texto',
          'votacoes.titulo',
        ],
      )
    }
    // tudo das outras pessoas muda: o arquivo continua igual, letra por letra
    const { gerado_em: _, ...partida } = await baixar()
    const { gerado_em: __, ...depois } = await seFosse(async () => {
      for (const c of colunas) {
        if (c.coluna === 'id' || c.gerada || c.alvo || c.tipo.startsWith('uuid')) continue
        const deQuem = c.tabela === 'pessoas' || c.tabela === 'auth.users' ? ['B', '2'] : daPessoa(c.tabela) ? ['B'] : []
        for (const quem of deQuem) await trocar(c.tabela, c.coluna, valorDe(c, 'B', true), linhas.get(`${c.tabela}:${quem}`)!)
        for (const onde of Object.keys(CITA_A_PESSOA).filter((o) => o.startsWith(`${c.tabela}.`)))
          await trocar(c.tabela, c.coluna, valorDe(c, 'B', true), linhas.get(`${onde}:B`)!)
      }
    }, baixar)
    assert.deepEqual(depois, partida)
  })

  it('o JSON do banco não traz identificador, caminho de arquivo nem segredo', async () => {
    const dados = JSON.stringify(await baixar())
    assert.doesNotMatch(dados, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i)
    assert.doesNotMatch(dados, /_caminho|encrypted_password|endpoint|p256dh/)
  })

  it('a anotação da secretaria fica de fora; o recado, não. Da cobrança, só o estorno do pagamento', async () => {
    const nota = linhas.get('notas_da_secretaria:A')!
    const cobranca = linhas.get('cobrancas:A')!
    assert.match(await papel(), /«notas_da_secretaria\.texto:A»/)
    assert.doesNotMatch(await seFosse(() => trocar('notas_da_secretaria', 'tipo', 'anotacao', nota), papel), /notas_da_secretaria/)
    const estorno = 'Pagamento estornado: o PIX voltou.'
    assert.ok((await seFosse(() => trocar('cobrancas', 'observacao', estorno, cobranca), papel)).includes(estorno))
    assert.doesNotMatch(await seFosse(() => trocar('cobrancas', 'observacao', 'Combinado com o tesoureiro.', cobranca), papel), /Combinado/)
  })

  it('do aviso automático vem só o título: o texto pode citar outra pessoa. O recado escrito para ela vem inteiro', async () => {
    const aviso = linhas.get('notificacoes:A')!
    assert.match(await papel(), /«notificacoes\.titulo:A»: «notificacoes\.texto:A»/)
    for (const [coluna, valor] of [
      ['chave', 'pedido:1'],
      ['enviada_por', null],
    ] as const) {
      const folha = await seFosse(() => trocar('notificacoes', coluna, valor, aviso), papel)
      assert.match(folha, /«notificacoes\.titulo:A»/)
      assert.doesNotMatch(folha, /«notificacoes\.texto:A»/)
    }
  })

  it('o voto aberto vem com a escolha; o secreto, só com a hora em que votou', async () => {
    assert.match(await papel(), /O seu voto: «votacao_opcoes\.texto:1»/)
    const secreto = await seFosse(() => trocar('votacoes', 'secreta', true, linhas.get('votacoes:1')!), baixar)
    assert.deepEqual(
      secreto.votos.map((v) => [v.secreta, v.escolhas]),
      [[true, []]],
    )
    assert.match(textoDa(secreto), /o sistema não guarda em quem você votou/)
  })

  it('a pauta sobre ela só depois da convocação; a votação, só depois da ata assinada (as regras das telas)', async () => {
    const encontro = linhas.get('encontros:1')!
    const olhar = async () => {
      const d = await baixar()
      return [d.pauta_sobre_mim.length, d.deliberacoes_sobre_mim.length]
    }
    assert.deepEqual(await olhar(), [2, 1])
    assert.deepEqual(await seFosse(() => trocar('encontros', 'convocado_em', null, encontro), olhar), [0, 1])
    assert.deepEqual(await seFosse(() => trocar('encontros', 'situacao', 'agendado', encontro), olhar), [0, 1])
    assert.deepEqual(await seFosse(sql('update public.atas set assinada_presidente_em = null'), olhar), [2, 0])
  })

  it('a diretoria da igreja: a ata que outra trocou antes da conferência não sai; a que não foi aceita sai dizendo isso', async () => {
    const olhar = (situacao: string, arquivado: string | null) =>
      seFosse(
        sql('update public.igreja_documentos set situacao = $1, arquivado_em = $2 where id = $3', situacao, arquivado, linhas.get('igreja_documentos:1')),
        async () => (await baixar()).diretorias.map((d) => d.conferencia),
      )
    assert.deepEqual(await olhar('pendente', '2026-11-22 15:00-03'), [])
    assert.deepEqual(await olhar('conferido', '2026-11-22 15:00-03'), ['pendente'], 'a ata aceita e depois trocada é história: continua')
    assert.deepEqual(await olhar('recusado', null), ['recusado'])
    await trocar('igreja_diretoria', 'conferencia', null, linhas.get('igreja_diretoria:A')!)
    assert.deepEqual(await olhar('pendente', null), ['pendente'])
    assert.deepEqual(await olhar('conferido', null), [null])
    await trocar('igreja_diretoria', 'conferencia', 'pendente', linhas.get('igreja_diretoria:A')!)
  })

  it('a inscrição que ela fez para outra pessoa: só o evento e a data; com o telefone dela e outro nome, o nome não vem', async () => {
    const inscrita = (nome: string, telefone: string) =>
      seFosse(async () => {
        await db.query("update public.pessoas set nome = 'José da Silva', telefone = '94900000001' where id = $1", [linhas.get('pessoas:A')])
        await db.query('update public.evento_inscricoes set nome = $1, telefone = $2 where id = $3', [nome, telefone, linhas.get('evento_inscricoes:A')])
      }, baixar)
    const deOutra = await inscrita('Dona Terceira', '94900000077')
    assert.deepEqual(Object.keys(deOutra.inscricoes[0]).sort(), ['de_outra', 'evento', 'inicio', 'inscrito_em'])
    assert.match(textoDa(deOutra), /«eventos\.titulo:1»[^\n]*\nInscrição: feita em 11\/03\/2026, 10h00, com nome e telefone diferentes dos do seu cadastro, que não vêm aqui\. Se a inscrição é sua, peça os detalhes à secretaria\n/)
    conferirTexto(textoDa(deOutra), 'a inscrição de outra pessoa')
    const comOMeuTelefone = textoDa(await inscrita('Dona Terceira', '94900000001'))
    assert.match(comOMeuTelefone, /Nome: outro, diferente do seu cadastro\nTelefone: \(94\) 90000-0001\n/)
    assert.doesNotMatch(comOMeuTelefone, /Terceira/)
    assert.match(textoDa(await inscrita('JOSE DA  SILVA', '94900000077')), /Nome: JOSE DA  SILVA\nTelefone: \(94\) 90000-0077\n/)
  })

  it('o pedido de correção que ela fez por outra pessoa: só o dado pedido e a situação, nunca o valor nem o nome', async () => {
    const pedido = linhas.get('pedidos_correcao:B')!
    const d = await seFosse(() => trocar('pedidos_correcao', 'pedido_por', linhas.get('pessoas:A'), pedido), baixar)
    const deOutra = d.correcoes.filter((c) => c.de === 'outra_pessoa')
    assert.equal(deOutra.length, 1)
    assert.deepEqual({ ...deOutra[0], pedido_em: 0, respondido_em: 0 }, {
      de: 'outra_pessoa',
      pedi_eu: true,
      campo: 'nome',
      valor_atual: null,
      valor_pedido: null,
      texto: null,
      igreja: null,
      situacao: 'pendente',
      resposta: null,
      pedido_em: 0,
      respondido_em: 0,
      anexos: [],
      arquivado_em: null,
    })
    conferirTexto(textoDa(d), 'o pedido por outra pessoa')
    // o da igreja (sem pessoa) é pedido dela: vem inteiro
    const daIgreja = await seFosse(
      sql('update public.pedidos_correcao set pedido_por = $1, pessoa_id = null where id = $2', linhas.get('pessoas:A'), pedido),
      baixar,
    )
    const c = daIgreja.correcoes.find((x) => x.de === 'igreja')!
    assert.equal(c.valor_pedido, '«pedidos_correcao.valor_pedido:B»')
    assert.equal(c.igreja, '«igrejas.nome:1»')
    assert.equal(c.anexos.length, 1)
  })

  it('os arquivos guardados: os dela e os que ela mandou, pelo tipo e pela data, nunca pelo caminho', async () => {
    const eu = linhas.get('pessoas:A')!
    const outra = linhas.get('pessoas:B')!
    const pasta = (id: string) => [
      ['documentos', `pessoas/${id}/foto-1.jpg`],
      ['documentos', `pessoas/${id}/comprovante-1.pdf`],
      ['documentos', `pessoas/${id}/pagamento-1.pdf`],
      ['correcoes', `${id}/prova-1.pdf`],
    ]
    const d = await seFosse(async () => {
      for (const [balde, nome] of [...pasta(eu), ...pasta(outra), ['credenciais', '«credenciais.codigo:A»/foto.jpg'], ['credenciais', '«credenciais.codigo:B»/foto.jpg']])
        await db.query("insert into storage.objects (bucket_id, name, owner, created_at) values ($1, $2, null, '2026-03-11 10:00-03')", [balde, nome])
      // a igreja: só o que ela mesma enviou
      for (const dono of [usuarioA, usuarioB])
        await db.query("insert into storage.objects (bucket_id, name, owner) values ('igrejas', $1, $2)", [`igreja/ata-${dono}.pdf`, dono])
    }, baixar)
    assert.deepEqual(d.arquivos.map((a) => a.tipo).sort(), ['comprovante', 'correcao', 'credencial', 'foto', 'igreja', 'pagamento'])
    assert.doesNotMatch(JSON.stringify(d.arquivos), /[/]|\.pdf|\.jpg/)
    conferirTexto(textoDa(d), 'os arquivos')
  })

  it('"Quem mexeu nos seus dados": desde o começo, e quem mexeu aparece pelo papel, nunca pelo nome', async () => {
    const eu = linhas.get('pessoas:A')!
    const secretaria = linhas.get('auth.users:2')!
    const registrar = (tabela: string, registro: string, usuario: string | null, quando: string, antes: object, depois: object) =>
      db.query(
        `insert into public.auditoria (tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id, ocorrido_em)
         values ($1, $2, 'UPDATE', $3, $4, $5, $6)`,
        [tabela, registro, JSON.stringify(antes), JSON.stringify(depois), usuario, quando],
      )
    const d = await seFosse(async () => {
      // quem mexeu era da secretaria só até junho
      await db.query(
        "insert into public.perfis_acesso (pessoa_id, perfil, criado_em, arquivado_em) values ($1, 'secretaria', '2026-01-01 08:00-03', '2026-06-30 18:00-03')",
        [linhas.get('pessoas:2')],
      )
      const antigo = { nome: 'A', telefone: '94 90000-0001' }
      const novo = { nome: 'A', telefone: '94 90000-0002' }
      await registrar('pessoas', eu, secretaria, '2026-02-01 09:00-03', antigo, novo)
      await registrar('pessoas', eu, secretaria, '2026-08-01 09:00-03', antigo, novo)
      await registrar('pessoas', eu, usuarioA, '2026-08-02 09:00-03', antigo, novo)
      await registrar('cobrancas', crypto.randomUUID(), null, '2026-08-03 09:00-03', { pessoa_id: eu, valor: 20 }, { pessoa_id: eu, valor: 30 })
      // o que a igreja mudou já vem como mudança da igreja: não repete
      await registrar('titulos_pessoa', crypto.randomUUID(), secretaria, '2026-03-11 10:00-03', { pessoa_id: eu }, { pessoa_id: eu })
      // de outra pessoa, não vem
      await registrar('pessoas', linhas.get('pessoas:B')!, usuarioA, '2026-08-04 09:00-03', antigo, novo)
    }, baixar)
    const folha = textoDa(d)
    const historico = folha.slice(folha.indexOf('Quem mexeu nos seus dados')).split('\n').slice(1)
    assert.deepEqual(historico, [
      '03/08/2026, 09h00 | O sistema mudou as suas mensalidades',
      '02/08/2026, 09h00 | Você mudou o seu telefone',
      '01/08/2026, 09h00 | Outra pessoa com acesso mudou o seu telefone',
      '11/03/2026, 10h00 | «igrejas.nome:1» mudou o seu título: «mudancas_igreja.antes:A» → «mudancas_igreja.depois:A» · A secretaria do COMEP desfez esta mudança em 11/03/2026.',
      '01/02/2026, 09h00 | O COMEP mudou o seu telefone',
    ])
    assert.doesNotMatch(JSON.stringify(d), /90000-000/, 'o valor antigo não vai: só o nome do dado que mudou')
  })

  it('só quem entrou, e só o próprio: o visitante, quem não tem cadastro e o cadastro arquivado não baixam', async () => {
    const negado = erroComCodigo('42501')
    await assert.rejects(baixar(null), negado)
    await assert.rejects(baixar(crypto.randomUUID()), negado)
    const eu = linhas.get('pessoas:A')!
    await trocar('pessoas', 'arquivado_em', '2026-11-22 15:00-03', eu)
    await assert.rejects(baixar(), negado)
    await trocar('pessoas', 'arquivado_em', null, eu)
    assert.equal((await baixar()).cadastro.nome, '«pessoas.nome:A»')
    await assert.rejects(
      como(db, usuarioA, () => db.query('select interno.meus_dados($1)', [linhas.get('pessoas:B')])),
      erroComCodigo('42883'),
      'não há como pedir o arquivo de outra pessoa',
    )
  })

  it('quem não tem quase nada guardado (o candidato) também baixa, e a folha diz onde não há registro', async () => {
    const usuario = crypto.randomUUID()
    const folha = await seFosse(
      async () => {
        await db.query("insert into auth.users (id, email) values ($1, 'candidata@teste.local')", [usuario])
        await db.query("insert into public.pessoas (usuario_id, nome) values ($1, 'Candidata Fictícia')", [usuario])
      },
      async () => folhaDosMeusDados(await baixar(usuario)),
    )
    assert.equal(folha.nome, 'Candidata Fictícia')
    assert.deepEqual(
      folha.secoes.map((s) => s.titulo),
      ['O seu cadastro'],
    )
    assert.ok(folha.semRegistro.includes('As suas contribuições'))
  })
})

// O que vai escrito no "Baixar os meus dados (PDF)" (#98): as seções da folha, em português simples, com as datas em
// dd/mm/aaaa e o dinheiro em reais. Sem código interno: todo valor do banco que é código passa por um dos dicionários de
// nomes das telas. Quem desenha é FolhaDosMeusDados.tsx; a prova de que nada ficou de fora é testes/banco/meus_dados.test.ts.
import { NOME_DA_FORMA_ADMISSAO, NOME_DA_SITUACAO } from '../../dados/associados'
import { formatarReais, NOME_DA_CATEGORIA } from '../../dados/configuracoes'
import { NOME_DO_CARGO } from '../../dados/diretoria'
import { COMO_MARCOU, NOME_DA_MAIORIA, NOME_DO_INCISO } from '../../dados/encontros'
import { NOME_DA_SITUACAO_INSCRICAO, NOME_DO_TIPO_EVENTO } from '../../dados/eventos'
import { NOME_DA_SITUACAO_PEDIDO as SITUACAO_DA_CORRECAO, NOME_DO_CAMPO, NOME_DO_TIPO_FILIAL } from '../../dados/igrejas'
import { NOME_DO_TIPO_AVISO } from '../../dados/notificacoes'
import { NOME_DA_SITUACAO_EMPRESTIMO } from '../../dados/patrimonio'
import { ITENS_DO_PEDIDO, NOME_DA_SITUACAO_PEDIDO } from '../../dados/pedidos'
import { NOME_DO_PERFIL } from '../../dados/perfis'
import { NOME_DA_SITUACAO_TROCA } from '../../dados/portal'
import { NOME_DA_SITUACAO_DO_TITULAR, NOME_DO_PEDIDO_DO_TITULAR, type MeusDados } from '../../dados/privacidade'
import { nomeDoAparelho } from '../../estado/avisosNoAparelho'
import { NOME_DO_DOCUMENTO } from '../../utilitarios/correcao'
import { formatarDesde } from '../../utilitarios/desdeDoTitulo'
import { formatarCnpj, formatarCpf, formatarData, numeroDoRegistro } from '../../utilitarios/formatos'
import { historicoParaMostrar } from '../../utilitarios/historicoDosDados'
import { numeroDoRecibo, oQuePagou } from '../../utilitarios/recibo'
import { telefoneFormatado } from '../../utilitarios/whatsapp'

/** Um registro: o nome dele e as linhas "rótulo: valor". */
export type Ficha = { nome: string; linhas: [string, string][] }
export type Secao = { titulo: string; nota?: string; fichas?: Ficha[]; tabela?: { colunas: string[]; linhas: string[][] } }
export type Folha = { nome: string; geradoEm: string; secoes: Secao[]; semRegistro: string[] }

type Linha = [string, string | number | null]
type CampoDaCorrecao = NonNullable<MeusDados['correcoes'][number]['campo']>

const dia = formatarData
/**
 * "25/11/2026, 08h15", como o formatarDiaEHora das telas, mas com o formatador feito uma vez só: a folha de quem tem anos
 * de histórico escreve milhares de datas, e montar o formatador a cada uma levava segundos num celular.
 */
const DIA_E_HORA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Belem',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const hora = (instante: string | null) => (instante ? DIA_E_HORA.format(new Date(instante)).replace(':', 'h') : '')
const simNao = (valor: boolean) => (valor ? 'Sim' : 'Não')
/** Nada se apaga: o registro que saiu de uso continua guardado, e a folha diz desde quando. */
const historico = (r: { arquivado_em: string | null }): Linha => ['Só no histórico desde', hora(r.arquivado_em)]
/** O mesmo, para uma célula de tabela. */
const comHistorico = (texto: string, r: { arquivado_em: string | null }) =>
  r.arquivado_em ? `${texto} (só no histórico desde ${hora(r.arquivado_em)})` : texto
/** O que existe, separado por ponto: "Paga · pelo PIX". */
const junto = (...partes: (string | null | false)[]) => partes.filter((p) => p !== null && p !== false && p !== '').join(' · ')

/** O pedido de correção guarda o CPF, o CNPJ e o telefone só com os números: aqui, com a pontuação de sempre. */
const PONTUACAO: { [campo in CampoDaCorrecao]?: (numero: string) => string } = { cpf: formatarCpf, igreja_cnpj: formatarCnpj, telefone: telefoneFormatado }
const comPontuacao = (campo: CampoDaCorrecao | null, texto: string | null) => texto?.replace(/\d{10,14}/g, (n) => (campo && PONTUACAO[campo]?.(n)) || n) ?? null

/** "Abril de 2027 · exercício 2027/2028", "Anuidade 2027/2028" */
const oQueE = (x: Parameters<typeof oQuePagou>[0]) => junto(oQuePagou(x), x.tipo === 'mensal' && `exercício ${x.exercicio}/${x.exercicio + 1}`)

/**
 * A ficha só com as linhas preenchidas (o que está vazio não foi guardado). Um código do banco sem nome nos dicionários não
 * some calado: sairia escrito "undefined", e o teste, que passa por todos os códigos, falha.
 */
function ficha(nome: string, ...linhas: Linha[]): Ficha {
  return { nome, linhas: linhas.filter((l) => l[1] !== null && l[1] !== '').map(([r, v]) => [r, String(v)]) }
}

const FINALIDADE_DO_CODIGO = { primeiro_acesso: 'Primeiro acesso', nova_senha: 'Nova senha' } as const
const SITUACAO_DO_ITEM = { analise: 'Em análise', aprovado: 'Aprovado', recusado: 'Voltou para corrigir' } as const
const SITUACAO_DO_CARGO = { pendente: 'Esperando a conferência', conferido: 'Conferido', recusado: 'Não aceito' } as const
const SITUACAO_DA_CONTRIBUICAO = { aberta: 'Em aberto', paga: 'Paga', cancelada: 'Cancelada' } as const
const COMO_FOI_CANCELADA = { manual: 'pela tesouraria', plano: 'pela troca do plano', jubilado: 'pela isenção do jubilado' } as const
const SITUACAO_DO_PAGAMENTO = { pendente: 'Esperando a tesouraria', confirmado: 'Confirmado', recusado: 'Não confirmado', cancelado: 'Cancelado' } as const
const SITUACAO_DA_JUSTIFICATIVA = { pendente: 'Esperando a resposta', aceita: 'Aceita', recusada: 'Recusada' } as const
const SITUACAO_DO_PEDIDO_DE_AGE = {
  coletando: 'Colhendo assinaturas',
  atingido: 'Com as assinaturas que precisava',
  atendido: 'Atendido: a assembleia foi marcada',
  cancelado: 'Cancelado',
} as const
const PLANO = { mensal: 'Mensal', anual: 'Anual', inscricao: 'Taxa de inscrição' } as const
const DE_QUEM_E_A_CORRECAO = { mim: 'O seu cadastro', igreja: 'O cadastro da igreja', outra_pessoa: 'O cadastro de outra pessoa' } as const
const TIPO_DO_ARQUIVO = {
  foto: 'Foto do rosto',
  comprovante: 'Documento do título',
  pagamento: 'Comprovante de pagamento',
  correcao: 'Documento de um pedido de correção',
  credencial: 'Cópia da foto na página de conferir a credencial',
  igreja: 'Documento da igreja que você enviou',
  outro: 'Outro arquivo do seu cadastro',
} as const

const nomeDoItem = (item: string) => ITENS_DO_PEDIDO.find((i) => i.chave === item)?.nome ?? ''

/** As fichas de várias listas numa seção só. */
const fichas = (...grupos: Ficha[][]): Ficha[] => grupos.flat()

function todasAsSecoes(d: MeusDados): Secao[] {
  const c = d.cadastro
  return [
    {
      titulo: 'O seu cadastro',
      fichas: fichas(
        [
          ficha(
            c.nome,
            ['Telefone', telefoneFormatado(c.telefone)],
            ['E-mail', c.email],
            ['CPF', formatarCpf(c.cpf)],
            ['Nome da mãe', c.nome_mae],
            ['Nome do pai', c.nome_pai],
            ['Foto', c.tem_foto ? 'guardada (você a vê em Meu perfil)' : 'sem foto'],
            ['Cadastro feito em', hora(c.criado_em)],
          ),
        ],
        d.conta ? [ficha('A conta para entrar', ['E-mail', d.conta.email], ['Criada em', hora(d.conta.criada_em)], ['Último acesso', hora(d.conta.ultimo_acesso)])] : [],
      ),
    },
    {
      titulo: 'A sua associação',
      fichas: d.associacao.flatMap((a) => [
        ficha(
          `Associado nº ${numeroDoRegistro(a.numero)}`,
          ['Situação', NOME_DA_SITUACAO[a.situacao]],
          ['Como entrou', NOME_DA_FORMA_ADMISSAO[a.forma_admissao]],
          ['Admitido em', dia(a.admitido_em)],
          ['Assembleia', junto(dia(a.assembleia_data), a.assembleia_ata)],
          ['Jubilado', simNao(a.jubilado)],
          historico(a),
        ),
        ...a.desligamentos.map((x) => ficha('Desligamento', ['Data', dia(x.data)], ['Motivo no estatuto (Art. 8º)', NOME_DO_INCISO[x.inciso]], historico(x))),
      ]),
    },
    {
      titulo: 'O seu pedido de associação',
      fichas: fichas(
        d.pedidos_associacao.map((p) =>
          ficha(
            p.enviado_em ? `Pedido enviado em ${hora(p.enviado_em)}` : 'Pedido de associação',
            ['Situação', NOME_DA_SITUACAO_PEDIDO[p.situacao]],
            ['Título', junto(p.titulo, p.titulo_desde && `desde ${formatarDesde(p.titulo_desde)}`)],
            ['Igreja', junto(p.igreja, p.igreja_informada && `escrita por você: ${p.igreja_informada}`, p.igreja_bairro && `bairro ${p.igreja_bairro}`)],
            ['Denominação', p.denominacao_informada],
            ['Função na igreja', p.funcao],
            ['Preside a igreja', simNao(p.preside)],
            ['O que você escreveu', p.observacoes],
            ['Foto enviada', simNao(p.tem_foto)],
            ['Documento do título enviado', simNao(p.tem_comprovante)],
            ['Declarou seguir os princípios de fé', simNao(p.declara_principios_fe)],
            ['Declarou conhecer o estatuto', simNao(p.declara_estatuto)],
            ['Autorizou o uso dos dados', simNao(p.consente_lgpd)],
            ['Declarações feitas em', hora(p.declaracoes_em)],
            ...p.itens.map((i): Linha => [
              `Conferência: ${nomeDoItem(i.item)}`,
              junto(SITUACAO_DO_ITEM[i.situacao], i.motivo, hora(i.conferido_em), i.arquivado_em && `só no histórico desde ${hora(i.arquivado_em)}`),
            ]),
            ['O que a secretaria pediu', p.mensagem_pendencia],
            ['Conferido pela diretoria em', hora(p.aceite_em)],
            ['Assembleia', junto(dia(p.assembleia_data), p.assembleia_ata)],
            ['Motivo da recusa', p.motivo_recusa],
            ['Decidido em', hora(p.decisao_em)],
            historico(p),
          ),
        ),
        d.recados.map((r) => ficha(`Recado da secretaria, em ${hora(r.criado_em)}`, ['Texto', r.texto], historico(r))),
      ),
    },
    {
      titulo: 'Os seus títulos ministeriais',
      fichas: d.titulos.map((t) =>
        ficha(t.titulo, ['Desde', t.desde && formatarDesde(t.desde)], ['Registrado em', hora(t.registrado_em)], ['Suspenso pela igreja em', hora(t.suspenso_em)], historico(t)),
      ),
    },
    {
      titulo: 'As suas igrejas',
      fichas: fichas(
        d.igrejas.map((i) =>
          ficha(
            i.igreja,
            ['Função', i.funcao],
            ['Preside a igreja', simNao(i.preside)],
            ['Onde serve', i.ponto],
            ['Início', dia(i.inicio)],
            ['Fim', dia(i.fim)],
            historico(i),
          ),
        ),
        d.igrejas_a_ligar.map((i) =>
          ficha(
            'Igreja escrita no pedido',
            ['Igreja', i.igreja_informada],
            ['Função', i.funcao],
            ['Preside a igreja', simNao(i.preside)],
            ['Ligada à igreja', i.igreja],
            ['Ligada em', hora(i.ligado_em)],
            historico(i),
          ),
        ),
        d.trocas_de_igreja.map((t) =>
          ficha(
            `Pedido de troca de igreja, em ${hora(t.pedido_em)}`,
            ['Igreja nova', junto(t.igreja, t.igreja_informada && `escrita por você: ${t.igreja_informada}`)],
            ['Função', t.funcao],
            ['Preside a igreja', simNao(t.preside)],
            ['A partir de', dia(t.a_partir_de)],
            ['O que você escreveu', t.observacao],
            ['Situação', NOME_DA_SITUACAO_TROCA[t.situacao]],
            ['Motivo da recusa', t.motivo_recusa],
            ['Respondido em', hora(t.decidido_em)],
            historico(t),
          ),
        ),
        d.diretorias.map((x) =>
          ficha(
            `Diretoria da igreja: ${x.cargo}`,
            ['Igreja', x.igreja],
            ['Nome na ata', x.nome],
            ['Início', dia(x.inicio)],
            ['Fim', dia(x.fim)],
            ['Saiu do cargo em', dia(x.encerrado_em)],
            ['Conferência do cargo', x.conferencia && SITUACAO_DO_CARGO[x.conferencia]],
            historico(x),
          ),
        ),
        d.acessos_da_igreja.map((a) =>
          ficha(
            a.acesso === 'ministros' ? 'Acesso aos ministros da igreja' : 'Acesso aos recibos da igreja',
            ['Igreja', a.igreja],
            ['Cargo', a.cargo],
            ['Recebido em', hora(a.desde)],
            ['Vale até', dia(a.ate)],
            ['Retirado em', hora(a.retirado_em)],
            historico(a),
          ),
        ),
        d.pontos_de_encontro.map((f) => ficha(`Responsável por: ${f.nome}`, ['Tipo', NOME_DO_TIPO_FILIAL[f.tipo]], ['Igreja', f.igreja], historico(f))),
        d.igrejas_cadastradas.map((i) => ficha('Igreja que você cadastrou', ['Igreja', i.igreja], ['Em', hora(i.em)])),
      ),
    },
    {
      titulo: 'Cargos, comissões e assinaturas no COMEP',
      fichas: fichas(
        d.mandatos.map((m) =>
          ficha(
            NOME_DO_CARGO[m.cargo],
            ['Mandato', `de ${dia(m.inicio)} a ${dia(m.fim)}`],
            ['Eleição', junto(m.encontro, m.documento)],
            ['Encerrado antes, em', dia(m.encerrado_em)],
            ['Motivo do encerramento', m.motivo_encerramento],
            historico(m),
          ),
        ),
        d.comissoes.map((x) =>
          ficha(x.comissao, ['Na comissão como', x.coordenador ? 'Coordenador' : 'Membro'], ['Desde', dia(x.desde)], ['Até', dia(x.ate)], historico(x)),
        ),
        d.eventos_responsavel.map((e) => ficha(`Responsável por: ${e.titulo}`, ['Tipo', NOME_DO_TIPO_EVENTO[e.tipo]], ['Início', hora(e.inicio)])),
        d.assinaturas.map((a) =>
          ficha(
            'Documento que você assinou',
            [
              'Documento',
              junto(
                a.ata && `Ata: ${a.ata}`,
                a.mes && `Contas de ${oQuePagou({ tipo: 'mensal', competencia: a.mes, exercicio: 0 }).toLowerCase()}`,
                a.exercicio !== null && `Parecer das contas de ${a.exercicio}/${a.exercicio + 1}`,
              ),
            ],
            ['Como', a.como],
            ['Assinado em', hora(a.em)],
            historico(a),
          ),
        ),
      ),
    },
    {
      titulo: 'As suas contribuições',
      fichas: d.planos.map((p) => ficha(`Plano de ${p.exercicio}/${p.exercicio + 1}`, ['Escolhido', PLANO[p.tipo]], historico(p))),
      tabela: {
        colunas: ['O que é', 'Vencimento', 'Valor', 'Situação', 'Pagamento'],
        linhas: d.contribuicoes.map((x) => [
          comHistorico(
            junto(
              oQueE(x),
              NOME_DA_CATEGORIA[x.categoria],
              x.meses_do_anual && `no lugar de: ${x.meses_do_anual.map((m) => oQuePagou({ tipo: 'mensal', competencia: m, exercicio: 0 }).toLowerCase()).join(', ')}`,
            ),
            x,
          ),
          dia(x.vencimento),
          junto(
            formatarReais(x.valor),
            ...x.reajustes.map((r) => `reajuste em ${hora(r.em)}: de ${formatarReais(r.antes)} para ${formatarReais(r.depois)}${r.arquivado_em ? ' (só no histórico)' : ''}`),
          ),
          junto(SITUACAO_DA_CONTRIBUICAO[x.situacao], x.cancelada_como && COMO_FOI_CANCELADA[x.cancelada_como], x.estorno),
          junto(dia(x.pago_em), x.valor_pago !== null && formatarReais(x.valor_pago), x.forma_pagamento, x.confirmado_em && `confirmado em ${hora(x.confirmado_em)}`),
        ]),
      },
    },
    {
      titulo: 'Os pagamentos que você informou',
      tabela: {
        colunas: ['O que é', 'Pago em', 'Valor e forma', 'Situação'],
        linhas: d.pagamentos_informados.map((i) => [
          comHistorico(junto(oQueE(i), `informado em ${hora(i.enviado_em)}`, i.tem_comprovante ? 'com comprovante' : 'sem comprovante', i.observacao), i),
          dia(i.data_pagamento),
          junto(formatarReais(i.valor), i.forma),
          junto(SITUACAO_DO_PAGAMENTO[i.situacao], i.motivo_recusa, i.analisado_em && `em ${hora(i.analisado_em)}`),
        ]),
      },
    },
    {
      titulo: 'Os seus recibos',
      tabela: {
        colunas: ['Recibo', 'O que foi pago', 'Valor', 'Datas', 'Situação'],
        linhas: d.recibos.map((r) => [
          junto(`Nº ${numeroDoRecibo(r)}`, `código ${r.codigo}`),
          junto(oQueE(r), r.nome, r.numero_registro !== null && `associado nº ${numeroDoRegistro(r.numero_registro)}`),
          junto(formatarReais(r.valor), r.forma),
          junto(`pago em ${dia(r.pago_em)}`, `confirmado em ${hora(r.confirmado_em)}`, r.recebido_por && `recebido por: ${r.recebido_por}`),
          junto(r.situacao === 'valido' ? 'Válido' : 'Cancelado', r.cancelado_em && `em ${hora(r.cancelado_em)}`, r.motivo_cancelamento),
        ]),
      },
    },
    {
      titulo: 'A sua credencial',
      fichas: d.credenciais.map((x) =>
        ficha(
          `Credencial ${x.codigo}`,
          ['Emitida em', hora(x.emitida_em)],
          ['Vale até', dia(x.valida_ate)],
          ['Foto na página de conferir', simNao(x.foto_publica)],
          ['Trocada pela do mandato seguinte em', hora(x.renovada_em)],
          ['Substituída em', hora(x.substituida_em)],
          historico(x),
        ),
      ),
    },
    {
      titulo: 'Assembleias e reuniões',
      tabela: {
        colunas: ['Encontro', 'Confirmou a presença', 'Presente', 'Como foi marcada'],
        linhas: d.presencas.map((p) => [comHistorico(junto(p.encontro, hora(p.inicio)), p), hora(p.confirmou_em), hora(p.presente_em), p.forma ? COMO_MARCOU[p.forma] : '']),
      },
      fichas: fichas(
        d.justificativas.map((j) =>
          ficha(
            `Justificativa de falta: ${j.encontro}, ${hora(j.inicio)}`,
            ['O que você escreveu', j.texto],
            ['Enviada em', hora(j.enviada_em)],
            ['Situação', SITUACAO_DA_JUSTIFICATIVA[j.situacao]],
            ['Resposta', j.motivo_decisao],
            ['Respondida em', hora(j.decidida_em)],
            historico(j),
          ),
        ),
        d.pauta_sobre_mim.map((p) =>
          ficha(
            `Na pauta: ${p.encontro}, ${hora(p.inicio)}`,
            ['Assunto', p.sobre === 'desligamento' ? 'O seu desligamento' : 'A sua jubilação'],
            ['Item', p.item],
            ['Descrição', p.descricao],
          ),
        ),
        d.deliberacoes_sobre_mim.map((x) =>
          ficha(
            `Votação sobre o seu desligamento: ${x.encontro}, ${hora(x.inicio)}`,
            ['Motivo no estatuto (Art. 8º)', x.inciso && NOME_DO_INCISO[x.inciso]],
            ['Maioria pedida', NOME_DA_MAIORIA[x.maioria]],
            ['Votos', `${x.a_favor} a favor, ${x.contra} contra e ${x.abstencoes} abstenções, de ${x.votantes} votantes`],
            ['Resultado', x.aprovada ? 'Aprovado' : 'Não aprovado'],
          ),
        ),
      ),
    },
    {
      titulo: 'Votações e pedidos de assembleia',
      fichas: fichas(
        d.votos.map((v) =>
          ficha(
            v.votacao,
            ['Você votou em', hora(v.votou_em)],
            ['O seu voto', v.secreta ? 'voto secreto: o sistema não guarda em quem você votou' : v.escolhas.join(', ')],
            historico(v),
          ),
        ),
        d.pedidos_age.map((p) =>
          ficha(
            `Pedido de assembleia que você abriu: ${p.titulo}`,
            ['Aberto em', hora(p.criado_em)],
            ['Justificativa', p.justificativa],
            ['Pauta', p.pauta.map((i) => [i.titulo, i.descricao].filter(Boolean).join(': ')).join('; ')],
            ['Prazo das assinaturas', dia(p.prazo)],
            ['Situação', SITUACAO_DO_PEDIDO_DE_AGE[p.situacao]],
            ['Chegou às assinaturas em', hora(p.atingido_em)],
            ['Cancelado em', hora(p.cancelado_em)],
            ['Motivo do cancelamento', p.motivo_cancelamento],
            historico(p),
          ),
        ),
        d.assinaturas_age.map((a) =>
          ficha(`Pedido de assembleia que você assinou: ${a.pedido}`, ['Assinado em', hora(a.assinado_em)], ['Assinatura retirada em', hora(a.retirada_em)], historico(a)),
        ),
      ),
    },
    {
      titulo: 'Inscrições em eventos',
      fichas: d.inscricoes.map((i) =>
        i.de_outra
          ? ficha(junto(i.evento, hora(i.inicio)), ['Inscrição', `feita em ${hora(i.inscrito_em)}, com nome e telefone diferentes dos do seu cadastro, que não vêm aqui. Se a inscrição é sua, peça os detalhes à secretaria`])
          : ficha(
              junto(i.evento, hora(i.inicio)),
              ['Inscrição', `nº ${i.numero}, feita em ${hora(i.inscrito_em)}`],
              ['Nome', i.nome ?? 'outro, diferente do seu cadastro'],
              ['Telefone', telefoneFormatado(i.telefone)],
              ['Igreja', i.igreja],
              ['Situação', NOME_DA_SITUACAO_INSCRICAO[i.situacao]],
              ['Valor', i.valor !== null ? formatarReais(i.valor) : null],
              ['Pago em', dia(i.pago_em)],
              ['Cancelada em', hora(i.cancelada_em)],
              ['Aceitou o uso dos dados em', hora(i.aceite_em)],
              historico(i),
            ),
      ),
    },
    {
      titulo: 'Empréstimos que você pediu',
      fichas: d.emprestimos.map((e) =>
        ficha(
          `Pedido feito em ${hora(e.pedido_em)}`,
          ['Para', junto(e.igreja, e.evento)],
          ['Finalidade', e.finalidade],
          ['Itens', e.itens.map((i) => `${i.quantidade} × ${i.nome}${i.devolvida !== null ? ` (${i.devolvida} devolvidos)` : ''}${i.arquivado_em ? ' (só no histórico)' : ''}`).join('; ')],
          ['Período', `de ${dia(e.retirada)} a ${dia(e.devolucao)}`],
          ['Situação', NOME_DA_SITUACAO_EMPRESTIMO[e.situacao]],
          ['Termo de compromisso aceito em', hora(e.termo_aceito_em)],
          ['Resposta', junto(hora(e.decidido_em), e.motivo)],
          ['Retirado em', hora(e.retirado_em)],
          ['Devolvido em', hora(e.devolvido_em)],
          ['Na devolução', e.observacao_devolucao],
          historico(e),
        ),
      ),
    },
    {
      titulo: 'Os seus pedidos de correção',
      fichas: d.correcoes.map((x) =>
        ficha(
          `Pedido feito em ${hora(x.pedido_em)}`,
          ['Feito por', x.pedi_eu ? 'você' : 'a sua igreja'],
          ['O que corrigir', junto(DE_QUEM_E_A_CORRECAO[x.de], x.campo && NOME_DO_CAMPO[x.campo])],
          ['Igreja', x.igreja],
          ['Como estava', comPontuacao(x.campo, x.valor_atual)],
          ['Como deve ficar', comPontuacao(x.campo, x.valor_pedido)],
          ['Texto do pedido', comPontuacao(x.campo, x.texto)],
          ['Situação', SITUACAO_DA_CORRECAO[x.situacao]],
          ['Resposta', x.resposta],
          ['Respondido em', hora(x.respondido_em)],
          ...x.anexos.map((a): Linha => [
            'Documento enviado',
            junto(
              NOME_DO_DOCUMENTO[a.documento],
              a.nome_arquivo,
              hora(a.enviado_em),
              a.apagado_em ? `arquivo apagado em ${hora(a.apagado_em)}` : a.apagar_em && `o arquivo é apagado em ${hora(a.apagar_em)}`,
              a.arquivado_em && `só no histórico desde ${hora(a.arquivado_em)}`,
            ),
          ]),
          historico(x),
        ),
      ),
    },
    {
      titulo: 'Privacidade',
      fichas: fichas(
        d.termos.map((t) =>
          ficha(
            `Termo de uso de dados, versão ${t.versao}`,
            ['Aceito em', hora(t.aceito_em)],
            ['Aparelho', t.aparelho],
            ['Autorizou o uso do dado sobre a sua fé', simNao(t.dado_sensivel)],
            historico(t),
          ),
        ),
        d.termos_adiados.map((t) => ficha(`Termo de uso de dados, versão ${t.versao}: "Agora não"`, ['Primeira vez em', hora(t.primeiro_em)], historico(t))),
        d.escolhas.map((e) =>
          ficha(
            'As suas escolhas',
            ['Receber avisos pelo WhatsApp', simNao(e.receber_whatsapp)],
            ['Aparecer na lista de aniversariantes', simNao(e.aparecer_aniversariantes)],
            historico(e),
          ),
        ),
        d.pedidos_titular.map((p) =>
          ficha(
            `${NOME_DO_PEDIDO_DO_TITULAR[p.tipo]}, em ${hora(p.pedido_em)}`,
            ['O que você escreveu', p.texto],
            ['Situação', NOME_DA_SITUACAO_DO_TITULAR[p.situacao]],
            ['Responder até', dia(p.responder_ate)],
            ['Resposta', p.resposta],
            ['Respondido em', hora(p.respondido_em)],
            historico(p),
          ),
        ),
      ),
    },
    {
      titulo: 'Os seus acessos ao sistema',
      fichas: fichas(
        d.perfis.map((p) => ficha(NOME_DO_PERFIL[p.perfil], ['Desde', hora(p.desde)], ['Até', hora(p.arquivado_em)])),
        d.sessoes.map((s) =>
          ficha('Conta aberta num aparelho', ['Entrou em', hora(s.entrou_em)], ['Usada em', hora(s.usada_em)], ['Aparelho', s.navegador && nomeDoAparelho(s.navegador)], ['Endereço na internet (IP)', s.ip]),
        ),
        d.codigos.map((x) =>
          ficha(
            `Código de acesso: ${FINALIDADE_DO_CODIGO[x.finalidade]}`,
            ['Gerado em', hora(x.criado_em)],
            ['Valia até', hora(x.expira_em)],
            ['Usado em', hora(x.usado_em)],
            historico(x),
          ),
        ),
        d.tentativas_cpf.map((em) => ficha('CPF digitado por você no cadastro', ['Em', hora(em)])),
      ),
    },
    {
      titulo: 'Avisos no celular e no navegador',
      fichas: fichas(
        d.preferencias.map((p) =>
          ficha(
            'O que você escolheu receber',
            ['Ligou os avisos em', hora(p.ativou_em)],
            ['Não quis os avisos em', hora(p.recusou_em)],
            ['Desligados', p.tipos_desligados.map((t) => NOME_DO_TIPO_AVISO[t]).join('; ')],
            ['Silêncio à noite', simNao(p.silencio_noite)],
            historico(p),
          ),
        ),
        d.aparelhos.map((a) => ficha(a.aparelho ?? 'Aparelho sem nome', ['Recebe os avisos desde', hora(a.desde)], ['Último aviso em', hora(a.ultimo_aviso_em)], ['Parou em', hora(a.arquivado_em)])),
      ),
    },
    {
      titulo: 'Os avisos que você recebeu no sino',
      nota: 'Dos avisos automáticos, vem só o título, porque o texto pode citar outra pessoa. O sino mostra o texto dos mais novos.',
      tabela: {
        colunas: ['Aviso', 'Chegou em', 'Lido em'],
        linhas: d.avisos.map((a) => [comHistorico([a.titulo, a.texto].filter(Boolean).join(': '), a), hora(a.quando), hora(a.lida_em)]),
      },
    },
    {
      titulo: 'Os arquivos guardados',
      nota: 'Os arquivos não vão dentro deste PDF: esta é a lista do que está guardado.',
      tabela: { colunas: ['Arquivo', 'Guardado em'], linhas: d.arquivos.map((a) => [TIPO_DO_ARQUIVO[a.tipo], hora(a.em)]) },
    },
    {
      titulo: 'Quem mexeu nos seus dados',
      tabela: {
        colunas: ['Quando', 'O que aconteceu'],
        linhas: historicoParaMostrar(d.historico).map(({ em, frase: f, vezes }) => [
          hora(em),
          junto(
            `${f.quem} ${f.acao}${f.antes || f.depois ? `: ${f.antes || '—'} → ${f.depois || '—'}` : ''}`,
            vezes > 1 && `${vezes} vezes`,
            f.nota,
          ),
        ]),
      },
    },
  ]
}

const vazia = (s: Secao) => !s.fichas?.length && !s.tabela?.linhas.length

export function folhaDosMeusDados(d: MeusDados): Folha {
  const secoes = todasAsSecoes(d)
  return { nome: d.cadastro.nome, geradoEm: hora(d.gerado_em), secoes: secoes.filter((s) => !vazia(s)), semRegistro: secoes.filter(vazia).map((s) => s.titulo) }
}

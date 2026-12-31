import type { Area } from '../componentes/Icone'
import type { EtapaDaExclusao, EtapasDaExclusao, MinhaExclusao, MinhaRetirada, PedidoDeExclusao } from '../dados/privacidade'
import { formatarData, formatarDataDeInstante, hojeIso } from './formatos.ts'
import type { PassoDoPedido } from './passosDoPedido'

// As frases da exclusão a pedido (23.7, 23.8 e 23.9, #97 e #213). As datas e a situação vêm do banco; sem a data (a limpeza dos dados
// desligada, ou algo por resolver), nenhuma frase promete um dia.

// ---- 23.7: quem ainda está no pedido ----

/** Os 3 passos. O dia vem do banco; sem ele (a limpeza dos dados desligada), a tela não promete um. */
export function passosDeApagar(temPedido: boolean, dia: string | null): PassoDoPedido[] {
  const oQue = `o nome, o CPF, os contatos, ${temPedido ? 'a igreja, o título, a foto, o documento' : 'a foto'} e o login`
  return [
    { titulo: 'Você pede hoje', detalhe: temPedido ? 'o pedido de associação fecha como desistência' : 'a secretaria do COMEP é avisada', estado: 'agora' },
    {
      titulo: 'Por 30 dias, dá para voltar atrás',
      detalhe: `entre com o seu e-mail e a sua senha e toque em "${temPedido ? 'Continuar com o pedido' : 'Mudei de ideia'}"`,
      estado: 'depois',
    },
    dia
      ? { titulo: `Em ${formatarData(dia)}, os dados são apagados`, detalhe: oQue, estado: 'depois' }
      : { titulo: 'Depois, os dados saem', detalhe: `${oQue}; a data aparece em Privacidade quando for marcada`, estado: 'depois' },
  ]
}

// ---- 23.8: quem pediu para sair, e os 30 dias ----

const O_QUE_SOME = 'a foto, o CPF, o nome dos pais, o telefone, o e-mail e o seu login'

/** Os 5 passos (23.8): antes de pedir e depois de pedido. Com a limpeza dos dados desligada, o último não promete um dia. */
export function passosDaRetirada(pedido: MinhaRetirada['pedido'], limpezaLigada: boolean): PassoDoPedido[] {
  return [
    pedido
      ? { titulo: `Você pediu em ${formatarDataDeInstante(pedido.criado_em)}`, detalhe: 'o pedido está com a secretaria do COMEP', estado: 'feito' }
      : { titulo: 'Você pede hoje', detalhe: 'o pedido vai para a secretaria do COMEP', estado: 'agora' },
    {
      titulo: pedido ? `A secretaria responde até ${formatarData(pedido.responder_ate)}` : 'A secretaria responde em até 15 dias',
      detalhe: 'se precisar de mais tempo, avisa o motivo e o novo prazo',
      estado: pedido ? 'agora' : 'depois',
    },
    { titulo: 'Você sai do COMEP', detalhe: 'o desligamento (Estatuto, Art. 8º); o sistema fecha, menos a página dos seus dados', estado: 'depois' },
    { titulo: 'Por 30 dias, dá para voltar atrás', detalhe: 'você entra e toca em "Mudei de ideia" dentro dos 30 dias, e a secretaria desfaz a sua saída', estado: 'depois' },
    limpezaLigada
      ? { titulo: 'Depois dos 30 dias, os dados começam a sumir', detalhe: O_QUE_SOME, estado: 'depois' }
      : { titulo: 'Depois, os dados saem', detalhe: `${O_QUE_SOME}; a data aparece na página dos seus dados quando for marcada`, estado: 'depois' },
  ]
}

/** O alto do cartão: o que vai acontecer e até quando. Sem a data (a limpeza desligada, ou algo a conferir), a tela não promete uma. */
export function oQueAcontece(e: MinhaExclusao): { titulo: string; texto: string; dia: string | null } {
  const semData = e.conferindo
    ? 'A secretaria ainda confere o seu cadastro: a data em que os dados saem aparece aqui depois.'
    : 'A data em que os dados saem aparece aqui quando for marcada.'
  if (e.situacao === 'voltando') {
    return {
      titulo: 'O seu pedido de volta está com a secretaria',
      texto: 'A exclusão foi cancelada: nada é apagado. Você pediu no prazo: a secretaria desfaz o seu desligamento, sem assembleia.',
      dia: null,
    }
  }
  if (e.situacao === 'passou') {
    return {
      titulo: 'Os 30 dias para voltar atrás terminaram',
      texto: `${e.limpeza_ligada && !e.conferindo ? 'Os seus dados saem nos próximos dias.' : semData} Para voltar ao COMEP, fale com a secretaria: agora, é pela assembleia.`,
      dia: null,
    }
  }
  return e.sai_em
    ? { titulo: `Os seus dados começam a ser apagados em ${formatarData(e.sai_em)}`, texto: 'Até lá, nada sai, e dá para voltar atrás.', dia: e.sai_em }
    : { titulo: `Dá para voltar atrás até ${formatarData(e.voltar_ate)}`, texto: `O COMEP recebeu o seu pedido. ${semData}`, dia: e.voltar_ate }
}

// ---- 23.9: a secretaria acompanha ----

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const CHIP: Record<EtapaDaExclusao, { area: Area; texto: string }> = {
  pendente: { area: 'eventos', texto: 'Esperando' },
  voltando: { area: 'eventos', texto: 'Quer voltar' },
  nos_30_dias: { area: 'assembleias', texto: 'Nos 30 dias' },
  passou: { area: 'assembleias', texto: 'Depois dos 30 dias' },
  apagado: { area: 'financas', texto: 'Apagado' },
  voltou: { area: 'financas', texto: 'Voltou' },
  atendido: { area: 'financas', texto: 'Atendido' },
  recusado: { area: 'assembleias', texto: 'Não atendido' },
  desistiu: { area: 'assembleias', texto: 'Desistiu' },
}

const SEM_DATA = 'a data em que os dados saem ainda não foi marcada'
export const NOME_DO_TIPO = { retirada: 'Retirada do consentimento', exclusao: 'Pedido de exclusão' } as const
/** A retirada que a secretaria fecha sem atender é a de quem desistiu. */
const etapaDe = (p: PedidoDeExclusao): EtapaDaExclusao => (p.etapa === 'recusado' && p.tipo === 'retirada' ? 'desistiu' : p.etapa)
export const chipDoPedido = (p: PedidoDeExclusao) => CHIP[etapaDe(p)]
export const atrasado = (p: PedidoDeExclusao) => p.etapa === 'pendente' && p.responder_ate < hojeIso()

/** As duas linhas de um pedido: o que foi pedido, e o que falta ou o que aconteceu. */
export function linhasDoPedido(p: PedidoDeExclusao): [string, string] {
  const dia = formatarDataDeInstante
  const etapa = etapaDe(p)
  const falta = p.falta && `falta resolver: ${p.falta}`

  let primeira = `${NOME_DO_TIPO[p.tipo]} · `
  if (p.do_pedido) primeira = `${p.tem_pedido ? 'Desistiu do pedido de associação' : 'Pediu para apagar os dados'} em ${dia(p.criado_em)}`
  else if (etapa === 'pendente' || etapa === 'desistiu') primeira += `pediu em ${dia(p.criado_em)}`
  else primeira += `${etapa === 'recusado' ? 'respondida' : 'atendida'} em ${dia(p.respondido_em)}`
  if (p.numero) primeira += ` · nº\u00a0${p.numero}`

  const segunda = (): (string | null)[] => {
    switch (etapa) {
      case 'pendente':
        return [
          `Responder até ${formatarData(p.responder_ate)}${atrasado(p) ? ' (passou do prazo)' : ''}`,
          p.em_aberto > 0 ? `mensalidades em aberto: ${reais(p.em_aberto)} (não impede a saída)` : 'mensalidades em dia',
        ]
      case 'nos_30_dias':
        return [
          // com algo por resolver, o dia não é certo: a linha diz o que falta, e não promete
          ...(p.sai_em && !p.falta
            ? [`Os dados saem em ${formatarData(p.sai_em)}`, p.do_pedido ? null : 'até lá, dá para voltar atrás']
            : [`Dá para voltar atrás até ${formatarData(p.voltar_ate)}`, p.falta ? null : SEM_DATA]),
          falta ?? (p.do_pedido ? 'não precisa de resposta' : null),
        ]
      case 'voltando':
        return [`Mudou de ideia em ${dia(p.desistiu_em)}`, 'desfaça a saída: a pessoa está esperando']
      case 'passou':
        return ['Os 30 dias terminaram', falta ?? (p.limpeza_ligada ? 'os dados saem nos próximos dias' : SEM_DATA)]
      case 'apagado':
        return [`Dados apagados em ${dia(p.apagado_em)}`, p.do_pedido ? null : 'ficam os pagamentos']
      case 'voltou':
        return [
          'Houve um sinal de volta depois do pedido: nada é apagado',
          p.pode_confirmar ? 'confirme com a pessoa se ela fica' : p.volta_confirmada_em && `confirmado com a pessoa em ${dia(p.volta_confirmada_em)}`,
        ]
      case 'desistiu':
        return [`Desistiu em ${dia(p.desistiu_em ?? p.respondido_em)}: nada é apagado`, p.desistiu_em ? null : p.resposta && `Resposta: ${p.resposta}`]
      default:
        return [p.resposta && `Resposta: ${p.resposta}`]
    }
  }
  return [primeira, segunda().filter(Boolean).join(' · ')]
}

/** O aviso embaixo da lista. Quem quer voltar, ou deu um sinal de volta, também espera a secretaria: com um deles na lista, os outros não andam sozinhos. */
export function avisoDaLista(pedidos: PedidoDeExclusao[]): [string, string] | null {
  const esperando = pedidos.filter((p) => p.etapa === 'pendente').length
  if (esperando === 0) return null
  const resto = !pedidos[0].limpeza_ligada
    ? 'A data em que os dados saem aparece em cada linha quando for marcada.'
    : pedidos.some((p) => p.etapa === 'voltando' || p.pode_confirmar)
      ? ''
      : 'Os outros andam sozinhos: na data marcada, os dados saem, e a linha muda para "Apagado".'
  return [esperando === 1 ? '1 pedido espera a resposta.' : `${esperando} pedidos esperam a resposta.`, resto]
}

/** Os tipos de dado de interno.limpeza_o_que_sai(). */
export const NOME_DO_DADO: Record<string, string> = {
  nome: 'o nome',
  cpf: 'o CPF',
  telefone: 'o telefone',
  email: 'o e-mail',
  filiacao: 'o nome dos pais',
  foto: 'a foto',
  foto_da_credencial: 'a foto da credencial',
  comprovante_do_titulo: 'o documento do título',
  igreja_e_titulo: 'a igreja e o título',
  texto_escrito_pela_pessoa: 'o que a pessoa escreveu',
  pedido_de_correcao: 'os pedidos de correção',
  inscricao_em_evento: 'os dados das inscrições em eventos',
  aviso_no_celular: 'os avisos no celular',
  aviso_do_sino: 'os avisos do sino',
  login: 'o login',
}

const lista = (itens: string[]) => (itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}` : itens.join(''))
const juntos = (partes: (string | false | null)[]) => partes.filter(Boolean).join('; ')

/** Do dia em que a pessoa pediu até o que fica guardado. */
export function etapasDoPedido(e: EtapasDaExclusao): PassoDoPedido[] {
  const dia = formatarDataDeInstante
  const etapa = etapaDe(e)
  const tipo = !e.do_pedido
    ? NOME_DO_TIPO[e.tipo].toLowerCase()
    : e.tem_pedido
      ? 'desistiu do pedido de associação'
      : 'ainda não tinha mandado o pedido de associação'
  const passos: PassoDoPedido[] = [
    { titulo: `Pediu em ${dia(e.criado_em)}`, detalhe: `${tipo}, ${e.texto ? `com o motivo: ${e.texto}` : 'sem motivo'}`, estado: 'feito' },
  ]
  if (etapa === 'pendente') {
    passos.push({ titulo: `Responder até ${formatarData(e.responder_ate)}`, detalhe: 'a resposta é da secretaria ou da presidência', estado: 'agora' })
    return passos
  }
  if (e.do_pedido) {
    passos.push({ titulo: 'Atendido na hora', detalhe: 'quem ainda não é associado não espera resposta', estado: 'feito' })
  } else if (etapa !== 'desistiu' || e.prazo_ate !== null) {
    passos.push({
      titulo: `${etapa === 'recusado' ? 'Não atendido' : 'Atendido'} em ${dia(e.respondido_em)}`,
      detalhe: juntos([
        e.respondido_por && `por ${e.respondido_por}`,
        e.saiu_do_comep && 'desligamento a pedido (Art. 8º, I)',
        e.resposta && `resposta: ${e.resposta}`,
      ]),
      estado: 'feito',
    })
  }
  if (etapa === 'desistiu' || etapa === 'voltando') {
    passos.push({
      titulo: `${etapa === 'voltando' ? 'Mudou de ideia' : 'Desistiu'} em ${dia(e.desistiu_em ?? e.respondido_em)}`,
      detalhe: juntos([
        (e.desistiu_por ?? e.respondido_por) && `por ${e.desistiu_por ?? e.respondido_por}`,
        e.como_desistiu && `como pediu: ${e.como_desistiu}`,
        !e.desistiu_em && e.resposta && `resposta: ${e.resposta}`,
        'nada é apagado',
      ]),
      estado: 'feito',
    })
    if (etapa === 'voltando')
      passos.push({ titulo: 'Desfazer a saída', detalhe: 'a pessoa pediu no prazo e está esperando', estado: 'agora' })
    return passos
  }
  if (e.prazo_ate === null) return passos
  if (etapa === 'voltou') {
    passos.push({ titulo: 'Houve um sinal de volta', detalhe: 'nada é apagado; se a pessoa ainda quiser, precisa pedir de novo', estado: 'feito' })
    if (e.volta_confirmada_em)
      passos.push({ titulo: `Confirmado com a pessoa em ${dia(e.volta_confirmada_em)}`, detalhe: `por ${e.volta_confirmada_por}`, estado: 'feito' })
    return passos
  }
  const nosTrinta = etapa === 'nos_30_dias'
  passos.push(
    { titulo: '30 dias para voltar atrás', detalhe: `até ${formatarData(e.prazo_ate)}${nosTrinta ? '' : '; não voltou'}`, estado: nosTrinta ? 'agora' : 'feito' },
    etapa === 'apagado'
      ? { titulo: `Dados apagados em ${dia(e.apagado_em)}`, detalhe: lista(e.o_que_saiu.map((d) => NOME_DO_DADO[d] ?? d)), estado: 'feito' }
      : {
          titulo: e.sai_em && !e.falta ? `Os dados saem em ${formatarData(e.sai_em)}` : 'Os dados saem',
          detalhe: e.falta ? `falta resolver: ${e.falta}` : e.limpeza_ligada ? 'sozinhos, sem ninguém precisar fazer nada' : 'a data ainda não foi marcada',
          estado: nosTrinta ? 'depois' : 'agora',
        },
  )
  if (!e.do_pedido) {
    passos.push({ titulo: 'Os pagamentos', detalhe: 'ficam pelo prazo que a lei contábil manda', estado: etapa === 'apagado' ? 'agora' : 'depois' })
  }
  return passos
}

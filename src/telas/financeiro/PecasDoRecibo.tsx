// Peças das telas do recibo (rodada 39, tela 10.11), do ministro e da tesouraria.
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Mensagem } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { Chip } from '../../componentes/Telas'
import { formatarReais } from '../../dados/configuracoes'
import { urlConferirRecibo, type Recibo } from '../../dados/recibos'
import type { DadosComep } from '../../dados/site'
import { formatarDataDeInstante } from '../../utilitarios/formatos'
import { numeroDoRecibo } from '../../utilitarios/recibo'
import { PaginaDoRecibo } from './FolhaDoRecibo'

/**
 * O alto da tela do recibo. No computador: o "voltar" pequeno (ou o "Financeiro › Contribuições") em cima do título;
 * no celular: a seta e o título curto, como as outras telas.
 */
export function CabecalhoDoRecibo({
  voltarPara,
  voltarTexto,
  modulo,
  titulo,
  tituloCelular,
}: {
  voltarPara: string
  voltarTexto: string
  /** "Financeiro › Contribuições · exercício 2027/2028": no lugar do "voltar", no computador (as telas da tesouraria) */
  modulo?: string
  titulo: string
  tituloCelular?: string
}) {
  return (
    <div className="cabecalho-recibo nao-imprimir">
      <div className="so-computador cabecalho-recibo-computador">
        {modulo ? (
          <span className="cabecalho-funcao-modulo">{modulo}</span>
        ) : (
          <Link to={voltarPara} className="cabecalho-recibo-voltar">
            <Icone nome="voltar" tamanho={17} traco={2.4} />
            {voltarTexto}
          </Link>
        )}
        <h1>{titulo}</h1>
      </div>
      <div className="so-celular titulo-com-voltar">
        <Link to={voltarPara} className="voltar-celular" aria-label={`Voltar para ${voltarTexto}`}>
          <Icone nome="voltar" tamanho={24} traco={2.4} />
        </Link>
        <h1>{tituloCelular ?? titulo}</h1>
      </div>
    </div>
  )
}

/** O que sai na impressora e no PDF: só a folha A4 com o recibo na metade de cima (a tela some). */
export function ReciboParaImprimir({ recibo, comep }: { recibo: Recibo; comep: DadosComep | null }) {
  return (
    <div className="somente-impressao recibo-impressao">
      <PaginaDoRecibo recibo={recibo} comep={comep} />
    </div>
  )
}

/** Um cartão do lado com as linhas de ícone ("Este recibo", "De onde sai o recibo", "Como sai no papel"). */
export function CartaoDeLinhas({ titulo, id, children, extra }: { titulo: ReactNode; id: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <section className="bloco recibo-cartao-lado" aria-labelledby={id}>
      <div className="recibo-cartao-titulo">
        <h2 id={id}>{titulo}</h2>
        {extra}
      </div>
      <ul className="linhas-com-icone">{children}</ul>
    </section>
  )
}

/** "Pagamentos e recibos": os recibos de um ministro, ou os das igrejas (o modelo exclusivo). O número e o botão abrem o recibo. */
export function TabelaDeRecibos<T extends Recibo>({ recibos, coluna, oQue, em }: { recibos: T[]; coluna: string; oQue: (r: T) => string; em: string }) {
  if (recibos.length === 0) return <p className="vazio">Nenhum pagamento confirmado com recibo ainda.</p>
  return (
    <table className="recibo-tabela">
      <thead className="so-computador">
        <tr>
          <th scope="col">Data</th>
          <th scope="col">{coluna}</th>
          <th scope="col">Forma</th>
          <th scope="col">Valor</th>
          <th scope="col">Recibo</th>
          <th scope="col">
            <span className="somente-leitor">Ação</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {recibos.map((r) => (
          <LinhaDoRecibo key={r.id} recibo={r} oQue={oQue(r)} para={`${em}/${r.id}`} />
        ))}
      </tbody>
    </table>
  )
}

function LinhaDoRecibo({ recibo: r, oQue, para }: { recibo: Recibo; oQue: string; para: string }) {
  const cancelado = r.situacao === 'cancelado'
  const numero = numeroDoRecibo(r)
  return (
    <tr className={cancelado ? 'recibo-linha recibo-linha-cancelado' : 'recibo-linha'}>
      <td className="recibo-celula-data">{formatarDataDeInstante(r.confirmado_em)}</td>
      <td className="recibo-celula-oque">
        <strong>{oQue}</strong>
        <span className="so-celular"> · {formatarReais(r.valor)}</span>
        <span className="recibo-celula-detalhe so-celular">
          {formatarDataDeInstante(r.confirmado_em)} · {r.forma} · {cancelado ? 'recibo cancelado' : `recibo ${numero}`}
        </span>
      </td>
      <td className="so-computador">{r.forma}</td>
      <td className="so-computador recibo-celula-valor">{formatarReais(r.valor)}</td>
      <td className="so-computador">
        <Link to={para} className={cancelado ? 'recibo-numero recibo-numero-cancelado' : 'recibo-numero'}>
          {numero}
        </Link>
      </td>
      <td className="recibo-celula-acao">
        {cancelado ? (
          <Link to={para} className="recibo-chip-link" aria-label={`Recibo nº ${numero}, cancelado`}>
            <Chip area="pessoas">Cancelado</Chip>
          </Link>
        ) : (
          <Link to={para} className="botao botao-secundario botao-com-icone recibo-botao-imprimir" aria-label={`Imprimir o recibo nº ${numero}`}>
            <Icone nome="documento" tamanho={17} />
            Imprimir
          </Link>
        )}
      </td>
    </tr>
  )
}

/** No celular: Baixar PDF e Compartilhar (o endereço da página pública; sem ela, copia o texto). */
export function AcoesNoCelular({ recibo: r, aoBaixar }: { recibo: Recibo; aoBaixar: () => void }) {
  const [aviso, setAviso] = useState<{ sucesso?: string; erro?: string }>({})
  async function compartilhar() {
    const titulo = `Recibo nº ${numeroDoRecibo(r)} do COMEP`
    const texto = `${titulo}, ${formatarReais(r.valor)}. Para conferir:`
    const url = urlConferirRecibo(r.codigo)
    setAviso({})
    if (navigator.share) {
      try {
        await navigator.share({ title: titulo, text: texto, url })
      } catch {
        // a pessoa fechou a janela de compartilhar: nada a fazer
      }
      return
    }
    try {
      await navigator.clipboard.writeText(`${texto} ${url}`)
      setAviso({ sucesso: 'O endereço para conferir o recibo foi copiado.' })
    } catch {
      setAviso({ erro: `Não deu para copiar. O código do recibo é ${r.codigo}.` })
    }
  }
  return (
    <div className="recibo-acoes-celular so-celular">
      <div className="recibo-acoes-celular-botoes">
        <button type="button" className="botao botao-com-icone" onClick={aoBaixar}>
          <Icone nome="baixar" tamanho={19} />
          Baixar PDF
        </button>
        <button type="button" className="botao botao-secundario botao-com-icone" onClick={() => void compartilhar()}>
          <Icone nome="externo" tamanho={19} />
          Compartilhar
        </button>
      </div>
      <Mensagem sucesso={aviso.sucesso} erro={aviso.erro} />
    </div>
  )
}

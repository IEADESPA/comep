// Peças das telas do recibo (rodada 39, tela 10.11), do ministro e da tesouraria.
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Mensagem } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { formatarReais } from '../../dados/configuracoes'
import { urlConferirRecibo, type Recibo } from '../../dados/recibos'
import type { DadosComep } from '../../dados/site'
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

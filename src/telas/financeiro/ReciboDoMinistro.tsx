// /minhas-mensalidades/recibos/:id — o recibo na tela do ministro (rodada 39, tela 10.11, parte 2).
// No computador: a folha à esquerda; à direita, Baixar PDF, Imprimir e "Este recibo". No celular: a folha e, embaixo,
// Baixar PDF e Compartilhar (manda o endereço da página pública "Conferir recibo", que não mostra o nome).
import { useState } from 'react'
import { useParams } from 'react-router'
import { Aviso, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { ok } from '../../dados/cliente'
import { formatarReais } from '../../dados/configuracoes'
import { buscarRecibo, urlConferirRecibo, type Recibo } from '../../dados/recibos'
import { buscarDadosComep, type DadosComep } from '../../dados/site'
import { useNaTrilha } from '../../estado/trilha'
import { useCarregar } from '../../estado/useCarregar'
import { diaMes, formatarDiaEHora } from '../../utilitarios/formatos'
import { arquivoDoRecibo, comoPagou, numeroDoRecibo, oQuePagou } from '../../utilitarios/recibo'
import { FolhaDoRecibo } from './FolhaDoRecibo'
import { imprimirRecibo } from './imprimirRecibo'
import { CabecalhoDoRecibo, CartaoDeLinhas, ReciboParaImprimir } from './PecasDoRecibo'

export function ReciboDoMinistro() {
  const { id = '' } = useParams()
  return <Conteudo key={id} id={id} />
}

function Conteudo({ id }: { id: string }) {
  const [carga, recarregar] = useCarregar(async () => {
    const [recibo, comep] = await Promise.all([buscarRecibo(id), buscarDadosComep()])
    if (recibo.erro !== null) return recibo
    return ok({ recibo: recibo.dados, comep: comep.erro === null ? comep.dados : null })
  })
  // a trilha do alto: "Minhas mensalidades › Recibo"
  useNaTrilha('Recibo')
  return (
    <div className="tela-nova recibo-tela">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ recibo, comep }) =>
          recibo ? (
            <ReciboAberto recibo={recibo} comep={comep} />
          ) : (
            <>
              <CabecalhoDoRecibo voltarPara="/minhas-mensalidades" voltarTexto="Minhas mensalidades" titulo="Recibo" />
              <Aviso titulo="Recibo não encontrado">
                <p>Este recibo não existe ou não é seu. Os seus recibos estão em Minhas mensalidades.</p>
              </Aviso>
            </>
          )
        }
      </MostrarCarga>
    </div>
  )
}

function ReciboAberto({ recibo: r, comep }: { recibo: Recibo; comep: DadosComep | null }) {
  const numero = numeroDoRecibo(r)
  const cancelado = r.situacao === 'cancelado'
  const baixar = () => imprimirRecibo(arquivoDoRecibo(r))
  return (
    <>
      <CabecalhoDoRecibo voltarPara="/minhas-mensalidades" voltarTexto="Minhas mensalidades" titulo={`Recibo nº ${numero}`} />
      <div className="recibo-colunas nao-imprimir">
        <FolhaDoRecibo recibo={r} comep={comep} />
        <div className="recibo-lado">
          <div className="recibo-acoes so-computador">
            <button type="button" className="botao botao-com-icone" onClick={baixar}>
              <Icone nome="baixar" tamanho={19} />
              Baixar PDF
            </button>
            <button type="button" className="botao botao-secundario botao-com-icone" onClick={baixar}>
              <Icone nome="imprimir" tamanho={19} />
              Imprimir
            </button>
          </div>
          <div className="so-computador">
            <CartaoDeLinhas titulo="Este recibo" id="titulo-este-recibo">
              {cancelado ? (
                <>
                  <li>
                    <Icone nome="desfazer" tamanho={18} />
                    <span>
                      Cancelado{r.cancelado_em && ` em ${formatarDiaEHora(r.cancelado_em)}`}, com o estorno no Caixa. Ele não
                      vale mais.
                    </span>
                  </li>
                  {r.motivo_cancelamento && (
                    <li>
                      <Icone nome="texto" tamanho={18} />
                      <span>
                        <strong>Motivo:</strong> {r.motivo_cancelamento}
                      </span>
                    </li>
                  )}
                </>
              ) : (
                <li>
                  <Icone nome="check" tamanho={18} />
                  <span>
                    {oQuePagou(r)}, {r.tipo === 'mensal' ? 'pago' : 'paga'} {comoPagou(r.forma)} em {diaMes(`${r.pago_em}T12:00:00Z`)} e
                    confirmado pela tesouraria em {diaMes(r.confirmado_em)}.
                  </span>
                </li>
              )}
              <li>
                <Icone nome="qr" tamanho={18} />
                <span>O QR e o código mostram a quem receber o papel que o recibo é verdadeiro.</span>
              </li>
              <li>
                <Icone nome="texto" tamanho={18} />
                <span>O número segue a ordem do ano e nunca se repete.</span>
              </li>
            </CartaoDeLinhas>
          </div>
        </div>
        <AcoesNoCelular recibo={r} aoBaixar={baixar} />
      </div>
      <ReciboParaImprimir recibo={r} comep={comep} />
    </>
  )
}

/** No celular: Baixar PDF e Compartilhar (o endereço da página pública; sem ela, copia o texto). */
function AcoesNoCelular({ recibo: r, aoBaixar }: { recibo: Recibo; aoBaixar: () => void }) {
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

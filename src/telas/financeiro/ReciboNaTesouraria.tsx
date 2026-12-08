// /financeiro/recibos/:id — o recibo na tesouraria (rodada 39, tela 10.11, partes 4 e 5).
//   * O recibo que vale: "Imprimir o recibo nº 0061/2027", a prévia da folha A4 (o recibo na metade de cima, preto no
//     branco, a linha para cortar), "Como sai no papel", Imprimir e Baixar PDF.
//   * O cancelado (o estorno no Caixa): a folha com o carimbo, quando, quem e o motivo, o recibo certo (se já saiu) e que
//     o número não volta a ser usado.
import { useParams } from 'react-router'
import { Aviso, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { Chip } from '../../componentes/Telas'
import { ok } from '../../dados/cliente'
import { nomeDoExercicio } from '../../dados/financeiro'
import { buscarRecibo, reciboDaCobranca, type Recibo } from '../../dados/recibos'
import { buscarDadosComep, type DadosComep } from '../../dados/site'
import { useNaTrilha } from '../../estado/trilha'
import { useCarregar } from '../../estado/useCarregar'
import { formatarDataDeInstante, horaCurta } from '../../utilitarios/formatos'
import { arquivoDoRecibo, comeco, numeroDoRecibo } from '../../utilitarios/recibo'
import { FolhaDoRecibo, PaginaDoRecibo } from './FolhaDoRecibo'
import { imprimirRecibo } from './imprimirRecibo'
import { CabecalhoDoRecibo, CartaoDeLinhas, ReciboParaImprimir } from './PecasDoRecibo'

export function ReciboNaTesouraria() {
  const { id = '' } = useParams()
  return <Conteudo key={id} id={id} />
}

function Conteudo({ id }: { id: string }) {
  const [carga, recarregar] = useCarregar(async () => {
    const [recibo, comep] = await Promise.all([buscarRecibo(id), buscarDadosComep()])
    if (recibo.erro !== null) return recibo
    // o cancelado diz qual é o recibo certo, se o pagamento já foi registrado de novo
    const certo = recibo.dados?.situacao === 'cancelado' ? await reciboDaCobranca(recibo.dados.cobranca_id) : ok(null)
    return ok({ recibo: recibo.dados, comep: comep.erro === null ? comep.dados : null, certo: certo.erro === null ? certo.dados : null })
  })
  // a trilha do alto: "Início › Financeiro › Contribuições › Ev. Samuel Araújo Pinto › Recibo"
  useNaTrilha(carga.situacao === 'ok' && carga.dados.recibo ? `${carga.dados.recibo.nome} › Recibo` : 'Recibo')
  return (
    <div className="tela-nova recibo-tela">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ recibo, comep, certo }) =>
          recibo ? (
            recibo.situacao === 'cancelado' ? (
              <ReciboCancelado recibo={recibo} comep={comep} certo={certo} />
            ) : (
              <ImprimirORecibo recibo={recibo} comep={comep} />
            )
          ) : (
            <>
              <CabecalhoDoRecibo voltarPara="/financeiro/contribuicoes" voltarTexto="Contribuições" titulo="Recibo" />
              <Aviso titulo="Recibo não encontrado">
                <p>Este recibo não existe, ou o seu perfil não vê os recibos (só a tesouraria e a presidência).</p>
              </Aviso>
            </>
          )
        }
      </MostrarCarga>
    </div>
  )
}

/** O motivo é digitado no estorno; a frase seguinte começa depois do ponto. */
const comPonto = (texto: string) => (/[.!?]$/.test(texto.trim()) ? texto.trim() : `${texto.trim()}.`)
const doMinistro = (r: Recibo) => `/financeiro/contribuicoes/ministros/${r.pessoa_id}`
const moduloDe = (r: Recibo) => `Financeiro › Contribuições · exercício ${nomeDoExercicio(r.exercicio)}`

function ImprimirORecibo({ recibo: r, comep }: { recibo: Recibo; comep: DadosComep | null }) {
  const arquivo = arquivoDoRecibo(r)
  const imprimir = () => imprimirRecibo(arquivo)
  return (
    <>
      <CabecalhoDoRecibo
        voltarPara={doMinistro(r)}
        voltarTexto={comeco(r.nome, 2)}
        modulo={moduloDe(r)}
        titulo={`Imprimir o recibo nº ${numeroDoRecibo(r)}`}
        tituloCelular={`Recibo nº ${numeroDoRecibo(r)}`}
      />
      <div className="recibo-colunas recibo-colunas-previa nao-imprimir">
        <div className="recibo-previa" role="img" aria-label={`Prévia da folha A4 do recibo nº ${numeroDoRecibo(r)}`}>
          <PaginaDoRecibo recibo={r} comep={comep} />
        </div>
        <div className="recibo-lado">
          <CartaoDeLinhas titulo="Como sai no papel" id="titulo-como-sai">
            <li>
              <Icone nome="documento" tamanho={18} />
              <span>
                Folha A4 em pé. O recibo ocupa a <strong>metade de cima</strong>: corta na linha pontilhada e entrega.
              </span>
            </li>
            <li>
              <Icone nome="imprimir" tamanho={18} />
              <span>Preto no branco, para qualquer impressora. Sem os botões da tela.</span>
            </li>
            <li>
              <Icone nome="baixar" tamanho={18} />
              <span>
                O PDF é a mesma folha: <strong>{arquivo}.pdf</strong>.
              </span>
            </li>
          </CartaoDeLinhas>
          <div className="recibo-acoes recibo-acoes-lado-a-lado">
            {/* como no desenho: o botão vermelho só com o nome; o Baixar PDF, com o ícone */}
            <button type="button" className="botao" onClick={imprimir}>
              Imprimir
            </button>
            <button type="button" className="botao botao-secundario botao-com-icone" onClick={imprimir}>
              <Icone nome="baixar" tamanho={19} />
              Baixar PDF
            </button>
          </div>
        </div>
      </div>
      <ReciboParaImprimir recibo={r} comep={comep} />
    </>
  )
}

function ReciboCancelado({ recibo: r, comep, certo }: { recibo: Recibo; comep: DadosComep | null; certo: Recibo | null }) {
  const numero = numeroDoRecibo(r)
  return (
    <>
      <CabecalhoDoRecibo voltarPara={doMinistro(r)} voltarTexto={comeco(r.nome, 2)} modulo={moduloDe(r)} titulo={`Recibo nº ${numero}`} />
      <div className="recibo-colunas recibo-colunas-cancelado nao-imprimir">
        <FolhaDoRecibo recibo={r} comep={comep} />
        <div className="recibo-lado">
          <CartaoDeLinhas titulo="Recibo cancelado" id="titulo-recibo-cancelado" extra={<Chip area="pessoas">Cancelado</Chip>}>
            <li className="recibo-linha-cancelada">
              <Icone nome="desfazer" tamanho={18} />
              <span>
                Cancelado
                {r.cancelado_em && (
                  <>
                    {' '}
                    em{' '}
                    <strong>
                      {formatarDataDeInstante(r.cancelado_em)}, às {horaCurta(r.cancelado_em)}
                    </strong>
                  </>
                )}
                {r.cancelado_por_nome && `, por ${r.cancelado_por_nome}`}, com o estorno no Caixa.
              </span>
            </li>
            <li>
              <Icone nome="texto" tamanho={18} />
              <span>
                <strong>Motivo:</strong> {comPonto(r.motivo_cancelamento ?? '')}
                {certo && (
                  <>
                    {' '}
                    O recibo certo é o <strong>{numeroDoRecibo(certo)}</strong>.
                  </>
                )}
              </span>
            </li>
            <li className="so-computador">
              <Icone nome="alerta" tamanho={18} />
              <span>
                O número <strong>{numero}</strong> não volta a ser usado: a ordem continua sem buracos escondidos.
              </span>
            </li>
            <li>
              <Icone nome="sino" tamanho={18} />
              <span>
                {comeco(r.nome, 1)} vê o recibo marcado "cancelado" e recebe o aviso no sino. Quem ler o QR vê: cancelado.
              </span>
            </li>
          </CartaoDeLinhas>
          <p className="pedido-nota-com-icone so-computador">
            <Icone nome="cadeado" tamanho={16} />
            <span>Recibo não se apaga nem se edita. Para corrigir, cancela-se pelo estorno e registra-se o certo, que ganha o número seguinte.</span>
          </p>
        </div>
      </div>
    </>
  )
}

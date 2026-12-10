// /financeiro/contribuicoes/ministros/:pessoaId — os pagamentos e os recibos de um ministro, na tesouraria
// (rodada 39, tela 10.11, parte 3). Depois de "Registrar pagamento recebido" (em Situação dos ministros), a tesouraria
// cai aqui com a faixa "Pagamento registrado: saiu o recibo nº …" e o "Imprimir o recibo". O PIX ganha o recibo quando o
// comprovante é confirmado (Financeiro › Comprovantes). Só a tesouraria e a presidência veem os recibos de outra pessoa.
import { Link, useLocation, useParams } from 'react-router'
import { Aviso, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { CabecalhoFuncao } from '../../componentes/MenuDoModulo'
import { Chip } from '../../componentes/Telas'
import { ok } from '../../dados/cliente'
import { formatarReais } from '../../dados/configuracoes'
import { exercicioDe, nomeDoExercicio, planoDe, situacaoDe, type SituacaoContribuicao } from '../../dados/financeiro'
import { recibosDe, type ReciboDoMinistro } from '../../dados/recibos'
import { useSessao } from '../../estado/contexto'
import { useCarregar } from '../../estado/useCarregar'
import { formatarDataDeInstante, hojeIso, iniciaisDe, numeroDoRegistro } from '../../utilitarios/formatos'
import { comeco, comoPagou, numeroDoRecibo, oQuePagou } from '../../utilitarios/recibo'
import { CartaoDeLinhas } from './PecasDoRecibo'

export function PagamentosDoMinistro() {
  const { pessoaId = '' } = useParams()
  const { estado } = useSessao()
  if (estado.situacao !== 'logado' || estado.conta?.tipo !== 'ok') return null
  const perfis = estado.conta.conta.perfis
  const opera = perfis.includes('tesouraria') || perfis.includes('presidencia')
  return (
    <div className="tela-nova fin-tela recibo-tela">
      {opera ? (
        <Conteudo key={pessoaId} pessoaId={pessoaId} />
      ) : (
        <Aviso titulo="Só a tesouraria e a presidência">
          <p>Os pagamentos e os recibos de cada ministro ficam com a tesouraria e a presidência.</p>
        </Aviso>
      )}
    </div>
  )
}

function Conteudo({ pessoaId }: { pessoaId: string }) {
  const hoje = hojeIso()
  const exercicio = exercicioDe(hoje)
  // a faixa do pagamento que acabou de ser registrado (vem de "Registrar pagamento recebido")
  const reciboNovo = (useLocation().state as { reciboNovo?: string } | null)?.reciboNovo ?? null
  const [carga, recarregar] = useCarregar(async () => {
    const [situacao, plano, recibos] = await Promise.all([situacaoDe(pessoaId), planoDe(pessoaId, exercicio), recibosDe(pessoaId)])
    if (situacao.erro !== null) return situacao
    if (plano.erro !== null) return plano
    if (recibos.erro !== null) return recibos
    return ok({ situacao: situacao.dados, plano: plano.dados, recibos: recibos.dados })
  })
  return (
    <MostrarCarga carga={carga} recarregar={recarregar}>
      {({ situacao, plano, recibos }) => {
        if (!situacao) {
          return (
            <Aviso titulo="Ministro não encontrado">
              <p>Esta pessoa não está na lista das contribuições.</p>
            </Aviso>
          )
        }
        const novo = recibos.find((r) => r.id === reciboNovo && r.situacao === 'valido') ?? null
        return (
          <>
            <div className="so-computador">
              <CabecalhoFuncao modulo={`Financeiro › Contribuições · exercício ${nomeDoExercicio(exercicio)}`} titulo={situacao.nome} />
            </div>
            <div className="so-celular titulo-com-voltar">
              <Link to="/financeiro/contribuicoes" className="voltar-celular" aria-label="Voltar para Situação dos ministros">
                <Icone nome="voltar" tamanho={24} traco={2.4} />
              </Link>
              <h1>{comeco(situacao.nome, 2)}</h1>
            </div>
            {novo && <ReciboQueSaiu recibo={novo} />}
            <div className="recibo-colunas recibo-colunas-ministro">
              <PagamentosERecibos situacao={situacao} plano={plano} recibos={recibos} />
              <div className="so-computador">
                <DeOndeSaiORecibo ano={Number(hoje.slice(0, 4))} />
              </div>
            </div>
          </>
        )
      }}
    </MostrarCarga>
  )
}

/** A faixa verde: "Pagamento registrado: saiu o recibo nº 0058/2027", com Ver e Imprimir o recibo. */
function ReciboQueSaiu({ recibo: r }: { recibo: ReciboDoMinistro }) {
  const para = `/financeiro/recibos/${r.id}`
  const oQue = oQuePagou(r).charAt(0).toLowerCase() + oQuePagou(r).slice(1)
  return (
    <>
      <div className="recibo-saiu" role="status">
        <span className="recibo-saiu-bola" aria-hidden="true">
          <Icone nome="check" tamanho={20} traco={2.6} />
        </span>
        <span className="recibo-saiu-texto">
          <strong>Pagamento registrado: saiu o recibo nº {numeroDoRecibo(r)}</strong>
          <span>
            {r.nome} · {oQue} · {formatarReais(r.valor)} {comoPagou(r.forma)}. Ele recebeu o aviso no sino.
          </span>
        </span>
        <span className="recibo-saiu-acoes so-computador">
          <Link to={para} className="botao botao-secundario">
            Ver
          </Link>
          <Link to={para} className="botao">
            Imprimir o recibo
          </Link>
        </span>
      </div>
      <Link to={para} className="botao botao-com-icone botao-largo-celular so-celular">
        <Icone nome="imprimir" tamanho={20} />
        Imprimir o recibo
      </Link>
    </>
  )
}

function PagamentosERecibos({ situacao: s, plano, recibos }: { situacao: SituacaoContribuicao; plano: 'mensal' | 'anual'; recibos: ReciboDoMinistro[] }) {
  const situacao = s.jubilado && s.em_dia ? 'isento (jubilado)' : s.em_dia ? 'em dia' : 'em atraso'
  return (
    <section className="bloco recibo-pagamentos" aria-labelledby="titulo-pagamentos-e-recibos">
      <div className="recibo-quem">
        <span className="avatar-ministro" aria-hidden="true">
          {iniciaisDe(s.nome)}
        </span>
        <span className="recibo-quem-texto">
          <strong>{s.nome}</strong>
          <span>
            nº {numeroDoRegistro(s.numero_registro)} · plano {plano} · {situacao}
          </span>
        </span>
      </div>
      <h2 id="titulo-pagamentos-e-recibos">Pagamentos e recibos</h2>
      {recibos.length === 0 ? (
        <p className="vazio">Nenhum pagamento confirmado com recibo ainda.</p>
      ) : (
        <table className="recibo-tabela">
          <thead className="so-computador">
            <tr>
              <th scope="col">Data</th>
              <th scope="col">O que pagou</th>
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
              <LinhaDoRecibo key={r.id} recibo={r} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

function LinhaDoRecibo({ recibo: r }: { recibo: ReciboDoMinistro }) {
  const cancelado = r.situacao === 'cancelado'
  const para = `/financeiro/recibos/${r.id}`
  const numero = numeroDoRecibo(r)
  return (
    <tr className={cancelado ? 'recibo-linha recibo-linha-cancelado' : 'recibo-linha'}>
      <td className="recibo-celula-data">{formatarDataDeInstante(r.confirmado_em)}</td>
      <td className="recibo-celula-oque">
        <strong>{oQuePagou(r)}</strong>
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

function DeOndeSaiORecibo({ ano }: { ano: number }) {
  return (
    <CartaoDeLinhas titulo="De onde sai o recibo" id="titulo-de-onde-sai">
      <li>
        <Icone nome="financeiro" tamanho={18} />
        <span>
          <strong>Em dinheiro:</strong> ao registrar aqui, em "Registrar pagamento recebido".
        </span>
      </li>
      <li>
        <Icone nome="enviar" tamanho={18} />
        <span>
          <strong>PIX ou depósito:</strong> ao confirmar o comprovante em Financeiro › Comprovantes.
        </span>
      </li>
      <li>
        <Icone nome="texto" tamanho={18} />
        <span>
          O número segue a ordem do ano: 0001/{ano}, 0002/{ano}… Em janeiro de {ano + 1} recomeça em 0001/{ano + 1}.
        </span>
      </li>
      <li>
        <Icone nome="desfazer" tamanho={18} />
        <span>Errou? O estorno no Caixa cancela o recibo, com o motivo.</span>
      </li>
    </CartaoDeLinhas>
  )
}

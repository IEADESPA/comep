import { useState } from 'react'
import { Link } from 'react-router'
import { MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { Chip } from '../../componentes/Telas'
import { ok } from '../../dados/cliente'
import { formatarReais } from '../../dados/configuracoes'
import {
  desfazerPagamentoExclusivo,
  NINGUEM_DESFAZ_O_PROPRIO,
  NINGUEM_REGISTRA_O_PROPRIO,
  painelModelos,
  receberPagamentoExclusivo,
  type ModeloGrupo,
} from '../../dados/credencial'
import { recibosDasIgrejas, reciboDoModelo, recibosDosModelos, type ReciboDaIgreja } from '../../dados/recibos'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { formatarData, hojeIso } from '../../utilitarios/formatos'
import { comoPagou, numeroDoRecibo } from '../../utilitarios/recibo'
import { semEnterSegurado } from '../../utilitarios/teclado'
import { CartaoDeLinhas, TabelaDeRecibos } from './PecasDoRecibo'
import type { Concluir } from './util'

// Financeiro › Caixa › Modelos exclusivos (D-07, 22/11/2026). O modelo exclusivo da credencial é pago pela igreja, e
// quem recebe o dinheiro é a tesouraria, que não abre o módulo Credenciais. Aqui ela recebe o pagamento (a entrada vai
// para o caixa, ligada ao modelo) ou desfaz (a entrada é cancelada, com o motivo). O modelo em si (a igreja, o valor e
// o desenho) continua sendo da secretaria, em Credenciais › Modelos.
// Rodada 43 (tela 10.15, 09/12/2026): receber o pagamento emite o recibo em nome da igreja, na mesma ordem do ano dos
// recibos dos ministros; a faixa verde diz o número, e o pago ganha o "Imprimir o recibo". "Desfazer o pagamento" é o
// estorno: cancela o recibo, com o motivo.
// #173: o pagamento da igreja em que a própria pessoa é parte (a que preside, a do acesso "Recibos"), outra registra e desfaz.

/** O endereço dos recibos da igreja, no Financeiro (acende Caixa › Modelos exclusivos no menu). */
const RECIBOS = '/financeiro/caixa/modelos/recibos'
const paraORecibo = (r: { id: string }) => `${RECIBOS}/${r.id}`

export function ModelosExclusivosNoCaixa({ igrejasEmQueSouParte, concluir }: { igrejasEmQueSouParte: string[]; concluir: Concluir }) {
  // o recibo que acabou de sair (a faixa verde), até a próxima ação
  const [saiu, setSaiu] = useState<ReciboDaIgreja | null>(null)
  const [carga, recarregar] = useCarregar(async () => {
    const painel = await painelModelos()
    if (painel.erro !== null) return painel
    const exclusivos = painel.dados.modelos.filter((m) => m.tipo === 'exclusivo')
    // o nº do recibo de cada modelo pago (sem ele, a lista abre sem o número e sem o "Imprimir o recibo")
    const recibos = await recibosDosModelos(exclusivos.filter((m) => m.pago_em).map((m) => m.id))
    return ok({ exclusivos, recibos: recibos.erro === null ? recibos.dados : [] })
  })
  const concluirERecarregar: Concluir = (r, sucesso) => {
    const certo = concluir(r, sucesso)
    if (certo) recarregar()
    return certo
  }
  return (
    <MostrarCarga carga={carga} recarregar={recarregar}>
      {({ exclusivos, recibos }) => {
        const aPagar = exclusivos.filter((m) => !m.pago_em)
        const pagos = exclusivos.filter((m) => m.pago_em)
        const reciboDe = (m: ModeloGrupo) => recibos.find((r) => r.modelo_id === m.id) ?? null
        const meu = (m: ModeloGrupo) => m.igreja_id !== null && igrejasEmQueSouParte.includes(m.igreja_id)
        return (
          <div className="modelos-exclusivos-tela">
            {saiu && <ReciboQueSaiu recibo={saiu} />}
            <div className="modelos-exclusivos-colunas">
              <div className="coluna-pilha">
                <section className="bloco modelos-exclusivos-bloco" aria-labelledby="titulo-exclusivos-a-pagar">
                  <h2 id="titulo-exclusivos-a-pagar">Esperando o pagamento ({aPagar.length})</h2>
                  {aPagar.length === 0 ? (
                    <p className="vazio">Nenhum modelo exclusivo esperando o pagamento.</p>
                  ) : (
                    <ul className="modelos-exclusivos-lista" aria-label="Modelos esperando o pagamento">
                      {aPagar.map((m) => (
                        <ModeloEsperando
                          key={m.id}
                          m={m}
                          meu={meu(m)}
                          concluir={concluirERecarregar}
                          aoSair={(r) => {
                            setSaiu(r)
                            window.scrollTo({ top: 0, behavior: 'smooth' })
                          }}
                          aoComecar={() => setSaiu(null)}
                        />
                      ))}
                    </ul>
                  )}
                </section>
                <section className="bloco modelos-exclusivos-bloco" aria-labelledby="titulo-exclusivos-pagos">
                  <h2 id="titulo-exclusivos-pagos">Pagos ({pagos.length})</h2>
                  {pagos.length === 0 ? (
                    <p className="vazio">Nenhum modelo exclusivo pago ainda.</p>
                  ) : (
                    <ul className="modelos-exclusivos-lista" aria-label="Modelos pagos">
                      {pagos.map((m) => (
                        <ModeloPago key={m.id} m={m} meu={meu(m)} recibo={reciboDe(m)} concluir={concluirERecarregar} aoComecar={() => setSaiu(null)} />
                      ))}
                    </ul>
                  )}
                </section>
              </div>
              <div className="so-computador">
                <DeOndeSaiOReciboDaIgreja ano={Number(hojeIso().slice(0, 4))} />
              </div>
            </div>
          </div>
        )
      }}
    </MostrarCarga>
  )
}

/** O Conselho Fiscal vê os recibos das igrejas, sem receber nem desfazer (22/12/2026). */
export function RecibosDosModelosExclusivos() {
  const [carga, recarregar] = useCarregar(recibosDasIgrejas)
  return (
    <section className="bloco recibo-pagamentos" aria-labelledby="titulo-recibos-das-igrejas">
      <h2 id="titulo-recibos-das-igrejas">Pagamentos e recibos</h2>
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(recibos) => <TabelaDeRecibos recibos={recibos} coluna="Igreja" oQue={(r) => r.nome} em={RECIBOS} />}
      </MostrarCarga>
    </section>
  )
}

/** A faixa verde: "Pagamento recebido: saiu o recibo nº 0063/2027, em nome da igreja", com Ver e Imprimir o recibo. */
function ReciboQueSaiu({ recibo: r }: { recibo: ReciboDaIgreja }) {
  const para = paraORecibo(r)
  return (
    <>
      <div className="recibo-saiu" role="status">
        <span className="recibo-saiu-bola" aria-hidden="true">
          <Icone nome="check" tamanho={20} traco={2.6} />
        </span>
        <span className="recibo-saiu-texto">
          <strong>
            Pagamento recebido: saiu o recibo nº {numeroDoRecibo(r)}
            <span className="so-computador">, em nome da igreja</span>
          </strong>
          <span>
            {r.nome} · modelo exclusivo da credencial · {formatarReais(r.valor)} {comoPagou(r.forma)}.{' '}
            <span className="so-computador">
              A entrada está no caixa; quem preside a igreja e a tesouraria dela receberam o aviso no sino.
            </span>
            <span className="so-celular">A igreja recebeu o aviso no sino.</span>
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

function CabecaDoModelo({ m }: { m: ModeloGrupo }) {
  return (
    <span className="modelo-exclusivo-cabeca">
      <strong>{m.nome}</strong>
      <Chip area={m.pago_em ? 'financas' : 'eventos'}>{m.pago_em ? `pago em ${formatarData(m.pago_em)}` : 'falta o pagamento'}</Chip>
    </span>
  )
}

function ModeloEsperando({
  m,
  meu,
  concluir,
  aoSair,
  aoComecar,
}: {
  m: ModeloGrupo
  /** de uma igreja em que sou parte no pagamento */
  meu: boolean
  concluir: Concluir
  aoSair: (r: ReciboDaIgreja) => void
  aoComecar: () => void
}) {
  const [pagoEm, setPagoEm] = useState(hojeIso())
  const [forma, setForma] = useState('PIX')
  const [enviando, umaVez] = useUmaVez()
  const valor = formatarReais(Number(m.valor ?? 0))
  return (
    <li aria-label={m.nome} className="modelo-exclusivo">
      <CabecaDoModelo m={m} />
      <span className="modelo-exclusivo-detalhe">
        {m.igreja_nome ?? 'igreja não informada'} · {valor}
        {m.pedido_por_nome && ` · pedido por ${m.pedido_por_nome}`}
      </span>
      {meu ? (
        <span className="detalhe">{NINGUEM_REGISTRA_O_PROPRIO}</span>
      ) : (
        <form
          className="modelo-exclusivo-receber"
          aria-label={`Receber o pagamento de ${m.nome}`}
          onKeyDown={semEnterSegurado}
          onSubmit={(e) => {
            e.preventDefault()
            aoComecar()
            void umaVez(async () => {
              const r = await receberPagamentoExclusivo(m.id, pagoEm, forma)
              if (r.erro !== null) return concluir(r, '')
              // o banco já deu o recibo da igreja (rodada 43): a faixa verde diz o número
              const recibo = await reciboDoModelo(m.id)
              if (recibo.erro === null && recibo.dados) {
                aoSair(recibo.dados)
                return concluir(r, '')
              }
              return concluir(r, `Pagamento de ${m.nome} recebido: a entrada está no caixa e o modelo vale para os ministros da igreja.`)
            })
          }}
        >
          <label>
            Pago em
            <input type="date" required max={hojeIso()} value={pagoEm} onChange={(e) => setPagoEm(e.target.value)} />
          </label>
          <label>
            Forma
            <select value={forma} onChange={(e) => setForma(e.target.value)}>
              <option>PIX</option>
              <option>Dinheiro</option>
              <option>Depósito</option>
            </select>
          </label>
          <span className="modelo-exclusivo-botao">
            <button type="submit" className="botao" disabled={enviando}>
              Receber o pagamento ({valor})
            </button>
          </span>
        </form>
      )}
    </li>
  )
}

function ModeloPago({
  m,
  meu,
  recibo,
  concluir,
  aoComecar,
}: {
  m: ModeloGrupo
  meu: boolean
  recibo: ReciboDaIgreja | null
  concluir: Concluir
  aoComecar: () => void
}) {
  const [motivo, setMotivo] = useState('')
  const [enviando, umaVez] = useUmaVez()
  const detalhe = [formatarReais(Number(m.valor ?? 0)), recibo?.forma, m.pedido_por_nome && `pedido por ${m.pedido_por_nome}`].filter(Boolean)
  return (
    <li aria-label={m.nome} className="modelo-exclusivo">
      <CabecaDoModelo m={m} />
      <span className="modelo-exclusivo-detalhe">
        {detalhe.join(' · ')}
        {recibo && (
          <>
            {' · '}
            <strong>recibo nº {numeroDoRecibo(recibo)}</strong>
          </>
        )}
      </span>
      <div className="modelo-exclusivo-acoes">
        {recibo && (
          <Link
            to={paraORecibo(recibo)}
            className="botao botao-secundario botao-com-icone recibo-botao-imprimir"
            aria-label={`Imprimir o recibo nº ${numeroDoRecibo(recibo)}`}
          >
            <Icone nome="imprimir" tamanho={17} />
            Imprimir o recibo
          </Link>
        )}
        {meu ? (
          <span className="detalhe">{NINGUEM_DESFAZ_O_PROPRIO}</span>
        ) : (
          <details className="modelo-exclusivo-desfazer">
            <summary>Desfazer o pagamento</summary>
            <form
              className="form-linha"
              aria-label={`Desfazer o pagamento de ${m.nome}`}
              onKeyDown={semEnterSegurado}
              onSubmit={(e) => {
                e.preventDefault()
                aoComecar()
                void umaVez(async () => {
                  const r = await desfazerPagamentoExclusivo(m.id, motivo)
                  const doRecibo = recibo ? `, o recibo nº ${numeroDoRecibo(recibo)} foi cancelado` : ''
                  concluir(r, `Pagamento de ${m.nome} desfeito: a entrada do caixa foi cancelada${doRecibo} e o modelo deixou de valer.`)
                })
              }}
            >
              <label>
                Motivo para desfazer (vai para o caixa e para o recibo) *
                <input required value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              </label>
              <button type="submit" className="botao botao-perigo" disabled={enviando}>
                Desfazer o pagamento
              </button>
            </form>
          </details>
        )}
      </div>
    </li>
  )
}

function DeOndeSaiOReciboDaIgreja({ ano }: { ano: number }) {
  return (
    <CartaoDeLinhas titulo="De onde sai o recibo da igreja" id="titulo-de-onde-sai-o-recibo-da-igreja">
      <li>
        <Icone nome="financeiro" tamanho={18} />
        <span>
          <strong>Aqui</strong>, ao receber o pagamento do modelo exclusivo. Ou ao ligar a entrada que já estava no Caixa.
        </span>
      </li>
      <li>
        <Icone nome="texto" tamanho={18} />
        <span>
          O número segue a <strong>mesma ordem do ano</strong> dos recibos dos ministros: 0001/{ano}, 0002/{ano}… Em janeiro de{' '}
          {ano + 1}, 0001/{ano + 1}.
        </span>
      </li>
      <li>
        <Icone nome="igreja" tamanho={18} />
        <span>
          Em nome da <strong>igreja</strong>, com o nome e o CNPJ do cadastro dela.
        </span>
      </li>
      <li>
        <Icone nome="desfazer" tamanho={18} />
        <span>Errou? "Desfazer o pagamento" é o estorno: cancela o recibo, com o motivo.</span>
      </li>
    </CartaoDeLinhas>
  )
}

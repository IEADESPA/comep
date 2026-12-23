import { useState } from 'react'
import { Link } from 'react-router'
import { Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { AbasDaTela } from '../../componentes/Telas'
import { ok } from '../../dados/cliente'
import { minhaExclusao, minhaRetirada, mudarDeIdeia, pedirRetirada, type MinhaRetirada } from '../../dados/privacidade'
import { useCarregar } from '../../estado/useCarregar'
import { passosDaRetirada } from '../../utilitarios/exclusaoAPedido'
import { formatarData, formatarDataDeInstante } from '../../utilitarios/formatos'
import { PassosEmTrilho } from '../pedido/PassosDoPedido'
import { ABAS_ASSOCIADO } from '../portal/abasDoPerfil'
import { OQueFicaGuardado } from './PecasDaExclusao'

// /meu-perfil/privacidade/retirar — retirar o consentimento (rodada 38, "termo-lgpd-3", aprovada em 27/11/2026):
// é pedir o desligamento e a exclusão. O que acontece, passo a passo; o que fica guardado (só no computador); e o
// pedido, com a situação das mensalidades. Com mensalidade em aberto, a pessoa é orientada a procurar a secretaria,
// mas o pedido NÃO é barrado pela dívida (LGPD, art. 8º, § 5º; decisão do presidente de 27/11/2026).

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export function RetirarConsentimento() {
  const [carga, recarregar] = useCarregar(async () => {
    const [retirada, exclusao] = await Promise.all([minhaRetirada(), minhaExclusao()])
    if (retirada.erro !== null) return retirada
    // sem a resposta, os passos só não falam em dia certo
    return ok({ ...retirada.dados, limpezaLigada: exclusao.erro === null && exclusao.dados.limpeza_ligada })
  })
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  return (
    <div className="tela-nova">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(r) => (
          <>
            <div className="cabecalho-nova">
              <div className="titulo-com-voltar">
                <Link to="/meu-perfil/privacidade" className="voltar-celular so-celular" aria-label="Voltar para Meu perfil › Privacidade">
                  <Icone nome="voltar" tamanho={24} traco={2.4} />
                </Link>
                <h1>Retirar o consentimento</h1>
              </div>
              <p className="sub-tela so-computador">
                {r.nome}
                {r.numero !== null && ` · ministro nº ${String(r.numero).padStart(4, '0')}`}
              </p>
            </div>
            <div className="so-computador">
              <AbasDaTela rotulo="Partes do meu perfil" abas={ABAS_ASSOCIADO} />
            </div>
            <div className="retirar-colunas">
              <div className="retirar-coluna">
                <section className="bloco" aria-label="O que acontece">
                  <h2 className="so-computador">O que acontece</h2>
                  <PassosEmTrilho rotulo="O que acontece, passo a passo" passos={passosDaRetirada(r.pedido, r.limpezaLigada)} />
                </section>
                <OQueFicaGuardado className="so-computador" />
              </div>
              <div className="retirar-coluna">
                <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
                {r.pedido ? (
                  <PedidoMandado
                    pedido={r.pedido}
                    aoDesistir={(erro) => {
                      setRetorno(erro !== null ? { erro } : { sucesso: 'Pedido cancelado: nada mudou no seu cadastro.' })
                      recarregar()
                    }}
                  />
                ) : (
                  <PedirRetirada
                    r={r}
                    aoPedir={() => {
                      setRetorno({})
                      recarregar()
                    }}
                  />
                )}
              </div>
            </div>
          </>
        )}
      </MostrarCarga>
    </div>
  )
}

/** O pedido: a faixa da situação das mensalidades, o motivo (opcional), o "Entendi" e o botão. */
function PedirRetirada({ r, aoPedir }: { r: MinhaRetirada; aoPedir: () => void }) {
  const [motivo, setMotivo] = useState('')
  const [entendi, setEntendi] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function pedir() {
    setEnviando(true)
    setErro(null)
    const resultado = await pedirRetirada(motivo, entendi)
    setEnviando(false)
    if (resultado.erro !== null) setErro(resultado.erro)
    else aoPedir()
  }

  return (
    <section className="bloco retirar-pedido" aria-label="O pedido">
      {r.em_aberto > 0 ? (
        <p className="faixa-icone area-eventos">
          <Icone nome="alerta" tamanho={18} traco={2.4} />
          <span>
            <strong>Você tem {reais(r.em_aberto)} em aberto.</strong> Procure a secretaria para combinar o pagamento. O pedido vale
            assim mesmo: o valor fica registrado pelo prazo da lei e, se você voltar, volta com ele.
          </span>
        </p>
      ) : (
        <p className="faixa-icone area-financas">
          <Icone nome="check" tamanho={18} traco={2.4} />
          <span>
            <strong>Você está em dia.</strong> Pode sair livremente.
          </span>
        </p>
      )}
      <form
        aria-label="Pedir o desligamento e a exclusão"
        onSubmit={(e) => {
          e.preventDefault()
          void pedir()
        }}
      >
        <label className="campo-opcional">
          <span className="campo-opcional-rotulo">
            Quer dizer o motivo?
            <span>opcional</span>
          </span>
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Escreva, se quiser" maxLength={2000} />
        </label>
        <label className="termo-aceite">
          <input type="checkbox" checked={entendi} onChange={(e) => setEntendi(e.target.checked)} />
          <span>Entendi: vou sair do COMEP e os meus dados serão apagados, menos o que fica guardado.</span>
        </label>
        <Mensagem erro={erro} />
        <button type="submit" className="botao termo-botao-largo" disabled={!entendi || enviando}>
          {enviando ? 'Mandando…' : 'Pedir o desligamento e a exclusão'}
        </button>
      </form>
    </section>
  )
}

/** Já pediu: a data do pedido, até quando a secretaria responde e o "Desistir do pedido" (23.8). */
function PedidoMandado({ pedido, aoDesistir }: { pedido: NonNullable<MinhaRetirada['pedido']>; aoDesistir: (erro: string | null) => void }) {
  const [enviando, setEnviando] = useState(false)
  return (
    <section className="bloco retirar-pedido" aria-label="O pedido">
      <p className="faixa-icone area-eventos" role="status">
        <Icone nome="relogio" tamanho={18} traco={2.4} />
        <span>
          <strong>Pedido mandado em {formatarDataDeInstante(pedido.criado_em)}.</strong> A secretaria responde até{' '}
          {formatarData(pedido.responder_ate)}. Se precisar de mais tempo, ela avisa o motivo e o novo prazo.
        </span>
      </p>
      <p>
        <strong>Mudou de ideia?</strong> Enquanto a secretaria não responde, você mesmo desiste do pedido, e nada muda no seu cadastro.
      </p>
      <button
        type="button"
        className="botao botao-secundario alinhar-esquerda botao-largo-celular"
        disabled={enviando}
        onClick={async () => {
          setEnviando(true)
          aoDesistir((await mudarDeIdeia()).erro)
          setEnviando(false)
        }}
      >
        Desistir do pedido
      </button>
      <Link to="/meu-perfil/privacidade" className="link-forte">
        Voltar para Privacidade
      </Link>
    </section>
  )
}

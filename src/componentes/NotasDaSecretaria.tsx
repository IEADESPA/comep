import { useState, type ReactNode } from 'react'
import { escreverNota, notaQueVale, notasDaPessoa, TAMANHO_DA_NOTA, type NotaDaSecretaria, type TipoNota } from '../dados/notasDaSecretaria'
import { useCarregar } from '../estado/useCarregar'
import { useUmaVez } from '../estado/useUmaVez'
import { formatarDataDeInstante, horaCurta } from '../utilitarios/formatos'
import { Mensagem, MostrarCarga } from './Basicos'
import { Icone, type NomeIcone } from './Icone'

// As notas da secretaria sobre o ministro (rodada 38, 13.11, aprovada em 27/11/2026), separadas: o recado (o ministro
// vê, no Meu pedido) e a anotação interna (só a secretaria e a presidência). Só se acrescentam: a mais nova de cada
// tipo vale. Aparecem na aprovação do pedido, no "Aprovado" e na ficha do ministro (aba Situação).

/** "03/12/2026, 19h56" */
const dataHoraCurta = (instante: string) => `${formatarDataDeInstante(instante)}, ${horaCurta(instante)}`

/** A caixa do recado ou da anotação: o nome, quem vê (mais curto no celular) e o texto. */
export function CaixaDeNota({
  id,
  rotulo,
  sub,
  subCelular,
  valor,
  aoMudar,
}: {
  id: string
  rotulo: string
  sub: string
  subCelular?: string
  valor: string
  aoMudar: (v: string) => void
}) {
  return (
    <div className="caixa-nota">
      <span className="caixa-nota-topo">
        <label htmlFor={id}>{rotulo}</label>
        {subCelular ? (
          <>
            <span className="so-computador">{sub}</span>
            <span className="so-celular">{subCelular}</span>
          </>
        ) : (
          <span>{sub}</span>
        )}
      </span>
      <textarea id={id} rows={2} maxLength={TAMANHO_DA_NOTA} value={valor} onChange={(e) => aoMudar(e.target.value)} />
    </div>
  )
}

type Como = { icone: NomeIcone; titulo: string; quemVe: string; onde: string; vazio: string }

const COMO_A_NOTA: Record<TipoNota, Como> = {
  recado: {
    icone: 'olho',
    titulo: 'Recado ao ministro',
    quemVe: 'ele vê',
    onde: 'aparece no Meu pedido e na ficha dele',
    vazio: 'Nenhum recado.',
  },
  anotacao: {
    icone: 'cadeado',
    titulo: 'Anotação interna',
    quemVe: 'ele não vê',
    onde: 'só a secretaria e a presidência veem',
    vazio: 'Nenhuma anotação.',
  },
}

/** O recado ou a anotação que vale (a mais nova), com quem escreveu e quando. */
export function CartaoDaNota({ tipo, nota, vazio, children }: { tipo: TipoNota; nota: NotaDaSecretaria | null; vazio?: string; children?: ReactNode }) {
  const como = COMO_A_NOTA[tipo]
  const idTitulo = `titulo-nota-${tipo}`
  return (
    <section className={`bloco cartao-nota cartao-nota-${tipo}`} aria-labelledby={idTitulo}>
      <div className="cartao-nota-topo">
        <Icone nome={como.icone} tamanho={18} />
        <h2 id={idTitulo}>{como.titulo}</h2>
        <span>{como.quemVe}</span>
      </div>
      {nota ? (
        <>
          <p>"{nota.texto}"</p>
          <span className="detalhe">{[nota.autor?.nome, dataHoraCurta(nota.criado_em), como.onde].filter(Boolean).join(' · ')}</span>
        </>
      ) : (
        <p className="detalhe">{vazio ?? como.vazio}</p>
      )}
      {children}
    </section>
  )
}

/** Escrever um recado ou uma anotação nova (a nova passa a valer; a de antes fica guardada). */
function EscreverNota({ pessoaId, tipo, temNota, aoGravar }: { pessoaId: string; tipo: TipoNota; temNota: boolean; aoGravar: (r: { erro: string | null }, sucesso: string) => void }) {
  const [aberto, setAberto] = useState(false)
  const [texto, setTexto] = useState('')
  const [enviando, umaVez] = useUmaVez()
  if (!aberto) {
    return (
      <button type="button" className="botao-link alinhar-esquerda" onClick={() => setAberto(true)}>
        {temNota ? `Escrever ${tipo === 'recado' ? 'outro recado' : 'outra anotação'}` : `Escrever ${tipo === 'recado' ? 'um recado' : 'uma anotação'}`}
      </button>
    )
  }
  return (
    <form
      className="escrever-nota"
      aria-label={tipo === 'recado' ? 'Escrever o recado' : 'Escrever a anotação'}
      onSubmit={(e) => {
        e.preventDefault()
        void umaVez(async () => {
          const r = await escreverNota(pessoaId, null, tipo, texto)
          aoGravar(r, tipo === 'recado' ? 'Recado gravado: ele vê no Meu pedido.' : 'Anotação gravada.')
          if (r.erro === null) {
            setTexto('')
            setAberto(false)
          }
        })
      }}
    >
      <label className="somente-leitor" htmlFor={`nota-nova-${tipo}`}>
        {tipo === 'recado' ? 'O recado novo' : 'A anotação nova'}
      </label>
      <textarea id={`nota-nova-${tipo}`} rows={3} required maxLength={TAMANHO_DA_NOTA} value={texto} onChange={(e) => setTexto(e.target.value)} />
      <span className="acoes">
        <button type="submit" className="botao" disabled={enviando || !texto.trim()}>
          Gravar {tipo === 'recado' ? 'o recado' : 'a anotação'}
        </button>
        <button type="button" className="botao-texto" onClick={() => setAberto(false)}>
          Cancelar
        </button>
      </span>
      {temNota && (
        <span className="detalhe">
          {tipo === 'recado' ? 'O recado de antes fica guardado; vale o mais novo.' : 'A anotação de antes fica guardada; vale a mais nova.'}
        </span>
      )}
    </form>
  )
}

/** Ficha do ministro › Situação: as duas caixas, o recado (ele vê) e a anotação interna (ele não vê). */
export function NotasNaFicha({ pessoaId }: { pessoaId: string }) {
  const [carga, recarregar] = useCarregar(() => notasDaPessoa(pessoaId))
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  const aoGravar = (r: { erro: string | null }, sucesso: string) => {
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
    if (r.erro === null) recarregar()
  }
  return (
    <MostrarCarga carga={carga} recarregar={recarregar}>
      {(notas) => (
        <div className="notas-na-ficha">
          <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
          <div className="dois-blocos">
            {(['recado', 'anotacao'] as const).map((tipo) => {
              const nota = notaQueVale(notas, tipo)
              return (
                <CartaoDaNota key={tipo} tipo={tipo} nota={nota}>
                  <EscreverNota pessoaId={pessoaId} tipo={tipo} temNota={nota !== null} aoGravar={aoGravar} />
                </CartaoDaNota>
              )
            })}
          </div>
        </div>
      )}
    </MostrarCarga>
  )
}

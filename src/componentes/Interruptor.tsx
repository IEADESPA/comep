/** O interruptor (liga e desliga) de uma escolha, com o nome ao lado (Meu perfil › Avisos e Privacidade, e o termo). */
export function Interruptor({
  rotulo,
  detalhe,
  ligado,
  aoMudar,
}: {
  rotulo: string
  detalhe?: string
  ligado: boolean
  aoMudar: (v: boolean) => void
}) {
  return (
    <div className="linha-interruptor">
      <span className="linha-interruptor-texto">
        <span>{rotulo}</span>
        {detalhe && <span className="detalhe">{detalhe}</span>}
      </span>
      <button type="button" role="switch" aria-checked={ligado} aria-label={rotulo} className="interruptor" onClick={() => aoMudar(!ligado)}>
        <span aria-hidden="true" />
      </button>
    </div>
  )
}

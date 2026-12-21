// A janela por cima da tela e o campo do motivo que fica na auditoria: os de Administração › Perfis de acesso (rodada 33),
// que a ficha da igreja também usa no "Continua com ..." de quem preside a igreja (#160, tela 9.32).
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'

/** A janela por cima da tela (o <dialog> do navegador: prende o foco e fecha com o Esc). */
export function Janela({ tituloId, classe, aoFechar, children }: { tituloId: string; classe: string; aoFechar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const janela = ref.current
    if (janela && !janela.open) janela.showModal()
    return () => janela?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={`janela-perfil ${classe}`}
      aria-labelledby={tituloId}
      onCancel={(e) => {
        e.preventDefault()
        aoFechar()
      }}
    >
      {children}
    </dialog>
  )
}

/**
 * O motivo (ou outro `rotulo`, como "Como você conferiu"), com o "fica na auditoria" à direita. Cresce com o texto (até
 * 500 letras). Obrigatório; com `erroId` (o alerta do formulário, quando o erro é do motivo), o leitor de tela lê o erro no
 * campo.
 */
export function CampoMotivo({ valor, mudar, erroId, rotulo = 'O motivo' }: { valor: string; mudar: (v: string) => void; erroId?: string; rotulo?: string }) {
  const id = useId()
  return (
    <div className="perfis-campo">
      <div className="perfis-campo-rotulo">
        <label htmlFor={id}>{rotulo}</label>
        <span id={`${id}-dica`}>fica na auditoria</span>
      </div>
      <textarea
        id={id}
        rows={2}
        maxLength={500}
        aria-required="true"
        aria-invalid={erroId ? true : undefined}
        aria-describedby={erroId ? `${id}-dica ${erroId}` : `${id}-dica`}
        value={valor}
        onChange={(e) => mudar(e.target.value)}
      />
    </div>
  )
}

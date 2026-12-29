import { useId, useState, type FormEvent } from 'react'
import { liberarDigital } from '../dados/digital'
import { Mensagem } from './Basicos'
import { Icone } from './Icone'
import { CampoMotivo, Janela } from './Janela'

const MOTIVO_CURTO = 'Escreva o motivo (de 3 a 500 letras): ele fica na auditoria.'

/** "Perdeu o celular?" (#99, tela 23.10): nos Perfis de acesso e na ficha do ministro. Quem pode, o banco diz e confere. */
export function JanelaLiberarDigital({ pessoa, aoFechar, aoLiberar }: { pessoa: { id: string; nome: string }; aoFechar: () => void; aoLiberar: (mensagem: string) => void }) {
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const idErro = useId()

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (enviando) return
    const texto = motivo.trim()
    if (texto.length < 3) return setErro(MOTIVO_CURTO)
    setErro(null)
    setEnviando(true)
    const r = await liberarDigital(pessoa.id, texto)
    setEnviando(false)
    if (r.erro !== null) return setErro(r.erro)
    aoLiberar(`Cadastro novo da digital liberado para ${pessoa.nome}.`)
  }

  return (
    <Janela tituloId="liberar-digital-titulo" classe="janela-tirar janela-digital" aoFechar={aoFechar}>
      <form className="perfis-form" noValidate onSubmit={(e) => void enviar(e)}>
        <h2 id="liberar-digital-titulo">Liberar um cadastro novo da digital para {pessoa.nome}?</h2>
        <p className="perfis-tirar-sub">Para quem perdeu ou trocou o celular. Confirme antes, por telefone ou pessoalmente, que é ele mesmo.</p>
        <ul className="perfis-avisos">
          <li>
            <Icone nome="aparelho" tamanho={18} />
            <span>As digitais cadastradas antes deixam de valer, e ele sai de todos os aparelhos.</span>
          </li>
          <li>
            <Icone nome="digital" tamanho={18} />
            <span>Na próxima entrada, com a senha, ele cadastra a digital no aparelho novo.</span>
          </li>
        </ul>
        <CampoMotivo valor={motivo} mudar={setMotivo} erroId={erro === MOTIVO_CURTO ? idErro : undefined} />
        <Mensagem erro={erro} id={idErro} />
        <div className="perfis-botoes">
          <button type="button" className="botao botao-secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" className="botao" disabled={enviando}>
            {enviando ? 'Liberando…' : 'Liberar o cadastro novo'}
          </button>
        </div>
      </form>
    </Janela>
  )
}

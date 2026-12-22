import { useId, useRef, useState } from 'react'
import type { Resultado } from '../dados/cliente'
import type { ArquivoEnviado } from '../dados/correcoes'
import { useUmaVez } from '../estado/useUmaVez'
import { tamanhoParaLer } from '../utilitarios/correcao'
import { enquantoEnvia, useFocoDepoisDoEnvio } from './enquantoEnvia'
import { Icone } from './Icone'

/**
 * O documento anexo ao pedido de correção (rodada 35, telas 1 e 2): vazio, uma linha tracejada com "Anexar"; anexado,
 * o cartão verde com o nome do arquivo, o tamanho e "Trocar". O arquivo sobe na hora (para a pasta de quem pede) e só
 * vale para o pedido quando ele sai; o banco confere de novo (o tipo, o tamanho, a pasta e se já foi usado).
 */
export function AnexoDoPedido({
  rotulo,
  textoVazio,
  aceita,
  arquivo,
  enviar,
  aoMudar,
}: {
  /** o nome do documento para o leitor de tela ("o cartão CNPJ") */
  rotulo: string
  /** a linha tracejada antes de anexar */
  textoVazio: string
  /** os tipos que o balde aceita (o atributo accept do campo) */
  aceita: string
  arquivo: ArquivoEnviado | null
  enviar: (arquivo: File) => Promise<Resultado<ArquivoEnviado>>
  aoMudar: (arquivo: ArquivoEnviado | null) => void
}) {
  const id = useId()
  const campo = useRef<HTMLInputElement>(null)
  // no envio, os botões e o campo ficam indisponíveis, não desligados (#198): desligado, o botão perde o foco do teclado.
  // A trava contra o segundo envio: o arquivo que chega no meio, sem o clique, é descartado.
  const [enviando, umaVez] = useUmaVez()
  const [erro, setErro] = useState<string | null>(null)
  // anexado por aqui: o foco do teclado vai para o cartão, que toma o lugar do "Anexar" (#199)
  const [cartao, focarNoCartao] = useFocoDepoisDoEnvio<HTMLDivElement>()

  function escolheu(lista: FileList | null) {
    const escolhido = lista?.[0]
    if (campo.current) campo.current.value = ''
    if (!escolhido) return
    void umaVez(async () => {
      setErro(null)
      const r = await enviar(escolhido)
      if (r.erro !== null) return setErro(r.erro)
      focarNoCartao()
      aoMudar(r.dados)
    })
  }

  return (
    <div className="anexo-do-pedido">
      <input
        ref={campo}
        id={id}
        type="file"
        className="somente-leitor"
        accept={aceita}
        aria-label={`Anexar ${rotulo}`}
        tabIndex={-1}
        {...enquantoEnvia(enviando)}
        onChange={(e) => escolheu(e.target.files)}
      />
      {arquivo ? (
        <div className="anexo-pronto" ref={cartao} tabIndex={-1} role="group" aria-label={`Anexado: ${arquivo.nome} (${rotulo})`}>
          <Icone nome="clipe" tamanho={18} />
          <span className="anexo-texto">
            <strong>{arquivo.nome}</strong>
            <span className="detalhe">{tamanhoParaLer(arquivo.tamanho)} · anexado agora</span>
          </span>
          <Icone nome="check" tamanho={18} traco={2.6} />
          <button
            type="button"
            className="botao-link"
            aria-disabled={enviando}
            onClick={() => campo.current?.click()}
            aria-label={`Trocar ${rotulo}`}
          >
            Trocar
          </button>
        </div>
      ) : (
        <div className="anexo-vazio">
          <Icone nome="clipe" tamanho={18} />
          <span className="anexo-texto">{enviando ? 'Mandando o arquivo…' : textoVazio}</span>
          <button
            type="button"
            className="botao-link"
            aria-disabled={enviando}
            onClick={() => campo.current?.click()}
            aria-label={`Anexar ${rotulo}`}
          >
            Anexar
          </button>
        </div>
      )}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
    </div>
  )
}

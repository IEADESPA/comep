import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { linkDoArquivo } from '../dados/pedidos'
import { trocarFoto } from '../dados/portal'
import { prepararFoto } from '../utilitarios/imagens'
import { enquantoEnvia } from './enquantoEnvia'
import { Icone } from './Icone'
import { FotoOuIniciais } from './Telas'

// A foto da pessoa e o botão que a envia: o mesmo em Meu perfil (a própria) e na ficha do ministro (a secretaria e a
// presidência, desde 16/12/2026, issue #170). Quem pode, quem decide é o banco.

/** A foto do cadastro (link temporário da pasta privada), ou as iniciais. */
export function FotoDaPessoa({ caminho, nome, largura, alt }: { caminho: string | null; nome: string; largura: number; alt?: string }) {
  const [foto, setFoto] = useState<string | null>(null)

  useEffect(() => {
    let ativo = true
    if (caminho) void linkDoArquivo(caminho).then((u) => ativo && setFoto(u))
    return () => {
      ativo = false
    }
  }, [caminho])

  return <FotoOuIniciais foto={caminho ? foto : null} nome={nome} largura={largura} alt={alt} />
}

/** "Enviar foto" ou "Trocar foto". O endereço da tela com #foto (o aviso do que falta para a credencial) põe o foco aqui. */
export function BotaoFoto({
  pessoaId,
  propria,
  temFoto,
  concluir,
}: {
  pessoaId: string
  /** a foto é de quem está usando o sistema (Meu perfil), ou a de um ministro (a ficha) */
  propria: boolean
  temFoto: boolean
  concluir: (r: { erro: string | null }, sucesso: string, opcoes?: { recarregar?: boolean }) => unknown
}) {
  const [enviando, setEnviando] = useState(false)
  const campo = useRef<HTMLInputElement>(null)
  const { hash, key } = useLocation()

  useEffect(() => {
    if (hash === '#foto') campo.current?.focus()
  }, [hash, key])

  async function novaFoto(arquivo: File | undefined) {
    // o campo não fica desligado no envio (#195): o arquivo que chega no meio, sem o clique (arrastado até ele), é descartado
    if (!arquivo || enviando) return
    setEnviando(true)
    const pronto = await prepararFoto(arquivo)
    if ('erro' in pronto) concluir({ erro: pronto.erro }, '', { recarregar: false })
    else concluir(await trocarFoto(pessoaId, pronto.blob, pronto.extensao, propria), 'Foto atualizada.')
    setEnviando(false)
  }

  // o aviso fica fora do <label> (senão entraria no nome do campo) e já na tela antes do envio, para o leitor de tela ler
  return (
    <>
      <label className="botao botao-secundario botao-arquivo botao-com-icone">
        <Icone nome="camera" tamanho={18} />
        {enviando ? 'Enviando…' : temFoto ? 'Trocar foto' : 'Enviar foto'}
        <input
          ref={campo}
          type="file"
          accept="image/*"
          className="somente-leitor"
          {...enquantoEnvia(enviando)}
          onChange={(e) => {
            void novaFoto(e.target.files?.[0])
            // sem isto, escolher de novo a mesma foto (depois de uma falha da internet) não faria nada
            e.target.value = ''
          }}
        />
      </label>
      <span className="somente-leitor" role="status">
        {enviando ? 'Enviando a foto…' : ''}
      </span>
    </>
  )
}

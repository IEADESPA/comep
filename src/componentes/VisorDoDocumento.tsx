import { useEffect, useRef, useState } from 'react'
import { arquivoParaConferir } from '../dados/correcoes'
import { paginasDoVisor } from '../utilitarios/correcao'
import { Icone } from './Icone'

/**
 * O documento anexo à correção, aberto só para conferir (rodada 35, telas 3 e 4): o arquivo vem pela sessão de quem
 * confere (sem link público) e é desenhado numa moldura com a marca "Só para conferir · COMEP". Não há botão de baixar
 * e nada fica no aparelho. O PDF passa pelo pdf.js (carregado só aqui); a foto é desenhada no mesmo tipo de moldura.
 */
export function VisorDoDocumento({
  balde,
  caminho,
  nome,
  legenda,
}: {
  balde: 'correcoes' | 'igrejas'
  caminho: string
  /** o nome do arquivo no aparelho de quem mandou (só para ler) */
  nome: string
  /** "enviado por ele", "cartão CNPJ"… */
  legenda?: string
}) {
  const paginas = useRef<HTMLDivElement>(null)
  const moldura = useRef<HTMLDivElement>(null)
  const [estado, setEstado] = useState<{ situacao: 'carregando' } | { situacao: 'erro'; mensagem: string } | { situacao: 'ok'; paginas: number }>({
    situacao: 'carregando',
  })
  const [zoom, setZoom] = useState(1)

  useEffect(() => {
    let ativo = true
    const alvo = paginas.current
    if (!alvo) return
    alvo.replaceChildren()
    const novoCanvas = () => {
      const canvas = document.createElement('canvas')
      canvas.className = 'visor-pagina'
      canvas.setAttribute('role', 'img')
      alvo.append(canvas)
      return canvas
    }
    void (async () => {
      const r = await arquivoParaConferir(balde, caminho)
      if (!ativo) return
      if (r.erro !== null) {
        setEstado({ situacao: 'erro', mensagem: r.erro })
        return
      }
      try {
        let total = 1
        if (r.dados.type === 'application/pdf' || caminho.endsWith('.pdf')) {
          const { desenharPaginas } = await import('./leitorPdf')
          if (!ativo) return
          total = await desenharPaginas(await r.dados.arrayBuffer(), novoCanvas)
        } else {
          const imagem = await createImageBitmap(r.dados)
          if (!ativo) return
          const canvas = novoCanvas()
          canvas.width = imagem.width
          canvas.height = imagem.height
          canvas.getContext('2d')?.drawImage(imagem, 0, 0)
          imagem.close()
        }
        alvo.querySelectorAll('canvas').forEach((c, i, todas) => c.setAttribute('aria-label', `Página ${i + 1} de ${todas.length} do documento`))
        if (ativo) setEstado({ situacao: 'ok', paginas: total })
      } catch {
        if (ativo) setEstado({ situacao: 'erro', mensagem: 'O documento não abriu: o arquivo pode estar danificado. Peça de novo a quem mandou.' })
      }
    })()
    return () => {
      ativo = false
      alvo.replaceChildren()
    }
  }, [balde, caminho])

  const visor = estado.situacao === 'ok' ? paginasDoVisor(estado.paginas) : null
  const detalhe = visor?.legenda ?? null

  return (
    <section className="visor" aria-label={`Documento anexo: ${nome}`}>
      <div className="visor-topo">
        <Icone nome="clipe" tamanho={16} />
        <span className="visor-nome">
          {nome}
          {(legenda ?? detalhe) && <span className="visor-legenda"> · {legenda ?? detalhe}</span>}
        </span>
        <button
          type="button"
          className="botao-link visor-zoom"
          aria-label={`Aumentar o documento (agora ${Math.round(zoom * 100)}%)`}
          onClick={() => setZoom((z) => (z >= 2 ? 1 : z + 0.5))}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          className="botao-link visor-cheia"
          aria-label="Abrir o documento na tela cheia"
          onClick={() => void moldura.current?.requestFullscreen?.().catch(() => undefined)}
        >
          <Icone nome="telaCheia" tamanho={16} />
        </button>
      </div>
      <div
        ref={moldura}
        className="visor-moldura"
        tabIndex={0}
        aria-label="O documento, só para conferir"
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
      >
        {estado.situacao === 'carregando' && <p className="visor-aviso">Abrindo o documento…</p>}
        {estado.situacao === 'erro' && (
          <p className="visor-aviso" role="alert">
            {estado.mensagem}
          </p>
        )}
        <div ref={paginas} className="visor-paginas" style={{ width: `${zoom * 100}%` }} />
        <span className="visor-marca" aria-hidden="true">
          Só para conferir · COMEP
        </span>
      </div>
      {visor?.aviso && (
        <p className="visor-paginas-demais" role="status">
          <Icone nome="alerta" tamanho={16} /> {visor.aviso}
        </p>
      )}
      <p className="visor-rodape">
        <Icone nome="cadeado" tamanho={14} /> Abre só aqui, para conferir: não se baixa nem vai para o sino.
      </p>
    </section>
  )
}

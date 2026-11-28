// O pdf.js (pdfjs-dist, licença Apache-2.0, versão fixa no package.json), carregado só nas telas de conferir a correção
// (import dinâmico, num pedaço próprio do site). O celular não abre PDF dentro da página: aqui cada página vira uma
// imagem desenhada numa moldura, sem link nem botão de baixar. Desde a versão 5, o pdf.js não usa eval nem
// new Function (a antiga opção isEvalSupported saiu); o JavaScript que vem dentro do PDF não roda (só o visor completo,
// que não usamos, roda scripts).
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import trabalhador from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { PAGINAS_NO_VISOR } from '../utilitarios/correcao'

GlobalWorkerOptions.workerSrc = trabalhador

/** Desenha cada página do PDF num canvas (na ordem, até PAGINAS_NO_VISOR) e devolve quantas páginas ele tem. */
export async function desenharPaginas(bytes: ArrayBuffer, criarCanvas: () => HTMLCanvasElement): Promise<number> {
  const tarefa = getDocument({ data: new Uint8Array(bytes), disableAutoFetch: true, disableStream: true })
  const pdf = await tarefa.promise
  try {
    const paginas = Math.min(pdf.numPages, PAGINAS_NO_VISOR)
    for (let n = 1; n <= paginas; n++) {
      const pagina = await pdf.getPage(n)
      // o dobro do tamanho do PDF: nítido na tela do celular e no zoom de 200%
      const vista = pagina.getViewport({ scale: 2 })
      const canvas = criarCanvas()
      canvas.width = Math.floor(vista.width)
      canvas.height = Math.floor(vista.height)
      await pagina.render({ canvas, viewport: vista }).promise
      pagina.cleanup()
    }
    return pdf.numPages
  } finally {
    await tarefa.destroy()
  }
}

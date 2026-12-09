// O "Imprimir" e o "Baixar PDF" do recibo (rodada 39, tela 10.11): a janela de imprimir do navegador, que também salva
// em PDF. A folha que sai é a da impressão (src/estilos.css, @media print: A4 em pé, o recibo na metade de cima).

/** Imprimir (ou salvar em PDF): o navegador sugere o nome do arquivo pelo título da página (recibo-0012-2027). */
export function imprimirRecibo(nomeDoArquivo: string) {
  const antes = document.title
  document.title = nomeDoArquivo
  const voltar = () => {
    document.title = antes
    window.removeEventListener('afterprint', voltar)
  }
  window.addEventListener('afterprint', voltar)
  window.print()
}

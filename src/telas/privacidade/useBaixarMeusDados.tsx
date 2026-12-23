import { useEffect, useState, type ReactNode } from 'react'
import { Icone } from '../../componentes/Icone'
import { meusDados, type MeusDados } from '../../dados/privacidade'
import { buscarDadosComep, type DadosComep } from '../../dados/site'
import { hojeIso } from '../../utilitarios/formatos'
import { imprimirRecibo } from '../financeiro/imprimirRecibo'
import { FolhaDosMeusDados } from './FolhaDosMeusDados'

/** "Baixar os meus dados (PDF)": o botão, a folha que vai para a impressão e a mensagem, para cada tela pôr no lugar dela. */
export function useBaixarMeusDados(): { botao: ReactNode; folha: ReactNode; retorno: { sucesso?: string; erro?: string | null } } {
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string | null }>({})
  const [enviando, setEnviando] = useState(false)
  const [papel, setPapel] = useState<{ dados: MeusDados; comep: DadosComep | null } | null>(null)
  // a folha já está montada: a janela de imprimir abre (cada toque no botão lê os dados de novo)
  useEffect(() => {
    if (papel) imprimirRecibo(`meus-dados-comep-${hojeIso()}`)
  }, [papel])

  async function baixar() {
    setEnviando(true)
    const [r, comep] = await Promise.all([meusDados(), buscarDadosComep()])
    setEnviando(false)
    if (r.erro !== null) {
      setRetorno({ erro: r.erro })
      return
    }
    setRetorno({ sucesso: 'O arquivo está pronto: na janela de imprimir, escolha "Salvar como PDF".' })
    setPapel({ dados: r.dados, comep: comep.erro === null ? comep.dados : null })
  }

  return {
    botao: (
      <button type="button" className="botao botao-secundario botao-com-icone" disabled={enviando} onClick={() => void baixar()}>
        <Icone nome="baixar" tamanho={18} />
        Baixar os meus dados (PDF)
      </button>
    ),
    folha: papel && <FolhaDosMeusDados {...papel} />,
    retorno,
  }
}

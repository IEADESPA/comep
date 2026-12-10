import { useAvisoDaVersao, vigiaDaVersao } from '../estado/versaoNova'
import { TEXTO_DO_AVISO } from '../utilitarios/versaoNova'
import { Icone } from './Icone'

/**
 * O aviso da versão nova (rodada 40, tela 13.12, aprovada em 08/12/2026): uma faixa no ALTO, logo abaixo do cabeçalho,
 * que empurra a tela para baixo e não cobre nada (a regra de 17/11: no celular, as ações ficam em cima). Só aparece no
 * meio de um cadastro ou com algo digitado (estado/versaoNova.ts). "Depois" fecha; "Atualizar" recarrega. A região de
 * aviso fica sempre na página (vazia), para o leitor de tela anunciar quando o texto chega.
 */
export function AvisoVersaoNova() {
  const aviso = useAvisoDaVersao()
  const texto = aviso ? TEXTO_DO_AVISO(aviso) : null
  return (
    <div role="status" className={texto ? 'aviso-versao-nova' : 'aviso-versao-nova-vazio'}>
      {texto && (
        <>
          <span className="aviso-versao-nova-texto">
            <Icone nome="atualizar" tamanho={22} traco={2.4} />
            <span>
              <strong>{texto.titulo}</strong>
              <span>{texto.sub}</span>
            </span>
          </span>
          <span className="aviso-versao-nova-botoes">
            <button type="button" className="botao botao-secundario" onClick={() => vigiaDaVersao.depois()}>
              Depois
            </button>
            <button type="button" className="botao" onClick={() => vigiaDaVersao.atualizar()}>
              <Icone nome="atualizar" tamanho={17} traco={2.4} />
              Atualizar
            </button>
          </span>
        </>
      )}
    </div>
  )
}

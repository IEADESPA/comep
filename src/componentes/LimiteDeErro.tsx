import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = {
  children: ReactNode
  /** fora da moldura: o aviso no meio da página */
  telaInteira?: boolean
  /** quando muda (o endereço), o aviso sai e a tela tenta se desenhar de novo */
  chave?: string
}

/**
 * O limite de erro (pedido do presidente, 07/12/2026): uma exceção ao desenhar uma tela tirava o sistema inteiro da
 * página, que ficava toda branca, sem caminho de volta. Agora, no lugar do que caiu, fica um aviso simples, com o
 * "Recarregar a tela". Há dois:
 *   * na moldura (App.tsx), em volta de tudo: pega o que escapar (a moldura, as telas inteiras e o site);
 *   * em cada rota (Layout.tsx, com a chave do endereço): só a tela cai, o menu continua, e a próxima tela abre limpa.
 * A chave só tira o aviso; ela não remonta a tela que está de pé (trocar de aba não busca tudo de novo no banco).
 * Fica numa classe porque o React só pega a exceção do desenho com getDerivedStateFromError (não há gancho para isso).
 */
type Estado = { caiu: boolean; chave: string | undefined }

export class LimiteDeErro extends Component<Props, Estado> {
  state: Estado = { caiu: false, chave: this.props.chave }

  static getDerivedStateFromError(): Partial<Estado> {
    return { caiu: true }
  }

  static getDerivedStateFromProps(props: Props, estado: Estado): Partial<Estado> | null {
    return props.chave === estado.chave ? null : { caiu: false, chave: props.chave }
  }

  componentDidCatch(erro: Error, info: ErrorInfo): void {
    // no console do navegador, para achar a causa (o aparelho de quem viu, ou o teste de ponta a ponta)
    console.error('Algo deu errado nesta tela:', erro, info.componentStack)
  }

  render(): ReactNode {
    if (!this.state.caiu) return this.props.children
    const aviso = (
      <section className="limite-de-erro" role="alert" aria-labelledby="titulo-limite-de-erro">
        <h2 id="titulo-limite-de-erro">Algo deu errado nesta tela</h2>
        <p>Recarregue a tela. Se continuar, avise a secretaria do COMEP.</p>
        <button type="button" className="botao" onClick={() => window.location.reload()}>
          Recarregar a tela
        </button>
      </section>
    )
    return this.props.telaInteira ? <main className="limite-de-erro-pagina">{aviso}</main> : aviso
  }
}

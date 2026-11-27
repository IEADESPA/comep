import { Link } from 'react-router'
import { Aviso } from '../componentes/Basicos'
import { Ladrilho } from '../componentes/Icone'
import type { ItemMenu } from '../componentes/menu'

export function EmConstrucao({ item }: { item: ItemMenu }) {
  return (
    <>
      <h1>{item.titulo}</h1>
      <p>{item.descricao}</p>
      <p className="selo">Em construção — prevista para a Fase {item.fase}</p>
    </>
  )
}

/**
 * O módulo que ainda não entra no lançamento (a lista em src/componentes/emBreve.ts; decisão do presidente de
 * 26/11/2026): o nome do módulo, uma frase curta e a volta ao Início.
 */
export function EmBreve({ item }: { item: ItemMenu }) {
  return (
    <section className="em-breve" aria-labelledby="titulo-em-breve">
      <Ladrilho area={item.area} icone={item.icone} tamanho={56} />
      <p className="rotulo">Em breve</p>
      <h1 id="titulo-em-breve">{item.titulo}</h1>
      <p className="em-breve-frase">Este módulo ainda está sendo preparado e chega em breve.</p>
      <Link to="/painel" className="botao">
        Voltar ao início
      </Link>
    </section>
  )
}

export function ConfiguracaoAusente() {
  return (
    <main className="tela-entrada">
      <Aviso titulo="Configuração do banco ausente">
        <p>O app não sabe qual banco de dados usar.</p>
        <p className="detalhe">
          Equipe técnica: copie o arquivo .env.example para .env.local e preencha VITE_SUPABASE_URL e
          VITE_SUPABASE_PUBLISHABLE_KEY. Na publicação, essas informações vêm das variáveis do repositório no GitHub.
        </p>
      </Aviso>
    </main>
  )
}

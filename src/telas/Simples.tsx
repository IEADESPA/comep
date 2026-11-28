import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Aviso } from '../componentes/Basicos'
import { Icone, Ladrilho, type Area, type NomeIcone } from '../componentes/Icone'
import type { ItemMenu } from '../componentes/menu'

// O "Em breve" do lançamento de 03/12/2026 (em-breve-2, rodada 38, aprovada em 27/11/2026): o menu mostra todos os
// módulos, sem marca; o que ainda não entrou abre esta página (o campo `pronto` do item, em src/componentes/menu.ts).
// O mesmo miolo serve à parte de uma tela pronta que ainda não chegou (a digital, em Meu perfil › Segurança) e ao site
// (a diretoria, enquanto não for registrada).

/** O miolo do "Em breve": o ícone do assunto, o nome pequeno, "Em breve" grande e a frase. */
export function MioloEmBreve({
  area,
  icone,
  nome,
  frase,
  titulo = 'h1',
  tamanho = 'grande',
}: {
  area: Area
  icone: NomeIcone
  nome: string
  frase: ReactNode
  /** h1 na página do módulo; h2 dentro de uma tela que já tem o título */
  titulo?: 'h1' | 'h2'
  /** 'menor': dentro de uma tela pronta (a digital) */
  tamanho?: 'grande' | 'menor'
}) {
  const Titulo = titulo
  return (
    <div className={`em-breve-miolo em-breve-${tamanho}`}>
      <Ladrilho area={area} icone={icone} tamanho={tamanho === 'grande' ? 80 : 60} />
      <span className="em-breve-nome">{nome}</span>
      <Titulo className="em-breve-titulo">Em breve</Titulo>
      <p className="em-breve-frase">{frase}</p>
    </div>
  )
}

/** A página do módulo que ainda não entrou: o miolo e a volta ao Início (no celular, a barra com o nome e o botão cheio). */
export function EmBreve({ item }: { item: ItemMenu }) {
  return (
    <section className="em-breve" aria-label={`${item.titulo}: em breve`}>
      <div className="titulo-com-voltar so-celular">
        <Link to="/painel" className="voltar-celular" aria-label="Voltar para o Início">
          <Icone nome="voltar" tamanho={24} traco={2.4} />
        </Link>
        <p className="em-breve-voltar">{item.titulo}</p>
      </div>
      <div className="bloco em-breve-cartao">
        <MioloEmBreve
          area={item.area}
          icone={item.icone}
          nome={item.titulo}
          frase="Esta parte do sistema está sendo preparada e chega numa próxima atualização."
        />
        <Link to="/painel" className="botao so-computador">
          Voltar ao Início
        </Link>
      </div>
      <Link to="/painel" className="botao botao-com-icone em-breve-cheio so-celular">
        <Icone nome="inicio" />
        Voltar ao Início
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

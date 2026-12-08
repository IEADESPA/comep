// /ministros/:pessoaId/ligar — a secretaria liga o ministro "em regularização" a uma igreja (rodada 39, tela 9.26,
// parte 5, aprovada pelo presidente em 08/12/2026). A busca já vem com o que ele escreveu no pedido; a secretaria e a
// presidência veem também o CNPJ e a situação de cada igreja. O banco confere de novo (ligar_ministro_a_igreja) e
// avisa no sino o ministro e quem preside a igreja.
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Aviso, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { Chip } from '../../componentes/Telas'
import { buscarFicha, type FichaAssociado } from '../../dados/associados'
import type { IgrejaAchada } from '../../dados/buscaDeIgreja'
import { ok } from '../../dados/cliente'
import { igrejaALigarDe, ligarMinistroAIgreja, type MinistroALigar } from '../../dados/ministrosALigar'
import { useNaTrilha } from '../../estado/trilha'
import { useCarregar } from '../../estado/useCarregar'
import { useTelaLarga } from '../../estado/useTelaLarga'
import { formatarData, iniciaisDe, numeroDoRegistro } from '../../utilitarios/formatos'
import { CampoBuscaDeIgreja } from '../igrejas/BuscaDeIgreja'
import { useBuscaDeIgreja } from '../igrejas/useBuscaDeIgreja'

export function LigarAIgreja() {
  const { pessoaId = '' } = useParams()
  const [carga, recarregar] = useCarregar(async () => {
    const [ficha, aLigar] = await Promise.all([buscarFicha(pessoaId), igrejaALigarDe(pessoaId)])
    if (ficha.erro !== null) return ficha
    if (aLigar.erro !== null) return aLigar
    return ok({ ficha: ficha.dados, aLigar: aLigar.dados })
  })
  return (
    <div className="tela-nova ligar-a-igreja">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ ficha, aLigar }) =>
          !ficha ? (
            <Aviso titulo="Associado não encontrado">
              <p>O cadastro pode ter sido arquivado.</p>
            </Aviso>
          ) : !aLigar ? (
            <>
              <p className="trilha">
                <Link to={`/ministros/${pessoaId}`}>← {ficha.associado.nome}</Link>
              </p>
              <Aviso titulo="Nada para ligar">
                <p>Este ministro não está esperando a ligação a uma igreja.</p>
              </Aviso>
            </>
          ) : (
            <Ligar key={pessoaId} ficha={ficha} aLigar={aLigar} />
          )
        }
      </MostrarCarga>
    </div>
  )
}

function Ligar({ ficha, aLigar }: { ficha: FichaAssociado; aLigar: MinistroALigar }) {
  const navegar = useNavigate()
  const larga = useTelaLarga()
  const { associado } = ficha
  // a trilha do alto: "Início › Ministros › Lucas Prado Neves › Ligar a uma igreja"
  useNaTrilha(`${associado.nome} › Ligar a uma igreja`)
  const busca = useBuscaDeIgreja(aLigar.igreja_informada)
  const [escolhida, setEscolhida] = useState<IgrejaAchada | null>(null)
  // a marca "Eu presido esta igreja" do pedido: a secretaria confirma (o banco confere as regras de hoje)
  const [presidente, setPresidente] = useState(aLigar.pastor_presidente)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const fichaDele = `/ministros/${associado.pessoa_id}`
  const nomeDaIgreja = escolhida ? (escolhida.sigla ?? escolhida.nome) : null

  async function ligar() {
    if (!escolhida) return
    setErro(null)
    setEnviando(true)
    const r = await ligarMinistroAIgreja(associado.pessoa_id, escolhida.id, presidente)
    setEnviando(false)
    if (r.erro !== null) return setErro(r.erro)
    navegar(fichaDele, { state: { mensagem: `${associado.nome} foi ligado à ${escolhida.nome}.` } })
  }

  const botaoLigar = (
    <button type="button" className="botao botao-largo-celular" disabled={!escolhida || enviando} onClick={() => void ligar()}>
      {enviando ? 'Ligando…' : nomeDaIgreja ? `Ligar à ${nomeDaIgreja}` : 'Ligar à igreja'}
    </button>
  )

  return (
    <>
      {/* no computador, a volta é a trilha do alto e o título é o ministro; no celular (o desenho), "‹ Ligar à igreja"
          e, embaixo, o ministro numa linha só */}
      {!larga && (
        <div className="titulo-com-voltar ligar-a-igreja-voltar">
          <Link to={fichaDele} className="voltar-celular" aria-label={`Voltar para a ficha de ${associado.nome}`}>
            <Icone nome="voltar" tamanho={24} traco={2.4} />
          </Link>
          <h1>Ligar à igreja</h1>
        </div>
      )}
      <section className="ligar-a-igreja-cabecalho" aria-label="O ministro">
        <span className="avatar-ministro ligar-a-igreja-avatar so-computador" aria-hidden="true">
          {iniciaisDe(associado.nome)}
        </span>
        <span className="ligar-a-igreja-quem">
          {larga ? <h1>{associado.nome}</h1> : <strong className="ligar-a-igreja-nome">{associado.nome}</strong>}
          <span>{[`nº ${numeroDoRegistro(associado.numero_registro)}`, larga && associado.titulo].filter(Boolean).join(' · ')}</span>
        </span>
        <Chip area="eventos">Em regularização</Chip>
      </section>

      <div className="ligar-a-igreja-colunas">
        <section className="bloco ligar-a-igreja-busca" aria-labelledby="titulo-ligar">
          <h2 id="titulo-ligar">Ligar a uma igreja</h2>
          <div className="ligar-a-igreja-escreveu">
            <Icone nome="texto" tamanho={18} traco={2.4} />
            <span>
              No pedido ele escreveu <strong>"{aLigar.igreja_informada}"</strong>. Prazo para ligar a uma igreja:{' '}
              <strong>{formatarData(aLigar.prazo)}</strong>.
            </span>
          </div>
          <CampoBuscaDeIgreja
            busca={busca}
            rotulo="Procure a igreja"
            dica="O sistema já procurou pelo que ele escreveu. Mude o texto se precisar."
            escolhida={escolhida}
            aoEscolher={setEscolhida}
            modo="radio"
          />
          {aLigar.pastor_presidente && (
            <label className="caixa-marcar">
              <input type="checkbox" checked={presidente} onChange={(e) => setPresidente(e.target.checked)} />
              Ligar como presidente da igreja (ele marcou "Eu presido esta igreja" no pedido)
            </label>
          )}
        </section>

        <div className="ligar-a-igreja-lado">
          <section className="bloco ajuda-da-busca so-computador" aria-labelledby="titulo-ao-ligar">
            <h2 id="titulo-ao-ligar">Ao ligar</h2>
            <ul className="linhas-com-icone">
              <li>
                <Icone nome="ministros" tamanho={18} />
                <span>A ficha deixa de dizer "em regularização" e passa a mostrar a igreja.</span>
              </li>
              <li>
                <Icone nome="sino" tamanho={18} />
                <span>Ele recebe o aviso no sino; quem preside a igreja também.</span>
              </li>
              <li>
                <Icone nome="desfazer" tamanho={18} />
                <span>Ligou errado? A secretaria desfaz na ficha, e fica na auditoria.</span>
              </li>
            </ul>
          </section>
          <p className="pedido-nota-com-icone so-computador">
            <Icone nome="olho" tamanho={17} />
            <span>
              A secretaria e a presidência veem também o <strong>CNPJ e a situação</strong>, para não confundir igrejas de
              nome parecido. Os ministros veem só o nome, a sigla e o bairro.
            </span>
          </p>
          <p className="pedido-nota-com-icone so-computador">
            <Icone nome="mais" tamanho={17} />
            <span>
              A igreja não está no sistema? <Link to="/igrejas/nova">Cadastrar igreja</Link>; ele continua em regularização
              até lá.
            </span>
          </p>
          <Mensagem erro={erro} />
          <div className="acoes acoes-direita">
            <Link to={fichaDele} className="botao botao-secundario so-computador">
              Agora não
            </Link>
            {botaoLigar}
          </div>
        </div>
      </div>
    </>
  )
}

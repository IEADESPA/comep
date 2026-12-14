import { useState } from 'react'
import { Link, Navigate } from 'react-router'
import { Carregando, Mensagem } from '../../componentes/Basicos'
import { Icone, MarcaCaixa } from '../../componentes/Icone'
import { QrCode } from '../../componentes/QrCode'
import { criarLogin } from '../../dados/codigos'
import { useSessao } from '../../estado/contexto'
import { useCargaInicial } from '../../estado/useCargaInicial'
import { useAreaCritica } from '../../estado/versaoNova'
import { AvisoVersaoNova } from '../../componentes/AvisoVersaoNova'
import type { PassoDoPedido } from '../../utilitarios/passosDoPedido'
import { formatarData } from '../../utilitarios/formatos'
import { TAMANHO_DO_NOME } from '../../utilitarios/textoLimpo'
import { CabecalhoSite, RodapeSite } from '../Site'
import { CampoAcesso } from '../acesso/TelaAcesso'
import { PassosEmTrilho } from './PassosDoPedido'
import { EtapaDoPedido, FaixaDaFundacao, NotaComIcone } from './PecasDoPedido'

// O caminho de quem quer se associar (rodada 38, 13.9, "associar-ao-vivo", aprovada em 27/11/2026). Na reunião de
// lançamento, de 30 a 60 ministros se cadastram ao mesmo tempo, cada um no próprio celular: o cartaz no telão (o QR
// abre o endereço), o "Como se associar" do site e o passo 1 (criar o acesso). Os passos 2 e 3 e o "Enviado" ficam no
// Meu pedido (src/telas/pedido/MeuPedido.tsx). Até a data da carga inicial, o caminho é curto (a secretaria confere e
// aprova); depois dela, volta o caminho do estatuto, com a assembleia.

/** O endereço do "Como se associar" neste site (o QR do cartaz abre aqui). */
function enderecoDoAssociar(): { url: string; texto: string } {
  const url = `${window.location.origin}${import.meta.env.BASE_URL}associar`
  return { url, texto: url.replace(/^https?:\/\//, '') }
}

// ---------------------------------------------------------------------
// /associar — Como se associar
// ---------------------------------------------------------------------

const COMO_NA_CARGA: readonly PassoDoPedido[] = [
  { titulo: 'Você faz o pedido pelo celular', detalhe: 'os seus dados, a sua igreja, a foto e o comprovante do título', estado: 'agora' },
  { titulo: 'A secretaria confere', detalhe: 'na reunião, na hora; depois dela, em poucos dias', estado: 'depois' },
  { titulo: 'Pronto: você é associado', detalhe: 'o número sai na ordem, e o Portal do membro se abre', estado: 'depois' },
]

const COMO_NO_ESTATUTO: readonly PassoDoPedido[] = [
  { titulo: 'Você faz o pedido pelo celular', detalhe: 'os seus dados, a sua igreja, a foto e o comprovante do título', estado: 'agora' },
  { titulo: 'A secretaria confere', detalhe: 'em poucos dias', estado: 'depois' },
  { titulo: 'A Assembleia Ordinária aprova', detalhe: 'abril ou outubro', estado: 'depois' },
  { titulo: 'Pronto: você é associado', detalhe: 'o número sai na aprovação, e o Portal do membro se abre', estado: 'depois' },
]

export function ComoSeAssociar() {
  const { aberta, ate, carregando } = useCargaInicial()
  const naCarga = aberta && ate !== null
  const topo = (
    <div className="associar-topo">
      <span className="rotulo-area">Como se associar · ministro do evangelho</span>
      <h1>Faça parte do COMEP</h1>
      <p>Ministros do evangelho de várias denominações, juntos por Parauapebas.</p>
    </div>
  )
  const botoes = (
    <div className="associar-botoes">
      <Link to="/associar/pedido" className="botao">
        Fazer o meu pedido
      </Link>
      <Link to="/entrar" state={{ voltarPara: '/meu-pedido' }} className="botao botao-secundario so-computador">
        Já tenho acesso: entrar
      </Link>
    </div>
  )
  const caminho = (
    <section className="bloco associar-caminho" aria-labelledby="titulo-como-funciona">
      <h2 id="titulo-como-funciona">Como funciona</h2>
      <PassosEmTrilho passos={naCarga ? COMO_NA_CARGA : COMO_NO_ESTATUTO} rotulo="Como funciona o pedido" />
    </section>
  )
  const depois = (onde: string) =>
    naCarga && (
      <NotaComIcone icone="relogio" className={onde}>
        Depois de {formatarData(ate)}, o pedido segue o caminho do estatuto: a secretaria confere e a Assembleia Ordinária
        aprova (abril ou outubro).
      </NotaComIcone>
    )

  return (
    <div className="site">
      <CabecalhoSite />
      <main className="site-secao associar">
        <div className="site-largura">
          {carregando ? (
            <Carregando />
          ) : (
            <div className="associar-colunas">
              <div className="associar-principal">
                {topo}
                {naCarga && <FaixaDaFundacao ate={ate} />}
                {botoes}
                {depois('so-computador')}
              </div>
              <div className="associar-lado">
                {caminho}
                {depois('so-celular')}
              </div>
            </div>
          )}
        </div>
      </main>
      <RodapeSite />
    </div>
  )
}

// ---------------------------------------------------------------------
// /associar/cartaz — o cartaz do telão (e para imprimir)
// ---------------------------------------------------------------------

const PASSOS_DO_CARTAZ = [
  ['Aponte a câmera do celular', 'para o código ao lado'],
  ['Crie o seu acesso', 'nome, e-mail e uma senha'],
  ['Preencha e envie', 'os dados, a foto e o seu título'],
] as const

export function CartazAssociar() {
  const { aberta, ate, carregando } = useCargaInicial()
  const endereco = enderecoDoAssociar()
  if (carregando) return <Carregando />
  const naCarga = aberta && ate !== null
  return (
    <main className="cartaz-associar">
      <div className="cartaz-texto">
        <div className="cartaz-marca">
          <MarcaCaixa tamanho={48} />
          <span>COMEP</span>
        </div>
        <h1>Associe-se agora, pelo seu celular</h1>
        {naCarga ? (
          <p className="cartaz-explica">
            Quem entra até <strong>{formatarData(ate)}</strong> é associado anterior ao sistema, sem esperar a assembleia.
            <span className="so-computador"> A secretaria confere aqui mesmo.</span>
          </p>
        ) : (
          <p className="cartaz-explica">A secretaria confere o pedido, e a Assembleia Ordinária aprova (abril ou outubro).</p>
        )}
        <div className="cartaz-qr cartaz-qr-celular">
          <QrCode texto={endereco.url} rotulo={`Código para abrir ${endereco.texto}`} />
          <strong>{endereco.texto}</strong>
        </div>
        <ol className="cartaz-passos">
          {PASSOS_DO_CARTAZ.map(([titulo, detalhe], i) => (
            <li key={titulo}>
              <span className="cartaz-numero" aria-hidden="true">
                {i + 1}
              </span>
              <span>
                <strong>{titulo}</strong>
                <span>{detalhe}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="cartaz-tenha">
          <Icone nome="credencial" tamanho={24} />
          <span>
            <strong>Tenha à mão</strong> a credencial da sua denominação ou o certificado de consagração: você vai fotografar.
          </span>
        </p>
      </div>
      <div className="cartaz-qr cartaz-qr-computador">
        <QrCode texto={endereco.url} rotulo={`Código para abrir ${endereco.texto}`} />
        <strong>{endereco.texto}</strong>
      </div>
    </main>
  )
}

// ---------------------------------------------------------------------
// /associar/pedido — passo 1 de 3: criar o acesso (depois, o Meu pedido)
// ---------------------------------------------------------------------

export function CriarAcessoPedido() {
  const { estado } = useSessao()
  const { aberta, ate } = useCargaInicial()
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  // criar o acesso, como entrar: com algo digitado, a versão nova não recarrega sozinha (rodada 40, 13.12)
  useAreaCritica('tela', '')

  if (estado.situacao === 'carregando') return <Carregando />
  if (estado.situacao === 'logado') return <Navigate to="/meu-pedido" replace />

  async function enviar() {
    setErro(null)
    setEnviando(true)
    const r = await criarLogin(email, senha, { nome: nome.trim() })
    setEnviando(false)
    if (r.erro !== null) setErro(r.erro)
  }

  const guarde = 'Guarde o e-mail e a senha: é com eles que você entra no sistema depois.'
  return (
    <div className="site">
      <CabecalhoSite />
      <main className="site-secao associar">
        <div className="site-largura pedido-acesso">
          <AvisoVersaoNova />
          <form
            className="bloco pedido-acesso-form"
            onSubmit={(e) => {
              e.preventDefault()
              void enviar()
            }}
          >
            <EtapaDoPedido numero={1} titulo="Crie o seu acesso" />
            <CampoAcesso
              rotulo="Nome completo"
              required
              autoComplete="name"
              maxLength={TAMANHO_DO_NOME}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
            <CampoAcesso
              rotulo="E-mail"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <CampoAcesso
              rotulo="Crie uma senha"
              aoLado={<span className="campo-dica">pelo menos 8, com letras e números</span>}
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
            <Mensagem erro={erro} />
            <div className="acoes acoes-direita">
              <button type="submit" className="botao botao-largo-celular" disabled={enviando}>
                {enviando ? 'Criando o acesso…' : 'Continuar'}
              </button>
            </div>
            <p className="pedido-acesso-entrar">
              Já tem acesso?{' '}
              <Link to="/entrar" state={{ voltarPara: '/meu-pedido' }} className="link-forte">
                Entrar
              </Link>
            </p>
          </form>
          <div className="pedido-acesso-lado">
            {aberta && ate !== null && (
              <div className="so-computador">
                <FaixaDaFundacao ate={ate} />
              </div>
            )}
            <NotaComIcone icone="cadeado">
              {guarde}
              <span className="so-computador"> O sistema não manda e-mail; para trocar a senha, a secretaria dá um código.</span>
            </NotaComIcone>
          </div>
        </div>
      </main>
      <RodapeSite />
    </div>
  )
}

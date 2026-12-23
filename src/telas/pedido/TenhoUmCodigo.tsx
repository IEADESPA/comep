// /tenho-um-codigo — a pessoa digita o código que a secretaria mandou, e a conta dela passa a abrir a ficha que já existe
// (#112, telas 13.15 e 13.16, aprovadas em 22/12/2026). O código errado tem sempre a mesma resposta: o que não existe, o
// vencido, o já usado e o de outra conta. Depois de 5 erros, o banco faz esperar 15 minutos (usar_codigo_ligado).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Aviso, Carregando, ErroDaConta, SemCadastro } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { CabecalhoDeVolta } from '../../componentes/Telas'
import { usarCodigoLigado, type ContaLigada } from '../../dados/ligacoes'
import type { MinhaConta } from '../../dados/perfis'
import { buscarDadosComep } from '../../dados/site'
import { useSessao } from '../../estado/contexto'
import type { DepoisDoCodigo } from '../../estado/depoisDoCodigo'
import { useNaTrilha } from '../../estado/trilha'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { numeroDoRegistro } from '../../utilitarios/formatos'
import { codigoCompleto, comTracos, lerCodigo, temCodigo } from '../../utilitarios/ligacaoDeConta'
import { linkDoWhatsApp, numeroDoWhatsApp } from '../../utilitarios/whatsapp'
import { FaixaDeAviso } from './PecasDoPedido'

const ESPERA = 15 * 60 * 1000
/** O lugar de cada letra: some conforme a pessoa digita. */
const VAZIO = '••••-••••-••••'

/** O botão que leva ao campo do código (no Início e em Meu perfil, só para quem ainda não tem ficha). */
export function BotaoTenhoUmCodigo() {
  return (
    <Link to="/tenho-um-codigo" className="botao botao-secundario botao-largo-celular acesso-botao">
      <Icone nome="chave" tamanho={18} />
      Tenho um código
    </Link>
  )
}

export function TenhoUmCodigo() {
  const { estado, recarregarConta } = useSessao()
  useNaTrilha('Tenho um código')
  if (estado.situacao !== 'logado' || estado.conta === null) return <Carregando />
  if (estado.conta.tipo === 'erro') return <ErroDaConta mensagem={estado.conta.mensagem} tentarDeNovo={recarregarConta} />
  if (estado.conta.tipo !== 'ok') return <SemCadastro email={estado.sessao.email} />
  const { conta } = estado.conta
  if (conta.perfis.length > 0) {
    return (
      <div className="tela-nova">
        <CabecalhoDeVolta para="/painel" volta="Início" titulo="Tenho um código" />
        <Aviso titulo="Esta conta já abre a sua ficha">
          <p>
            Você não precisa de código. Confira os seus dados em <Link to="/meu-perfil">Meu perfil</Link>.
          </p>
        </Aviso>
      </div>
    )
  }
  return <Digitar key={conta.pessoaId} conta={conta} />
}

type Situacao = { qual: 'digitar' } | { qual: 'erro' } | { qual: 'espera' } | { qual: 'conferir'; pedido: boolean; fichaFora: boolean }

function Digitar({ conta }: { conta: MinhaConta }) {
  const navegar = useNavigate()
  const { recarregarConta } = useSessao()
  const [codigo, setCodigo] = useState('')
  const [situacao, setSituacao] = useState<Situacao>({ qual: 'digitar' })
  const [falha, setFalha] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const [dadosComep] = useCarregar(buscarDadosComep)
  const whatsapp = dadosComep.situacao === 'ok' ? dadosComep.dados.whatsapp : null
  const espera = situacao.qual === 'espera'

  // passados os 15 minutos, o campo volta sozinho
  useEffect(() => {
    if (!espera) return
    const relogio = setTimeout(() => setSituacao({ qual: 'digitar' }), ESPERA)
    return () => clearTimeout(relogio)
  }, [espera])

  // os traços entram sozinhos: o cursor fica depois da mesma letra em que estava (para corrigir uma no meio)
  const campo = useRef<HTMLInputElement>(null)
  const cursor = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (cursor.current === null) return
    campo.current?.setSelectionRange?.(cursor.current, cursor.current)
    cursor.current = null
  }, [codigo])

  function escrever(texto: string, posicao?: number | null) {
    const novo = lerCodigo(texto)
    if (posicao !== undefined && posicao !== null && novo !== codigo) cursor.current = comTracos(lerCodigo(texto.slice(0, posicao))).length
    setCodigo(novo)
    setFalha(null)
    if (situacao.qual === 'erro') setSituacao({ qual: 'digitar' })
  }

  async function colar() {
    try {
      const texto = await navigator.clipboard.readText()
      if (temCodigo(texto)) escrever(texto)
      else setFalha('Não achei um código no que você copiou. Copie a mensagem da secretaria e tente de novo.')
    } catch {
      setFalha('Não deu para colar por aqui. Toque e segure no campo e escolha "Colar", ou digite o código.')
    }
  }

  const usar = () =>
    umaVez(async () => {
      setFalha(null)
      const r = await usarCodigoLigado(comTracos(codigo))
      if (r.erro !== null) return setFalha(r.erro)
      const { dados } = r
      if (dados.situacao === 'ligada') {
        // o Início mostra o "Pronto" quando a ficha chegar, também se antes dele a pessoa tiver de aceitar o termo
        navegar('/painel', { state: { ligada: dados, era: conta.pessoaId } satisfies DepoisDoCodigo })
        return recarregarConta()
      }
      if (dados.situacao === 'conferir') return setSituacao({ qual: 'conferir', pedido: dados.pedido, fichaFora: dados.ficha_fora })
      if (dados.situacao === 'espera') setCodigo('')
      setSituacao({ qual: dados.situacao === 'espera' ? 'espera' : 'erro' })
    })

  if (situacao.qual === 'conferir') return <FaleComASecretaria nome={conta.nome} whatsapp={whatsapp} pedido={situacao.pedido} fichaFora={situacao.fichaFora} />

  const completo = codigoCompleto(codigo)
  const botaoUsar = (
    <button type="submit" className={completo ? 'botao botao-largo-celular acesso-botao' : 'botao botao-largo-celular acesso-botao botao-falta'} disabled={!completo || enviando || espera}>
      {enviando ? 'Conferindo…' : 'Usar o código'}
    </button>
  )
  return (
    <div className="tela-nova acesso-tela">
      <CabecalhoDeVolta
        para="/painel"
        volta="Início"
        titulo="Tenho um código"
        sub={<span className="so-computador">Digite o código da secretaria, e esta conta passa a abrir a sua ficha.</span>}
      />
      <div className="acesso-colunas">
        <section className="bloco digitar-codigo" aria-label="Digitar o código">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (completo && !espera) void usar()
            }}
          >
            <label>
              O seu código
              <span className="campo-com-falta">
                <input
                  ref={campo}
                  type="text"
                  className={`campo-do-codigo${situacao.qual === 'erro' ? ' campo-errado' : ''}`}
                  value={espera ? VAZIO : comTracos(codigo)}
                  disabled={espera}
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-invalid={situacao.qual === 'erro' || undefined}
                  aria-describedby="resposta-do-codigo"
                  onChange={(e) => escrever(e.target.value, e.target.selectionStart)}
                />
                {!espera && (
                  <span className="falta-do-codigo" aria-hidden="true">
                    <span>{comTracos(codigo)}</span>
                    {VAZIO.slice(comTracos(codigo).length)}
                  </span>
                )}
              </span>
            </label>
            <div id="resposta-do-codigo" role="alert" className="resposta-do-codigo">
              {situacao.qual === 'erro' && (
                <FaixaDeAviso area="pessoas" icone="alerta">
                  <strong>Este código não vale.</strong> Confira as letras e os números. Se estiver igual ao da mensagem, peça outro à secretaria.
                </FaixaDeAviso>
              )}
              {espera && (
                <FaixaDeAviso area="eventos" icone="relogio">
                  <strong>Você errou o código 5 vezes.</strong> Espere 15 minutos e tente de novo.
                </FaixaDeAviso>
              )}
              {falha && <p className="erro">{falha}</p>}
            </div>
            <div className={completo || espera ? 'acoes' : 'acoes acoes-lado-a-lado'}>
              {botaoUsar}
              {espera ? (
                <FalarComASecretaria whatsapp={whatsapp} mensagem={`Sou ${conta.nome}. Preciso de ajuda com o código.`} secundario>
                  Falar com a secretaria
                </FalarComASecretaria>
              ) : (
                <button type="button" className="botao botao-secundario botao-largo-celular acesso-botao" disabled={enviando} onClick={() => void colar()}>
                  Colar o código
                </button>
              )}
            </div>
            <p className="acesso-dica">
              {espera
                ? 'A sua conta continua funcionando. Só o código fica parado.'
                : situacao.qual === 'erro'
                  ? 'Depois de 5 erros, é preciso esperar 15 minutos.'
                  : 'Tanto faz maiúscula ou minúscula, com ou sem os traços.'}
            </p>
          </form>
        </section>
        <section className="bloco" aria-labelledby="titulo-onde">
          <h2 id="titulo-onde">Onde está o código?</h2>
          <ul className="linhas-com-icone">
            <li>
              <Icone nome="aparelho" tamanho={18} />
              <span>Na mensagem que a secretaria do COMEP mandou pelo WhatsApp.</span>
            </li>
            <li>
              <Icone nome="relogio" tamanho={18} />
              <span>Ele vale 7 dias. Se chegou outro depois, use o mais novo.</span>
            </li>
            <li>
              <Icone nome="perfil" tamanho={18} />
              <span>Não recebeu? Peça à secretaria. O código sai para o telefone da sua ficha.</span>
            </li>
          </ul>
        </section>
      </div>
    </div>
  )
}

/** Abre o WhatsApp do COMEP com a mensagem escrita (nada, se o COMEP não tem o número anotado). */
function FalarComASecretaria({ whatsapp, mensagem, secundario = false, children }: { whatsapp: string | null; mensagem: string; secundario?: boolean; children: ReactNode }) {
  if (!numeroDoWhatsApp(whatsapp)) return null
  return (
    <a className={`botao botao-largo-celular acesso-botao${secundario ? ' botao-secundario' : ''}`} href={linkDoWhatsApp(whatsapp, mensagem)} target="_blank" rel="noreferrer">
      <Icone nome="aparelho" tamanho={18} />
      {children}
    </a>
  )
}

/**
 * 13.16: o código é desta conta, mas algum dado mudou depois do preparo (a tela não diz qual), ou a ficha deixou de estar ativa
 * (`fichaFora`: a pessoa foi desligada, e volta com um pedido de associação).
 */
function FaleComASecretaria({ nome, whatsapp, pedido, fichaFora }: { nome: string; whatsapp: string | null; pedido: boolean; fichaFora: boolean }) {
  const mensagem = `Sou ${nome}. Usei o código, e o sistema ${fichaFora ? 'disse que a minha ficha não está ativa' : 'pediu para a secretaria conferir de novo'}.`
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => titulo.current?.focus(), [])
  return (
    <div className="tela-nova acesso-tela">
      <CabecalhoDeVolta para="/painel" volta="Início" titulo="Fale com a secretaria" sub={<span className="so-computador">Tenho um código</span>} refDoTitulo={titulo} />
      <div className="acesso-colunas">
        <section className="bloco digitar-codigo" aria-label="O que fazer">
          <FaixaDeAviso area="eventos" icone="relogio">
            <strong>{fichaFora ? 'O código está certo, mas a sua ficha não está ativa no COMEP.' : 'O código está certo, mas falta a secretaria conferir.'}</strong>
          </FaixaDeAviso>
          <p>
            {fichaFora
              ? 'Por isso, esta conta não pode passar a abrir a ficha. Fale com a secretaria: ela explica o que fazer.'
              : 'Algum dado mudou depois que ela preparou o código. Por segurança, ela confere de novo e manda outro.'}
          </p>
          <FalarComASecretaria whatsapp={whatsapp} mensagem={mensagem}>
            <span>
              Falar <span className="so-computador">com a secretaria </span>pelo WhatsApp
            </span>
          </FalarComASecretaria>
          {numeroDoWhatsApp(whatsapp) && (
            <div className="mensagem-escrita">
              <span>A mensagem já vai escrita:</span>
              <p>"{mensagem}"</p>
            </div>
          )}
        </section>
        <section className="bloco" aria-labelledby="titulo-nada-mudou">
          <h2 id="titulo-nada-mudou">Nada mudou na sua conta</h2>
          <ul className="linhas-com-icone">
            <li>
              <Icone nome="check" tamanho={18} />
              <span>Você continua entrando com o mesmo e-mail e a mesma senha.</span>
            </li>
            {pedido && (
              <li>
                <Icone nome="pedido" tamanho={18} />
                <span>O seu pedido de associação continua como estava.</span>
              </li>
            )}
          </ul>
        </section>
      </div>
    </div>
  )
}

/** 13.16, "Pronto": o que mudou, no alto do Início. */
export function ContaLigadaNoInicio({ ligada: { nome, numero, pedido } }: { ligada: ContaLigada }) {
  const associado = numero !== null && 'Você já é associado.'
  const encerrado = pedido && 'O pedido de associação que estava em análise foi encerrado.'
  return (
    <div className="conta-ligada">
      <div className="faixa-aviso area-financas conta-ligada-faixa" role="status">
        <Icone nome="check" tamanho={18} traco={2.4} />
        <span>
          <strong>
            Pronto, {nome.split(' ')[0]}! Esta conta agora abre a sua ficha{numero !== null && `, nº ${numeroDoRegistro(numero)}`}.
          </strong>
          <span>Você continua entrando com o mesmo e-mail e a mesma senha.</span>
        </span>
      </div>
      <section className="bloco" aria-labelledby="titulo-mudou">
        <h2 id="titulo-mudou">O que mudou</h2>
        <ul className="linhas-com-icone">
          {(associado || encerrado) && (
            <li>
              <Icone nome="ministros" tamanho={18} />
              <span>{[associado, encerrado].filter(Boolean).join(' ')}</span>
            </li>
          )}
          <li>
            <Icone nome="texto" tamanho={18} />
            <span>Os dados que valem são os da ficha da secretaria. Confira e peça a correção do que estiver errado.</span>
          </li>
          <li>
            <Icone nome="cadeado" tamanho={18} />
            <span>O que você tinha mandado pela conta ficou guardado. Nada foi apagado.</span>
          </li>
          <li>
            <Icone nome="aparelho" tamanho={18} />
            <span>Por segurança, a conta saiu dos outros aparelhos. Neles, entre de novo.</span>
          </li>
        </ul>
        <Link to="/meu-perfil" className="botao botao-secundario botao-largo-celular acesso-botao">
          Conferir os meus dados
        </Link>
      </section>
    </div>
  )
}

import { useEffect, useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Mensagem } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import type { IgrejaParaEscolher, Titulo } from '../../dados/cadastros'
import {
  atualizarMeusDados,
  enviarArquivo,
  enviarPedido,
  reenviarPedido,
  type DadosPedido,
  type ItemPedido,
  type MeusDadosBasicos,
  type Pedido,
} from '../../dados/pedidos'
import { anoDoDesde, desdeDoAno, erroDoAno } from '../../utilitarios/desdeDoTitulo'
import { cpfValido, formatarCpf, hojeIso } from '../../utilitarios/formatos'
import { identidadeParaGravar } from '../../utilitarios/identidade'
import { prepararComprovante, prepararFoto, type ArquivoPronto } from '../../utilitarios/imagens'
import { igrejaPeloNome } from '../../utilitarios/nomeDeIgreja'
import { TAMANHO_DO_NOME, TAMANHO_DO_TELEFONE } from '../../utilitarios/textoLimpo'
import { EtapaDoPedido, FaixaDeAviso, NotaComIcone } from './PecasDoPedido'

// O pedido em 3 passos (rodada 38, 13.9, "associar-ao-vivo", aprovada em 27/11/2026). O passo 1 (criar o acesso) fica
// no site (Associar.tsx); aqui, o passo 2 (você e a sua igreja) e o passo 3 (a foto, o título e as declarações), que
// cabem na tela do celular. Na reunião nenhuma igreja está no sistema: o ministro procura ou escreve o nome dela.
// A foto e o documento do título podem vir depois (27/11/2026): sem o documento, o pedido vai "com pendência" e a
// aprovação espera. As respostas do coordenador de 28/11/2026: sem a data de nascimento (LGPD), o bairro da igreja
// escrita, o "Desde" como ano (gravado como 01/01) e sem o nome da mãe (vai no perfil, quando a credencial vier).

/** O que o candidato preenche no passo 2. */
type Voce = { nome: string; cpf: string; celular: string; tituloId: string; desdeAno: string }
type IgrejaDoPedido = { texto: string; bairro: string; presido: boolean }

function voceInicial(pessoa: MeusDadosBasicos, pedido?: Pedido): Voce {
  return {
    nome: pessoa.nome,
    cpf: pessoa.cpf ? formatarCpf(pessoa.cpf) : '',
    celular: pessoa.telefone ?? '',
    tituloId: pedido?.titulo_id ?? '',
    desdeAno: anoDoDesde(pedido?.titulo_desde),
  }
}

function igrejaInicial(igrejas: readonly IgrejaParaEscolher[], pedido?: Pedido): IgrejaDoPedido {
  const daLista = pedido?.igreja_id ? igrejas.find((i) => i.id === pedido.igreja_id)?.nome : undefined
  return {
    texto: daLista ?? pedido?.igreja_informada ?? '',
    bairro: pedido?.igreja_bairro ?? '',
    presido: pedido?.pastor_presidente ?? false,
  }
}

/** Confere o passo 2 antes de seguir. Devolve a mensagem, ou null. */
function erroDoPasso2(voce: Voce, igreja: IgrejaDoPedido, cpfTravado: boolean, comNome: boolean): string | null {
  if (comNome && !voce.nome.trim()) return 'Escreva o seu nome completo.'
  if (!cpfTravado) {
    if (!voce.cpf.trim()) return 'Informe o seu CPF.'
    if (!cpfValido(voce.cpf)) return 'CPF inválido. Confira os números.'
  }
  if (!voce.celular.trim()) return 'Informe o seu celular (WhatsApp).'
  if (!voce.tituloId) return 'Escolha o seu título ministerial.'
  const ano = erroDoAno(voce.desdeAno, hojeIso())
  if (ano) return ano
  if (!igreja.texto.trim()) return 'Procure ou escreva o nome da sua igreja.'
  return null
}

/** O pedido inteiro, pronto para o banco (a igreja da lista, ou a escrita com o bairro). */
function dadosDoPedido(
  voce: Voce,
  igreja: IgrejaDoPedido,
  igrejas: readonly IgrejaParaEscolher[],
  arquivos: { foto: string | null; comprovante: string | null },
  declarou: boolean,
): DadosPedido {
  const achada = igrejaPeloNome(igreja.texto, igrejas)
  return {
    titulo_id: voce.tituloId,
    titulo_desde: desdeDoAno(voce.desdeAno),
    igreja_id: achada?.id ?? '',
    igreja_informada: achada ? '' : igreja.texto,
    igreja_bairro: achada ? '' : igreja.bairro,
    denominacao_informada: '',
    funcao: '',
    pastor_presidente: igreja.presido,
    foto_caminho: arquivos.foto,
    comprovante_caminho: arquivos.comprovante,
    observacoes: '',
    declara_principios_fe: declarou,
    declara_estatuto: declarou,
    consente_lgpd: declarou,
  }
}

// ---------------------------------------------------------------------
// As peças do passo 2
// ---------------------------------------------------------------------

function Campo({ rotulo, dica, children }: { rotulo: string; dica?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="campo-pedido">
      <span className="campo-pedido-rotulo">
        <label htmlFor={id}>{rotulo}</label>
        {dica && <span>{dica}</span>}
      </span>
      {children(id)}
    </div>
  )
}

function CamposVoce({
  voce,
  aoMudar,
  titulos,
  cpfTravado,
  comNome,
}: {
  voce: Voce
  aoMudar: (v: Voce) => void
  titulos: readonly Titulo[]
  cpfTravado: boolean
  comNome: boolean
}) {
  const mudar = (campo: keyof Voce) => (e: { target: { value: string } }) => aoMudar({ ...voce, [campo]: e.target.value })
  return (
    <div className="campos-voce">
      {comNome && (
        <Campo rotulo="Nome completo">
          {(id) => <input id={id} required autoComplete="name" maxLength={TAMANHO_DO_NOME} value={voce.nome} onChange={mudar('nome')} />}
        </Campo>
      )}
      <Campo rotulo="CPF" dica={cpfTravado ? 'só a secretaria corrige' : undefined}>
        {(id) => (
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            placeholder="000.000.000-00"
            required={!cpfTravado}
            disabled={cpfTravado}
            value={voce.cpf}
            onChange={mudar('cpf')}
            onBlur={() => cpfValido(voce.cpf) && aoMudar({ ...voce, cpf: formatarCpf(voce.cpf) })}
          />
        )}
      </Campo>
      <Campo rotulo="Celular (WhatsApp)">
        {(id) => (
          <input
            id={id}
            type="tel"
            autoComplete="tel"
            placeholder="(94) 9 0000-0000"
            required
            maxLength={TAMANHO_DO_TELEFONE}
            value={voce.celular}
            onChange={mudar('celular')}
          />
        )}
      </Campo>
      <div className="campos-par">
        <Campo rotulo="Título ministerial">
          {(id) => (
            <select id={id} required value={voce.tituloId} onChange={mudar('tituloId')}>
              <option value="">Escolha</option>
              {titulos.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo rotulo="Desde" dica="o ano">
          {(id) => (
            <input id={id} inputMode="numeric" placeholder="2016" maxLength={4} value={voce.desdeAno} onChange={mudar('desdeAno')} />
          )}
        </Campo>
      </div>
    </div>
  )
}

function CartaoDaIgreja({
  igreja,
  aoMudar,
  igrejas,
  cargaAberta,
}: {
  igreja: IgrejaDoPedido
  aoMudar: (i: IgrejaDoPedido) => void
  igrejas: readonly IgrejaParaEscolher[]
  cargaAberta: boolean
}) {
  const idLista = useId()
  const achada = igrejaPeloNome(igreja.texto, igrejas)
  const explica = !igreja.texto.trim()
    ? 'Comece a escrever: se ela já estiver no sistema, aparece na lista.'
    : achada
      ? `Achamos no sistema: ${achada.nome}.`
      : cargaAberta
        ? 'Nenhuma igreja com esse nome no sistema: ela vai como você escreveu. Na reunião, as igrejas ainda estão entrando.'
        : 'Nenhuma igreja com esse nome no sistema: ela vai como você escreveu, e a secretaria confere.'
  return (
    <section className="bloco cartao-igreja-pedido" aria-labelledby="titulo-sua-igreja">
      <span className="rotulo-area" id="titulo-sua-igreja">
        A sua igreja
      </span>
      <div className="igreja-pedido-campos">
        <Campo rotulo="Procure ou escreva o nome">
          {(id) => (
            <span className="campo-com-icone">
              <input
                id={id}
                required
                list={idLista}
                maxLength={200}
                autoComplete="off"
                value={igreja.texto}
                onChange={(e) => aoMudar({ ...igreja, texto: e.target.value })}
              />
              <Icone nome="busca" tamanho={17} />
              <datalist id={idLista}>
                {igrejas.map((i) => (
                  <option key={i.id} value={i.nome} />
                ))}
              </datalist>
            </span>
          )}
        </Campo>
        {!achada && (
          <div className="so-computador">
            <Campo rotulo="Bairro">
              {(id) => <input id={id} maxLength={80} value={igreja.bairro} onChange={(e) => aoMudar({ ...igreja, bairro: e.target.value })} />}
            </Campo>
          </div>
        )}
      </div>
      <p className="detalhe" aria-live="polite">
        {explica}
      </p>
      <label className={`opcao-pedido${igreja.presido ? ' opcao-marcada' : ''}`}>
        <input type="checkbox" checked={igreja.presido} onChange={(e) => aoMudar({ ...igreja, presido: e.target.checked })} />
        <strong>Eu presido esta igreja</strong>
      </label>
    </section>
  )
}

// ---------------------------------------------------------------------
// As peças do passo 3
// ---------------------------------------------------------------------

type Arquivo = { pronto: ArquivoPronto; previa: string | null }

/** A foto do rosto ou o documento do título: a câmera abre direto no celular. */
function CartaoDoArquivo({
  tipo,
  arquivo,
  jaEnviado,
  aoEscolher,
}: {
  tipo: 'foto' | 'comprovante'
  arquivo: Arquivo | null
  jaEnviado: boolean
  aoEscolher: (a: File) => void
}) {
  const id = useId()
  const pronto = arquivo !== null && 'blob' in arquivo.pronto
  const feito = pronto || jaEnviado
  const titulo = tipo === 'foto' ? 'Uma foto do seu rosto' : 'O seu título ministerial'
  const sub = arquivo && 'erro' in arquivo.pronto
    ? arquivo.pronto.erro
    : pronto
      ? tipo === 'foto'
        ? 'Tirada agora · fundo claro'
        : 'Pronto para enviar'
      : jaEnviado
        ? 'Já enviado'
        : tipo === 'foto'
          ? 'De frente, num fundo claro · se preferir, mande depois'
          : 'Fotografe a credencial da denominação ou o certificado de consagração'
  return (
    <div className={`cartao-arquivo${feito ? ' cartao-arquivo-feito' : ''}`}>
      {feito ? (
        arquivo?.previa ? (
          <img className="cartao-arquivo-previa" src={arquivo.previa} alt="" />
        ) : (
          <span className="cartao-arquivo-previa" aria-hidden="true">
            <Icone nome={tipo === 'foto' ? 'perfil' : 'credencial'} tamanho={22} />
          </span>
        )
      ) : (
        <span className="cartao-arquivo-camera" aria-hidden="true">
          <Icone nome="camera" tamanho={22} />
        </span>
      )}
      <span className="cartao-arquivo-texto">
        <strong>{titulo}</strong>
        <span className={arquivo && 'erro' in arquivo.pronto ? 'texto-voltou' : undefined}>{sub}</span>
      </span>
      <label htmlFor={id} className={feito ? 'cartao-arquivo-trocar' : 'cartao-arquivo-escolher'}>
        {feito ? 'Trocar' : <span className="somente-leitor">{tipo === 'foto' ? 'Tirar a foto' : 'Fotografar o título'}</span>}
      </label>
      <input
        id={id}
        className="somente-leitor"
        type="file"
        accept={tipo === 'foto' ? 'image/*' : 'image/*,application/pdf'}
        capture={tipo === 'foto' ? 'user' : 'environment'}
        onChange={(e) => {
          const escolhido = e.target.files?.[0]
          if (escolhido) aoEscolher(escolhido)
          e.target.value = ''
        }}
      />
    </div>
  )
}

/** Prepara a foto (comprimida) ou o documento (foto ou PDF), com a prévia da foto. */
function useArquivo(tipo: 'foto' | 'comprovante') {
  const [arquivo, setArquivo] = useState<Arquivo | null>(null)
  useEffect(() => () => {
    if (arquivo?.previa) URL.revokeObjectURL(arquivo.previa)
  }, [arquivo])
  async function escolher(escolhido: File) {
    const pronto = tipo === 'foto' ? await prepararFoto(escolhido) : await prepararComprovante(escolhido)
    const previa = 'blob' in pronto && pronto.extensao !== 'pdf' ? URL.createObjectURL(pronto.blob) : null
    setArquivo({ pronto, previa })
  }
  return [arquivo, escolher] as const
}

const DECLARACOES = ['principios', 'estatuto', 'termo'] as const

function Declaracoes({ marcadas, aoMudar }: { marcadas: ReadonlySet<string>; aoMudar: (s: Set<string>) => void }) {
  const marcar = (qual: string) => (e: { target: { checked: boolean } }) => {
    const nova = new Set(marcadas)
    if (e.target.checked) nova.add(qual)
    else nova.delete(qual)
    aoMudar(nova)
  }
  return (
    <div className="declaracoes-pedido">
      <label className="caixa-marcar">
        <input type="checkbox" required checked={marcadas.has('principios')} onChange={marcar('principios')} />
        <span>
          Professo os princípios de fé do COMEP <span className="detalhe">(Estatuto, Art. 7º, §1º)</span>
        </span>
      </label>
      <label className="caixa-marcar">
        <input type="checkbox" required checked={marcadas.has('estatuto')} onChange={marcar('estatuto')} />
        <span>Li e aceito o estatuto do COMEP</span>
      </label>
      <label className="caixa-marcar">
        <input type="checkbox" required checked={marcadas.has('termo')} onChange={marcar('termo')} />
        <span>
          Aceito o{' '}
          <Link to="/termo-de-uso" target="_blank" rel="noreferrer">
            termo de uso dos meus dados
          </Link>
          , inclusive o dado sensível sobre a minha fé
        </span>
      </label>
    </div>
  )
}

// ---------------------------------------------------------------------
// O pedido novo: os passos 2 e 3
// ---------------------------------------------------------------------

type Props = {
  pessoaId: string
  titulos: readonly Titulo[]
  igrejas: readonly IgrejaParaEscolher[]
  dadosPessoa: MeusDadosBasicos
  cargaAberta: boolean
  aoEnviar: () => void
}

export function FormularioPedido({ pessoaId, titulos, igrejas, dadosPessoa, cargaAberta, aoEnviar }: Props) {
  const [passo, setPasso] = useState<2 | 3>(2)
  const [voce, setVoce] = useState(() => voceInicial(dadosPessoa))
  const [igreja, setIgreja] = useState(() => igrejaInicial(igrejas))
  const [foto, escolherFoto] = useArquivo('foto')
  const [comprovante, escolherComprovante] = useArquivo('comprovante')
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set())
  const [enviando, setEnviando] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const cpfTravado = dadosPessoa.cpf !== null

  function irPara(n: 2 | 3) {
    setErro(null)
    setPasso(n)
    window.scrollTo(0, 0)
  }

  async function enviar() {
    setErro(null)
    if (foto && 'erro' in foto.pronto) return setErro(foto.pronto.erro)
    if (comprovante && 'erro' in comprovante.pronto) return setErro(comprovante.pronto.erro)
    if (DECLARACOES.some((d) => !marcadas.has(d))) return setErro('Marque as três declarações para enviar.')

    setEnviando('Salvando os seus dados…')
    const identidade = identidadeParaGravar({ cpf: voce.cpf, nome_pai: '', nome_mae: '' }, dadosPessoa, false)
    const pessoa = await atualizarMeusDados(pessoaId, voce.nome, voce.celular, identidade)
    if (pessoa.erro !== null) return falhou(pessoa.erro)

    let fotoCaminho: string | null = null
    if (foto && 'blob' in foto.pronto) {
      setEnviando('Enviando a foto…')
      const r = await enviarArquivo(pessoaId, 'foto', foto.pronto.blob, foto.pronto.extensao)
      if (r.erro !== null) return falhou(r.erro)
      fotoCaminho = r.dados
    }
    let comprovanteCaminho: string | null = null
    if (comprovante && 'blob' in comprovante.pronto) {
      setEnviando('Enviando o documento…')
      const r = await enviarArquivo(pessoaId, 'comprovante', comprovante.pronto.blob, comprovante.pronto.extensao)
      if (r.erro !== null) return falhou(r.erro)
      comprovanteCaminho = r.dados
    }

    setEnviando('Enviando o pedido…')
    const r = await enviarPedido(pessoaId, dadosDoPedido(voce, igreja, igrejas, { foto: fotoCaminho, comprovante: comprovanteCaminho }, true))
    if (r.erro !== null) return falhou(r.erro)
    setEnviando(null)
    aoEnviar()
  }

  function falhou(mensagem: string) {
    setEnviando(null)
    setErro(mensagem)
  }

  if (passo === 2) {
    return (
      <form
        className="pedido-passo pedido-passo-2"
        aria-label="Passo 2 de 3: você e a sua igreja"
        onSubmit={(e) => {
          e.preventDefault()
          const problema = erroDoPasso2(voce, igreja, cpfTravado, false)
          if (problema) setErro(problema)
          else irPara(3)
        }}
      >
        <div className="pedido-passo-coluna">
          <EtapaDoPedido numero={2} titulo="Você e a sua igreja" />
          <CamposVoce voce={voce} aoMudar={setVoce} titulos={titulos} cpfTravado={cpfTravado} comNome={false} />
        </div>
        <div className="pedido-passo-coluna pedido-passo-lado">
          <CartaoDaIgreja igreja={igreja} aoMudar={setIgreja} igrejas={igrejas} cargaAberta={cargaAberta} />
          <Mensagem erro={erro} />
          <div className="acoes acoes-direita">
            <Link to="/painel" className="botao botao-secundario so-computador">
              Voltar
            </Link>
            <button type="submit" className="botao botao-largo-celular">
              Continuar
            </button>
          </div>
        </div>
      </form>
    )
  }

  const semDocumento = !(comprovante && 'blob' in comprovante.pronto)
  return (
    <form
      className="pedido-passo pedido-passo-3"
      aria-label="Passo 3 de 3: a foto e o seu título"
      onSubmit={(e) => {
        e.preventDefault()
        void enviar()
      }}
    >
      <EtapaDoPedido numero={3} titulo="A foto e o seu título" />
      <div className="pedido-passo-colunas">
        <div className="pedido-passo-coluna">
          <CartaoDoArquivo tipo="foto" arquivo={foto} jaEnviado={false} aoEscolher={(a) => void escolherFoto(a)} />
          <CartaoDoArquivo tipo="comprovante" arquivo={comprovante} jaEnviado={false} aoEscolher={(a) => void escolherComprovante(a)} />
          {semDocumento && (
            <FaixaDeAviso area="eventos" icone="relogio">
              Sem o documento do título, o pedido vai com pendência: a aprovação espera você mandar, pelo Meu pedido.
            </FaixaDeAviso>
          )}
          <NotaComIcone icone="cadeado" className="so-computador">
            A foto e o documento ficam só com a secretaria do COMEP. A foto vai para a credencial; o documento só serve para
            conferir o título.
          </NotaComIcone>
        </div>
        <div className="pedido-passo-coluna">
          <section className="bloco para-enviar" aria-labelledby="titulo-para-enviar">
            <span className="rotulo-area" id="titulo-para-enviar">
              Para enviar
            </span>
            <Declaracoes marcadas={marcadas} aoMudar={setMarcadas} />
          </section>
          <Mensagem erro={erro} />
          <div className="acoes acoes-direita">
            <button type="button" className="botao botao-secundario so-computador" onClick={() => irPara(2)}>
              Voltar
            </button>
            <button type="submit" className="botao botao-largo-celular" disabled={enviando !== null}>
              <Icone nome="enviar" tamanho={18} />
              {enviando ?? 'Enviar o pedido'}
            </button>
          </div>
        </div>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------
// A pendência: o candidato corrige só o que voltou (13.10, "um item voltou")
// ---------------------------------------------------------------------

type PropsCorrigir = {
  pessoaId: string
  pedido: Pedido
  titulos: readonly Titulo[]
  igrejas: readonly IgrejaParaEscolher[]
  dadosPessoa: MeusDadosBasicos
  /** os itens que a secretaria recusou, e o documento que ainda não veio */
  aCorrigir: readonly ItemPedido[]
  cargaAberta: boolean
  aoEnviar: (mensagem: string) => void
}

/** "Fotografar de novo" (o documento ou a foto) ou os campos do item que voltou, e o reenvio de uma vez. */
export function CorrigirOPedido({ pessoaId, pedido, titulos, igrejas, dadosPessoa, aCorrigir, cargaAberta, aoEnviar }: PropsCorrigir) {
  const [voce, setVoce] = useState(() => voceInicial(dadosPessoa, pedido))
  const [igreja, setIgreja] = useState(() => igrejaInicial(igrejas, pedido))
  const [enviando, setEnviando] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const idFoto = useId()
  const idDocumento = useId()
  const dados = aCorrigir.includes('dados_pessoais')
  const igrejaTitulo = aCorrigir.includes('igreja_titulo')
  const cpfTravado = dadosPessoa.cpf !== null

  function falhou(mensagem: string) {
    setEnviando(null)
    setErro(mensagem)
  }

  /** Reenvia o pedido com o que mudou (o resto continua como foi enviado; as declarações já feitas valem). */
  async function reenviar(arquivos: { foto?: string; comprovante?: string }) {
    setErro(null)
    if (dados || igrejaTitulo) {
      const problema = erroDoPasso2(voce, igreja, cpfTravado, dados)
      if (problema) return setErro(problema)
    }
    if (dados) {
      setEnviando('Salvando os seus dados…')
      const identidade = identidadeParaGravar({ cpf: voce.cpf, nome_pai: '', nome_mae: '' }, dadosPessoa, false)
      const r = await atualizarMeusDados(pessoaId, voce.nome, voce.celular, identidade)
      if (r.erro !== null) return falhou(r.erro)
    }
    const base: DadosPedido = igrejaTitulo
      ? dadosDoPedido(voce, igreja, igrejas, { foto: pedido.foto_caminho, comprovante: pedido.comprovante_caminho }, true)
      : {
          titulo_id: pedido.titulo_id,
          titulo_desde: pedido.titulo_desde ?? '',
          igreja_id: pedido.igreja_id ?? '',
          igreja_informada: pedido.igreja_informada ?? '',
          igreja_bairro: pedido.igreja_bairro ?? '',
          denominacao_informada: pedido.denominacao_informada ?? '',
          funcao: pedido.funcao ?? '',
          pastor_presidente: pedido.pastor_presidente,
          foto_caminho: pedido.foto_caminho,
          comprovante_caminho: pedido.comprovante_caminho,
          observacoes: pedido.observacoes ?? '',
          declara_principios_fe: pedido.declara_principios_fe,
          declara_estatuto: pedido.declara_estatuto,
          consente_lgpd: pedido.consente_lgpd,
        }
    setEnviando('Enviando de novo…')
    const r = await reenviarPedido(pedido.id, {
      ...base,
      foto_caminho: arquivos.foto ?? base.foto_caminho,
      comprovante_caminho: arquivos.comprovante ?? base.comprovante_caminho,
    })
    if (r.erro !== null) return falhou(r.erro)
    setEnviando(null)
    aoEnviar('Enviado de novo. A secretaria confere só o que voltou.')
  }

  async function fotografar(tipo: 'foto' | 'comprovante', escolhido: File | undefined) {
    if (!escolhido) return
    setErro(null)
    const pronto = tipo === 'foto' ? await prepararFoto(escolhido) : await prepararComprovante(escolhido)
    if ('erro' in pronto) return setErro(pronto.erro)
    setEnviando(tipo === 'foto' ? 'Enviando a foto…' : 'Enviando o documento…')
    const r = await enviarArquivo(pessoaId, tipo, pronto.blob, pronto.extensao)
    if (r.erro !== null) return falhou(r.erro)
    await reenviar(tipo === 'foto' ? { foto: r.dados } : { comprovante: r.dados })
  }

  const arquivoQueVolta = aCorrigir.includes('comprovante') ? 'comprovante' : aCorrigir.includes('foto') ? 'foto' : null
  return (
    <div className="corrigir-pedido">
      {(dados || igrejaTitulo) && (
        <form
          className="corrigir-pedido-campos"
          aria-label="Corrigir o que voltou"
          onSubmit={(e) => {
            e.preventDefault()
            void reenviar({})
          }}
        >
          {(dados || igrejaTitulo) && (
            <CamposVoce voce={voce} aoMudar={setVoce} titulos={titulos} cpfTravado={cpfTravado} comNome={dados} />
          )}
          {igrejaTitulo && <CartaoDaIgreja igreja={igreja} aoMudar={setIgreja} igrejas={igrejas} cargaAberta={cargaAberta} />}
          {arquivoQueVolta === null && (
            <button type="submit" className="botao botao-largo-celular" disabled={enviando !== null}>
              {enviando ?? 'Enviar de novo'}
            </button>
          )}
        </form>
      )}
      {arquivoQueVolta !== null && (
        <>
          <label
            htmlFor={arquivoQueVolta === 'foto' ? idFoto : idDocumento}
            className={`botao botao-largo-celular${enviando ? ' botao-ocupado' : ''}`}
            aria-disabled={enviando !== null}
          >
            <Icone nome="camera" tamanho={18} />
            {enviando ??
              (arquivoQueVolta === 'foto' ? 'Tirar a foto de novo' : pedido.comprovante_caminho ? 'Fotografar de novo' : 'Fotografar o documento')}
          </label>
          <input
            id={arquivoQueVolta === 'foto' ? idFoto : idDocumento}
            className="somente-leitor"
            type="file"
            disabled={enviando !== null}
            accept={arquivoQueVolta === 'foto' ? 'image/*' : 'image/*,application/pdf'}
            capture={arquivoQueVolta === 'foto' ? 'user' : 'environment'}
            onChange={(e) => {
              const escolhido = e.target.files?.[0]
              e.target.value = ''
              void fotografar(arquivoQueVolta, escolhido)
            }}
          />
        </>
      )}
      <Mensagem erro={erro} />
    </div>
  )
}

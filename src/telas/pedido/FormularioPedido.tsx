import { useEffect, useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Mensagem } from '../../componentes/Basicos'
import { enquantoEnvia } from '../../componentes/enquantoEnvia'
import { Icone } from '../../componentes/Icone'
import { prazoLigarIgreja, type IgrejaAchada } from '../../dados/buscaDeIgreja'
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
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { pareceCnpj } from '../../utilitarios/buscaDeIgreja'
import { anoDoDesde, desdeDoAno, erroDoAno } from '../../utilitarios/desdeDoTitulo'
import { cpfValido, formatarCpf, formatarData, hojeIso } from '../../utilitarios/formatos'
import { identidadeParaGravar } from '../../utilitarios/identidade'
import { prepararComprovante, prepararFoto, type ArquivoPronto } from '../../utilitarios/imagens'
import { TAMANHO_DO_NOME, TAMANHO_DO_TELEFONE } from '../../utilitarios/textoLimpo'
import { CampoBuscaDeIgreja } from '../igrejas/BuscaDeIgreja'
import { useBuscaDeIgreja, type BuscaDeIgreja } from '../igrejas/useBuscaDeIgreja'
import { EtapaDoPedido, FaixaDeAviso, NotaComIcone } from './PecasDoPedido'

// O pedido em 3 passos (rodada 38, 13.9, "associar-ao-vivo", aprovada em 27/11/2026). O passo 1 (criar o acesso) fica
// no site (Associar.tsx); aqui, o passo 2 (você e a sua igreja) e o passo 3 (a foto, o título e as declarações), que
// cabem na tela do celular. Na reunião nenhuma igreja está no sistema: o ministro procura ou escreve o nome dela.
// A foto e o documento do título podem vir depois (27/11/2026): sem o documento, o pedido vai "com pendência" e a
// aprovação espera. As respostas do coordenador de 28/11/2026: sem a data de nascimento (LGPD), o bairro da igreja
// escrita, o "Desde" como ano (gravado como 01/01) e sem o nome da mãe (vai no perfil, quando a credencial vier).
// A sua igreja (rodada 39, tela 9.26, aprovada em 08/12/2026): a busca no servidor (o CNPJ, a sigla, o nome ou o nome
// pelo qual ela é conhecida); não achou, o pedido segue com o nome escrito ("Nunca trava").

/** O que o candidato preenche no passo 2. */
type Voce = { nome: string; cpf: string; celular: string; tituloId: string; desdeAno: string }
type IgrejaDoPedido = {
  /** a igreja escolhida na busca */
  escolhida: IgrejaAchada | null
  /** o nome do "Seguir com o nome que escrevi" (null: o texto da busca, até a pessoa mudar) */
  nomeEscrito: string | null
  bairro: string
  presido: boolean
  /** "A minha igreja não está na lista": segue com o nome escrito mesmo com igrejas achadas */
  foraDaLista: boolean
}

function voceInicial(pessoa: MeusDadosBasicos, pedido?: Pedido): Voce {
  return {
    nome: pessoa.nome,
    cpf: pessoa.cpf ? formatarCpf(pessoa.cpf) : '',
    celular: pessoa.telefone ?? '',
    tituloId: pedido?.titulo_id ?? '',
    desdeAno: anoDoDesde(pedido?.titulo_desde),
  }
}

/** A igreja que o pedido já tinha (o pedido que volta para corrigir), no formato da busca. */
function daListaParaABusca(i: IgrejaParaEscolher): IgrejaAchada {
  return { id: i.id, nome: i.nome, sigla: i.sigla, bairro: i.bairro, achada_por: 'nome', parecido: false, nome_conhecido: null, cnpj: null, situacao: null }
}

function igrejaInicial(igrejas: readonly IgrejaParaEscolher[], pedido?: Pedido): { igreja: IgrejaDoPedido; texto: string } {
  const daLista = pedido?.igreja_id ? igrejas.find((i) => i.id === pedido.igreja_id) : undefined
  const escrita = daLista ? '' : (pedido?.igreja_informada ?? '')
  return {
    igreja: {
      escolhida: daLista ? daListaParaABusca(daLista) : null,
      nomeEscrito: escrita || null,
      bairro: pedido?.igreja_bairro ?? '',
      presido: pedido?.pastor_presidente ?? false,
      foraDaLista: escrita !== '',
    },
    texto: daLista?.nome ?? escrita,
  }
}

/** Sem igreja escolhida, o pedido segue com o nome escrito: a busca não achou nenhuma, ou a dela não está na lista. */
function segueComONome(igreja: IgrejaDoPedido, busca: BuscaDeIgreja): boolean {
  if (igreja.escolhida) return false
  return igreja.foraDaLista || (busca.estado.tipo === 'pronto' && busca.estado.lista.length === 0)
}

function nomeQueVai(igreja: IgrejaDoPedido, busca: BuscaDeIgreja): string {
  return (igreja.nomeEscrito ?? busca.texto).trim()
}

/** A igreja escolhida, ou o nome escrito; senão, o que falta. */
function erroDaIgreja(igreja: IgrejaDoPedido, busca: BuscaDeIgreja): string | null {
  if (igreja.escolhida) return null
  if (segueComONome(igreja, busca)) return nomeQueVai(igreja, busca) ? null : 'Escreva o nome da sua igreja.'
  if (busca.estado.tipo === 'pronto' && busca.estado.lista.length > 0) {
    return 'Escolha a sua igreja na lista. Se ela não estiver, toque em "A minha igreja não está na lista".'
  }
  return 'Procure a sua igreja: o nome, a sigla ou o CNPJ.'
}

/** Confere o passo 2 antes de seguir. Devolve a mensagem, ou null. */
function erroDoPasso2(voce: Voce, igreja: IgrejaDoPedido, busca: BuscaDeIgreja, cpfTravado: boolean, comNome: boolean): string | null {
  if (comNome && !voce.nome.trim()) return 'Escreva o seu nome completo.'
  if (!cpfTravado) {
    if (!voce.cpf.trim()) return 'Informe o seu CPF.'
    if (!cpfValido(voce.cpf)) return 'CPF inválido. Confira os números.'
  }
  if (!voce.celular.trim()) return 'Informe o seu celular (WhatsApp).'
  if (!voce.tituloId) return 'Escolha o seu título ministerial.'
  const ano = erroDoAno(voce.desdeAno, hojeIso())
  if (ano) return ano
  return erroDaIgreja(igreja, busca)
}

/** O pedido inteiro, pronto para o banco (a igreja da lista, ou a escrita com o bairro). */
function dadosDoPedido(
  voce: Voce,
  igreja: IgrejaDoPedido,
  busca: BuscaDeIgreja,
  arquivos: { foto: string | null; comprovante: string | null },
  declarou: boolean,
): DadosPedido {
  const escolhida = igreja.escolhida
  return {
    titulo_id: voce.tituloId,
    titulo_desde: desdeDoAno(voce.desdeAno),
    igreja_id: escolhida?.id ?? '',
    igreja_informada: escolhida ? '' : nomeQueVai(igreja, busca),
    igreja_bairro: escolhida ? '' : igreja.bairro.trim(),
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

/** "Seguir com o nome que escrevi": a igreja que não está no sistema vai como foi escrita, com o bairro. */
function SeguirComONome({
  igreja,
  aoMudar,
  busca,
  prazo,
}: {
  igreja: IgrejaDoPedido
  aoMudar: (i: IgrejaDoPedido) => void
  busca: BuscaDeIgreja
  prazo: string | null
}) {
  return (
    <div className="seguir-com-o-nome">
      <strong>Seguir com o nome que escrevi</strong>
      <div className="seguir-com-o-nome-campos">
        <Campo rotulo="Nome da igreja">
          {(id) => (
            <input
              id={id}
              maxLength={200}
              autoComplete="off"
              value={igreja.nomeEscrito ?? busca.texto}
              onChange={(e) => aoMudar({ ...igreja, nomeEscrito: e.target.value })}
            />
          )}
        </Campo>
        <div className="so-computador">
          <Campo rotulo="Bairro">
            {(id) => <input id={id} maxLength={80} value={igreja.bairro} onChange={(e) => aoMudar({ ...igreja, bairro: e.target.value })} />}
          </Campo>
        </div>
      </div>
      <p>
        A secretaria confere. Enquanto a igreja não estiver no sistema, você fica <strong>em regularização</strong>, com
        prazo até a próxima assembleia{prazo && <> (<strong>{formatarData(prazo)}</strong>)</>}, e a secretaria liga você
        a ela quando ela entrar.
      </p>
    </div>
  )
}

/** "Você preside esta igreja?": marca o "Eu presido esta igreja" (a igreja que não está no sistema). */
function VocePreside({ idDoPresido }: { idDoPresido: string }) {
  return (
    <label htmlFor={idDoPresido} className="voce-preside">
      <Icone nome="igreja" tamanho={20} />
      <span>
        <strong>Você preside esta igreja?</strong>
        <span>Marque "Eu presido esta igreja" e, depois de enviar o pedido, cadastre-a em Minha igreja.</span>
      </span>
      <Icone nome="seta" tamanho={18} />
    </label>
  )
}

/** A sua igreja: a busca; a escolhida, ou o nome escrito; e "Eu presido esta igreja". */
function CartaoDaIgreja({
  igreja,
  aoMudar,
  busca,
  idDoPresido,
}: {
  igreja: IgrejaDoPedido
  aoMudar: (i: IgrejaDoPedido) => void
  busca: BuscaDeIgreja
  idDoPresido: string
}) {
  const [prazo] = useCarregar(prazoLigarIgreja)
  const dataDoPrazo = prazo.situacao === 'ok' ? prazo.dados : null
  const nenhuma = busca.estado.tipo === 'pronto' && busca.estado.lista.length === 0
  const seguir = <SeguirComONome igreja={igreja} aoMudar={aoMudar} busca={busca} prazo={dataDoPrazo} />
  return (
    <section className="bloco cartao-igreja-pedido" aria-labelledby="titulo-sua-igreja">
      <span className="rotulo-area" id="titulo-sua-igreja">
        A sua igreja
      </span>
      <CampoBuscaDeIgreja
        busca={busca}
        rotulo="Procure a sua igreja"
        dica={
          igreja.escolhida || nenhuma
            ? undefined
            : 'Pode ser um pedaço: o nome, a sigla, o nome pelo qual ela é conhecida ou o CNPJ.'
        }
        escolhida={igreja.escolhida}
        aoEscolher={(escolhida) => aoMudar({ ...igreja, escolhida, foraDaLista: false })}
        depoisDeNenhuma={
          <>
            <span className="rotulo-area">O que fazer</span>
            {seguir}
            <div className="so-celular">
              <VocePreside idDoPresido={idDoPresido} />
            </div>
          </>
        }
        embaixoDaLista={
          igreja.foraDaLista ? (
            seguir
          ) : (
            <button type="button" className="botao-texto alinhar-esquerda" onClick={() => aoMudar({ ...igreja, foraDaLista: true })}>
              A minha igreja não está na lista
            </button>
          )
        }
      />
      <label className={`opcao-pedido${igreja.presido ? ' opcao-marcada' : ''}`}>
        <input
          id={idDoPresido}
          type="checkbox"
          checked={igreja.presido}
          onChange={(e) => aoMudar({ ...igreja, presido: e.target.checked })}
        />
        <strong>Eu presido esta igreja</strong>
      </label>
    </section>
  )
}

/** Ao lado, no computador: como a busca funciona, os quatro jeitos de achar (o CNPJ) ou "Nunca trava" (nenhuma). */
function AjudaDaBusca({ busca, idDoPresido }: { busca: BuscaDeIgreja; idDoPresido: string }) {
  if (busca.estado.tipo === 'pronto' && busca.estado.lista.length === 0) {
    return (
      <>
        <section className="bloco ajuda-da-busca" aria-labelledby="titulo-nunca-trava">
          <h2 id="titulo-nunca-trava">Nunca trava</h2>
          <ul className="linhas-com-icone">
            <li>
              <Icone nome="check" tamanho={18} />
              <span>Não achou a igreja? O pedido segue do mesmo jeito, com o nome escrito.</span>
            </li>
            <li>
              <Icone nome="ministros" tamanho={18} />
              <span>A secretaria liga você à igreja certa depois, e você recebe o aviso no sino.</span>
            </li>
          </ul>
        </section>
        <VocePreside idDoPresido={idDoPresido} />
      </>
    )
  }
  if (pareceCnpj(busca.texto)) {
    const jeito = (titulo: string, exemplo: string) => (
      <div className="jeito-de-achar">
        <span>{titulo}</span>
        <span>{exemplo}</span>
      </div>
    )
    return (
      <section className="bloco ajuda-da-busca" aria-labelledby="titulo-quatro-jeitos">
        <h2 id="titulo-quatro-jeitos">Quatro jeitos de achar a mesma igreja</h2>
        <div>
          {jeito('O CNPJ (completo, com ou sem pontos)', '12.345.678/0001-90 ou 12345678000190')}
          {jeito('A sigla', 'IEADMAV')}
          {jeito('O nome (a razão social), ou um pedaço', 'missão água viva')}
          {jeito('O nome pelo qual é conhecida', 'Ministério Água Viva · AD Água Viva')}
        </div>
      </section>
    )
  }
  return (
    <section className="bloco ajuda-da-busca" aria-labelledby="titulo-como-a-busca">
      <h2 id="titulo-como-a-busca">Como a busca funciona</h2>
      <ul className="linhas-com-icone">
        <li>
          <Icone nome="busca" tamanho={18} />
          <span>Acha com ou sem acento, em maiúscula ou minúscula, e por um pedaço do nome.</span>
        </li>
        <li>
          <Icone nome="olho" tamanho={18} />
          <span>
            Mostra só o <strong>nome, a sigla e o bairro</strong> de cada igreja. O CNPJ e os outros dados não aparecem.
          </span>
        </li>
      </ul>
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
  aoEnviar: () => void
}

export function FormularioPedido({ pessoaId, titulos, igrejas, dadosPessoa, aoEnviar }: Props) {
  const [passo, setPasso] = useState<2 | 3>(2)
  const [voce, setVoce] = useState(() => voceInicial(dadosPessoa))
  const [inicial] = useState(() => igrejaInicial(igrejas))
  const [igreja, setIgreja] = useState(inicial.igreja)
  const busca = useBuscaDeIgreja(inicial.texto)
  const idDoPresido = useId()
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
    const r = await enviarPedido(pessoaId, dadosDoPedido(voce, igreja, busca, { foto: fotoCaminho, comprovante: comprovanteCaminho }, true))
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
          const problema = erroDoPasso2(voce, igreja, busca, cpfTravado, false)
          if (problema) setErro(problema)
          else irPara(3)
        }}
      >
        <div className="pedido-passo-coluna">
          <EtapaDoPedido numero={2} titulo="Você e a sua igreja" />
          <CamposVoce voce={voce} aoMudar={setVoce} titulos={titulos} cpfTravado={cpfTravado} comNome={false} />
          <div className="so-computador pedido-passo-coluna">
            <AjudaDaBusca busca={busca} idDoPresido={idDoPresido} />
          </div>
        </div>
        <div className="pedido-passo-coluna pedido-passo-lado">
          <CartaoDaIgreja igreja={igreja} aoMudar={setIgreja} busca={busca} idDoPresido={idDoPresido} />
          {pareceCnpj(busca.texto) && (
            <NotaComIcone icone="cadeado">
              <span className="so-computador">
                O CNPJ só serve para achar: a lista não mostra o CNPJ de nenhuma igreja, nem para quem o digitou.
              </span>
              <span className="so-celular">O CNPJ só serve para achar: ele não aparece na lista para ninguém.</span>
            </NotaComIcone>
          )}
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
  aoEnviar: (mensagem: string) => void
}

/** "Fotografar de novo" (o documento ou a foto) ou os campos do item que voltou, e o reenvio de uma vez. */
export function CorrigirOPedido({ pessoaId, pedido, titulos, igrejas, dadosPessoa, aCorrigir, aoEnviar }: PropsCorrigir) {
  const [voce, setVoce] = useState(() => voceInicial(dadosPessoa, pedido))
  const [inicial] = useState(() => igrejaInicial(igrejas, pedido))
  const [igreja, setIgreja] = useState(inicial.igreja)
  const busca = useBuscaDeIgreja(inicial.texto)
  const idDoPresido = useId()
  const [enviando, setEnviando] = useState<string | null>(null)
  // a trava contra o segundo arquivo, da escolha até o pedido ir de novo: o que chega no meio (arrastado até o campo, sem o
  // clique) é descartado (#198). O rótulo e o campo ficam ocupados juntos, também enquanto a foto é preparada.
  const [ocupado, umaVez] = useUmaVez()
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

  /** O que falta nos campos dos outros itens que voltaram (nada, quando só o arquivo voltou). */
  const faltaNosCampos = () => (dados || igrejaTitulo ? erroDoPasso2(voce, igreja, busca, cpfTravado, dados) : null)

  /** Reenvia o pedido com o que mudou (o resto continua como foi enviado; as declarações já feitas valem). */
  async function reenviar(arquivos: { foto?: string; comprovante?: string }) {
    setErro(null)
    // pelo `falhou`, o "Enviando…" sempre solta (#200)
    const problema = faltaNosCampos()
    if (problema) return falhou(problema)
    if (dados) {
      setEnviando('Salvando os seus dados…')
      const identidade = identidadeParaGravar({ cpf: voce.cpf, nome_pai: '', nome_mae: '' }, dadosPessoa, false)
      const r = await atualizarMeusDados(pessoaId, voce.nome, voce.celular, identidade)
      if (r.erro !== null) return falhou(r.erro)
    }
    const base: DadosPedido = igrejaTitulo
      ? dadosDoPedido(voce, igreja, busca, { foto: pedido.foto_caminho, comprovante: pedido.comprovante_caminho }, true)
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
    // os campos antes do arquivo: o que falta aparece antes de ele subir, e não sobra arquivo sem uso (#200)
    const problema = faltaNosCampos()
    if (problema) return setErro(problema)
    setErro(null)
    setEnviando(tipo === 'foto' ? 'Enviando a foto…' : 'Enviando o documento…')
    const pronto = tipo === 'foto' ? await prepararFoto(escolhido) : await prepararComprovante(escolhido)
    if ('erro' in pronto) return falhou(pronto.erro)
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
          {igrejaTitulo && <CartaoDaIgreja igreja={igreja} aoMudar={setIgreja} busca={busca} idDoPresido={idDoPresido} />}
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
            className={`botao botao-largo-celular${ocupado ? ' botao-ocupado' : ''}`}
            aria-disabled={ocupado}
          >
            <Icone nome="camera" tamanho={18} />
            {enviando ??
              (arquivoQueVolta === 'foto' ? 'Tirar a foto de novo' : pedido.comprovante_caminho ? 'Fotografar de novo' : 'Fotografar o documento')}
          </label>
          <input
            id={arquivoQueVolta === 'foto' ? idFoto : idDocumento}
            className="somente-leitor"
            type="file"
            {...enquantoEnvia(ocupado)}
            accept={arquivoQueVolta === 'foto' ? 'image/*' : 'image/*,application/pdf'}
            capture={arquivoQueVolta === 'foto' ? 'user' : 'environment'}
            onChange={(e) => {
              const escolhido = e.target.files?.[0]
              e.target.value = ''
              void umaVez(() => fotografar(arquivoQueVolta, escolhido))
            }}
          />
        </>
      )}
      <Mensagem erro={erro} />
    </div>
  )
}

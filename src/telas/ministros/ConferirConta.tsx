// /ministros/:pessoaId/acesso/conta/:contaId — a secretaria confere se a conta do site é da mesma pessoa, confirma com ela e
// recebe o código para mandar (#112, tela 13.14, aprovada em 22/12/2026). Nada vem marcado, e a confirmação é pedida sempre
// (P8). O banco compara, pede cada marca de novo e recusa quem não pode (preparar_ligacao).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { Aviso, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone, type Area } from '../../componentes/Icone'
import { CabecalhoDeVolta, Chip } from '../../componentes/Telas'
import { buscarFicha, type Associado } from '../../dados/associados'
import { ok } from '../../dados/cliente'
import { prepararLigacao, type Preparo } from '../../dados/ligacoes'
import { useNaTrilha } from '../../estado/trilha'
import { useCarregar } from '../../estado/useCarregar'
import { useTelaLarga } from '../../estado/useTelaLarga'
import { useUmaVez } from '../../estado/useUmaVez'
import { numeroDoRegistro } from '../../utilitarios/formatos'
import { CAMPOS_DA_LIGACAO, mensagemDoCodigo, semConferir, type CampoDaLigacao, type Comparacao } from '../../utilitarios/ligacaoDeConta'
import { linkDoWhatsApp, numeroDoWhatsApp, telefoneFormatado } from '../../utilitarios/whatsapp'
import { PassosEmTrilho } from '../pedido/PassosDoPedido'
import { FaixaDeAviso, NotaComIcone } from '../pedido/PecasDoPedido'
import { MotivosQueImpedem } from './AcessoDoMinistro'

type Comparado = Extract<Preparo, { situacao: 'confirmar' }>
type Pronta = Extract<Preparo, { situacao: 'pronta' }>

export function ConferirConta() {
  const { pessoaId = '', contaId = '' } = useParams()
  return <Pagina key={`${pessoaId} ${contaId}`} pessoaId={pessoaId} contaId={contaId} />
}

function Pagina({ pessoaId, contaId }: { pessoaId: string; contaId: string }) {
  const [carga, recarregar] = useCarregar(async () => {
    const [ficha, preparo] = await Promise.all([buscarFicha(pessoaId), prepararLigacao(pessoaId, contaId)])
    if (ficha.erro !== null) return ficha
    if (preparo.erro !== null) return preparo
    return ok({ associado: ficha.dados?.associado ?? null, preparo: preparo.dados })
  })
  return (
    <div className="tela-nova acesso-tela">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ associado, preparo }) =>
          associado ? (
            <Passos associado={associado} contaId={contaId} preparo={preparo} />
          ) : (
            <Aviso titulo="Associado não encontrado">
              <p>O cadastro pode ter sido arquivado.</p>
            </Aviso>
          )
        }
      </MostrarCarga>
    </div>
  )
}

function Passos({ associado, contaId, preparo }: { associado: Associado; contaId: string; preparo: Preparo }) {
  const nome = associado.nome.split(' ')[0]
  useNaTrilha(`${associado.nome} › Acesso`)
  const acesso = `/ministros/${associado.pessoa_id}/acesso`
  const quem = (
    <span className="so-computador">
      {associado.nome} · nº {numeroDoRegistro(associado.numero_registro)}
    </span>
  )
  const temTelefone = numeroDoWhatsApp(associado.telefone) !== ''

  const [comparado, setComparado] = useState(preparo.situacao === 'confirmar' ? preparo : null)
  const [impedida, setImpedida] = useState(preparo.situacao === 'impedida' ? preparo.motivos : null)
  const [marcados, setMarcados] = useState<CampoDaLigacao[]>([])
  const [confirmo, setConfirmo] = useState(false)
  /** falta entregar em mãos: a ficha não tem telefone, ou a secretaria disse que ele é antigo */
  const [emMaos, setEmMaos] = useState<'sem_telefone' | 'antigo' | null>(null)
  const [pronta, setPronta] = useState<Pronta | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()

  // trocou de passo sem trocar de endereço: o título novo recebe o foco (e a tela sobe até ele)
  const titulo = useRef<HTMLHeadingElement>(null)
  const passo = impedida ? 'impedida' : pronta ? 'pronta' : (emMaos ?? 'conferir')
  const passoDeAntes = useRef(passo)
  useEffect(() => {
    if (passoDeAntes.current !== passo) titulo.current?.focus()
    passoDeAntes.current = passo
  }, [passo])

  const gerar = (entregarEmMaos: boolean) =>
    umaVez(async () => {
      setErro(null)
      const r = await prepararLigacao(associado.pessoa_id, contaId, { conferidas: marcados, confirmo, emMaos: entregarEmMaos })
      if (r.erro !== null) return setErro(r.erro)
      const { dados } = r
      if (dados.situacao === 'pronta') return setPronta(dados)
      if (dados.situacao === 'impedida') return setImpedida(dados.motivos)
      if (dados.situacao === 'em_maos') return setEmMaos('sem_telefone')
      // um dado mudou enquanto a secretaria conferia: tudo de novo, com o que está escrito agora
      setComparado(dados)
      setMarcados([])
      setConfirmo(false)
      setEmMaos(null)
      setErro('Algum dado mudou enquanto você conferia. Confira de novo.')
    })

  if (impedida || !comparado) {
    return (
      <>
        <CabecalhoDeVolta para={acesso} volta="Acesso" titulo="Esta conta não pode ser ligada agora" curto="Não pode ligar" sub={quem} refDoTitulo={titulo} />
        <section className="bloco">
          <MotivosQueImpedem motivos={impedida ?? []} />
        </section>
      </>
    )
  }

  const daConta = comparado.valores.telefone.conta
  if (pronta) {
    return (
      <>
        <CabecalhoDeVolta
          para={acesso}
          volta="Acesso"
          titulo={emMaos ? `Entregue o código para ${nome}` : `Mande o código para ${nome}`}
          curto={emMaos ? 'Entregue o código' : 'Mande o código'}
          sub={quem}
          refDoTitulo={titulo}
        />
        <Codigo pronta={pronta} nome={nome} telefone={emMaos ? null : associado.telefone} daConta={daConta} />
      </>
    )
  }

  if (emMaos) {
    const semTelefone = emMaos === 'sem_telefone'
    return (
      <>
        <CabecalhoDeVolta
          para={acesso}
          volta="Acesso"
          titulo={semTelefone ? 'Falta o telefone da ficha' : 'Entregar o código em mãos'}
          curto={semTelefone ? 'Falta o telefone' : 'Entregar em mãos'}
          sub={quem}
          refDoTitulo={titulo}
        />
        <div className="acesso-colunas">
          <section className="bloco" aria-labelledby="titulo-como-fazer">
            <FaixaDeAviso area="eventos" icone="alerta">
              <strong>{semTelefone ? `A ficha de ${nome} está sem telefone.` : `O telefone da ficha de ${nome} é antigo.`}</strong> Entregue o código em mãos.
            </FaixaDeAviso>
            <h2 id="titulo-como-fazer">Como fazer</h2>
            <PassosEmTrilho
              rotulo="Como entregar em mãos"
              passos={[
                { titulo: `Encontre ${nome}`, detalhe: 'na sede ou numa reunião do COMEP', estado: 'depois' },
                { titulo: 'Confira um documento com foto', detalhe: 'o nome e o CPF', estado: 'depois' },
                { titulo: 'Gere o código e entregue na hora', detalhe: 'ele já pode digitar no próprio celular', estado: 'depois' },
              ]}
            />
            <Mensagem erro={erro} />
            <button type="button" className="botao botao-largo-celular acesso-botao" disabled={enviando} onClick={() => void gerar(true)}>
              {enviando ? 'Gerando…' : `Estou com ${nome}: gerar o código`}
            </button>
          </section>
          <section className="bloco" aria-labelledby="titulo-por-que">
            <h2 id="titulo-por-que">Por que não mandar para a conta</h2>
            {daConta && (
              <p>
                O telefone da conta, <strong>{telefoneFormatado(daConta)}</strong>, foi escrito por quem a abriu. Ele não prova que é {nome}.
              </p>
            )}
            <p>Também não anote na ficha um telefone novo só para mandar o código. Primeiro, tenha certeza de quem está pedindo.</p>
          </section>
        </div>
      </>
    )
  }

  const diferentes = comparado.campos.filter((c) => c !== 'cpf').length
  const soONome = CAMPOS_DA_LIGACAO.every(({ campo }) => (comparado.dados[campo] === 'igual') === (campo === 'nome'))
  return (
    <>
      <CabecalhoDeVolta
        para={acesso}
        volta="Acesso"
        titulo="É a mesma pessoa?"
        sub={
          soONome || comparado.campos.includes('cpf') ? undefined : (
            <span className="so-computador">
              {diferentes === 0 ? 'Confirme' : `Confira ${diferentes === 1 ? 'o dado diferente' : `os ${diferentes} dados diferentes`} e confirme`} com {nome}. Só depois o código sai.
            </span>
          )
        }
        refDoTitulo={titulo}
      />
      <Conferir
        comparado={comparado}
        nome={nome}
        soONome={soONome}
        temTelefone={temTelefone}
        marcados={marcados}
        marcar={(campo, sim) => setMarcados((antes) => (sim ? [...antes.filter((c) => c !== campo), campo] : antes.filter((c) => c !== campo)))}
        confirmo={confirmo}
        confirmar={setConfirmo}
        erro={erro}
        enviando={enviando}
        gerar={() => void gerar(false)}
        emMaos={() => setEmMaos('antigo')}
      />
    </>
  )
}

function Conferir({
  comparado: { campos, dados, valores },
  nome,
  soONome,
  temTelefone,
  marcados,
  marcar,
  confirmo,
  confirmar,
  erro,
  enviando,
  gerar,
  emMaos,
}: {
  comparado: Comparado
  nome: string
  soONome: boolean
  temTelefone: boolean
  marcados: CampoDaLigacao[]
  marcar: (campo: CampoDaLigacao, sim: boolean) => void
  confirmo: boolean
  confirmar: (sim: boolean) => void
  erro: string | null
  enviando: boolean
  gerar: () => void
  emMaos: () => void
}) {
  const larga = useTelaLarga()
  // o CPF diferente não tem marca na lista: a do aviso forte vale por ele
  const cpfDifere = campos.includes('cpf')
  const aMarcar: CampoDaLigacao[] = campos.filter((c) => c !== 'cpf')
  const faltam = aMarcar.filter((c) => !marcados.includes(c)).length + (confirmo ? 0 : 1)
  const oQueFalta =
    faltam === 0
      ? ''
      : faltam === 1 && !confirmo
        ? cpfDifere
          ? ' · falta o CPF'
          : ' · falta confirmar'
        : ` · ${faltam === 1 ? 'falta' : 'faltam'} ${faltam}${larga ? (faltam === 1 ? ' marca' : ' marcas') : ''}`

  function confirmarCom(sim: boolean) {
    confirmar(sim)
    if (cpfDifere) marcar('cpf', sim)
  }
  const escrito = (campo: CampoDaLigacao, lado: 'ficha' | 'conta') => {
    const valor = valores[campo][lado]
    return (valor && campo === 'telefone' ? telefoneFormatado(valor) : valor) || <span className="em-branco">em branco</span>
  }
  const marca = (campo: CampoDaLigacao, nomeDoCampo: string) => {
    const marcado = marcados.includes(campo)
    return (
      <label className={marcado ? 'caixa-marcar conferi' : 'caixa-marcar conferi falta-conferir'}>
        <input type="checkbox" checked={marcado} disabled={enviando} onChange={(e) => marcar(campo, e.target.checked)} />
        <span>
          {marcado ? 'Conferi' : 'Marque ao conferir'}
          <span className="somente-leitor">: {nomeDoCampo}</span>
        </span>
      </label>
    )
  }
  const aviso = (
    <AvisoForte
      area={cpfDifere ? 'pessoas' : 'eventos'}
      titulo={
        cpfDifere
          ? 'O CPF é diferente. Quase sempre é outra pessoa.'
          : soONome
            ? `Só o nome é igual. Isso não prova que é ${nome}.`
            : larga
              ? `Confirme com ${nome} antes de gerar o código`
              : `Confirme com ${nome}`
      }
      marca={
        cpfDifere
          ? `Falei com ${nome}, pelo telefone da ficha ou pessoalmente: conferi o CPF, e esta conta é dele.`
          : `Falei com ${nome}, pelo telefone da ficha ou pessoalmente, e ele confirmou que esta conta é dele.`
      }
      marcado={confirmo}
      desligado={enviando}
      aoMarcar={confirmarCom}
    >
      {cpfDifere ? (
        <>
          {!larga && (
            <>
              Na ficha: <strong>{valores.cpf.ficha}</strong>
              <br />
              Na conta: <strong>{valores.cpf.conta}</strong>
              <br />
            </>
          )}
          {temTelefone ? `Fale com ${nome} pelo telefone da ficha` : `Fale com ${nome} pessoalmente`} e peça o CPF dele. Se o errado for o da ficha, corrija a ficha só depois que ele digitar o código: antes, o sistema não aceita o mesmo CPF em dois cadastros.
        </>
      ) : (
        <ComoConfirmar dados={dados} email={valores.email.conta} nome={nome} soONome={soONome} temTelefone={temTelefone} larga={larga} />
      )}
    </AvisoForte>
  )
  const botao = (
    <button type="button" className={faltam > 0 ? 'botao botao-largo-celular botao-falta' : 'botao botao-largo-celular'} disabled={faltam > 0 || enviando} onClick={gerar}>
      {enviando ? 'Ligando…' : `Ligar e gerar o código${oQueFalta}`}
    </button>
  )
  // o telefone antigo (P4): só depois das mesmas marcas
  const antigo = faltam === 0 && temTelefone && (
    <button type="button" className="botao-texto acesso-antigo" disabled={enviando} onClick={emMaos}>
      O telefone da ficha é antigo: entregar em mãos
    </button>
  )
  const comDica = !soONome && !cpfDifere
  const dica = comDica && <p className="acesso-dica">Não é a mesma pessoa? Volte: nada muda.</p>

  if (!larga) {
    const daLista = CAMPOS_DA_LIGACAO.filter(({ campo }) => !campos.includes(campo))
    return (
      <>
        {CAMPOS_DA_LIGACAO.filter(({ campo }) => aMarcar.includes(campo)).map(({ campo, nome: rotulo }) => (
          <section key={campo} className={marcados.includes(campo) ? 'bloco dado-diferente' : 'bloco dado-diferente falta'} aria-label={rotulo}>
            <strong>{rotulo}</strong>
            <dl>
              <dt>Na ficha</dt>
              <dd>{escrito(campo, 'ficha')}</dd>
              <dt>Na conta</dt>
              <dd>{escrito(campo, 'conta')}</dd>
            </dl>
            {marca(campo, rotulo)}
          </section>
        ))}
        {aviso}
        <Mensagem erro={erro} />
        {botao}
        {antigo}
        {dica}
        <section className="bloco" aria-labelledby="titulo-outros">
          <h2 id="titulo-outros">{soONome ? 'Os dados, um por um' : 'Os outros dados'}</h2>
          <ul className="outros-dados">
            {daLista.map(({ campo, nome: rotulo }) => (
              <li key={campo}>
                <span>
                  <span className="outros-dados-rotulo">{rotulo}</span>
                  <span>{escrito(campo, dados[campo] === 'so_na_conta' ? 'conta' : 'ficha')}</span>
                </span>
                <Comparada situacao={dados[campo]} />
              </li>
            ))}
          </ul>
        </section>
      </>
    )
  }

  const naTabela = cpfDifere ? [...CAMPOS_DA_LIGACAO].sort((a, b) => Number(b.campo === 'cpf') - Number(a.campo === 'cpf')) : CAMPOS_DA_LIGACAO
  const tabela = (
    <div className="bloco tabela-da-conta">
      <table>
        <thead>
          <tr>
            <th scope="col">
              <span className="somente-leitor">O dado</span>
            </th>
            <th scope="col">Na ficha da secretaria (é a que fica)</th>
            <th scope="col">Na conta do site</th>
            <th scope="col">
              <span className="somente-leitor">A comparação</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {naTabela.map(({ campo, nome: rotulo }) => (
            <tr key={campo}>
              <th scope="row">{rotulo}</th>
              <td>{escrito(campo, 'ficha')}</td>
              <td>{escrito(campo, 'conta')}</td>
              <td>{aMarcar.includes(campo) ? marca(campo, rotulo) : <Comparada situacao={dados[campo]} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
  return (
    <>
      {comDica ? tabela : aviso}
      {comDica ? aviso : tabela}
      <Mensagem erro={erro} />
      <div className="acoes acesso-gerar">
        {botao}
        {antigo}
        {dica}
      </div>
      {comDica && (
        <NotaComIcone icone="texto">
          Depois de ligar, fica valendo a ficha da secretaria. Da conta, só o e-mail passa, porque é com ele que {nome} entra. Depois que ele digitar o código, você pode anotar na ficha o que está só na conta. O CPF, peça a ele.
        </NotaComIcone>
      )}
    </>
  )
}

const NOME_DA_COMPARACAO: Record<Comparacao[CampoDaLigacao], [Area, string]> = {
  igual: ['financas', 'Igual'],
  difere: ['pessoas', 'Diferente'],
  so_na_conta: ['assembleias', 'Só na conta'],
  so_no_cadastro: ['assembleias', 'Só na ficha'],
  vazio: ['assembleias', 'Em branco'],
}

function Comparada({ situacao }: { situacao: Comparacao[CampoDaLigacao] }) {
  const [area, texto] = NOME_DA_COMPARACAO[situacao]
  return <Chip area={area}>{texto}</Chip>
}

/** O texto da confirmação: o que não deu para conferir, e a pergunta do e-mail da conta. */
function ComoConfirmar({ dados, email, nome, soONome, temTelefone, larga }: { dados: Comparacao; email: string | null; nome: string; soONome: boolean; temTelefone: boolean; larga: boolean }) {
  const faltou = semConferir(dados, true)
  const temDeSer = email && (
    <>
      {' '}
      Tem de ser <strong>{email}</strong>.
    </>
  )
  const pergunte = `${temTelefone ? 'Ligue para o telefone da ficha e pergunte' : `Pergunte a ${nome}, pessoalmente,`} com que e-mail ele abriu a conta.`
  if (soONome) {
    return (
      <>
        {faltou && (
          <>
            <strong>Não deu para conferir:</strong> {faltou}.{' '}
          </>
        )}
        {pergunte}
        {temDeSer}
      </>
    )
  }
  if (!larga) {
    return (
      <>
        Mesmo o que é igual foi escrito por quem abriu a conta.{' '}
        {faltou && (
          <>
            <strong>Sem conferir:</strong> {semConferir(dados, false)}.{' '}
          </>
        )}
        {email ? (
          <>
            Pergunte a {nome} o e-mail da conta: <strong>{email}</strong>.
          </>
        ) : (
          pergunte
        )}
      </>
    )
  }
  const semPar = Object.values(dados).filter((s) => s !== 'igual' && s !== 'difere')
  return (
    <>
      Tudo o que está na conta, <strong>mesmo o que é igual</strong>, foi escrito por quem a abriu.{' '}
      {faltou && (
        <>
          {faltou.replace('o', 'O')} <strong>não deu para conferir</strong>
          {semPar.every((s) => s === 'so_na_conta') ? `: a ficha não ${semPar.length === 1 ? 'o' : 'os'} tem. ` : ': falta na ficha ou na conta. '}
        </>
      )}
      {pergunte}
      {temDeSer}
    </>
  )
}

/** A confirmação que é pedida sempre: a caixa com a borda, o motivo e a marca. */
function AvisoForte({
  area,
  titulo,
  marca,
  marcado,
  desligado,
  aoMarcar,
  children,
}: {
  area: Area
  titulo: string
  marca: string
  marcado: boolean
  desligado: boolean
  aoMarcar: (sim: boolean) => void
  children: ReactNode
}) {
  return (
    <section className={`aviso-forte area-${area}`} aria-label={titulo}>
      <h2>
        <Icone nome="alerta" tamanho={21} traco={2.4} />
        {titulo}
      </h2>
      <p>{children}</p>
      <label className="caixa-marcar">
        <input type="checkbox" checked={marcado} disabled={desligado} onChange={(e) => aoMarcar(e.target.checked)} />
        <strong>{marca}</strong>
      </label>
    </section>
  )
}

/** O código, que só aparece agora. Sem `telefone`, é entregue em mãos. */
function Codigo({ pronta: { codigo, expira_em }, nome, telefone, daConta }: { pronta: Pronta; nome: string; telefone: string | null; daConta: string | null }) {
  const [copiou, setCopiou] = useState<boolean | null>(null)
  const mensagem = mensagemDoCodigo(codigo, expira_em)
  const [antes, depois] = mensagem.split(codigo)
  const outroNaConta = daConta && numeroDoWhatsApp(daConta) !== numeroDoWhatsApp(telefone) ? telefoneFormatado(daConta) : null

  async function copiar() {
    try {
      await navigator.clipboard.writeText(mensagem)
      setCopiou(true)
    } catch {
      setCopiou(false)
    }
  }

  return (
    <div className="acesso-colunas acesso-colunas-codigo">
      <section className="bloco" aria-label="O código">
        <FaixaDeAviso area="financas" icone="check">
          <strong>A conta está preparada.</strong> Só falta {nome} digitar este código, com a conta dele aberta.
        </FaixaDeAviso>
        <p className="codigo codigo-da-conta">{codigo}</p>
        {telefone ? (
          <>
            <p className="codigo-para">
              Mande para o telefone da ficha:
              <strong>{telefoneFormatado(telefone)}</strong>
            </p>
            <div className="acoes">
              <a className="botao botao-largo-celular acesso-botao" href={linkDoWhatsApp(telefone, mensagem)} target="_blank" rel="noreferrer">
                <Icone nome="aparelho" tamanho={18} />
                Enviar pelo WhatsApp
              </a>
              <button type="button" className="botao botao-secundario botao-largo-celular acesso-botao" onClick={() => void copiar()}>
                {copiou ? 'Mensagem copiada' : 'Copiar a mensagem'}
              </button>
            </div>
            {copiou === false && <Mensagem erro="Não deu para copiar. Selecione o texto da mensagem e copie." />}
          </>
        ) : (
          <p className="codigo-para">
            Entregue agora, com {nome} na sua frente:
            <strong>ele já pode digitar no próprio celular</strong>
          </p>
        )}
        <ul className="linhas-com-icone">
          <li>
            <Icone nome="alerta" tamanho={18} />
            <span>
              <strong>Não mande para {outroNaConta ? 'o telefone da conta' : 'outro telefone'}</strong>
              {outroNaConta && (
                <>
                  , <span className="telefone-inteiro">{outroNaConta}</span>
                </>
              )}
              . Se a conta for de outra pessoa, ela entraria na ficha de {nome}.
            </span>
          </li>
        </ul>
      </section>
      <div className="acesso-lado">
        {telefone && (
          <section className="bloco" aria-labelledby="titulo-mensagem">
            <h2 id="titulo-mensagem">A mensagem</h2>
            <p className="mensagem-do-codigo">
              {antes}
              <strong>{codigo}</strong>
              {depois}
            </p>
          </section>
        )}
        <section className="bloco" aria-label="Sobre o código">
          <ul className="linhas-com-icone">
            <li>
              <Icone nome="olho" tamanho={18} />
              <span>O código aparece só agora. Saiu desta tela sem {telefone ? 'mandar' : 'entregar'}? Gere outro.</span>
            </li>
            <li>
              <Icone nome="relogio" tamanho={18} />
              <span>Vale 7 dias. Gerar outro cancela este.</span>
            </li>
            <li>
              <Icone nome="cadeado" tamanho={18} />
              <span>Só funciona na conta que você ligou. Em outra, não abre nada.</span>
            </li>
            <li>
              <Icone nome="alerta" tamanho={18} />
              <span>
                <strong>Ligou a conta errada?</strong> Na aba Acesso da ficha, toque em "Desistir desta ligação". O código para de valer na hora.
              </span>
            </li>
          </ul>
        </section>
      </div>
    </div>
  )
}

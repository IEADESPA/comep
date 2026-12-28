import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Aviso, BotaoConfirmar, Mensagem, MostrarCarga, ParteQueFaltou } from '../../componentes/Basicos'
import { CamposIdentidade } from '../../componentes/CamposIdentidade'
import { GerarCodigo } from '../../componentes/GerarCodigo'
import { JanelaLiberarDigital } from '../../componentes/LiberarDigital'
import { Icone } from '../../componentes/Icone'
import { BotaoFoto, FotoDaPessoa } from '../../componentes/FotoDaPessoa'
import { emBreve } from '../../componentes/menu'
import { NotasNaFicha } from '../../componentes/NotasDaSecretaria'
import { PendenciasCredencial } from '../../componentes/PendenciasCredencial'
import { AbasDaTela, Chip, type Aba } from '../../componentes/Telas'
import {
  arquivarAssociado,
  atualizarContato,
  buscarFicha,
  definirPastorPresidente,
  mudarIgreja,
  NOME_DA_FORMA_ADMISSAO,
  NOME_DA_SITUACAO,
  registrarTitulo,
  SUGESTOES_FUNCAO,
  suspensaoDoTitulo,
  type FichaAssociado,
  type SuspensaoDoTitulo,
} from '../../dados/associados'
import { listarIgrejas, listarTitulos, type Igreja, type Titulo } from '../../dados/cadastros'
import { ok } from '../../dados/cliente'
import { formatarReais, listarValores, NOME_DA_CATEGORIA, type ValorContribuicao } from '../../dados/configuracoes'
import { dadosCredenciais } from '../../dados/credencial'
import { registrarDesligamento } from '../../dados/encontros'
import { situacaoDasDigitais } from '../../dados/digital'
import { situacaoDe, type SituacaoContribuicao } from '../../dados/financeiro'
import { igrejaALigarDe, type MinistroALigar } from '../../dados/ministrosALigar'
import { fotoDoCadastro } from '../../dados/portal'
import { useSessao } from '../../estado/contexto'
import { buscasDoBloco } from '../../estado/resumos'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { formatarData, formatarDiaEHora, hojeIso, numeroDoRegistro } from '../../utilitarios/formatos'
import { erroDaIdentidade, identidadeInicial, identidadeParaGravar } from '../../utilitarios/identidade'
import { TAMANHO_DO_NOME, TAMANHO_DO_TELEFONE } from '../../utilitarios/textoLimpo'
import { CredencialNaTela, SituacaoAgora } from '../credencial/Credenciais'
import { MioloEmBreve } from '../Simples'
import { formatarDesde } from '../../utilitarios/desdeDoTitulo'
import { regularizacaoNaFicha } from '../../utilitarios/ministroEmRegularizacao'
import { FalarPeloWhatsApp } from './FalarPeloWhatsApp'
import { funcaoSemRepetir } from '../../utilitarios/funcaoNoVinculo'

// Ministros e inscrições › a ficha do ministro (aprovada em 18/11/2026: a ficha em abas, no mesmo formato do Meu perfil).
// Abas com endereço próprio: Dados (/ministros/:id), Igreja, Título, Contribuição, Credencial, Acesso e Situação.

const ABAS = (id: string): Aba[] => [
  { para: `/ministros/${id}`, nome: 'Dados' },
  { para: `/ministros/${id}/igreja`, nome: 'Igreja' },
  { para: `/ministros/${id}/titulo`, nome: 'Título' },
  { para: `/ministros/${id}/contribuicao`, nome: 'Contribuição', curto: 'Contrib.' },
  { para: `/ministros/${id}/credencial`, nome: 'Credencial' },
  { para: `/ministros/${id}/acesso`, nome: 'Acesso' },
  { para: `/ministros/${id}/situacao`, nome: 'Situação' },
]

/** /ministros/:pessoaId e /ministros/:pessoaId/:aba — remonta a tela ao trocar de pessoa */
export function DetalheMinistro() {
  const { pessoaId, aba = 'dados' } = useParams()
  return <Ficha key={pessoaId} pessoaId={pessoaId ?? ''} aba={aba} />
}

type DadosTela = {
  ficha: FichaAssociado | null
  /** o caminho da foto do cadastro (null = ainda não tem) */
  foto: string | null
  titulos: Titulo[]
  igrejas: Igreja[]
  valores: ValorContribuicao[]
  /** null: não está na lista das contribuições, ou a leitura falhou (o `falta` avisa) */
  situacao: SituacaoContribuicao | null
  falta: { faltou: string[]; erro: string }
  /** "em regularização": a igreja que ele escreveu e o prazo (só a secretaria e a presidência leem) */
  aLigar: MinistroALigar | null
  /** o título suspenso pela igreja (null = não está suspenso) */
  suspensao: SuspensaoDoTitulo | null
}

type Retorno = { sucesso?: string; erro?: string }

function Ficha({ pessoaId, aba }: { pessoaId: string; aba: string }) {
  const location = useLocation()
  const [retorno, setRetorno] = useState<Retorno>({
    sucesso: (location.state as { mensagem?: string } | null)?.mensagem,
  })
  // trocou de aba: a mensagem da aba anterior não vale mais
  const [abaDaMensagem, setAbaDaMensagem] = useState(aba)
  const mensagem = abaDaMensagem === aba ? retorno : {}
  // "Falar pelo WhatsApp" (parte 11): abre embaixo do alto da ficha, em qualquer aba
  const [falar, setFalar] = useState(false)
  const [carga, recarregar] = useCarregar(async () => {
    const { buscar, falta } = buscasDoBloco()
    const [ficha, titulos, igrejas, valores, situacao, aLigar, suspensao, foto] = await Promise.all([
      buscarFicha(pessoaId),
      listarTitulos(),
      listarIgrejas(),
      listarValores(),
      buscar(true, 'a situação da contribuição', () => situacaoDe(pessoaId)),
      igrejaALigarDe(pessoaId),
      suspensaoDoTitulo(pessoaId),
      fotoDoCadastro(pessoaId),
    ])
    if (ficha.erro !== null) return ficha
    if (titulos.erro !== null) return titulos
    if (igrejas.erro !== null) return igrejas
    if (valores.erro !== null) return valores
    // a suspensão não pode sumir da tela sem aviso: se a leitura falha, a ficha mostra o erro e o "Tentar de novo"
    // (na recarga, o aviso de que a tela não se atualizou)
    if (suspensao.erro !== null) return suspensao
    if (foto.erro !== null) return foto
    return ok<DadosTela>({
      ficha: ficha.dados,
      foto: foto.dados,
      titulos: titulos.dados,
      igrejas: igrejas.dados,
      valores: valores.dados.vigentes,
      situacao,
      falta: falta(),
      aLigar: aLigar.erro === null ? aLigar.dados : null,
      suspensao: suspensao.dados,
    })
  }, { manterNaFalhaDaRecarga: true })

  /**
   * Depois de cada ação no banco: mostra o resultado e recarrega a ficha, também quando o banco recusa (o dado pode
   * ter mudado por outro caminho, como o título que a igreja suspendeu depois de a ficha abrir). O que foi digitado
   * fica: a recarga mantém a ficha na tela, e, se ela falhar (sem conexão), o aviso aparece em cima, sem trocar a
   * ficha. O erro conferido na própria tela, antes de ir ao banco, não recarrega (`recarregar: false`).
   */
  function concluir(r: { erro: string | null }, sucesso: string, { recarregar: buscarDeNovo = true } = {}) {
    setRetorno(r.erro ? { erro: r.erro } : { sucesso })
    setAbaDaMensagem(aba)
    if (buscarDeNovo) recarregar()
    return !r.erro
  }

  return (
    <div className="tela-nova">
      <p className="trilha">
        <Link to="/ministros">← Ministros</Link>
      </p>
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ ficha, foto, titulos, igrejas, valores, situacao, falta, aLigar, suspensao }) =>
          !ficha ? (
            <Aviso titulo="Associado não encontrado">
              <p>O cadastro pode ter sido arquivado.</p>
            </Aviso>
          ) : (
            <>
              <CabecalhoFicha
                ficha={ficha}
                foto={foto}
                situacao={situacao}
                aLigar={aLigar}
                falar={falar}
                aoFalar={() => setFalar((f) => !f)}
                concluir={concluir}
              />
              <ParteQueFaltou {...falta} recarregar={recarregar} />
              {falar && <FalarPeloWhatsApp ficha={ficha} situacao={situacao} />}
              <AbasDaTela rotulo="Partes da ficha" abas={ABAS(pessoaId)} />
              <Mensagem sucesso={mensagem.sucesso} erro={mensagem.erro} />
              {aba === 'igreja' ? (
                <Igrejas ficha={ficha} igrejas={igrejas} concluir={concluir} />
              ) : aba === 'titulo' ? (
                <Titulos ficha={ficha} titulos={titulos} suspensao={suspensao} concluir={concluir} />
              ) : aba === 'contribuicao' ? (
                <Contribuicao ficha={ficha} valores={valores} situacao={situacao} semResposta={falta.faltou.length > 0} />
              ) : aba === 'credencial' ? (
                emBreve('/credenciais') ? <CredencialEmBreve /> : <AbaCredencial pessoaId={pessoaId} />
              ) : aba === 'acesso' ? (
                <AbaAcesso ficha={ficha} />
              ) : aba === 'situacao' ? (
                <AbaSituacao ficha={ficha} concluir={concluir} />
              ) : (
                <>
                  <Dados ficha={ficha} concluir={concluir} />
                  <PendenciasCredencial pendencias={ficha.pendencias} verEm={`/ministros/${pessoaId}/credencial`} enviarFotoEm={`/ministros/${pessoaId}#foto`} />
                </>
              )}
            </>
          )
        }
      </MostrarCarga>
    </div>
  )
}

type PropsConteudo = {
  ficha: FichaAssociado
  titulos: Titulo[]
  igrejas: Igreja[]
  valores: ValorContribuicao[]
  situacao: SituacaoContribuicao | null
  concluir: (r: { erro: string | null }, sucesso: string, opcoes?: { recarregar?: boolean }) => boolean
}

/** O alto da ficha: a foto (ou as iniciais) com o botão que a envia, o nome e as etiquetas (em dia, título, nº, pastor presidente…). */
function CabecalhoFicha({
  ficha,
  foto,
  situacao,
  aLigar,
  falar,
  aoFalar,
  concluir,
}: Pick<PropsConteudo, 'ficha' | 'situacao' | 'concluir'> & {
  foto: string | null
  aLigar: MinistroALigar | null
  falar: boolean
  aoFalar: () => void
}) {
  const { associado } = ficha
  return (
    <section className="bloco cabecalho-ficha" aria-label="O ministro">
      <FotoDaPessoa caminho={foto} nome={associado.nome} largura={64} alt={`Foto de ${associado.nome}`} />
      <div className="cabecalho-ficha-texto">
        <span className="cabecalho-ficha-modulo">Ministros e inscrições › Ficha do ministro</span>
        <h1>{associado.nome}</h1>
        <span className="chips">
          {associado.situacao !== 'ativo' ? (
            <Chip area="assembleias">{NOME_DA_SITUACAO[associado.situacao]}</Chip>
          ) : associado.jubilado ? (
            <Chip area="assembleias">Jubilado</Chip>
          ) : (
            situacao && (situacao.em_dia ? <Chip area="financas">Em dia</Chip> : <Chip area="pessoas">Em atraso</Chip>)
          )}
          {associado.titulo && <Chip area="assembleias">{associado.titulo}</Chip>}
          <Chip area="pessoas">Nº {numeroDoRegistro(associado.numero_registro)}</Chip>
          {associado.pastor_presidente && <Chip area="pessoas">Presidente da igreja</Chip>}
          {!associado.tem_login && <Chip area="eventos">Sem login</Chip>}
          {aLigar && <Chip area="eventos">Em regularização</Chip>}
        </span>
        {aLigar && <span className="detalhe">{regularizacaoNaFicha(aLigar)}</span>}
      </div>
      <span className="cabecalho-ficha-acoes">
        {aLigar && (
          <Link to={`/ministros/${associado.pessoa_id}/ligar`} className="botao">
            <Icone nome="igreja" tamanho={18} />
            Ligar a uma igreja
          </Link>
        )}
        {/* a foto é para a credencial: só de associado ativo (o banco também recusa a do desligado e a do falecido) */}
        {associado.situacao === 'ativo' && (
          <BotaoFoto pessoaId={associado.pessoa_id} propria={false} temFoto={foto !== null} concluir={concluir} />
        )}
        <button type="button" className="botao botao-secundario" aria-expanded={falar} onClick={aoFalar}>
          <Icone nome="conversa" tamanho={18} />
          {falar ? 'Fechar a conversa' : 'Falar pelo WhatsApp'}
        </button>
      </span>
    </section>
  )
}

/** Aba "Dados": nome, telefone, e-mail, CPF e filiação (vão na credencial). */
function Dados({ ficha, concluir }: Pick<PropsConteudo, 'ficha' | 'concluir'>) {
  const { associado } = ficha
  const [nome, setNome] = useState(associado.nome)
  const [telefone, setTelefone] = useState(associado.telefone ?? '')
  const [email, setEmail] = useState(associado.email ?? '')
  const [identidade, setIdentidade] = useState(identidadeInicial(ficha.identidade))
  const [enviando, setEnviando] = useState(false)

  async function salvar() {
    const erro = erroDaIdentidade(identidade, false)
    if (erro) return concluir({ erro }, '', { recarregar: false })
    setEnviando(true)
    // Quem já tem login usa o e-mail do próprio login; só se corrige o de quem ainda não tem.
    const r = await atualizarContato(
      associado.pessoa_id,
      { nome, telefone, ...(associado.tem_login ? {} : { email }) },
      identidadeParaGravar(identidade, ficha.identidade, true),
    )
    setEnviando(false)
    concluir(r, 'Dados salvos.')
  }

  return (
    <section className="aba-conteudo" aria-labelledby="titulo-dados">
      <h2 id="titulo-dados" className="somente-leitor">
        Dados pessoais
      </h2>
      <form
        aria-labelledby="titulo-dados"
        onSubmit={(e) => {
          e.preventDefault()
          void salvar()
        }}
      >
        <div className="grade-form">
          <label className="largura-total">
            Nome completo *
            <input required maxLength={TAMANHO_DO_NOME} value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
          <label>
            Telefone (WhatsApp)
            <input type="tel" maxLength={TAMANHO_DO_TELEFONE} value={telefone} onChange={(e) => setTelefone(e.target.value)} />
          </label>
          <label>
            E-mail
            <input type="email" value={email} disabled={associado.tem_login} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <CamposIdentidade valor={identidade} gravada={ficha.identidade} aoMudar={setIdentidade} livre />
        </div>
        {associado.tem_login && <p className="detalhe">O e-mail é o do login: só a própria pessoa o usa.</p>}
        <div className="acoes">
          <button type="submit" className="botao" disabled={enviando}>
            Salvar
          </button>
        </div>
      </form>
    </section>
  )
}

/** A aba "Credencial" segue o módulo Credenciais: enquanto ele não abrir (src/componentes/menu.ts), só o "Em breve". */
function CredencialEmBreve() {
  return (
    <section className="bloco em-breve-cartao" aria-label="Credencial: em breve">
      <MioloEmBreve
        area="pessoas"
        icone="credencial"
        nome="Credencial"
        titulo="h2"
        frase="Esta parte do sistema está sendo preparada e chega numa próxima atualização."
      />
    </section>
  )
}

/** Aba "Credencial": a credencial digital (frente e verso), a situação e os atalhos para imprimir e emitir outra. */
function AbaCredencial({ pessoaId }: { pessoaId: string }) {
  const [carga, recarregar] = useCarregar(() => dadosCredenciais([pessoaId]))
  return (
    <MostrarCarga carga={carga} recarregar={recarregar}>
      {(pacote) => {
        const c = pacote.credenciais[0]
        if (!c) {
          return (
            <Aviso titulo="Sem credencial">
              <p>A credencial é do associado ativo.</p>
            </Aviso>
          )
        }
        return (
          <div className="aba-conteudo">
            <CredencialNaTela pacote={pacote} c={c} />
            <div className="acoes">
              <Link className="botao botao-com-icone" to={`/credenciais/imprimir?p=${c.pessoa_id}`}>
                <Icone nome="imprimir" tamanho={18} />
                Imprimir
              </Link>
              <Link className="botao botao-secundario" to={`/credenciais/${c.pessoa_id}`}>
                Gerar nova (perda ou roubo)
              </Link>
            </div>
            <SituacaoAgora c={c} />
            <PendenciasCredencial pendencias={c.pendencias} enviarFotoEm={`/ministros/${pessoaId}#foto`} />
          </div>
        )
      }}
    </MostrarCarga>
  )
}

/** Aba "Acesso": o login no sistema e o código de primeiro acesso (ou de nova senha). */
function AbaAcesso({ ficha }: Pick<PropsConteudo, 'ficha'>) {
  const { associado } = ficha
  return (
    <div className="dois-blocos">
      <section className="bloco" aria-labelledby="titulo-login">
        <h2 id="titulo-login">Login no sistema</h2>
        <span className="chips">
          {associado.tem_login ? <Chip area="financas">Tem acesso</Chip> : <Chip area="eventos">Ainda sem login</Chip>}
        </span>
        <dl className="definicoes">
          <dt>E-mail</dt>
          <dd>{associado.email || 'Não informado'}</dd>
          <dt>Telefone</dt>
          <dd>{associado.telefone || 'Não informado'}</dd>
        </dl>
        <p className="detalhe">
          {associado.tem_login
            ? 'Esqueceu a senha? Gere um código de nova senha e entregue a ele (vale por 7 dias).'
            : 'Ainda não entrou no sistema? Gere um código de primeiro acesso e entregue a ele (vale por 7 dias).'}
        </p>
        <GerarCodigo pessoaId={associado.pessoa_id} nome={associado.nome} temLogin={associado.tem_login} telefone={associado.telefone} />
      </section>
      <section className="bloco" aria-labelledby="titulo-perfis">
        <h2 id="titulo-perfis">Perfis de acesso</h2>
        <p>
          Todo associado ativo tem o perfil <strong>Ministro</strong>
          {associado.pastor_presidente && (
            <>
              {' '}
              e, como presidente da igreja, o de <strong>Presidente de igreja</strong>
            </>
          )}
          .
        </p>
        <p className="detalhe">Os perfis da diretoria (secretaria, tesouraria…) a presidência concede em Administração › Perfis de acesso.</p>
      </section>
      <DigitalNaFicha pessoa={{ id: associado.pessoa_id, nome: associado.nome }} />
    </div>
  )
}

/** A digital na ficha (#99, tela 23.10): se cadastrou e o "Perdeu o celular?", para a secretaria e a presidência. */
function DigitalNaFicha({ pessoa }: { pessoa: { id: string; nome: string } }) {
  const { estado } = useSessao()
  const conta = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta : null
  const vejo = Boolean(conta?.digital?.ligada && conta.perfis.some((p) => p === 'secretaria' || p === 'presidencia'))
  const [carga, recarregar] = useCarregar(() => (vejo ? situacaoDasDigitais([pessoa.id]) : Promise.resolve(ok([]))))
  const [liberando, setLiberando] = useState(false)
  const [sucesso, setSucesso] = useState<string | null>(null)
  if (!vejo) return null
  return (
    <section className="bloco" aria-labelledby="titulo-digital-ficha">
      <h2 id="titulo-digital-ficha">A digital ou o rosto</h2>
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {([s]) =>
          s && (
            <>
              <span className="chips">
                {s.cadastrada ? <Chip area="financas">Cadastrada</Chip> : s.obrigatoria ? <Chip area="eventos">Falta</Chip> : <Chip area="assembleias">Opcional</Chip>}
              </span>
              {s.posso_liberar && (
                <div className="digital-acoes">
                  <button type="button" className="botao botao-secundario" onClick={() => setLiberando(true)}>
                    Perdeu o celular?
                  </button>
                </div>
              )}
              {s.cadastrada && !s.posso_liberar && pessoa.id !== conta?.pessoaId && (
                <p className="detalhe">Perdeu o celular? A digital de quem é da presidência, só outra pessoa da presidência libera.</p>
              )}
            </>
          )
        }
      </MostrarCarga>
      <Mensagem sucesso={sucesso} />
      {liberando && (
        <JanelaLiberarDigital
          pessoa={pessoa}
          aoFechar={() => setLiberando(false)}
          aoLiberar={(mensagem) => {
            setLiberando(false)
            setSucesso(mensagem)
            recarregar()
          }}
        />
      )}
    </section>
  )
}

/**
 * Aba "Situação": a admissão, o desligamento (Art. 8º), o recado e a anotação interna da secretaria (rodada 38, 13.11) e
 * o arquivamento de cadastro feito por engano.
 */
function AbaSituacao({ ficha, concluir }: Pick<PropsConteudo, 'ficha' | 'concluir'>) {
  const navigate = useNavigate()
  const { associado } = ficha

  async function arquivar() {
    const r = await arquivarAssociado(associado.id)
    if (r.erro !== null) {
      concluir(r, '')
      return
    }
    navigate('/ministros', { replace: true, state: { mensagem: `Cadastro de ${associado.nome} arquivado.` } })
  }

  return (
    <div className="aba-conteudo">
      <div className="dois-blocos">
        <section className="bloco" aria-labelledby="titulo-admissao">
          <h2 id="titulo-admissao">Admissão no COMEP</h2>
          <dl className="definicoes">
            <dt>Situação</dt>
            <dd>{NOME_DA_SITUACAO[associado.situacao]}</dd>
            <dt>Forma</dt>
            <dd>{NOME_DA_FORMA_ADMISSAO[associado.forma_admissao]}</dd>
            <dt>Associado desde</dt>
            <dd>{formatarData(associado.admitido_em) || 'Não informado'}</dd>
            {associado.assembleia_data && (
              <>
                <dt>Assembleia</dt>
                <dd>
                  {formatarData(associado.assembleia_data)}
                  {associado.assembleia_ata && ` — ${associado.assembleia_ata}`}
                </dd>
              </>
            )}
            <dt>Jubilado</dt>
            <dd>{associado.jubilado ? 'sim' : 'não'}</dd>
            {associado.observacoes && (
              <>
                <dt>Observações</dt>
                <dd>{associado.observacoes}</dd>
              </>
            )}
          </dl>
        </section>
        <Desligamento ficha={ficha} concluir={concluir} />
      </div>

      <NotasNaFicha pessoaId={associado.pessoa_id} />

      <section className="painel painel-perigo">
        <h2>Arquivar cadastro</h2>
        <p className="detalhe">
          Só para cadastro feito <strong>por engano</strong> (pessoa duplicada ou errada). Desligamento e falecimento ficam em
          "Desligamento" (Art. 8º): nada se arquiva nesses casos.
        </p>
        <BotaoConfirmar
          texto="Arquivar cadastro"
          confirmar="Confirmar arquivamento"
          aviso={`Arquivar o cadastro de ${associado.nome}? Ele perde o perfil de ministro. Nada se apaga.`}
          aoConfirmar={() => void arquivar()}
        />
      </section>
    </div>
  )
}

/**
 * Aba "Título": o título atual com o histórico e o registro de um título novo. O título suspenso pela igreja aparece
 * com quando, quem suspendeu e o motivo (só o COMEP lê), e não muda pela ficha enquanto durar a suspensão: ela acaba
 * quando a igreja devolve o título, ou quando a secretaria a desfaz, com o motivo, em Mudanças das igrejas (o banco
 * recusa o título novo; I-A do portão da integração, 28/11/2026).
 */
function Titulos({
  ficha,
  titulos,
  suspensao,
  concluir,
}: Pick<PropsConteudo, 'ficha' | 'titulos' | 'concluir'> & { suspensao: SuspensaoDoTitulo | null }) {
  const [tituloId, setTituloId] = useState('')
  const [desde, setDesde] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [atual, ...anteriores] = ficha.titulos

  async function registrar() {
    setEnviando(true)
    const r = await registrarTitulo(ficha.associado.pessoa_id, tituloId, desde)
    setEnviando(false)
    if (concluir(r, 'Novo título registrado.')) {
      setTituloId('')
      setDesde('')
    }
  }

  return (
    <div className="dois-blocos">
      <section className="bloco" aria-labelledby="titulo-titulos">
        <h2 id="titulo-titulos">Título ministerial</h2>
        <dl className="definicoes definicoes-fortes">
          <dt>Atual</dt>
          <dd>
            {ficha.associado.titulo ?? 'Não informado'}
            {atual?.desde && ` · desde ${formatarDesde(atual.desde)}`}
            {suspensao && ' · suspenso pela igreja'}
          </dd>
        </dl>
        {suspensao && (
          <div className="aviso-texto titulo-suspenso" role="note" aria-label="Título suspenso pela igreja">
            <p>
              <strong>Título suspenso pela igreja</strong> em {formatarDiaEHora(suspensao.em)}, por {suspensao.quem}.
            </p>
            {suspensao.motivo && <p className="titulo-suspenso-motivo">Motivo (só o COMEP vê): {suspensao.motivo}</p>}
            <p className="detalhe">
              Ele continua associado e vota, mas não pode ser votado; a credencial mostra "título suspenso pela igreja".
            </p>
          </div>
        )}
        {anteriores.length > 0 && (
          <>
            <h3>Antes</h3>
            <ol className="historico" aria-label="Histórico de títulos">
              {anteriores.map((t) => (
                <li key={t.id}>
                  {t.titulo?.nome}
                  {t.desde && ` — desde ${formatarDesde(t.desde)}`}
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
      <section className="bloco" aria-labelledby="titulo-novo-titulo">
        <h2 id="titulo-novo-titulo">Registrar novo título</h2>
        {suspensao ? (
          <>
            <p>
              O título não muda enquanto durar a suspensão. Ela acaba quando a igreja devolve o título, ou quando a secretaria
              desfaz a suspensão, com o motivo, em Mudanças das igrejas (quem suspendeu recebe o motivo no sino).
            </p>
            <div className="acoes">
              <Link to="/ministros/mudancas" className="botao botao-secundario">
                Abrir Mudanças das igrejas
              </Link>
            </div>
          </>
        ) : (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void registrar()
              }}
            >
              <label>
                Título
                <select required value={tituloId} onChange={(e) => setTituloId(e.target.value)}>
                  <option value="">— Escolha o título —</option>
                  {titulos.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Desde
                <input type="date" max={hojeIso()} value={desde} onChange={(e) => setDesde(e.target.value)} />
              </label>
              <div className="acoes">
                <button type="submit" className="botao" disabled={enviando}>
                  Registrar o título
                </button>
              </div>
            </form>
            <p className="detalhe">O título anterior fica no histórico.</p>
          </>
        )}
      </section>
    </div>
  )
}

/** Aba "Igreja": a igreja atual (com o pastor presidente), o histórico e o registro da troca. */
function Igrejas({ ficha, igrejas, concluir }: Pick<PropsConteudo, 'ficha' | 'igrejas' | 'concluir'>) {
  const atual = ficha.vinculos.find((v) => v.fim === null)
  const [igrejaId, setIgrejaId] = useState('')
  const [funcao, setFuncao] = useState('')
  const [data, setData] = useState(hojeIso())
  const [presidente, setPresidente] = useState(false)
  const [enviando, setEnviando] = useState(false)

  async function marcarPresidente(valor: boolean) {
    if (!atual) return
    setEnviando(true)
    const r = await definirPastorPresidente(atual.id, valor)
    setEnviando(false)
    concluir(r, valor ? 'Marcado como presidente desta igreja.' : 'Desmarcado como presidente da igreja.')
  }

  async function trocar() {
    setEnviando(true)
    const r = await mudarIgreja(ficha.associado.pessoa_id, igrejaId, funcao, data, presidente)
    setEnviando(false)
    if (concluir(r, 'Troca de igreja registrada.')) {
      setIgrejaId('')
      setFuncao('')
      setPresidente(false)
    }
  }

  return (
    <div className="dois-blocos">
      <section className="bloco" aria-labelledby="titulo-igreja-atual">
        <h2 id="titulo-igreja-atual">Igreja atual</h2>
        {atual ? (
          <dl className="definicoes definicoes-fortes">
            <dt>Igreja</dt>
            <dd>
              <Link to={`/igrejas/${atual.igreja_id}`}>{atual.igreja?.nome}</Link>
            </dd>
            <dt>Função</dt>
            <dd>{atual.funcao || 'Não informada'}</dd>
            <dt>Desde</dt>
            <dd>{atual.inicio ? formatarData(atual.inicio) : 'Não informado'}</dd>
            <dt>Presidente da igreja</dt>
            <dd>{atual.pastor_presidente ? 'sim' : 'não'}</dd>
          </dl>
        ) : (
          <p>
            <strong>Sem igreja</strong>
          </p>
        )}
        {atual && (
          <p>
            <button type="button" className="botao botao-secundario" disabled={enviando} onClick={() => void marcarPresidente(!atual.pastor_presidente)}>
              {atual.pastor_presidente ? 'Desmarcar presidente da igreja' : 'Marcar como presidente desta igreja'}
            </button>
          </p>
        )}
        {ficha.vinculos.length > 1 && (
          <>
            <h3>Histórico</h3>
            <ol className="historico" aria-label="Histórico de igrejas">
              {ficha.vinculos.map((v) => (
                <li key={v.id}>
                  {v.igreja?.nome}
                  {funcaoSemRepetir(v.funcao, v.pastor_presidente) && ` (${funcaoSemRepetir(v.funcao, v.pastor_presidente)})`}
                  {v.pastor_presidente && ' · presidente da igreja'}
                  <span className="detalhe">
                    {' '}
                    {v.inicio ? formatarData(v.inicio) : '?'} a {v.fim ? formatarData(v.fim) : 'hoje'}
                  </span>
                  {v.fim === null && <span className="etiqueta etiqueta-marca">Atual</span>}
                </li>
              ))}
            </ol>
          </>
        )}
      </section>

      <section className="bloco" aria-labelledby="titulo-troca">
        <h2 id="titulo-troca">Registrar troca de igreja</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void trocar()
          }}
        >
          <label>
            Nova igreja
            <select required value={igrejaId} onChange={(e) => setIgrejaId(e.target.value)}>
              <option value="">— Escolha a igreja —</option>
              {igrejas
                .filter((i) => i.id !== atual?.igreja_id)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nome}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Função
            <input list="sugestoes-funcao-troca" value={funcao} onChange={(e) => setFuncao(e.target.value)} />
            <datalist id="sugestoes-funcao-troca">
              {SUGESTOES_FUNCAO.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
          <label>
            A partir de
            <input type="date" required max={hojeIso()} value={data} onChange={(e) => setData(e.target.value)} />
          </label>
          <label className="caixa-marcar">
            <input type="checkbox" checked={presidente} onChange={(e) => setPresidente(e.target.checked)} />
            Presidente da nova igreja
          </label>
          <div className="acoes">
            <button type="submit" className="botao" disabled={enviando}>
              Registrar a troca
            </button>
          </div>
        </form>
        <p className="detalhe">A igreja anterior fica no histórico.</p>
      </section>
    </div>
  )
}

/** Aba "Contribuição": a categoria (automática), os valores e a situação de agora. */
function Contribuicao({ ficha, valores, situacao, semResposta }: Pick<PropsConteudo, 'ficha' | 'valores' | 'situacao'> & { semResposta: boolean }) {
  const { associado } = ficha
  const categoria = associado.categoria_contribuicao
  const valor = (tipo: ValorContribuicao['tipo']) => valores.find((v) => v.categoria === categoria && v.tipo === tipo)

  const mensal = valor('mensal')
  const anual = valor('anual')

  return (
    <section className="aba-conteudo" aria-labelledby="titulo-contribuicao">
      <h2 id="titulo-contribuicao" className="somente-leitor">
        Contribuição
      </h2>
      <div className="tres-numeros">
        <div className="bloco bloco-numero">
          <span className="rotulo">Categoria</span>
          <strong>{NOME_DA_CATEGORIA[categoria]}</strong>
        </div>
        <div className="bloco bloco-numero">
          <span className="rotulo">Valor</span>
          <strong>{mensal ? `${formatarReais(mensal.valor)} por mês` : 'Sem valor em Configurações'}</strong>
        </div>
        <div className="bloco bloco-numero">
          <span className="rotulo">Situação</span>
          <span className="chips">
            {associado.jubilado ? (
              <Chip area="assembleias">Isento (jubilado)</Chip>
            ) : situacao ? (
              situacao.em_dia ? (
                <Chip area="financas">Em dia</Chip>
              ) : (
                <Chip area="pessoas">
                  Em atraso: {situacao.cobrancas_vencidas} vencida(s), {formatarReais(situacao.valor_vencido)}
                </Chip>
              )
            ) : semResposta ? (
              // a leitura falhou (#231): não se sabe se ele deve, e o aviso do alto da ficha diz
              '—'
            ) : (
              <Chip area="assembleias">Sem cobrança</Chip>
            )}
          </span>
        </div>
      </div>
      <div className="bloco">
        <p>
          Categoria: <strong>{NOME_DA_CATEGORIA[categoria]}</strong>
          {mensal && anual && (
            <>
              {' '}
              — {formatarReais(mensal.valor)} por mês ou {formatarReais(anual.valor)} por ano
            </>
          )}
        </p>
        <p className="detalhe">
          A categoria é automática: jubilado é isento; quem está marcado como presidente da igreja atual paga como presidente
          de igreja; os demais, como não presidente. Os valores ficam em Configurações; os pagamentos, com a tesouraria (Financeiro).
        </p>
        <p className="detalhe">
          <strong>Jubilação:</strong> o documento vem da denominação, a secretaria põe na pauta da assembleia (item "Jubilação de") e
          a assembleia aprova. O jubilado é isento, vota, mas não pode ser votado (14/11/2026).
        </p>
      </div>
    </section>
  )
}

/** Os casos do Art. 8º que são fatos: a diretoria homologa e registra, sem votação (pergunta 5, 14/11/2026). */
const HOMOLOGADOS = [
  { inciso: 'I', nome: 'I — a pedido, por escrito', documento: 'A carta do associado (data e o que pede) *' },
  { inciso: 'III', nome: 'III — transferência pela denominação para outra cidade', documento: 'O ofício da denominação *' },
  { inciso: 'IV', nome: 'IV — três faltas seguidas às assembleias, sem justificativa', documento: 'Observação' },
  { inciso: 'V', nome: 'V — falecimento', documento: 'Observação' },
] as const
type Homologado = (typeof HOMOLOGADOS)[number]['inciso']

/**
 * Desligamento (Art. 8º): a conduta (II) vai à votação da Assembleia Ordinária, por 3/5 dos votos válidos
 * (Assembleias → condução); I, III, IV e V são homologados e registrados aqui pela diretoria.
 */
function Desligamento({ ficha, concluir }: Pick<PropsConteudo, 'ficha' | 'concluir'>) {
  const { associado } = ficha
  const [inciso, setInciso] = useState<Homologado | ''>('')
  const [data, setData] = useState('')
  const [observacao, setObservacao] = useState('')
  // S6-02 (o mínimo para o lançamento): o registro não se desfaz pelo sistema; a tela pergunta antes
  const [confirmando, setConfirmando] = useState(false)
  const [enviando, umaVez] = useUmaVez()
  const escolhido = HOMOLOGADOS.find((h) => h.inciso === inciso)
  const falecimento = inciso === 'V'

  const registrar = () =>
    umaVez(async () => {
      if (!inciso) return
      const certo = concluir(
        await registrarDesligamento(associado.pessoa_id, inciso, data, observacao),
        falecimento ? 'Falecimento registrado.' : 'Desligamento registrado.',
      )
      if (certo) setConfirmando(false)
    })

  return (
    <section className="bloco" aria-labelledby="titulo-desligamento">
      <h2 id="titulo-desligamento">Desligamento (Art. 8º)</h2>
      {associado.situacao !== 'ativo' ? (
        <p>
          Situação: <strong>{NOME_DA_SITUACAO[associado.situacao]}</strong>. O histórico fica guardado.
        </p>
      ) : (
        <>
          <p className="detalhe">
            <strong>Por conduta contrária à ética (II):</strong> depois do processo disciplinar, decide a Assembleia Ordinária, por 3/5
            dos votos válidos. Ponha o associado na pauta da AGO (item de 3/5, "Desligamento por conduta de") e registre a votação na
            condução. <strong>A pedido (I), transferência (III), três faltas seguidas às assembleias (IV) e falecimento (V)</strong> são
            fatos: a diretoria homologa e registra aqui.
          </p>
          <details className="acao-recolhida">
            <summary>Registrar desligamento homologado (I, III, IV ou V)</summary>
            <form
              className="form-linha"
              aria-label="Registrar desligamento"
              onSubmit={(e) => {
                e.preventDefault()
                if (inciso) setConfirmando(true)
              }}
            >
              <label>
                Motivo (Art. 8º) *
                <select
                  required
                  value={inciso}
                  onChange={(e) => {
                    setInciso(e.target.value as Homologado | '')
                    setConfirmando(false)
                  }}
                >
                  <option value="">— escolha —</option>
                  {HOMOLOGADOS.map((h) => (
                    <option key={h.inciso} value={h.inciso}>
                      {h.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="campo-curto">
                Data *
                <input
                  type="date"
                  required
                  max={hojeIso()}
                  value={data}
                  onChange={(e) => {
                    setData(e.target.value)
                    setConfirmando(false)
                  }}
                />
              </label>
              <label>
                {escolhido?.documento ?? 'Documento ou observação'}
                <input
                  required={inciso === 'I' || inciso === 'III'}
                  maxLength={1000}
                  value={observacao}
                  onChange={(e) => {
                    setObservacao(e.target.value)
                    setConfirmando(false)
                  }}
                />
              </label>
              <button type="submit" className="botao botao-perigo-cheio" disabled={enviando || confirmando}>
                {falecimento ? 'Registrar falecimento' : 'Registrar o desligamento'}
              </button>
            </form>
            {confirmando && escolhido && (
              <div
                className="confirmar-caixa"
                role="group"
                aria-label={falecimento ? 'Confirmar o falecimento' : 'Confirmar o desligamento'}
              >
                <p>
                  {falecimento
                    ? `Registrar o falecimento de ${associado.nome}, em ${formatarData(data)}?`
                    : `Registrar o desligamento de ${associado.nome} (${escolhido.nome}), em ${formatarData(data)}?`}{' '}
                  A pessoa perde o perfil de ministro e os cargos que tiver. Isso não se desfaz pelo sistema.
                </p>
                <button type="button" className="botao botao-perigo-cheio" disabled={enviando} onClick={() => void registrar()}>
                  {falecimento ? 'Confirmar o falecimento' : 'Confirmar o desligamento'}
                </button>{' '}
                <button type="button" className="botao-texto" onClick={() => setConfirmando(false)}>
                  Cancelar
                </button>
              </div>
            )}
            {inciso === 'IV' && (
              <p className="detalhe">O sistema confere as faltas seguidas às assembleias (o número está em Configurações).</p>
            )}
          </details>
        </>
      )}
    </section>
  )
}

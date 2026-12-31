import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Carregando, ErroDaConta, Mensagem, MensagemNoCartao, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { AbasDaTela } from '../../componentes/Telas'
import { ok } from '../../dados/cliente'
import { meuPedido, type Pedido } from '../../dados/pedidos'
import { apagarMeuPedido, meuTermo, minhaExclusao, mudarDeIdeia, type MinhaExclusao, type Termo } from '../../dados/privacidade'
import { useSessao } from '../../estado/contexto'
import { useCarregar } from '../../estado/useCarregar'
import { passosDeApagar } from '../../utilitarios/exclusaoAPedido'
import { diaIsoDeInstante, formatarData, formatarDataDeInstante, horaCurta } from '../../utilitarios/formatos'
import { PassosEmTrilho } from '../pedido/PassosDoPedido'
import { NotaComIcone } from '../pedido/PecasDoPedido'
import { ABAS_SEM_CADASTRO } from '../portal/abasDoPerfil'
import { AvisoDeVolta, Linhas } from './PecasDaExclusao'
import { useBaixarMeusDados } from './useBaixarMeusDados'

// Meu perfil › Privacidade de quem ainda não é do COMEP (23.7, #213, aprovada em 22/12/2026): o termo aceito no pedido, o que o COMEP tem
// dele, baixar, corrigir e apagar. Quem criou o login e ainda não mandou o pedido vê a mesma aba, sem o cartão do termo.

const PRIVACIDADE = '/meu-perfil/privacidade'

/** O pedido (aberto ou o último), a exclusão e o termo que vale. O termo só completa a frase do aceite: sem ele, a tela segue. */
async function carregar(pessoaId: string) {
  const [exclusao, pedido, termo] = await Promise.all([minhaExclusao(), meuPedido(pessoaId), meuTermo()])
  if (exclusao.erro !== null) return exclusao
  if (pedido.erro !== null) return pedido
  return ok({ exclusao: exclusao.dados, pedido: pedido.dados, termo: termo.erro === null ? termo.dados.atual : null })
}

export function PrivacidadeDoPedido({ pessoaId }: { pessoaId: string }) {
  const [carga, recarregar] = useCarregar(() => carregar(pessoaId))
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  const [enviando, setEnviando] = useState(false)
  const { botao: botaoBaixar, folha, retorno: doArquivo } = useBaixarMeusDados()

  async function voltarAtras() {
    setEnviando(true)
    const r = await mudarDeIdeia()
    setEnviando(false)
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso: 'Pronto: nada é apagado.' })
    recarregar()
  }

  return (
    <div className="privacidade">
      {folha}
      <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ exclusao: e, pedido, termo }) => {
          const pediu = e.situacao !== 'nenhuma'
          const daParaVoltar = e.situacao === 'nos_30_dias' || e.situacao === 'esperando'
          const ate = e.sai_em ? 'Até lá' : `Até ${formatarData(e.voltar_ate)}`
          return (
            <div className="privacidade-colunas">
              <div className="privacidade-coluna">
                {e.sinal_de_volta && <AvisoDeVolta sinal={e.sinal_de_volta} />}
                {pediu ? (
                  <section className="bloco" aria-label="A exclusão dos seus dados">
                    <p className="faixa-icone area-eventos" role="status">
                      <Icone nome="relogio" tamanho={18} traco={2.4} />
                      <span>
                        <OQueFoiPedido e={e} />
                      </span>
                    </p>
                    {daParaVoltar && (
                      <p>
                        Mudou de ideia?{' '}
                        {e.situacao === 'esperando'
                          ? 'Enquanto a secretaria não responde, você mesmo desiste do pedido.'
                          : e.tem_pedido
                            ? `${ate}, o pedido volta para a secretaria do ponto em que estava, sem mandar nada de novo.`
                            : `${ate}, é só tocar no botão, e nada é apagado.`}
                      </p>
                    )}
                    <div className="acoes-privacidade exclusao-acoes">
                      {daParaVoltar && (
                        <button type="button" className="botao" disabled={enviando} onClick={() => void voltarAtras()}>
                          {e.situacao === 'esperando' ? 'Desistir do pedido' : e.tem_pedido ? 'Continuar com o pedido' : 'Mudei de ideia'}
                        </button>
                      )}
                      {botaoBaixar}
                    </div>
                    <MensagemNoCartao sucesso={doArquivo.sucesso} erro={doArquivo.erro} />
                  </section>
                ) : (
                  <section className="bloco privacidade-pedido-dados" aria-labelledby="titulo-seus-dados">
                    <h2 id="titulo-seus-dados">Os seus dados</h2>
                    <div className="acoes-privacidade exclusao-acoes">
                      {botaoBaixar}
                      <Link to="/meu-perfil" className="botao botao-secundario">
                        Corrigir
                      </Link>
                      <Link to={`${PRIVACIDADE}/apagar`} className="botao botao-secundario">
                        Apagar os meus dados
                      </Link>
                    </div>
                    <MensagemNoCartao sucesso={doArquivo.sucesso} erro={doArquivo.erro} />
                    <p className="privacidade-retirar-nota">
                      <strong>Apagar os meus dados</strong> é {pedido ? 'desistir do pedido de associação' : 'pedir a exclusão'}:{' '}
                      {e.limpeza_ligada
                        ? '30 dias depois, tudo o que você mandou é apagado.'
                        : 'por 30 dias, dá para voltar atrás; depois, tudo o que você mandou sai, no dia que o COMEP marcar.'}
                    </p>
                  </section>
                )}
                {pedido?.declaracoes_em && (
                  <section className={pediu ? 'bloco so-computador' : 'bloco'} aria-labelledby="titulo-termo-aceito">
                    <h2 id="titulo-termo-aceito">O termo que você aceitou</h2>
                    <p>
                      <Aceite em={pedido.declaracoes_em} termo={termo} />
                    </p>
                    <Link to="/termo-de-uso" className="link-forte">
                      Ver o termo
                    </Link>
                  </section>
                )}
              </div>
              <div className="privacidade-coluna">
                <section className="bloco" aria-labelledby="titulo-tem-de-voce">
                  <h2 id="titulo-tem-de-voce">O que o COMEP tem de você</h2>
                  <Linhas
                    linhas={[
                      ['perfil', 'O nome, o CPF, o telefone e o e-mail.'],
                      ...(pedido
                        ? ([
                            ['igreja', 'A igreja e o título que você informou.'],
                            ['texto', 'A foto do rosto e o documento do título.'],
                          ] as const)
                        : []),
                    ]}
                  />
                  <span className="detalhe">Quem vê: a secretaria e a presidência, para conferir o pedido.</span>
                </section>
                {!pediu && (
                  <NotaComIcone icone="sino">
                    O WhatsApp e a lista de aniversariantes são escolhas de quem já é associado: aparecem aqui depois da aprovação.
                  </NotaComIcone>
                )}
              </div>
            </div>
          )
        }}
      </MostrarCarga>
    </div>
  )
}

/** A versão do termo só aparece quando é certa: a de hoje já valia no dia em que a pessoa mandou o pedido. */
function Aceite({ em, termo }: { em: string; termo: Termo | null }) {
  const quando = `${formatarDataDeInstante(em)}, às ${horaCurta(em)}, no seu pedido de associação.`
  return termo && termo.vale_a_partir <= diaIsoDeInstante(em) ? (
    <>
      <strong>Versão {termo.versao}</strong>, aceita em {quando}
    </>
  ) : (
    <>Aceito em {quando}</>
  )
}

/** A faixa: o dia em que os dados saem, ou, sem data marcada, que o pedido chegou. */
function OQueFoiPedido({ e }: { e: MinhaExclusao }) {
  const em = formatarDataDeInstante(e.pedido_em)
  const fechou = e.tem_pedido ? ', e o pedido de associação fechou' : ''
  const semData = e.conferindo
    ? 'A secretaria ainda confere o seu cadastro: a data em que os dados saem aparece aqui depois.'
    : 'A data em que os dados saem aparece aqui quando for marcada.'
  if (e.situacao === 'esperando') {
    return (
      <>
        <strong>Pedido mandado em {em}.</strong> A secretaria responde até {formatarData(e.responder_ate)}.
      </>
    )
  }
  if (e.situacao === 'passou') {
    return (
      <>
        <strong>Os 30 dias para voltar atrás terminaram.</strong>{' '}
        {e.limpeza_ligada && !e.conferindo ? 'Os seus dados saem nos próximos dias.' : semData} Se quiser se associar, mande um pedido
        novo.
      </>
    )
  }
  return e.sai_em ? (
    <>
      <strong>Os seus dados serão apagados em {formatarData(e.sai_em)}.</strong> Você pediu em {em}
      {fechou}.
    </>
  ) : (
    <>
      <strong>O COMEP recebeu o seu pedido em {em}</strong>
      {fechou}. {semData}
    </>
  )
}

// ---------------------------------------------------------------------
// /meu-perfil/privacidade/apagar — desistir e apagar os meus dados
// ---------------------------------------------------------------------

const ABERTOS: readonly Pedido['situacao'][] = ['enviado', 'pendencia', 'aguardando_assembleia']

export function ApagarOsMeusDados() {
  const { estado, recarregarConta } = useSessao()
  if (estado.situacao !== 'logado' || estado.conta === null) return <Carregando />
  if (estado.conta.tipo === 'erro') return <ErroDaConta mensagem={estado.conta.mensagem} tentarDeNovo={recarregarConta} />
  if (estado.conta.tipo !== 'ok') return <Carregando />
  return <Apagar pessoaId={estado.conta.conta.pessoaId} />
}

function Apagar({ pessoaId }: { pessoaId: string }) {
  const [carga, recarregar] = useCarregar(() => carregar(pessoaId))
  return (
    <div className="tela-nova">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ exclusao: e, pedido }) => {
          const aberto = pedido && ABERTOS.includes(pedido.situacao) ? pedido : null
          const titulo = aberto ? 'Desistir e apagar os meus dados' : 'Apagar os meus dados'
          return (
            <>
              <div className="cabecalho-nova">
                <div className="titulo-com-voltar">
                  <Link to={PRIVACIDADE} className="voltar-celular so-celular" aria-label="Voltar para Meu perfil › Privacidade">
                    <Icone nome="voltar" tamanho={24} traco={2.4} />
                  </Link>
                  <h1>
                    <span className="so-computador">{titulo}</span>
                    <span className="so-celular">Apagar os meus dados</span>
                  </h1>
                </div>
                <p className="sub-tela so-computador">
                  {e.nome}
                  {aberto && ` · pedido de associação enviado em ${formatarDataDeInstante(aberto.enviado_em ?? aberto.criado_em)}`}
                </p>
              </div>
              <div className="so-computador">
                <AbasDaTela rotulo="Partes do meu perfil" abas={ABAS_SEM_CADASTRO} />
              </div>
              <div className="retirar-colunas apagar-colunas">
                <section className="bloco" aria-label="O que acontece">
                  <h2 className="so-computador">O que acontece</h2>
                  <PassosEmTrilho rotulo="O que acontece, passo a passo" passos={passosDeApagar(aberto !== null, e.se_pedir_hoje)} />
                </section>
                <FormularioDeApagar e={e} aberto={aberto} titulo={titulo} />
                <section className="bloco retirar-guardado" aria-labelledby="titulo-fica-guardado">
                  <h2 id="titulo-fica-guardado">O que fica guardado</h2>
                  <Linhas
                    linhas={[
                      [
                        'ministros',
                        <>
                          <strong>Do cadastro, nada:</strong> você ainda não tem número de associado.
                        </>,
                      ],
                      ['relogio', 'Até o COMEP definir o prazo: as anotações da secretaria (que podem ter um telefone), o aceite do termo e o histórico de mudanças, que guarda também o que estava escrito antes.'],
                      ['financeiro', 'Se você já pagou a taxa de inscrição, esse pagamento fica, pelo prazo que a lei contábil manda.'],
                    ]}
                  />
                </section>
              </div>
            </>
          )
        }}
      </MostrarCarga>
    </div>
  )
}

function FormularioDeApagar({ e, aberto, titulo }: { e: MinhaExclusao; aberto: Pedido | null; titulo: string }) {
  const irPara = useNavigate()
  const [motivo, setMotivo] = useState('')
  const [entendi, setEntendi] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  if (e.situacao !== 'nenhuma' || aberto?.situacao === 'aguardando_assembleia') {
    return (
      <section className="bloco retirar-pedido" aria-label="O pedido">
        <p className="faixa-icone area-eventos">
          <Icone nome="relogio" tamanho={18} traco={2.4} />
          <span>
            {e.situacao !== 'nenhuma' ? (
              'Você já pediu para apagar os seus dados.'
            ) : (
              <>
                <strong>O seu pedido de associação já foi para a assembleia.</strong> Para desistir agora, fale com a secretaria.
              </>
            )}
          </span>
        </p>
        <Link to={PRIVACIDADE} className="link-forte">
          Voltar para Privacidade
        </Link>
      </section>
    )
  }
  return (
    <section className="bloco retirar-pedido" aria-label="O pedido">
      <p className="faixa-icone area-financas">
        <Icone nome="check" tamanho={18} traco={2.4} />
        <span>
          <strong>Você ainda não é associado.</strong> Pode desistir livremente.
        </span>
      </p>
      <form
        aria-label={titulo}
        onSubmit={async (evento) => {
          evento.preventDefault()
          setEnviando(true)
          setErro(null)
          const r = await apagarMeuPedido(motivo, entendi)
          setEnviando(false)
          if (r.erro !== null) setErro(r.erro)
          else void irPara(PRIVACIDADE)
        }}
      >
        <label className="campo-opcional">
          <span className="campo-opcional-rotulo">
            Quer dizer o motivo?
            <span>opcional</span>
          </span>
          <input value={motivo} onChange={(x) => setMotivo(x.target.value)} placeholder="Escreva, se quiser" maxLength={2000} />
        </label>
        <label className="termo-aceite">
          <input type="checkbox" checked={entendi} onChange={(x) => setEntendi(x.target.checked)} />
          <span>
            Entendi: {aberto && 'o meu pedido fecha e, '}
            {e.se_pedir_hoje ? 'em 30 dias, os meus dados são apagados.' : 'passados os 30 dias para voltar atrás, os meus dados vão sair.'}
          </span>
        </label>
        <Mensagem erro={erro} />
        <button type="submit" className="botao termo-botao-largo" disabled={!entendi || enviando}>
          {enviando ? 'Mandando…' : titulo}
        </button>
      </form>
    </section>
  )
}

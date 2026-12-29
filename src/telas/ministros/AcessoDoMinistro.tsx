// Ficha do ministro › Acesso: o login no sistema e, para quem já abriu uma conta no site, a ligação dela a esta ficha (#112,
// telas 13.13 e 13.17, aprovadas em 22/12/2026). Só a secretaria e a presidência abrem a ficha; quem pode ligar, o que impede
// e o código, o banco decide.
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Carregando, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { GerarCodigo } from '../../componentes/GerarCodigo'
import { Icone } from '../../componentes/Icone'
import { JanelaLiberarDigital } from '../../componentes/LiberarDigital'
import { Chip } from '../../componentes/Telas'
import type { Associado, FichaAssociado } from '../../dados/associados'
import { ok } from '../../dados/cliente'
import { situacaoDasDigitais } from '../../dados/digital'
import { acessoDaFicha, contasParaLigar, type AcessoDaFicha, type ContaAchada } from '../../dados/ligacoes'
import { useSessao } from '../../estado/contexto'
import { useCarregar } from '../../estado/useCarregar'
import { formatarDataDeInstante, iniciaisDe } from '../../utilitarios/formatos'
import { contagens, linhaDoTempo, motivosQueImpedem } from '../../utilitarios/ligacaoDeConta'
import { telefoneFormatado } from '../../utilitarios/whatsapp'
import { PassosEmTrilho } from '../pedido/PassosDoPedido'
import { FaixaDeAviso, NotaComIcone } from '../pedido/PecasDoPedido'

type Acesso = AcessoDaFicha & {
  /** null: não procurou (a pessoa já tem login, há uma ligação esperando, ou a ficha não recebe conta) */
  contas: ContaAchada[] | null
}

async function buscarAcesso({ pessoa_id, tem_login }: Associado) {
  const acesso = await acessoDaFicha(pessoa_id)
  if (acesso.erro !== null) return acesso
  if (tem_login || acesso.dados.ligacoes[0]?.estado === 'esperando' || acesso.dados.ficha_impede.length > 0) return ok<Acesso>({ ...acesso.dados, contas: null })
  const contas = await contasParaLigar(pessoa_id)
  return contas.erro !== null ? contas : ok<Acesso>({ ...acesso.dados, contas: contas.dados })
}

export function AbaAcesso({ ficha, naDiretoria }: { ficha: FichaAssociado; naDiretoria: boolean }) {
  const { associado } = ficha
  const primeiroNome = associado.nome.split(' ')[0]
  const [carga, recarregar] = useCarregar(() => buscarAcesso(associado))
  const acesso = carga.situacao === 'ok' ? carga.dados : null
  const vigente = acesso?.ligacoes.find((l) => l.estado === 'esperando' || l.estado === 'ligada')
  const contas = acesso?.contas ?? null
  // quem já tem login e nunca foi ligado vê a aba de sempre
  const comLigacao = !associado.tem_login || carga.situacao === 'erro' || vigente !== undefined
  const digital = <DigitalNaFicha pessoa={{ id: associado.pessoa_id, nome: associado.nome }} />

  return (
    <>
      <div className={comLigacao ? 'acesso-colunas' : 'dois-blocos'}>
        {comLigacao && (
          <section className="bloco" aria-labelledby="titulo-conta">
            <MostrarCarga carga={carga} recarregar={recarregar}>
              {({ so_presidencia, ficha_impede, ligacoes }) =>
                vigente ? (
                  <ContaECodigo acesso={{ so_presidencia, ficha_impede, ligacoes }} vigente={vigente} pessoaId={associado.pessoa_id} nome={primeiroNome} />
                ) : (
                  <>
                    {ficha_impede.length > 0 ? (
                      <>
                        <h2 id="titulo-conta">Já abriu uma conta no site?</h2>
                        <MotivosQueImpedem motivos={ficha_impede} />
                      </>
                    ) : (
                      <ProcurarConta contas={contas ?? []} soPresidencia={so_presidencia} pessoaId={associado.pessoa_id} nome={primeiroNome} naDiretoria={naDiretoria} recarregar={recarregar} />
                    )}
                    {ligacoes.length > 0 && (
                      <>
                        <h3 className="acesso-antes">O que já foi feito</h3>
                        <PassosEmTrilho passos={linhaDoTempo(ligacoes, primeiroNome)} rotulo="As ligações de antes" />
                      </>
                    )}
                  </>
                )
              }
            </MostrarCarga>
          </section>
        )}
        <div className="acesso-lado">
          {contas && contas.length > 0 && contas.every((c) => c.impedimentos.length > 0) && <OQueImpede />}
          <Login associado={associado} esperando={vigente?.estado === 'esperando'} quemGera={carga.situacao === 'carregando' ? 'conferindo' : acesso?.so_presidencia ? 'presidencia' : 'secretaria'} impede={acesso?.ficha_impede ?? []} />
          {vigente?.estado === 'ligada' && (
            <section className="bloco" aria-labelledby="titulo-arquivado">
              <h2 id="titulo-arquivado">Arquivado nesta ligação</h2>
              <ul className="linhas-com-icone">
                <Linha icone="pedido">O cadastro que nasceu com a conta{vigente.tem_pedido && ' e o pedido de associação'}. Nada foi apagado.</Linha>
              </ul>
              <Link to={`/ministros/${associado.pessoa_id}/acesso/arquivado`} className="botao botao-secundario botao-largo-celular acesso-botao">
                Ver o cadastro arquivado
              </Link>
            </section>
          )}
          {!comLigacao && <Perfis associado={associado} />}
        </div>
        {!comLigacao && digital}
      </div>
      {comLigacao && <Perfis associado={associado} />}
      {comLigacao && digital}
    </>
  )
}

function Linha({ icone, children }: { icone: Parameters<typeof Icone>[0]['nome']; children: ReactNode }) {
  return (
    <li>
      <Icone nome={icone} tamanho={18} />
      <span>{children}</span>
    </li>
  )
}

/** 13.13: as contas com o mesmo nome, telefone ou e-mail da ficha. */
function ProcurarConta({
  contas,
  soPresidencia,
  pessoaId,
  nome,
  naDiretoria,
  recarregar,
}: {
  contas: ContaAchada[]
  soPresidencia: boolean
  pessoaId: string
  nome: string
  naDiretoria: boolean
  recarregar: () => void
}) {
  const impedidas = contas.length > 0 && contas.every((c) => c.impedimentos.length > 0)
  const PROCUROU = 'O sistema procurou as contas com o mesmo nome, telefone ou e-mail desta ficha.'
  return (
    <>
      <h2 id="titulo-conta">Já abriu uma conta no site?</h2>
      <p className="acesso-sub">
        {contas.length === 0
          ? PROCUROU
          : !impedidas
            ? `${PROCUROU} Achou ${contas.length}:`
            : contas.length === 1
              ? 'Achou 1, mas ela não pode ser ligada agora:'
              : `Achou ${contas.length}, mas nenhuma pode ser ligada agora:`}
      </p>
      {contas.length === 0 && (
        <>
          <FaixaDeAviso area="eventos" icone="busca">
            <strong>Nenhuma conta achada.</strong>
          </FaixaDeAviso>
          <strong className="acesso-forte">Se ele diz que já tem uma conta:</strong>
          <PassosEmTrilho
            rotulo="Como achar a conta"
            passos={[
              { titulo: 'Pergunte com que e-mail ele abriu a conta', detalhe: 'fale com ele pelo telefone da ficha', estado: 'depois' },
              { titulo: 'Anote esse e-mail na ficha, na aba Dados', detalhe: 'só o e-mail: não troque o telefone, porque é para ele que o código vai', estado: 'depois' },
              { titulo: 'Volte aqui e procure de novo', detalhe: 'a conta aparece sozinha', estado: 'depois' },
            ]}
          />
          <button type="button" className="botao botao-secundario botao-largo-celular acesso-botao" onClick={recarregar}>
            <Icone nome="busca" tamanho={18} />
            Procurar de novo
          </button>
        </>
      )}
      {contas.length > 0 && (
        <ul className="contas-achadas">
          {contas.map((c) => (
            <Conta key={c.conta_id} conta={c}>
              {soPresidencia ? (
                <FaixaDeAviso area="eventos" icone="cadeado">
                  <strong>
                    {nome} tem {naDiretoria ? 'cargo na diretoria' : 'cargo ou perfil da diretoria ou do Conselho Fiscal'}: só a presidência liga a conta e gera o código.
                  </strong>
                </FaixaDeAviso>
              ) : (
                <Link to={`/ministros/${pessoaId}/acesso/conta/${c.conta_id}`} className="botao botao-largo-celular acesso-botao" aria-label={`Conferir os dados da conta ${c.email ?? c.nome}`}>
                  Conferir os dados
                </Link>
              )}
            </Conta>
          ))}
        </ul>
      )}
      {contas.length > 0 && !impedidas && !soPresidencia && (
        <NotaComIcone icone="alerta">O que está na conta foi escrito por quem a abriu. O sistema não verifica. Por isso, você confere antes de ligar.</NotaComIcone>
      )}
      {contas.length > 0 && soPresidencia && (
        <ul className="linhas-com-icone">
          <Linha icone="ministros">Peça à presidência: para ela, o botão "Conferir os dados" aparece aqui.</Linha>
          <Linha icone="escudo">O motivo: com o código, a conta passa a abrir também o que ele faz na diretoria.</Linha>
        </ul>
      )}
    </>
  )
}

/** Uma conta achada; `children`, o que fazer com ela, quando nada a impede. */
function Conta({ conta, children }: { conta: ContaAchada; children: ReactNode }) {
  const impedida = conta.impedimentos.length > 0
  const { iguais, diferentes, semComparacao } = contagens(conta.dados)
  const emAnalise = !impedida && (conta.pedido === 'enviado' || conta.pedido === 'pendencia')
  return (
    <li className="conta-achada">
      <div className="conta-achada-alto">
        <span className="avatar-ministro" aria-hidden="true">
          {iniciaisDe(conta.nome)}
        </span>
        <span className="conta-achada-texto">
          <strong>{conta.nome}</strong>
          <span>{conta.email}</span>
          <span>
            Conta aberta em {formatarDataDeInstante(conta.criada_em)}
            {emAnalise && ' · pedido de associação em análise'}
          </span>
        </span>
      </div>
      <span className="chips">
        {impedida ? (
          (['nome', 'telefone', 'email'] as const)
            .filter((campo) => conta.dados[campo] === 'igual')
            .map((campo) => (
              <Chip key={campo} area="financas">
                {{ nome: 'Mesmo nome', telefone: 'Mesmo telefone', email: 'Mesmo e-mail' }[campo]}
              </Chip>
            ))
        ) : (
          <>
            {iguais && <Chip area="financas">{iguais}</Chip>}
            {diferentes && <Chip area="eventos">{diferentes}</Chip>}
            {semComparacao && <Chip area="assembleias">{semComparacao}</Chip>}
          </>
        )}
      </span>
      {impedida ? <MotivosQueImpedem motivos={conta.impedimentos} numero={conta.numero} mesmoNome={conta.dados.nome === 'igual'} /> : children}
    </li>
  )
}

/** Por que uma conta não pode ser ligada agora, e o que fazer. */
export function MotivosQueImpedem({ motivos, numero = null, mesmoNome = false }: { motivos: string[]; numero?: number | null; mesmoNome?: boolean }) {
  return (
    <ul className="linhas-com-icone">
      {motivosQueImpedem(motivos, numero, mesmoNome).map((m) => (
        <Linha key={m.forte} icone={m.icone}>
          <strong>{m.forte}</strong> {m.texto}
        </Linha>
      ))}
    </ul>
  )
}

function OQueImpede() {
  return (
    <section className="bloco" aria-labelledby="titulo-impede">
      <h2 id="titulo-impede">O que impede ligar</h2>
      <ul className="linhas-com-icone">
        <Linha icone="ministros">A conta já é de um associado, tem cargo, perfil, cobrança ou credencial.</Linha>
        <Linha icone="relogio">O pedido dela está na assembleia.</Linha>
        <Linha icone="pedido">Ela tem inscrição em evento (a cancelada não impede), empréstimo ou pedido de assembleia.</Linha>
        <Linha icone="texto">Há um pedido de correção ou de privacidade sem resposta: responda primeiro.</Linha>
      </ul>
    </section>
  )
}

/** 13.17: a linha do tempo da ligação que está esperando o código, ou da que já foi usada. */
function ContaECodigo({ acesso, vigente, pessoaId, nome }: { acesso: AcessoDaFicha; vigente: AcessoDaFicha['ligacoes'][number]; pessoaId: string; nome: string }) {
  const esperando = vigente.estado === 'esperando'
  return (
    <>
      <div className="titulo-com-selo">
        <h2 id="titulo-conta">A conta e o código</h2>
        {esperando ? <Chip area="eventos">Esperando</Chip> : <Chip area="financas">Ligada</Chip>}
      </div>
      <PassosEmTrilho passos={linhaDoTempo(acesso.ligacoes, nome, acesso.ficha_impede.length === 0)} rotulo="A linha do tempo da conta" />
      {esperando && acesso.ficha_impede.length > 0 && <MotivosQueImpedem motivos={acesso.ficha_impede} />}
      {esperando &&
        (acesso.so_presidencia ? (
          <FaixaDeAviso area="eventos" icone="cadeado">
            <strong>Só a presidência gera outro código ou desiste desta ligação.</strong>
          </FaixaDeAviso>
        ) : (
          <>
            <div className="acoes">
              {acesso.ficha_impede.length === 0 && (
                <Link to={`/ministros/${pessoaId}/acesso/conta/${vigente.conta_id}`} className="botao botao-secundario botao-largo-celular acesso-botao">
                  Gerar outro código
                </Link>
              )}
              <Link to={`/ministros/${pessoaId}/acesso/desistir`} className="botao botao-secundario botao-largo-celular acesso-botao">
                Desistir desta ligação
              </Link>
            </div>
            {acesso.ficha_impede.length === 0 && <p className="detalhe">O código não aparece de novo. Gerar outro cancela o que foi mandado e pede nova conferência.</p>}
          </>
        ))}
    </>
  )
}

/** O login de sempre: o código de primeiro acesso, ou o de nova senha para quem já entra. */
function Login({ associado, esperando, quemGera, impede }: { associado: Associado; esperando: boolean; quemGera: 'secretaria' | 'presidencia' | 'conferindo'; impede: string[] }) {
  const linhas = [
    ['Telefone', associado.telefone && telefoneFormatado(associado.telefone)],
    ['E-mail', associado.email],
  ]
  // quem já entra, entra pelo e-mail: ele vem primeiro
  if (associado.tem_login) linhas.reverse()
  return (
    <section className="bloco" aria-labelledby="titulo-login">
      <div className="titulo-com-selo">
        <h2 id="titulo-login">Login no sistema</h2>
        {associado.tem_login ? <Chip area="financas">Tem acesso</Chip> : <Chip area="eventos">Ainda sem login</Chip>}
      </div>
      <dl className="definicoes">
        {linhas.map(([rotulo, valor]) => (
          <div key={rotulo} className="definicao">
            <dt>{rotulo}</dt>
            <dd>{valor || 'Não informado'}</dd>
          </div>
        ))}
      </dl>
      {esperando ? (
        <p className="detalhe">Até ele digitar, a ficha e a conta continuam separadas.</p>
      ) : quemGera === 'conferindo' ? (
        // quem dirige só a presidência atende: o botão espera a resposta, para não aparecer e sumir
        <Carregando />
      ) : quemGera === 'presidencia' ? (
        <p className="detalhe">O código {associado.tem_login ? 'de nova senha' : 'de primeiro acesso'} dele também só a presidência gera, como já é hoje.</p>
      ) : (
        <>
          {!associado.tem_login && impede.includes('ficha_desligado') && (
            <p>O código de primeiro acesso abre esta ficha antiga: a pessoa vê e baixa os dados dela, mas por ali não consegue pedir para voltar ao COMEP.</p>
          )}
          {!associado.tem_login && impede.length === 0 && (
            <p>
              <strong>Nunca abriu uma conta?</strong> Gere o código de primeiro acesso, como hoje.
            </p>
          )}
          <GerarCodigo pessoaId={associado.pessoa_id} nome={associado.nome} temLogin={associado.tem_login} telefone={associado.telefone} />
        </>
      )}
    </section>
  )
}

function Perfis({ associado }: { associado: Associado }) {
  return (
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

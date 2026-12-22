// As duas páginas da ligação, abaixo da aba Acesso da ficha (#112, tela 13.17, aprovada em 22/12/2026): desistir da que está
// esperando o código, e ver o cadastro que nasceu com a conta, arquivado quando a pessoa digitou.
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Aviso, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { CabecalhoDeVolta } from '../../componentes/Telas'
import { buscarFicha, type Associado } from '../../dados/associados'
import { ok } from '../../dados/cliente'
import { acessoDaFicha, cadastroArquivado, desistirDaLigacao, type AcessoDaFicha, type CadastroArquivado as Arquivado } from '../../dados/ligacoes'
import { NOME_DA_SITUACAO_PEDIDO } from '../../dados/pedidos'
import { useNaTrilha } from '../../estado/trilha'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { formatarDataDeInstante, numeroDoRegistro } from '../../utilitarios/formatos'
import { telefoneFormatado } from '../../utilitarios/whatsapp'
import { FaixaDeAviso } from '../pedido/PecasDoPedido'

/** Não há o que mostrar neste endereço: o caminho de volta. */
function NadaAqui({ pessoaId, titulo, children }: { pessoaId: string; titulo: string; children: string }) {
  return (
    <>
      <p className="trilha">
        <Link to={`/ministros/${pessoaId}/acesso`}>← Acesso</Link>
      </p>
      <Aviso titulo={titulo}>
        <p>{children}</p>
      </Aviso>
    </>
  )
}

/** /ministros/:pessoaId/acesso/desistir */
export function DesistirDaLigacao() {
  const { pessoaId = '' } = useParams()
  const [carga, recarregar] = useCarregar(async () => {
    const [ficha, acesso] = await Promise.all([buscarFicha(pessoaId), acessoDaFicha(pessoaId)])
    if (ficha.erro !== null) return ficha
    if (acesso.erro !== null) return acesso
    return ok({ associado: ficha.dados?.associado ?? null, acesso: acesso.dados })
  })
  return (
    <div className="tela-nova acesso-tela">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ associado, acesso }) => {
          const ligacao = acesso.ligacoes.find((l) => l.estado === 'esperando')
          return associado && ligacao && !acesso.so_presidencia ? (
            <Desistir associado={associado} ligacao={ligacao} />
          ) : (
            <NadaAqui pessoaId={pessoaId} titulo="Nada para desistir">
              {ligacao ? 'Esta pessoa dirige: só a presidência desiste desta ligação.' : 'Nenhuma conta está esperando o código desta ficha.'}
            </NadaAqui>
          )
        }}
      </MostrarCarga>
    </div>
  )
}

function Desistir({ associado, ligacao }: { associado: Associado; ligacao: AcessoDaFicha['ligacoes'][number] }) {
  const navegar = useNavigate()
  const nome = associado.nome.split(' ')[0]
  const acesso = `/ministros/${associado.pessoa_id}/acesso`
  useNaTrilha(`${associado.nome} › Acesso`)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()

  const desistir = () =>
    umaVez(async () => {
      setErro(null)
      const r = await desistirDaLigacao(ligacao.id)
      if (r.erro !== null) return setErro(r.erro)
      if (r.dados === 'usada') return setErro(`${nome} já digitou o código: a conta já abre esta ficha. Se foi engano, avise a coordenação do sistema.`)
      navegar(acesso, { state: { mensagem: 'Você desistiu desta ligação. O código não vale mais, e nada mudou na ficha nem na conta.' } })
    })

  return (
    <>
      <CabecalhoDeVolta
        para={acesso}
        volta="Acesso"
        titulo="Desistir desta ligação"
        curto="Desistir da ligação"
        sub={
          <span className="so-computador">
            {associado.nome} · nº {numeroDoRegistro(associado.numero_registro)}
          </span>
        }
      />
      <div className="acesso-colunas">
        <section className="bloco" aria-labelledby="titulo-desistir">
          <h2 id="titulo-desistir">Desistir de ligar esta conta?</h2>
          <p>Use quando ligou a conta errada, ou quando {nome} não vai mais usar.</p>
          <dl className="definicoes">
            <dt>Conta</dt>
            <dd>{ligacao.conta_email ?? 'sem e-mail'}</dd>
            <dt>Ligada por</dt>
            <dd>
              {ligacao.preparada_por ?? 'a secretaria'}, em {formatarDataDeInstante(ligacao.preparada_em)}
            </dd>
          </dl>
          <Mensagem erro={erro} />
          <div className="acoes">
            <button type="button" className="botao botao-largo-celular acesso-botao" disabled={enviando} onClick={() => void desistir()}>
              {enviando ? 'Desistindo…' : 'Sim, desistir'}
            </button>
            <Link to={acesso} className="botao botao-secundario botao-largo-celular acesso-botao">
              Voltar
            </Link>
          </div>
        </section>
        <section className="bloco" aria-labelledby="titulo-acontece">
          <h2 id="titulo-acontece">O que acontece</h2>
          <ul className="linhas-com-icone">
            <li>
              <Icone nome="cadeado" tamanho={18} />
              <span>O código que você mandou para de valer na hora.</span>
            </li>
            <li>
              <Icone nome="check" tamanho={18} />
              <span>A ficha e a conta ficam como estavam. O pedido de associação também.</span>
            </li>
            <li>
              <Icone nome="relogio" tamanho={18} />
              <span>Fica na linha do tempo quem desistiu e quando. Você pode ligar de novo depois.</span>
            </li>
            <li>
              <Icone nome="alerta" tamanho={18} />
              <span>
                <strong>Se {nome} já digitou o código</strong>, este botão não aparece mais. Avise a coordenação do sistema.
              </span>
            </li>
          </ul>
        </section>
      </div>
    </>
  )
}

/** /ministros/:pessoaId/acesso/arquivado — só para consulta */
export function CadastroArquivado() {
  const { pessoaId = '' } = useParams()
  const [carga, recarregar] = useCarregar(async () => {
    const acesso = await acessoDaFicha(pessoaId)
    if (acesso.erro !== null) return acesso
    const ligada = acesso.dados.ligacoes.find((l) => l.estado === 'ligada')
    return ligada ? cadastroArquivado(ligada.id) : ok(null)
  })
  return (
    <div className="tela-nova acesso-tela">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(arquivado) =>
          arquivado ? (
            <Consulta pessoaId={pessoaId} arquivado={arquivado} />
          ) : (
            <NadaAqui pessoaId={pessoaId} titulo="Nada arquivado">
              Nenhuma conta foi ligada a esta ficha.
            </NadaAqui>
          )
        }
      </MostrarCarga>
    </div>
  )
}

function Consulta({ pessoaId, arquivado: { ficha, dados, pedido, ...a } }: { pessoaId: string; arquivado: Arquivado }) {
  const numero = ficha.numero === null ? '' : ` nº ${numeroDoRegistro(ficha.numero)}`
  useNaTrilha(`${ficha.nome} › Acesso`)
  const linhas: [string, string | null][] = [
    ['Nome', dados.nome],
    ['CPF', dados.cpf],
    ['Mãe', dados.nome_mae],
    ['Pai', dados.nome_pai],
    ['Telefone', dados.telefone && telefoneFormatado(dados.telefone)],
    ['E-mail', dados.email && `${dados.email} (passou para a ficha)`],
  ]
  const enviou = [a.tem_foto && 'a foto', a.tem_documento && 'o documento do título'].filter(Boolean).join(' e ')
  return (
    <>
      <CabecalhoDeVolta
        para={`/ministros/${pessoaId}/acesso`}
        volta={`${ficha.nome}${numero && ` ·${numero}`}`}
        titulo="O cadastro da conta, arquivado"
        curto="Cadastro arquivado"
        sub={
          <span className="so-computador">
            Aberto em {formatarDataDeInstante(a.aberto_em)} · arquivado em {formatarDataDeInstante(a.arquivado_em)}
          </span>
        }
      />
      <FaixaDeAviso area="assembleias" icone="cadeado">
        <strong>Só para consulta.</strong> A conta passou para a ficha{numero}, que é a que vale. Nada foi apagado, e nada aqui pode ser mudado.
      </FaixaDeAviso>
      <div className="dois-blocos">
        <section className="bloco" aria-labelledby="titulo-da-conta">
          <h2 id="titulo-da-conta">Os dados que a conta tinha</h2>
          <dl className="definicoes">
            {linhas.map(([rotulo, valor]) => (
              <div key={rotulo} className="definicao">
                <dt>{rotulo}</dt>
                <dd>{valor || <span className="em-branco">em branco</span>}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="bloco" aria-labelledby="titulo-veio">
          <h2 id="titulo-veio">O que veio junto</h2>
          <ul className="linhas-com-icone">
            {pedido && (
              <li>
                <Icone nome="pedido" tamanho={18} />
                <span>
                  <strong>Pedido de associação</strong>
                  {pedido.enviado_em && `, enviado em ${formatarDataDeInstante(pedido.enviado_em)}`}
                  {pedido.situacao === 'desistiu' && pedido.decisao_em
                    ? ` e encerrado em ${formatarDataDeInstante(pedido.decisao_em)} como desistência.`
                    : `. Situação: ${NOME_DA_SITUACAO_PEDIDO[pedido.situacao]}.`}
                </span>
              </li>
            )}
            {enviou && (
              <li>
                <Icone nome="texto" tamanho={18} />
                <span>
                  {enviou.replace(/^./, (l) => l.toUpperCase())} que ele mandou.
                </span>
              </li>
            )}
            {a.termo_em && (
              <li>
                <Icone nome="check" tamanho={18} />
                <span>O termo de uso de dados, aceito em {formatarDataDeInstante(a.termo_em)}.</span>
              </li>
            )}
            {!pedido && !enviou && !a.termo_em && (
              <li>
                <Icone nome="check" tamanho={18} />
                <span>Só o cadastro: a conta não tinha pedido de associação nem arquivos.</span>
              </li>
            )}
          </ul>
          {pedido && (
            <Link to={`/inscricoes/${pedido.id}`} className="link-forte">
              Ver o pedido →
            </Link>
          )}
        </section>
      </div>
    </>
  )
}

import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Aviso, Carregando, ErroDaConta, MostrarCarga, MostrarResumo, ParteQueFaltou, SemCadastro } from '../../componentes/Basicos'
import { Icone, Ladrilho } from '../../componentes/Icone'
import { ehDaDiretoria, emBreve, perfisEfetivos } from '../../componentes/menu'
import { ok } from '../../dados/cliente'
import { buscarConfigCredencial } from '../../dados/credencial'
import { jaTemIgreja } from '../../dados/igrejas'
import { meuPedido } from '../../dados/pedidos'
import { notaQueVale, notasDaPessoa } from '../../dados/notasDaSecretaria'
import { NOME_DO_PERFIL, type MinhaConta } from '../../dados/perfis'
import { useSessao } from '../../estado/contexto'
import { useDepoisDoCodigo } from '../../estado/depoisDoCodigo'
import { useCargaInicial } from '../../estado/useCargaInicial'
import { useCarregar } from '../../estado/useCarregar'
import { agendaProxima, leiturasDoInicio, paraVoce, type BlocosDoInicio, type ItemParaVoce } from '../../estado/resumos'
import { dataPorExtenso, diaEMes, formatarData, hojeIso, saudacaoDaHora } from '../../utilitarios/formatos'
import { aprovadoHaPouco } from '../../utilitarios/passosDoPedido'
import { AtivarAvisos } from '../avisos/AvisosNoCelular'
import { BoasVindas } from '../pedido/MeuPedido'
import { PassosDoPedido } from '../pedido/PassosDoPedido'
import { FaixaDaFundacao } from '../pedido/PecasDoPedido'
import { BotaoTenhoUmCodigo, ContaLigadaNoInicio } from '../pedido/TenhoUmCodigo'
import { Selo } from '../../componentes/Telas'
import { SecaoModulos } from './Modulos'

// Início do sistema (aprovado: Opção 2, "Menu vermelho e blocos por assunto", com o menu curto).
// Blocos: o que precisa de você, a agenda dos próximos dias (diretoria) ou a credencial (ministro), e os
// módulos agrupados por assunto. Quem ainda não tem perfil vê o pedido de associação em passos.

export function Inicio() {
  const { estado, recarregarConta } = useSessao()

  if (estado.situacao !== 'logado' || estado.conta === null) {
    return <Carregando texto="Carregando o seu cadastro…" />
  }

  const resultado = estado.conta
  switch (resultado.tipo) {
    case 'banco_nao_preparado':
      return (
        <Aviso titulo="Banco de dados ainda não preparado">
          <p>As tabelas do sistema ainda não foram criadas neste projeto.</p>
          <p className="detalhe">Equipe técnica: aplicar as migrações da pasta supabase/migrations.</p>
        </Aviso>
      )
    case 'sem_cadastro':
      return <SemCadastro email={estado.sessao.email} />
    case 'erro':
      return <ErroDaConta mensagem={resultado.mensagem} tentarDeNovo={recarregarConta} />
    case 'ok':
      // a chave leva os perfis: quando o pedido é aprovado, o Início do ministro começa de novo (com as boas-vindas)
      return <InicioDaConta key={`${resultado.conta.pessoaId}:${resultado.conta.perfis.join(',')}`} conta={resultado.conta} />
  }
}

function InicioDaConta({ conta }: { conta: MinhaConta }) {
  const primeiroNome = conta.nome.split(' ')[0]
  const diretoria = ehDaDiretoria(conta.perfis)
  const ministro = perfisEfetivos(conta.perfis).has('ministro')
  const semPerfil = conta.perfis.length === 0
  // "Hoje e próximos dias" só tem as assembleias e os eventos: espera um dos dois abrir (coordenação, 22/12/2026)
  const agendaAberta = !emBreve('/assembleias') || !emBreve('/eventos')
  const boasVindas = useBoasVindasRecentes(ministro ? conta.pessoaId : null)
  const depoisDoCodigo = useDepoisDoCodigo(conta.pessoaId)
  const [leituras] = useState(() => leiturasDoInicio(conta.pessoaId))
  const [versao, setVersao] = useState(0)
  const juntos: BlocosDoInicio = { leituras, versao, recarregar: () => setVersao((v) => v + 1) }

  // o código acabou de ser usado, e a sessão ainda é a do cadastro antigo: a ficha está chegando
  if (depoisDoCodigo === 'esperando') return <Carregando texto="Abrindo a sua ficha…" />

  return (
    <div className="inicio">
      {/* nos 7 dias depois da aprovação, as boas-vindas tomam o lugar da saudação (rodada 38, 13.10, "aprovado") */}
      {boasVindas ? (
        <BoasVindas pedido={boasVindas.pedido} recado={boasVindas.recado} />
      ) : (
        <div className="inicio-cabecalho">
          <h1>
            {semPerfil ? 'Olá' : saudacaoDaHora()}, {primeiroNome}
          </h1>
          <p className="inicio-data">{dataPorExtenso()}</p>
          {!semPerfil && (
            <ul className="perfis" aria-label="Seus perfis">
              {conta.perfis.map((perfil) => (
                <li key={perfil}>{NOME_DO_PERFIL[perfil]}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* a conta acabou de passar para a ficha ("Tenho um código", 13.16) */}
      {depoisDoCodigo && <ContaLigadaNoInicio ligada={depoisDoCodigo} />}

      {/* quem ainda não tem perfil vê primeiro o pedido em passos (rodada 38, 13.10) */}
      {semPerfil && <InicioSemPerfil pessoaId={conta.pessoaId} />}

      {/* no primeiro acesso: "Receber os avisos no celular?" (parte 11), depois do pedido e das boas-vindas */}
      <AtivarAvisos pessoaId={conta.pessoaId} />

      {!semPerfil && (
        <>
          {ministro && !conta.perfis.includes('presidente_igreja') && <ConviteIgreja pessoaId={conta.pessoaId} />}
          <div className="inicio-blocos">
            <ParaVoce conta={conta} titulo={diretoria ? 'Precisa de você' : 'Para você'} juntos={juntos} />
            {diretoria ? agendaAberta && <Agenda conta={conta} juntos={juntos} /> : ministro ? <CredencialNoInicio conta={conta} juntos={juntos} /> : null}
          </div>
          <SecaoModulos perfis={conta.perfis} />
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
// O convite para o pastor cadastrar a igreja dele (rodada 9: o aviso no Início), só para quem não está ligado a uma igreja
// do COMEP (issue #156, 15/12/2026). Quem não é pastor presidente fecha o convite, e ele não volta neste aparelho.
// ---------------------------------------------------------------------

const CHAVE_CONVITE = 'comep:convite-cadastrar-igreja'

function conviteFechado(pessoaId: string): boolean {
  try {
    return (localStorage.getItem(CHAVE_CONVITE) ?? '').split(',').includes(pessoaId)
  } catch {
    return false
  }
}

export function ConviteIgreja({ pessoaId }: { pessoaId: string }) {
  const [fechado, setFechado] = useState(() => conviteFechado(pessoaId))
  const [carga] = useCarregar(() => jaTemIgreja(pessoaId))
  if (fechado || carga.situacao !== 'ok' || carga.dados) return null
  const fechar = () => {
    try {
      const atuais = (localStorage.getItem(CHAVE_CONVITE) ?? '').split(',').filter(Boolean)
      localStorage.setItem(CHAVE_CONVITE, [...atuais, pessoaId].join(','))
    } catch {
      // sem guardar no aparelho, o convite só some até a próxima visita
    }
    setFechado(true)
  }
  return (
    <section className="convite-igreja" aria-labelledby="titulo-convite-igreja">
      <span className="convite-igreja-icone" aria-hidden="true">
        <Icone nome="igreja" tamanho={28} />
      </span>
      <span className="convite-igreja-texto">
        <h2 id="titulo-convite-igreja">A igreja que você preside ainda não está no COMEP?</h2>
        <span>Cadastre a instituição aqui mesmo, com os documentos em PDF. A secretaria confere e você não precisa ir à sede.</span>
      </span>
      <span className="convite-igreja-acoes">
        <Link to="/cadastrar-minha-igreja" className="botao botao-branco">
          Cadastrar a minha igreja
        </Link>
        <button type="button" className="botao-texto" onClick={fechar}>
          Não sou presidente de igreja
        </button>
      </span>
    </section>
  )
}

// ---------------------------------------------------------------------

export function ParaVoce({ conta, titulo, juntos }: { conta: MinhaConta; titulo: string; juntos: BlocosDoInicio }) {
  const [carga] = useCarregar(() => paraVoce(conta, juntos.leituras), { manterNaFalhaDaRecarga: true, versao: juntos.versao })
  return (
    <section className="bloco bloco-pv" aria-labelledby="titulo-para-voce">
      <h2 id="titulo-para-voce">{titulo}</h2>
      <MostrarResumo carga={carga} recarregar={juntos.recarregar} vazio={<p className="pv-vazio">Nada esperando por você agora.</p>}>
        {(itens) => (
          <ul className="pv-lista" aria-labelledby="titulo-para-voce">
            {itens.map((item) => (
              <li key={item.chave}>
                <LinhaParaVoce item={item} />
              </li>
            ))}
          </ul>
        )}
      </MostrarResumo>
    </section>
  )
}

function LinhaParaVoce({ item }: { item: ItemParaVoce }) {
  return (
    <Link to={item.para} className={item.contagem ? 'pv-item' : 'pv-item pv-duas'}>
      <Ladrilho area={item.area} icone={item.icone} tamanho={40} />
      <span className="pv-corpo">
        <strong>{item.forte}</strong> <span className="pv-detalhe">{item.texto}</span>
      </span>
      <span
        className={item.contagem ? 'pv-acao pv-acao-texto' : item.principal ? 'pv-acao pv-acao-principal' : 'pv-acao'}
        aria-hidden="true"
      >
        {item.acao}
      </span>
      <span className="pv-seta" aria-hidden="true">
        <Icone nome="seta" />
      </span>
    </Link>
  )
}

export function Agenda({ conta, juntos }: { conta: MinhaConta; juntos: BlocosDoInicio }) {
  const [carga] = useCarregar(() => agendaProxima(conta.perfis, juntos.leituras), { manterNaFalhaDaRecarga: true, versao: juntos.versao })
  return (
    <section className="bloco" aria-labelledby="titulo-agenda">
      <h2 id="titulo-agenda">Hoje e próximos dias</h2>
      <MostrarResumo carga={carga} recarregar={juntos.recarregar} vazio={<p className="pv-vazio">Nada marcado para os próximos dias.</p>}>
        {(itens) => (
          <ul className="agenda-lista" aria-labelledby="titulo-agenda">
            {itens.map((a) => {
              const { dia, mes } = diaEMes(a.inicio)
              return (
                <li key={a.chave}>
                  <Link to={a.para} className="agenda-item">
                    <span className={`data-caixa area-${a.area}`} aria-hidden="true">
                      <strong>{dia}</strong>
                      <span>{mes}</span>
                    </span>
                    <span className="agenda-corpo">
                      <span className="somente-leitor">{`${dia}/${mes}: `}</span>
                      <strong>{a.titulo}</strong>
                      {a.detalhe && <span>{a.detalhe}</span>}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </MostrarResumo>
    </section>
  )
}

function CredencialNoInicio({ conta, juntos }: { conta: MinhaConta; juntos: BlocosDoInicio }) {
  // cada uma por si: a releitura que falha não tira o que a credencial já mostrava. A situação que não chega é avisada no "Para você"
  const opcoes = { manterNaFalhaDaRecarga: true, versao: juntos.versao }
  const [situacao] = useCarregar(juntos.leituras.situacao, opcoes)
  const [config] = useCarregar(buscarConfigCredencial, opcoes)
  const numero = situacao.situacao === 'ok' ? situacao.dados?.numero_registro : undefined
  const fim = config.situacao === 'ok' ? config.dados.fim_mandato : null
  const linha = [
    numero !== undefined ? `Nº ${String(numero).padStart(4, '0')}` : null,
    fim ? `válida até ${formatarData(fim)}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <section className="cartao-credencial-inicio" aria-labelledby="titulo-credencial-inicio">
      <span className="rotulo" id="titulo-credencial-inicio">
        Credencial digital
      </span>
      <strong>{conta.nome}</strong>
      {linha && <span>{linha}</span>}
      {config.situacao === 'erro' && <ParteQueFaltou faltou={['a validade da credencial']} erro={config.erro} recarregar={juntos.recarregar} />}
      <Link to="/minha-credencial?qr=1" className="botao-branco">
        <Icone nome="qr" tamanho={18} />
        Mostrar o QR Code
      </Link>
    </section>
  )
}

// ---------------------------------------------------------------------
// Quem ainda não tem perfil (candidato à associação)
// ---------------------------------------------------------------------

export function InicioSemPerfil({ pessoaId }: { pessoaId: string }) {
  const { recarregarConta } = useSessao()
  const [carga, recarregar] = useCarregar(() => meuPedido(pessoaId))
  const { aberta: cargaAberta, ate: fimDaCarga, carregando } = useCargaInicial()
  const pedido = carga.situacao === 'ok' ? carga.dados : null
  // aprovado: a conta ganha o perfil de ministro, e o Início vira o do ministro (com as boas-vindas, nos 7 dias)
  const aprovado = pedido?.situacao === 'aprovado'
  useEffect(() => {
    if (aprovado) recarregarConta()
  }, [aprovado, recarregarConta])

  if (carga.situacao === 'carregando' || carregando) return <Carregando />
  const semPedido = !pedido || pedido.situacao === 'recusado' || pedido.situacao === 'desistiu'
  const selo = !pedido || semPedido ? null : pedido.situacao === 'pendencia' ? (
    <Selo tipo="recusado">Um item voltou</Selo>
  ) : pedido.situacao === 'aguardando_assembleia' && !cargaAberta ? (
    <Selo tipo="analise">Esperando a assembleia</Selo>
  ) : (
    <Selo tipo="analise">Em análise</Selo>
  )

  return (
    <div className="inicio-pedido">
      <section className="bloco inicio-pedido-cartao" aria-labelledby="titulo-pedido-inicio">
        <div className="titulo-com-selo">
          <h2 id="titulo-pedido-inicio">O seu pedido de associação</h2>
          {selo && <span className="so-computador">{selo}</span>}
        </div>
        {/* sem a resposta do pedido, nem os passos nem o "Fazer o meu pedido": a pessoa pode já ter pedido */}
        <MostrarCarga carga={carga} recarregar={recarregar}>
          {() => (
            <>
              <PassosDoPedido pedido={pedido} cargaAberta={cargaAberta} />
              <Link to="/meu-pedido" className="link-forte">
                {semPedido ? 'Fazer o meu pedido →' : 'Ver o meu pedido →'}
              </Link>
            </>
          )}
        </MostrarCarga>
      </section>
      <div className="inicio-pedido-lado">
        {cargaAberta && fimDaCarga && <FaixaDaFundacao ate={fimDaCarga} />}
        {/* quem já é associado e abriu uma conta sozinho no site (13.15, P5) */}
        <section className="bloco" aria-labelledby="titulo-ja-associado">
          <h2 id="titulo-ja-associado">Já é associado do COMEP?</h2>
          <p className="texto-bloco">Se a secretaria mandou um código pelo WhatsApp, use aqui: esta conta passa a abrir a sua ficha.</p>
          <BotaoTenhoUmCodigo />
        </section>
        <section className="bloco" aria-labelledby="titulo-enquanto-isso">
          <h2 id="titulo-enquanto-isso">Enquanto isso</h2>
          <p className="texto-bloco">Conheça o COMEP: o estatuto, quem somos e a agenda, no site.</p>
          <Link to="/" className="link-forte">
            Abrir o site →
          </Link>
        </section>
      </div>
    </div>
  )
}

/**
 * As boas-vindas no Início do ministro, nos 7 dias depois da aprovação (rodada 38, 13.10, "aprovado"): o pedido e o
 * recado da secretaria. Sem pessoa (quem não é ministro), fora dos 7 dias ou enquanto carrega, nada.
 */
function useBoasVindasRecentes(pessoaId: string | null) {
  const [carga] = useCarregar(async () => {
    if (pessoaId === null) return ok(null)
    const pedido = await meuPedido(pessoaId)
    if (pedido.erro !== null) return pedido
    if (!pedido.dados || !aprovadoHaPouco(pedido.dados, hojeIso())) return ok(null)
    const notas = await notasDaPessoa(pessoaId)
    return ok({ pedido: pedido.dados, recado: notas.erro === null ? notaQueVale(notas.dados, 'recado') : null })
  })
  return carga.situacao === 'ok' ? carga.dados : null
}

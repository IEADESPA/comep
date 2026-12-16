import { useState, type ReactNode } from 'react'
import { Link, Outlet, useLocation, useSearchParams } from 'react-router'
import { Carregando, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone, Ladrilho, MarcaCaixa, type NomeIcone } from '../../componentes/Icone'
import { aceitarTermo, adiarTermo, meuTermo, minhaPrivacidade, versoesDoTermo, type Termo } from '../../dados/privacidade'
import { useSessao } from '../../estado/contexto'
import { nomeDoAparelho } from '../../estado/avisosNoAparelho'
import { useCarregar } from '../../estado/useCarregar'
import { formatarData } from '../../utilitarios/formatos'
import { ligadoNoTermo, opcionalParaAceitar, type MudancaNoOpcional } from '../../utilitarios/opcionalDoTermo'

// O termo de uso de dados (LGPD), com versão (rodadas 19 e 20, aprovadas em 19/11/2026; parte 13):
//   * a TELA INTEIRA logo depois de entrar, para quem é do COMEP e ainda não aceitou a versão que vale (ou a próxima);
//   * o resumo em 9 pontos, o dado sensível (a fé) com o consentimento destacado e o opcional como escolha separada;
//   * "Agora não" adia por 7 dias, contados do primeiro adiamento (termo-lgpd-3, aprovada em 27/11/2026); depois, o
//     sistema só abre com o termo aceito, e o "Agora não" vira "Sair do sistema", com a faixa que explica o porquê;
//   * o termo completo (em partes; uma MINUTA, que a diretoria e um advogado conferem), para ler e baixar em PDF.

const ICONES: readonly NomeIcone[] = ['escudo', 'texto', 'alerta', 'check', 'olho', 'igreja', 'cadeado', 'relogio', 'perfil']
const icone = (nome: string): NomeIcone => (ICONES as readonly string[]).includes(nome) ? (nome as NomeIcone) : 'texto'

const CHAVE_ADIADO = 'comep:termo-adiado'

function adiadoNesteAcesso(versao: number): boolean {
  try {
    return sessionStorage.getItem(CHAVE_ADIADO) === String(versao)
  } catch {
    return false
  }
}

/**
 * O portão do termo: depois de entrar, quem é do COMEP e ainda não aceitou a versão vê o termo na tela inteira.
 * A página do termo completo (/termo-de-uso) passa direto, para a pessoa ler antes de aceitar.
 */
export function PortaoDoTermo({ children }: { children: ReactNode }) {
  const { estado } = useSessao()
  const { pathname } = useLocation()
  const pessoaId = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.pessoaId : null
  const temPerfil = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' && estado.conta.conta.perfis.length > 0
  if (pathname === '/termo-de-uso') return children
  // a conta ainda está carregando: espera, para o sistema não aparecer por um instante antes do termo
  if (estado.situacao === 'logado' && estado.conta === null) return <Carregando texto="Carregando…" />
  if (!pessoaId || !temPerfil) return children
  return (
    <ConferirTermo key={pessoaId} >
      {children}
    </ConferirTermo>
  )
}

/** O portão como rota (em volta das telas do sistema, em src/App.tsx). */
export function PortaoDoTermoRota() {
  return (
    <PortaoDoTermo>
      <Outlet />
    </PortaoDoTermo>
  )
}

/** O "Agora não" (termo-lgpd-3): até que dia ele vale e se ainda vale. Sem o dia (banco antigo), vale sem prazo. */
type PrazoParaAdiar = { podeAdiar: boolean; ate: string | null }

function ConferirTermo({ children }: { children: ReactNode }) {
  const [carga, recarregar] = useCarregar(meuTermo)
  const [adiado, setAdiado] = useState(false)
  if (carga.situacao === 'carregando') return <Carregando texto="Carregando…" />
  // sem conseguir ler o termo (sem rede, banco sem a migração), o sistema não trava a pessoa
  if (carga.situacao === 'erro') return children
  const pedir = carga.dados.pedir
  const prazo: PrazoParaAdiar = { podeAdiar: carga.dados.pode_adiar !== false, ate: carga.dados.adiar_ate ?? null }
  // passou dos 7 dias: o adiamento guardado neste acesso não vale mais, só aceitando
  if (!pedir || (prazo.podeAdiar && (adiado || adiadoNesteAcesso(pedir.versao)))) return children
  return (
    <TelaDoTermo
      termo={pedir}
      primeira={carga.dados.atual?.versao === pedir.versao && pedir.versao === 1}
      prazo={prazo}
      aoAceitar={recarregar}
      aoAdiar={() => {
        try {
          sessionStorage.setItem(CHAVE_ADIADO, String(pedir.versao))
        } catch {
          // sem armazenamento: o "Agora não" vale só nesta tela
        }
        setAdiado(true)
      }}
    />
  )
}

function Interruptor({ rotulo, ligado, aoMudar }: { rotulo: string; ligado: boolean; aoMudar: (v: boolean) => void }) {
  return (
    <div className="linha-interruptor">
      <span className="linha-interruptor-texto">{rotulo}</span>
      <button type="button" role="switch" aria-checked={ligado} aria-label={rotulo} className="interruptor" onClick={() => aoMudar(!ligado)}>
        <span aria-hidden="true" />
      </button>
    </div>
  )
}

/**
 * A tela inteira do aceite (rodada 20, "termo-lgpd-2": o resumo em 9 pontos, o que mudou, o opcional e o aceite), com o
 * prazo do "Agora não" (rodada 38, "termo-lgpd-3": 7 dias; depois, "Sair do sistema" e a faixa do prazo que terminou).
 */
function TelaDoTermo({
  termo,
  primeira,
  prazo,
  aoAceitar,
  aoAdiar,
}: {
  termo: Termo
  primeira: boolean
  prazo: PrazoParaAdiar
  aoAceitar: () => void
  aoAdiar: () => void
}) {
  const { sair, saindo } = useSessao()
  const [li, setLi] = useState(false)
  // o opcional (S4, 07/12/2026): nasce desligado; na versão nova, mostra o que a pessoa já tinha escolhido, e o aceite
  // manda só o que ela mexeu (src/utilitarios/opcionalDoTermo.ts)
  const [gravado] = useCarregar(minhaPrivacidade)
  const [mudou, setMudou] = useState<MudancaNoOpcional>({})
  const escolhas = gravado.situacao === 'ok' ? gravado.dados : null
  const whatsapp = ligadoNoTermo('receber_whatsapp', mudou, escolhas)
  const aniversario = ligadoNoTermo('aparecer_aniversariantes', mudou, escolhas)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function aceitar() {
    setEnviando(true)
    setErro(null)
    const r = await aceitarTermo({ termoId: termo.id, aparelho: nomeDoAparelho(), dadoSensivel: li, ...opcionalParaAceitar(mudou) })
    setEnviando(false)
    if (r.erro !== null) setErro(r.erro)
    else aoAceitar()
  }

  // "Agora não": o banco guarda o primeiro adiamento (os 7 dias valem em qualquer aparelho)
  async function adiar() {
    setEnviando(true)
    setErro(null)
    const r = await adiarTermo(termo.id)
    setEnviando(false)
    if (r.erro !== null) setErro(r.erro)
    else aoAdiar()
  }

  return (
    <main className="termo-tela" aria-labelledby="titulo-termo">
      <div className="termo-marca">
        <MarcaCaixa tamanho={32} />
        <span className="nome-comep">COMEP</span>
      </div>
      <div className="termo-cartao">
        <div className="termo-cabecalho">
          <div>
            <span className="rotulo">
              Termo de uso de dados · versão {termo.versao} · vale a partir de {formatarData(termo.vale_a_partir)}
            </span>
            <h1 id="titulo-termo">{primeira ? 'O termo de uso dos seus dados' : 'Atualizamos o termo de uso dos seus dados'}</h1>
            <p>Antes de entrar, veja o resumo. Leva 2 minutos.</p>
          </div>
          <Link to={`/termo-de-uso?versao=${termo.versao}`} className="link-forte">
            Ler o termo completo ›
          </Link>
        </div>
        {termo.minuta && (
          <p className="termo-minuta" role="note">
            <Icone nome="alerta" tamanho={18} />
            <span>
              <strong>Minuta.</strong> A diretoria e um advogado conferem este texto; quando ele mudar, você verá a versão nova.
            </span>
          </p>
        )}
        <div className="termo-corpo">
          <section aria-labelledby="titulo-em-resumo">
            <h2 id="titulo-em-resumo">Em resumo</h2>
            <ul className="termo-resumo" aria-label="O resumo do termo">
              {termo.resumo.map((p) => (
                <li key={p.titulo} className={p.icone === 'alerta' ? 'termo-ponto termo-ponto-sensivel' : 'termo-ponto'}>
                  <Ladrilho area={p.icone === 'alerta' ? 'eventos' : 'pessoas'} icone={icone(p.icone)} tamanho={34} />
                  <span>
                    <strong>{p.titulo}</strong>
                    <span>{p.texto}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <div className="termo-lado">
            {termo.mudancas.length > 0 && (
              // no celular, depois dos 7 dias, sai o "o que mudou" (já foi visto): fica o aceite
              <section className={prazo.podeAdiar ? 'termo-mudou' : 'termo-mudou so-computador'} aria-labelledby="titulo-mudou">
                <h2 id="titulo-mudou">O que mudou nesta versão</h2>
                <ul>
                  {termo.mudancas.map((m) => (
                    <li key={m}>
                      <span className="etiqueta-novo">NOVO</span>
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="termo-escolhe" aria-labelledby="titulo-escolhe">
              <h2 id="titulo-escolhe">Você escolhe (opcional)</h2>
              {/* sem saber o que a pessoa já escolheu, a tela não mostra "desligado" no lugar do gravado (portão, B2) */}
              {gravado.situacao === 'carregando' ? (
                <span className="detalhe">Carregando as suas escolhas…</span>
              ) : gravado.situacao === 'erro' ? (
                <span className="detalhe" role="note">
                  Não deu para ler as suas escolhas agora: elas ficam como estão. Mude quando quiser, em Meu perfil › Privacidade.
                </span>
              ) : (
                <>
                  <Interruptor rotulo="Receber avisos pelo WhatsApp" ligado={whatsapp} aoMudar={(v) => setMudou((m) => ({ ...m, receber_whatsapp: v }))} />
                  <Interruptor
                    rotulo="Aparecer na lista de aniversariantes"
                    ligado={aniversario}
                    aoMudar={(v) => setMudou((m) => ({ ...m, aparecer_aniversariantes: v }))}
                  />
                  <span className="detalhe">Muda quando quiser, em Meu perfil › Privacidade.</span>
                </>
              )}
            </section>
            <label className="termo-aceite">
              <input type="checkbox" checked={li} onChange={(e) => setLi(e.target.checked)} />
              <span>
                Li e aceito o termo de uso de dados (versão {termo.versao}), <strong>inclusive o uso do dado sensível sobre a minha fé</strong>.
              </span>
            </label>
            <Mensagem erro={erro} />
            <div className="termo-botoes">
              <button type="button" className="botao" disabled={!li || enviando} onClick={() => void aceitar()}>
                {enviando ? 'Guardando…' : 'Aceitar e continuar'}
              </button>
              {prazo.podeAdiar ? (
                <button type="button" className="botao botao-secundario" disabled={enviando} onClick={() => void adiar()}>
                  Agora não
                </button>
              ) : (
                <button type="button" className="botao botao-secundario botao-com-icone" disabled={saindo} onClick={() => void sair()}>
                  <Icone nome="sair" tamanho={18} />
                  {saindo ? 'Saindo…' : 'Sair do sistema'}
                </button>
              )}
            </div>
            {!prazo.podeAdiar ? (
              <p className="faixa-icone area-pessoas" role="alert">
                <Icone nome="alerta" tamanho={18} traco={2.4} />
                <span>
                  <strong>O prazo para adiar terminou{prazo.ate ? ` em ${formatarData(prazo.ate)}` : ''}.</strong> Para continuar usando o
                  sistema, aceite o termo. Não quer aceitar? Fale com a secretaria: é o pedido de desligamento.
                </span>
              </p>
            ) : prazo.ate ? (
              <p className="termo-nota-adiar">
                <Icone nome="relogio" tamanho={16} />
                <span className="so-computador">
                  "Agora não" adia por <strong>7 dias</strong>: até <strong>{formatarData(prazo.ate)}</strong>. Depois disso, o sistema só
                  abre com o termo aceito.
                </span>
                <span className="so-celular">
                  "Agora não" adia até <strong>{formatarData(prazo.ate)}</strong> (7 dias).
                </span>
              </p>
            ) : (
              <span className="detalhe">"Agora não": o sistema pergunta de novo no próximo acesso.</span>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}

/** /termo-de-uso — o termo completo, em partes (rodada 20, "O termo completo"), para ler e baixar em PDF (imprimir). */
export function TermoCompleto() {
  const [parametros] = useSearchParams()
  const pedida = Number(parametros.get('versao') ?? '')
  const [carga, recarregar] = useCarregar(async () => {
    const meu = await meuTermo()
    if (meu.erro !== null) return meu
    const opcoes = [meu.dados.atual, meu.dados.proxima].filter((t): t is Termo => t !== null)
    let escolhido = opcoes.find((t) => t.versao === pedida) ?? meu.dados.atual ?? meu.dados.proxima
    // a secretaria pode abrir as versões antigas
    if (!escolhido || (pedida && escolhido.versao !== pedida)) {
      const todas = await versoesDoTermo()
      if (todas.erro === null) escolhido = todas.dados.versoes.find((t) => t.versao === pedida) ?? escolhido
    }
    return { dados: escolhido ?? null, erro: null }
  })
  return (
    <main className="termo-completo">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(termo) =>
          !termo ? (
            <p className="vazio">Nenhum termo publicado ainda.</p>
          ) : (
            <>
              <aside className="termo-indice nao-imprimir">
                <div className="termo-marca">
                  <MarcaCaixa tamanho={32} />
                  <span className="nome-comep">COMEP</span>
                </div>
                <strong className="termo-indice-titulo">Termo de uso de dados</strong>
                <span className="detalhe">
                  Versão {termo.versao} · vale a partir de {formatarData(termo.vale_a_partir)}
                </span>
                <nav aria-label="As partes do termo">
                  <ol>
                    {termo.partes.map((p, i) => (
                      <li key={p.titulo}>
                        <a href={`#parte-${i + 1}`}>{p.titulo}</a>
                      </li>
                    ))}
                  </ol>
                </nav>
                <button type="button" className="botao botao-secundario" onClick={() => window.print()}>
                  <Icone nome="baixar" tamanho={18} />
                  Baixar em PDF
                </button>
                <Link to="/painel" className="link-forte">
                  ← Voltar
                </Link>
              </aside>
              <article className="termo-texto" aria-labelledby="titulo-termo-completo">
                <h1 id="titulo-termo-completo" className="somente-imprimir">
                  Termo de uso de dados do COMEP — versão {termo.versao}
                </h1>
                {termo.minuta && (
                  <p className="termo-minuta" role="note">
                    <Icone nome="alerta" tamanho={18} />
                    <span>
                      <strong>Minuta.</strong> A diretoria e um advogado conferem este texto antes de publicar a versão final.
                    </span>
                  </p>
                )}
                {termo.partes.map((p, i) => (
                  <section key={p.titulo} id={`parte-${i + 1}`} className="termo-parte">
                    <h2>{p.titulo}</h2>
                    <p>{p.texto}</p>
                  </section>
                ))}
              </article>
            </>
          )
        }
      </MostrarCarga>
    </main>
  )
}

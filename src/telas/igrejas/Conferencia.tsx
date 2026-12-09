import { useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Aviso, BotaoConfirmar, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone, Ladrilho } from '../../componentes/Icone'
import { CabecalhoFuncao } from '../../componentes/MenuDoModulo'
import { Selo } from '../../componentes/Telas'
import { arquivarIgreja, buscarIgreja, type Igreja } from '../../dados/cadastros'
import { ok } from '../../dados/cliente'
import {
  ativarIgreja,
  conferenciaDaIgrejaNova,
  conferirItemIgreja,
  documentosParaConferir,
  igrejasEmAnalise,
  itensDaAnalise,
  listarDiretoriaIgreja,
  mandatoDoEstatuto,
  listarDocumentosIgreja,
  NOME_DA_NATUREZA,
  NOME_DO_DOCUMENTO,
  NOME_DO_ITEM_ANALISE,
  DOCUMENTOS_DA_REGULARIDADE,
  type ConferenciaItem,
  type DocumentoIgreja,
  type ItemAnalise,
  type MembroDiretoriaIgreja,
} from '../../dados/igrejas'
import { useCarregar } from '../../estado/useCarregar'
import { useRegrasDasIgrejas } from '../../estado/useRegrasDasIgrejas'
import { useUmaVez } from '../../estado/useUmaVez'
import { formatarCnpj, formatarData, formatarDataDeInstante } from '../../utilitarios/formatos'
import { faltaParaAtivarEmTexto, oQueFaltaParaAtivar } from '../../utilitarios/regularizacao'
import { ProgressoConferencia } from '../inscricoes/Inscricoes'
import { FaixaDoResultado, LinhaDocumento, type Concluir } from './componentes'
import { avisoDoEstatutoAoConferir, linhaNaFila, nomeDoDocumento, resumoDoDocumento, type LinhaNaFila } from './regras'

// Igrejas › Para conferir (aprovado na rodada 8 e na rodada 9, 18/11/2026):
//   * as igrejas novas, cadastradas pelos próprios pastores, que a secretaria confere item por item;
//   * os documentos que os pastores presidentes mandaram pela "Minha igreja" (conferido, entra; recusado, volta com o motivo).

type Retorno = { sucesso?: string; erro?: string }

/**
 * Igrejas › Para conferir, em subfunções (rodada 33, opção 2): /igrejas/conferir (as igrejas novas) e
 * /igrejas/conferir/documentos (os documentos da "Minha igreja"). As correções da igreja ficam em CorrecoesDaIgreja.
 */
export function ParaConferir({ parte }: { parte: 'novas' | 'documentos' }) {
  const location = useLocation()
  // a mensagem de quem conferiu (a ficha ou a página da diretoria) e voltou para a fila
  const retorno: Retorno = { sucesso: (location.state as { mensagem?: string } | null)?.mensagem }
  const [carga, recarregar] = useCarregar(async () => {
    const [novas, docs] = await Promise.all([parte === 'novas' ? igrejasEmAnalise() : ok([]), parte === 'documentos' ? documentosParaConferir() : ok([])])
    if (novas.erro !== null) return novas
    if (docs.erro !== null) return docs
    // os documentos da igreja nova se conferem na análise dela
    return ok({ novas: novas.dados, docs: docs.dados.filter((d) => d.igreja?.cadastro !== 'em_analise') })
  })
  return (
    <div className="tela-nova">
      <CabecalhoFuncao
        modulo="Igrejas › Para conferir"
        titulo={parte === 'novas' ? 'Igrejas novas' : 'Documentos'}
        sub={
          parte === 'novas'
            ? 'As igrejas cadastradas pelos próprios presidentes. Confira item por item: conferida, a igreja entra no COMEP.'
            : 'Os documentos que os presidentes de igreja mandaram pela "Minha igreja". Conferido, entra; recusado, volta com o motivo.'
        }
      />
      <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ novas, docs }) =>
          parte === 'novas' ? (
            <section className="bloco" aria-labelledby="titulo-novas">
              <h2 id="titulo-novas">Igrejas novas ({novas.length})</h2>
              {novas.length === 0 ? (
                <p className="vazio">Nenhuma igreja nova esperando a conferência.</p>
              ) : (
                <ul className="lista-linhas" aria-label="Igrejas novas">
                  {novas.map((i) => {
                    const c = conferenciaDaIgrejaNova(i.itens, i.documentos)
                    return (
                      <li key={i.id}>
                        <Ladrilho area="pessoas" icone="igreja" tamanho={36} />
                        <Link to={`/igrejas/conferir/${i.id}`} className="linha-corpo linha-link">
                          <strong>{i.nome}</strong>
                          <span>
                            cadastrada por {i.presidente_nome ?? 'um ministro'} em {formatarDataDeInstante(i.criado_em)}
                          </span>
                        </Link>
                        <ProgressoConferencia feitos={c.aprovados} total={c.total} />
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          ) : (
            <>
            <section className="bloco" aria-labelledby="titulo-docs">
              <h2 id="titulo-docs">Documentos das igrejas ({docs.length})</h2>
              {docs.length === 0 ? (
                <p className="vazio">Nenhum documento esperando a conferência.</p>
              ) : (
                <ul className="lista-linhas fila-conferir" aria-label="Documentos para conferir">
                  {docs
                    .map((d) => ({ d, l: linhaNaFila(d, nomeDoDocumento) }))
                    // o mais novo primeiro (9.30)
                    .sort((a, b) => b.l.enviadoEm.localeCompare(a.l.enviadoEm))
                    .map(({ d, l }) => (
                      <LinhaDaFila key={`${d.id}-${l.tipo}`} igrejaId={d.igreja_id} igreja={d.igreja?.nome ?? 'Igreja'} l={l} />
                    ))}
                </ul>
              )}
            </section>
            <TresJeitos />
            </>
          )
        }
      </MostrarCarga>
    </div>
  )
}

/** A linha da fila (rodada 40, 9.30): a igreja, o que veio, o tipo, quando e o "Conferir". */
function LinhaDaFila({ igrejaId, igreja, l }: { igrejaId: string; igreja: string; l: LinhaNaFila }) {
  return (
    <li aria-label={`${igreja}: ${l.tipo}`}>
      <Ladrilho area="pessoas" icone="igreja" tamanho={36} />
      <span className="linha-corpo">
        <Link to={`/igrejas/${igrejaId}`} className="fila-igreja">
          {igreja}
        </Link>
        <span>
          {l.texto}
          <span className="so-celular"> · {formatarDataDeInstante(l.enviadoEm)}</span>
        </span>
      </span>
      <span className={`chip ${l.tipo === 'Cargo acrescentado' ? 'area-financas' : l.tipo === 'Eleição parcial' ? 'area-eventos' : 'chip-neutro'}`}>{l.tipo}</span>
      <span className="detalhe fila-quando">enviado em {formatarDataDeInstante(l.enviadoEm)}</span>
      <Link to={l.conferir} className="link-forte fila-conferir-link" aria-label={`Conferir: ${igreja}, ${l.texto}`}>
        Conferir
      </Link>
    </li>
  )
}

/** A legenda dos três jeitos de mudar a diretoria (9.30): no computador, em três colunas; no celular, uma nota. */
function TresJeitos() {
  return (
    <>
      <section className="bloco tres-jeitos so-computador" aria-labelledby="titulo-tres-jeitos">
        <h2 id="titulo-tres-jeitos">Os três jeitos de mudar a diretoria</h2>
        <ul>
          <li>
            <span className="chip area-financas">Cargo acrescentado</span>
            <span>O cargo que faltou, na mesma ata. Sem arquivo novo: confira pela ata que já está aqui.</span>
          </li>
          <li>
            <span className="chip area-eventos">Eleição parcial</span>
            <span>Uma ata nova só com os cargos eleitos. Os outros continuam; quem sai deixa o cargo na véspera da posse.</span>
          </li>
          <li>
            <span className="chip chip-neutro">Ata nova</span>
            <span>A diretoria toda, como hoje: como estava e como fica.</span>
          </li>
        </ul>
      </section>
      <p className="nota-com-icone so-celular">
        <Icone nome="check" tamanho={16} />
        <span>Cada mudança da diretoria vem com o tipo: cargo acrescentado, eleição parcial ou ata nova.</span>
      </p>
    </>
  )
}

// ---------------------------------------------------------------------
// A igreja nova, conferida item por item (rodada 9, telaAnaliseIgr)
// ---------------------------------------------------------------------

/** /igrejas/conferir/:id */
export function AnaliseIgreja() {
  const { id = '' } = useParams()
  return <Analise key={id} id={id} />
}

type DadosAnalise = {
  igreja: Igreja | null
  itens: ConferenciaItem[]
  documentos: DocumentoIgreja[]
  diretoria: MembroDiretoriaIgreja[]
  /** o mandato máximo pelo estatuto da igreja (só avisa: a secretaria vê o aviso ao conferir a diretoria) */
  maxAnos: number | null
}

function Analise({ id }: { id: string }) {
  const navigate = useNavigate()
  const [retorno, setRetorno] = useState<Retorno>({})
  const [carga, recarregar] = useCarregar(async () => {
    const [igreja, itens, documentos, diretoria, estatuto] = await Promise.all([
      buscarIgreja(id),
      itensDaAnalise(id),
      listarDocumentosIgreja(id),
      listarDiretoriaIgreja(id),
      mandatoDoEstatuto(id),
    ])
    if (igreja.erro !== null) return igreja
    if (itens.erro !== null) return itens
    if (documentos.erro !== null) return documentos
    if (diretoria.erro !== null) return diretoria
    if (estatuto.erro !== null) return estatuto
    return ok<DadosAnalise>({ igreja: igreja.dados, itens: itens.dados, documentos: documentos.dados, diretoria: diretoria.dados, maxAnos: estatuto.dados })
  })
  const concluir: Concluir = (r, sucesso) => {
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
    if (r.erro === null) recarregar()
  }
  const [ativando, umaVez] = useUmaVez()
  const regras = useRegrasDasIgrejas()

  return (
    <div className="tela-nova">
      <p className="trilha">
        <Link to="/igrejas/conferir">← Para conferir</Link>
      </p>
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ igreja, itens, documentos, diretoria, maxAnos }) => {
          if (!igreja) {
            return (
              <Aviso titulo="Igreja não encontrada">
                <p>Ela pode ter sido arquivada.</p>
              </Aviso>
            )
          }
          if (igreja.cadastro !== 'em_analise') {
            return (
              <Aviso titulo="Esta igreja já não está em análise">
                <p>
                  <Link to={`/igrejas/${igreja.id}`}>Abrir a ficha da igreja</Link>
                </p>
              </Aviso>
            )
          }
          const conferencia = conferenciaDaIgrejaNova(itens, documentos)
          // a Q5 (27/11/2026): os dados, o endereço, quem preside e o Cartão CNPJ (e a diretoria não recusada, 29/11/2026);
          // o resto ganha os dias depois da ativação
          const falta = oQueFaltaParaAtivar(itens, documentos, igreja.presidente_nome)
          // a diretoria recusada barra a ativação: aí a ata não "pode vir depois"
          const diretoriaRecusada = falta.includes('diretoria_recusada')
          const ultimo = (tipo: DocumentoIgreja['tipo']) => documentos.find((d) => d.tipo === tipo)
          const ata = ultimo('ata_diretoria')
          const daAta = ata ? diretoria.filter((m) => m.documento_id === ata.id) : []
          const detalhe: Record<ItemAnalise, string> = {
            dados: [
              igreja.sigla ? `${igreja.nome} (${igreja.sigla})` : igreja.nome,
              igreja.denominacao?.nome,
              igreja.cnpj && `CNPJ ${formatarCnpj(igreja.cnpj)}`,
              igreja.natureza_juridica && NOME_DA_NATUREZA[igreja.natureza_juridica],
              igreja.fundada_em && `fundada em ${igreja.fundada_em}`,
              igreja.membros && `cerca de ${igreja.membros} membros`,
            ]
              .filter(Boolean)
              .join(' · '),
            endereco:
              [igreja.endereco, igreja.bairro?.nome, igreja.cep && `CEP ${igreja.cep}`, igreja.telefone, igreja.email, igreja.site, igreja.convencao]
                .filter(Boolean)
                .join(' · ') || 'não informado',
            diretoria:
              daAta.length > 0
                ? `${daAta.map((m) => `${m.cargo}: ${m.nome}`).join(' · ')} · mandato até ${formatarData(ata?.valido_ate)}`
                : diretoriaRecusada
                  ? 'a ata com a diretoria ainda não veio: recusado o item, a igreja só é ativada com a ata nova'
                  : `a ata com a diretoria ainda não veio: pode vir depois (${regras.dias_para_mandar} dias, da ativação)`,
          }
          return (
            <>
              <section className="cabecalho-analise" aria-label="A igreja nova">
                <Ladrilho area="pessoas" icone="igreja" tamanho={52} />
                <span className="cabecalho-analise-texto">
                  <span className="cabecalho-ficha-modulo">Igrejas › Para conferir</span>
                  <h1>{igreja.nome}</h1>
                  <span className="sub-tela">
                    cadastro enviado por {igreja.presidente_nome ?? 'um ministro'} em {formatarDataDeInstante(igreja.criado_em)}
                  </span>
                </span>
                <span className="cabecalho-analise-lado">
                  <ProgressoConferencia feitos={conferencia.aprovados} total={conferencia.total} />
                </span>
              </section>
              <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
              <div className="analise-colunas">
                <section aria-labelledby="titulo-itens-igreja" className="aba-conteudo">
                  <h2 id="titulo-itens-igreja" className="titulo-secao">
                    Confira item por item
                  </h2>
                  <ul className="bloco lista-linhas lista-itens-pedido" aria-labelledby="titulo-itens-igreja">
                    {(Object.keys(NOME_DO_ITEM_ANALISE) as ItemAnalise[]).map((item) => (
                      <ItemDaIgreja
                        key={item}
                        igrejaId={igreja.id}
                        item={item}
                        conferido={itens.find((i) => i.item === item)}
                        detalhe={detalhe[item]}
                        aviso={
                          item === 'diretoria' ? (
                            <FaixaDoResultado
                              faixa={avisoDoEstatutoAoConferir(
                                daAta.map((m) => ({ cargo: m.cargo, inicio: m.inicio ?? '', fim: m.fim ?? '' })),
                                maxAnos,
                              )}
                            />
                          ) : undefined
                        }
                        concluir={concluir}
                      />
                    ))}
                    {DOCUMENTOS_DA_REGULARIDADE.map((tipo) => {
                      const d = ultimo(tipo)
                      if (!d) {
                        return (
                          <li key={tipo} aria-label={NOME_DO_DOCUMENTO[tipo]}>
                            <span className="linha-corpo">
                              <strong>{NOME_DO_DOCUMENTO[tipo]}</strong>
                              <span>
                                {tipo === 'cartao_cnpj'
                                  ? 'ainda não veio: sem ele a igreja não entra'
                                  : tipo === 'ata_diretoria' && diretoriaRecusada
                                    ? 'ainda não veio: com a diretoria recusada, a igreja só entra com a ata nova'
                                    : `ainda não veio: a igreja pode entrar e mandar depois (${regras.dias_para_mandar} dias, da ativação, ou fica suspensa)`}
                              </span>
                            </span>
                          </li>
                        )
                      }
                      return <LinhaDocumento key={tipo} d={d} podeConferir aoConcluir={concluir} />
                    })}
                  </ul>
                </section>
                <div className="coluna-atalhos">
                  <section className="bloco" aria-labelledby="titulo-entrar">
                    <h2 id="titulo-entrar">Para a igreja entrar</h2>
                    <p className="detalhe">
                      Libera com os dados, o endereço, quem preside e o Cartão CNPJ conferidos. O que ainda faltar ganha prazo, contado do dia
                      da ativação. Ativada, a igreja fica regular e o ministro que cadastrou vira o presidente dela.
                    </p>
                    <button
                      type="button"
                      className="botao botao-cheio"
                      disabled={falta.length > 0 || ativando}
                      aria-describedby={falta.length > 0 ? 'falta-para-ativar' : undefined}
                      onClick={() =>
                        void umaVez(async () => {
                          const r = await ativarIgreja(igreja.id)
                          if (r.erro !== null) return setRetorno({ erro: r.erro })
                          navigate(`/igrejas/${igreja.id}`, { replace: true, state: { mensagem: `${igreja.nome}: igreja ativada no COMEP.` } })
                        })
                      }
                    >
                      Ativar a igreja
                    </button>
                    {falta.length > 0 && (
                      <p className="detalhe" id="falta-para-ativar">
                        {faltaParaAtivarEmTexto(falta)}
                      </p>
                    )}
                    <p className="detalhe">Recusou um item? Ele volta para quem cadastrou, com o motivo, e só aquele item é enviado de novo.</p>
                  </section>
                  {ata && (
                    <section className="bloco">
                      <h2>A ata</h2>
                      <p className="detalhe">{resumoDoDocumento(ata)}</p>
                    </section>
                  )}
                  <section className="bloco" aria-labelledby="titulo-recusar-cadastro">
                    <h2 id="titulo-recusar-cadastro">Recusar o cadastro</h2>
                    <p className="detalhe">
                      Para quando a igreja não vai entrar (cadastro repetido, de outra cidade…). Nada se apaga: o cadastro é arquivado. Avise do
                      motivo quem cadastrou.
                    </p>
                    <BotaoConfirmar
                      texto="Recusar o cadastro"
                      confirmar="Confirmar: recusar e arquivar"
                      aviso={`Recusar o cadastro de "${igreja.nome}"?`}
                      desabilitado={ativando}
                      aoConfirmar={() =>
                        void umaVez(async () => {
                          const r = await arquivarIgreja(igreja.id)
                          if (r.erro !== null) return setRetorno({ erro: r.erro })
                          navigate('/igrejas/conferir', { replace: true, state: { mensagem: `Cadastro de "${igreja.nome}" recusado e arquivado.` } })
                        })
                      }
                    />
                  </section>
                </div>
              </div>
            </>
          )
        }}
      </MostrarCarga>
    </div>
  )
}

function ItemDaIgreja({
  igrejaId,
  item,
  conferido,
  detalhe,
  aviso,
  concluir,
}: {
  igrejaId: string
  item: ItemAnalise
  conferido: ConferenciaItem | undefined
  detalhe: string
  /** o aviso embaixo do item (a diretoria que passa do mandato do estatuto) */
  aviso?: ReactNode
  concluir: Concluir
}) {
  const nome = NOME_DO_ITEM_ANALISE[item]
  const situacao = conferido?.situacao ?? 'analise'
  const [mudando, setMudando] = useState(false)
  const [recusando, setRecusando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [enviando, umaVez] = useUmaVez()
  const decidindo = situacao === 'analise' || mudando
  const decidir = (aprovar: boolean) =>
    umaVez(async () => {
      const r = await conferirItemIgreja(igrejaId, item, aprovar, aprovar ? '' : motivo)
      concluir(r, aprovar ? `${nome}: aprovado.` : `${nome}: recusado.`)
      if (r.erro === null) {
        setMudando(false)
        setRecusando(false)
        setMotivo('')
      }
    })
  return (
    <li aria-label={nome}>
      <span className="linha-corpo">
        <strong>{nome}</strong>
        <span>{detalhe}</span>
        {aviso}
        {!decidindo && (
          <span className="linha-selo">
            <Selo tipo={situacao === 'aprovado' ? 'aprovado' : 'recusado'}>
              {situacao === 'aprovado' ? 'Aprovado' : `Recusado: ${conferido?.motivo ?? ''}`}
            </Selo>
            <button type="button" className="botao-link" onClick={() => setMudando(true)}>
              Mudar
            </button>
          </span>
        )}
        {decidindo && !recusando && (
          <span className="acoes-item">
            <button type="button" className="botao botao-secundario" disabled={enviando} onClick={() => setRecusando(true)}>
              Recusar
            </button>
            <button type="button" className="botao" disabled={enviando} onClick={() => void decidir(true)}>
              Aprovar
            </button>
          </span>
        )}
        {decidindo && recusando && (
          <form
            className="form-linha form-compacto"
            aria-label={`Recusar: ${nome}`}
            onSubmit={(e) => {
              e.preventDefault()
              void decidir(false)
            }}
          >
            <label>
              Motivo *
              <input required maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: falta o bairro" />
            </label>
            <button type="submit" className="botao botao-perigo-cheio" disabled={enviando}>
              Recusar o item
            </button>
            <button type="button" className="botao-texto" onClick={() => setRecusando(false)}>
              Cancelar
            </button>
          </form>
        )}
      </span>
    </li>
  )
}

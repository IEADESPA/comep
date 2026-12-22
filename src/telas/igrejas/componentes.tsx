// Peças das telas da igreja (Fase 5.5, partes 5 e 6), usadas pela secretaria (módulo Igrejas) e pelo pastor
// presidente (Minha igreja): a situação, os documentos com as partes (até 25 MB cada), a diretoria com o mandato
// ("mesmo mandato para todos", com exceção; vale o MENOR) e o envio de um documento.
import { useEffect, useId, useState, type ReactNode, type Ref } from 'react'
import { Link, useLocation } from 'react-router'
import { enquantoEnvia, useFocoDepoisDoEnvio } from '../../componentes/enquantoEnvia'
import { Icone } from '../../componentes/Icone'
import { Chip, Selo } from '../../componentes/Telas'
import {
  conferirDocumentoIgreja,
  enviarDocumentoIgreja,
  linkDocumentoIgreja,
  NOME_DA_NATUREZA,
  NOME_DO_DOCUMENTO,
  NOME_DO_NIVEL,
  type ArquivoParaEnviar,
  type DocumentoIgreja,
  type MembroDiretoriaIgreja,
  type NaturezaJuridica,
  type NivelIgreja,
  type TipoDocumentoIgreja,
} from '../../dados/igrejas'
import { useUmaVez } from '../../estado/useUmaVez'
import { avisarQueMandou, useAreaCritica } from '../../estado/versaoNova'
import { formatarData, formatarDataDeInstante, hojeIso } from '../../utilitarios/formatos'
import { prepararDocumento } from '../../utilitarios/imagens'
import { fimDoMandato, menorMandato, naturezaInicial, problemaNaNatureza, somarDias, tamanhoDoArquivo } from '../../utilitarios/regularizacao'
import {
  ANOS,
  ATALHOS_DE_ANOS,
  contarAnos,
  datasDaLinha,
  diretoriaInicial,
  ehParcial,
  faixaDoMandato,
  faltaNaDiretoria,
  membrosDaDiretoria,
  mudarFim,
  mudarPosse,
  nomeDoDocumento,
  resumoDoDocumento,
  textoDePartes,
  type EstadoDiretoria,
  type Faixa,
  type LinhaDiretoria,
  type OpcaoMinistro,
} from './regras'

export type Concluir = (r: { erro: string | null }, sucesso: string) => void

const AREA_DO_NIVEL = { regular: 'financas', suspensa: 'pessoas', sem_registro: 'assembleias', em_analise: 'eventos' } as const

/** A situação da igreja numa etiqueta: Regular, Suspensa, Sem registro ou Em análise. */
export function SeloNivel({ nivel }: { nivel: NivelIgreja }) {
  return <Chip area={AREA_DO_NIVEL[nivel]}>{NOME_DO_NIVEL[nivel]}</Chip>
}

/** Link temporário do arquivo (renova antes de vencer, se a página ficar aberta). */
export function LinkDocumento({ caminho, rotulo = 'Abrir' }: { caminho: string; rotulo?: string }) {
  const [link, setLink] = useState<string | null>(null)
  useEffect(() => {
    let ativo = true
    const buscar = () => void linkDocumentoIgreja(caminho).then((l) => ativo && setLink(l))
    buscar()
    const relogio = window.setInterval(buscar, 8 * 60_000)
    return () => {
      ativo = false
      window.clearInterval(relogio)
    }
  }, [caminho])
  return link ? (
    <a href={link} target="_blank" rel="noreferrer">
      {rotulo}
    </a>
  ) : null
}

/** As partes do documento, cada uma com o link. */
export function PartesDoDocumento({ d }: { d: DocumentoIgreja }) {
  const partes = d.partes.length > 0 ? d.partes : [{ id: d.id, ordem: 1, arquivo_caminho: d.arquivo_caminho, nome_arquivo: null, tamanho: null }]
  if (partes.length === 1) return <LinkDocumento caminho={partes[0].arquivo_caminho} rotulo="Ver o arquivo" />
  return (
    <span className="partes-links">
      {partes.map((p) => (
        <LinkDocumento key={p.id} caminho={p.arquivo_caminho} rotulo={`Parte ${p.ordem}`} />
      ))}
    </span>
  )
}

const SELO_DOC = {
  pendente: { tipo: 'analise', texto: 'Esperando a conferência' },
  conferido: { tipo: 'aprovado', texto: 'Conferido' },
  recusado: { tipo: 'recusado', texto: 'Recusado' },
} as const

/**
 * O "Conferir" que abre a página Conferir a diretoria (os cargos acrescentados e a eleição parcial) e leva junto de onde a
 * pessoa veio: decidido, a página volta para cá (M1 do portão da #177). Da fila, ela volta para a fila.
 */
export function ConferirNaPagina({ id, texto = 'Conferir' }: { id: string; texto?: string }) {
  const { pathname } = useLocation()
  return (
    <Link to={`/igrejas/conferir/documentos/diretoria/${id}`} state={{ voltarPara: pathname }} className="botao">
      {texto}
    </Link>
  )
}

/**
 * Um documento na lista, com o selo da secretaria e, para quem confere, Conferir e Recusar. A eleição parcial esperando
 * se confere na página Conferir a diretoria, que diz antes o que acontece com o acesso de presidente da igreja (#177).
 */
export function LinhaDocumento({ d, podeConferir, aoConcluir }: { d: DocumentoIgreja; podeConferir: boolean; aoConcluir: Concluir }) {
  const [recusando, setRecusando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [enviando, umaVez] = useUmaVez()
  const nome = nomeDoDocumento(d)
  const selo = SELO_DOC[d.situacao]
  const naPagina = ehParcial(d)
  const decidir = (aceito: boolean) =>
    umaVez(async () => {
      const r = await conferirDocumentoIgreja(d.id, aceito, aceito ? '' : motivo)
      aoConcluir(r, aceito ? `${nome}: conferido.` : `${nome}: recusado.`)
    })
  return (
    <li aria-label={nome}>
      <span className="linha-corpo">
        <strong>{nome}</strong>
        <span>{resumoDoDocumento(d)}</span>
        <span>
          enviado em {formatarDataDeInstante(d.criado_em)}
          {d.partes.length > 1 && ` · em ${d.partes.length} partes`}
          {d.conferido_em && d.situacao !== 'pendente' && ` · ${d.situacao === 'conferido' ? 'conferido' : 'recusado'} em ${formatarDataDeInstante(d.conferido_em)}`}
          {' · '}
          <PartesDoDocumento d={d} />
        </span>
        <span className="linha-selo">
          <Selo tipo={selo.tipo}>{d.situacao === 'recusado' ? `Recusado: ${d.motivo_recusa ?? ''}` : selo.texto}</Selo>
        </span>
        {podeConferir && d.situacao === 'pendente' && naPagina && (
          <span className="acoes-item">
            {/* R6 da rodada 160: os outros documentos conferem ali mesmo; a parcial abre outra página */}
            <ConferirNaPagina id={d.id} texto="Conferir na página" />
          </span>
        )}
        {podeConferir && d.situacao === 'pendente' && !naPagina && !recusando && (
          <span className="acoes-item">
            <button type="button" className="botao botao-secundario" disabled={enviando} onClick={() => setRecusando(true)}>
              Recusar
            </button>
            <button type="button" className="botao" disabled={enviando} onClick={() => void decidir(true)}>
              Conferir
            </button>
          </span>
        )}
        {podeConferir && d.situacao === 'pendente' && !naPagina && recusando && (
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
              <input required maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: falta a assinatura" />
            </label>
            <button type="submit" className="botao botao-perigo-cheio" disabled={enviando}>
              Recusar o documento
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

// ---------------------------------------------------------------------
// As partes do documento: até 25 MB cada; a foto é reduzida no aparelho
// ---------------------------------------------------------------------

export type ArquivoEscolhido = ArquivoParaEnviar & { tamanhoOriginal: number }

export function EscolherArquivos({
  arquivos,
  aoMudar,
  rotulo = 'os arquivos do documento',
}: {
  arquivos: ArquivoEscolhido[]
  aoMudar: (a: ArquivoEscolhido[]) => void
  rotulo?: string
}) {
  const [erros, setErros] = useState<string[]>([])
  // a trava contra o segundo envio: o arquivo que chega no meio (arrastado até o campo, sem o clique) é descartado (#198)
  const [lendo, umaVez] = useUmaVez()
  const id = useId()
  return (
    <div className="escolher-arquivos">
      {arquivos.length > 0 && (
        <ul className="lista-partes" aria-label="Partes escolhidas">
          {arquivos.map((a, i) => (
            <li key={`${a.nome}-${i}`}>
              <Icone nome="check" tamanho={16} traco={2.6} />
              <span className="lista-partes-nome">
                {arquivos.length > 1 && `Parte ${i + 1}: `}
                {a.nome}
              </span>
              <span className="lista-partes-tamanho">
                {tamanhoDoArquivo(a.blob.size)}
                {a.blob.size < a.tamanhoOriginal * 0.9 && ` (era ${tamanhoDoArquivo(a.tamanhoOriginal)})`}
              </span>
              <button type="button" className="botao-texto" onClick={() => aoMudar(arquivos.filter((_, j) => j !== i))}>
                Tirar
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="zona-envio" htmlFor={id}>
        <Icone nome="enviar" tamanho={24} />
        <strong>{lendo ? 'Preparando…' : arquivos.length > 0 ? '+ Adicionar outra parte' : `Escolher ${rotulo}`}</strong>
        <span>PDF ou foto, até 25 MB cada. Documento grande vai em partes; a foto é reduzida sozinha.</span>
      </label>
      <input
        id={id}
        type="file"
        multiple
        accept="application/pdf,image/*"
        className="somente-leitor"
        aria-label={`Escolher ${rotulo}`}
        {...enquantoEnvia(lendo)}
        onChange={(ev) => {
          const lista = Array.from(ev.target.files ?? [])
          ev.target.value = ''
          if (lista.length === 0) return
          void umaVez(async () => {
            const prontos: ArquivoEscolhido[] = []
            const novosErros: string[] = []
            for (const arquivo of lista) {
              const pronto = await prepararDocumento(arquivo)
              if ('erro' in pronto) novosErros.push(pronto.erro)
              else prontos.push({ ...pronto, nome: arquivo.name, tamanhoOriginal: arquivo.size })
            }
            setErros(novosErros)
            if (prontos.length > 0) aoMudar([...arquivos, ...prontos].slice(0, 20))
          })
        }}
      />
      {erros.map((e) => (
        <p key={e} className="erro" role="alert">
          {e}
        </p>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------
// A diretoria e o mandato (9.29, opção 2, rodada 40): a posse e o fim, sempre as duas datas, com os atalhos dos anos;
// "mesmo mandato para todos", com a exceção (vale o MENOR); o aviso do estatuto da igreja, que não barra
// ---------------------------------------------------------------------

/** A faixa do resultado (a diretoria vale até…, passa do estatuto…). */
export function FaixaDoResultado({ faixa }: { faixa: Faixa | null }) {
  if (!faixa) return null
  return (
    <div className={faixa.tipo === 'ok' ? 'faixa-resultado faixa-ok faixa-borda' : 'faixa-resultado faixa-atencao faixa-borda'} role="status">
      <strong>{faixa.titulo}</strong>
      <span>{faixa.texto}</span>
    </div>
  )
}

/** "O estatuto desta igreja: mandato de até 4 anos (informado pela secretaria)." */
export function LinhaDoEstatuto({ maxAnos, passou }: { maxAnos: number | null; passou: boolean }) {
  if (!maxAnos) return null
  return (
    <p className={passou ? 'linha-estatuto passou so-computador' : 'linha-estatuto so-computador'}>
      <Icone nome="documento" tamanho={14} />
      <span>
        O estatuto desta igreja: mandato de <strong>até {maxAnos === 1 ? '1 ano' : `${maxAnos} anos`}</strong> (informado pela secretaria).
      </span>
    </p>
  )
}

export function FormDiretoria({
  estado,
  aoMudar,
  ministros,
  textoMinistro = 'Ministro associado',
  maxAnos = null,
}: {
  estado: EstadoDiretoria
  aoMudar: (e: EstadoDiretoria) => void
  ministros: OpcaoMinistro[]
  textoMinistro?: string
  /** o mandato máximo pelo estatuto da igreja (rodada 40, pergunta 1): só avisa */
  maxAnos?: number | null
}) {
  const [maisAnos, setMaisAnos] = useState(false)
  const idTitulo = useId()
  const mudarLinha = (i: number, parte: Partial<LinhaDiretoria>) =>
    aoMudar({ ...estado, linhas: estado.linhas.map((l, j) => (j === i ? { ...l, ...parte } : l)) })
  const membros = membrosDaDiretoria(estado)
  const ate = menorMandato(membros)
  const temExcecao = membros.some((m) => m.fim !== membros[0]?.fim)
  const passou = !!maxAnos && membros.some((m) => m.inicio && m.fim && m.fim > fimDoMandato(m.inicio, maxAnos))
  const foraDosAtalhos = estado.anos !== null && !(ATALHOS_DE_ANOS as readonly number[]).includes(estado.anos)
  return (
    <div className="form-diretoria">
      <section className="cartao-mandato" aria-labelledby={idTitulo}>
        <h3 id={idTitulo}>Mandato da diretoria</h3>
        <div className="mandato-datas">
          <label>
            Posse (data da ata)
            <input type="date" value={estado.posse} onChange={(e) => aoMudar(mudarPosse(estado, e.target.value))} />
          </label>
          <label>
            Fim do mandato
            <input
              type="date"
              min={estado.posse ? somarDias(estado.posse, 1) : undefined}
              value={estado.fim}
              onChange={(e) => aoMudar(mudarFim(estado, e.target.value))}
            />
          </label>
          <div className="mandato-atalhos" role="group" aria-label="Ou conte os anos">
            <span className="mandato-atalhos-rotulo" aria-hidden="true">
              <span className="so-computador">Ou conte os anos</span>
              <span className="so-celular">Contar:</span>
            </span>
            <span className="mandato-atalhos-botoes">
              {ATALHOS_DE_ANOS.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={estado.anos === n ? 'atalho-anos aceso' : 'atalho-anos'}
                  aria-pressed={estado.anos === n}
                  onClick={() => aoMudar(contarAnos(estado, n))}
                >
                  {n} anos
                </button>
              ))}
              {maisAnos || foraDosAtalhos ? (
                <select
                  className="atalho-anos-lista"
                  aria-label="Anos do mandato"
                  value={estado.anos ?? ''}
                  onChange={(e) => e.target.value && aoMudar(contarAnos(estado, Number(e.target.value)))}
                >
                  <option value="">anos</option>
                  {ANOS.map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? '1 ano' : `${n} anos`}
                    </option>
                  ))}
                </select>
              ) : (
                <button type="button" className="atalho-anos so-computador" onClick={() => setMaisAnos(true)}>
                  mais
                </button>
              )}
            </span>
          </div>
        </div>
        <label className="caixa-marcar">
          <input
            type="checkbox"
            checked={estado.mesmo}
            onChange={(e) =>
              aoMudar({
                ...estado,
                mesmo: e.target.checked,
                // sem o mesmo mandato, cada cargo começa nas datas da ata
                linhas: e.target.checked ? estado.linhas : estado.linhas.map((l) => ({ ...l, posse: l.posse || estado.posse, fim: l.fim || estado.fim })),
              })
            }
          />
          Mesmo mandato para todos os cargos
        </label>
        <LinhaDoEstatuto maxAnos={maxAnos} passou={passou} />
      </section>
      <ul className="lista-linhas bloco linhas-diretoria" aria-label="Cargos da diretoria">
        {estado.linhas.map((l, i) => {
          const proprio = !estado.mesmo || l.personalizado
          const datas = datasDaLinha(estado, l)
          const menor = !!datas.fim && datas.fim === ate && temExcecao
          return (
            <li key={i} aria-label={`Cargo ${i + 1}`} className={proprio && estado.mesmo ? 'linha-cargo-propria' : undefined}>
              <span className="linha-cargo">
                <label>
                  <span className="somente-leitor">Cargo</span>
                  <input aria-label={`Cargo ${i + 1}`} maxLength={80} value={l.cargo} placeholder="Cargo" onChange={(e) => mudarLinha(i, { cargo: e.target.value })} />
                </label>
                <label>
                  <span className="somente-leitor">Quem ocupa</span>
                  <select aria-label={`Quem ocupa o cargo ${i + 1}`} value={l.pessoa_id} onChange={(e) => mudarLinha(i, { pessoa_id: e.target.value })}>
                    <option value="">Escrever o nome completo</option>
                    {ministros.map((m) => (
                      <option key={m.pessoa_id} value={m.pessoa_id}>
                        {m.nome}
                        {m.numero ? ` (nº ${String(m.numero).padStart(4, '0')})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                {!l.pessoa_id && (
                  <label>
                    <span className="somente-leitor">Nome completo</span>
                    <input
                      aria-label={`Nome completo ${i + 1}`}
                      maxLength={200}
                      value={l.nome}
                      placeholder="Nome completo"
                      onChange={(e) => mudarLinha(i, { nome: e.target.value })}
                    />
                  </label>
                )}
              </span>
              {proprio && (
                <span className="linha-cargo-datas">
                  <input
                    type="date"
                    aria-label={`Posse do cargo ${i + 1}`}
                    value={l.posse || estado.posse}
                    onChange={(e) => mudarLinha(i, { posse: e.target.value })}
                  />
                  <input type="date" aria-label={`Fim do mandato do cargo ${i + 1}`} value={l.fim || estado.fim} onChange={(e) => mudarLinha(i, { fim: e.target.value })} />
                </span>
              )}
              <span className="linha-cargo-lado">
                <span className={menor ? 'linha-cargo-ate texto-atencao' : 'linha-cargo-ate'}>
                  {!datas.fim ? 'sem o fim' : proprio ? (
                    <>
                      <span className="so-computador">até {formatarData(datas.fim)}</span>
                      <span className="so-celular">
                        de {formatarData(datas.inicio)} a {formatarData(datas.fim)}
                      </span>
                    </>
                  ) : (
                    `até ${formatarData(datas.fim)}`
                  )}
                </span>
                {estado.mesmo && (
                  <button
                    type="button"
                    className="botao-link"
                    onClick={() => mudarLinha(i, { personalizado: !l.personalizado, posse: l.posse || estado.posse, fim: l.fim || estado.fim })}
                  >
                    {l.personalizado ? (
                      <>
                        <span className="so-computador">Voltar ao padrão</span>
                        <span className="so-celular">Padrão</span>
                      </>
                    ) : (
                      'Personalizar'
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className="botao-texto"
                  aria-label={`Tirar o cargo ${i + 1}`}
                  onClick={() => aoMudar({ ...estado, linhas: estado.linhas.filter((_, j) => j !== i) })}
                >
                  Tirar
                </button>
              </span>
            </li>
          )
        })}
      </ul>
      <button
        type="button"
        className="botao-link mais-um-cargo"
        disabled={estado.linhas.length >= 30}
        onClick={() => aoMudar({ ...estado, linhas: [...estado.linhas, { cargo: '', pessoa_id: '', nome: '', personalizado: false, posse: '', fim: '' }] })}
      >
        + Adicionar cargo
      </button>
      <FaixaDoResultado faixa={faixaDoMandato(membros, maxAnos)} />
      <p className="detalhe">
        Não existe mandato sem prazo nem vitalício: confira no estatuto e na ata o tempo de cada cargo. O presidente segue a mesma
        regra. {textoMinistro === 'Ministro associado' ? 'Quem não é ministro associado entra pelo nome completo.' : textoMinistro}
      </p>
    </div>
  )
}

/**
 * A ata no alto (9.27 a 9.29): o ícone, o nome, o que ela é e a ação ("Abrir" a que já está lá; "Trocar" a escolhida).
 * Com `ref`, a caixa recebe o foco do teclado (a ata que acabou de ser escolhida, #199), com o papel de grupo e o nome
 * dela, para o leitor de tela dizer onde o foco chegou.
 */
export function CaixaDaAta({ titulo, sub, acao, ref }: { titulo: string; sub: ReactNode; acao?: ReactNode; ref?: Ref<HTMLDivElement> }) {
  const focavel = ref ? { ref, tabIndex: -1, role: 'group', 'aria-label': titulo } : {}
  return (
    <div className="caixa-ata" {...focavel}>
      <span className="caixa-ata-icone" aria-hidden="true">
        <Icone nome="documento" tamanho={18} />
      </span>
      <span className="caixa-ata-texto">
        <strong>{titulo}</strong>
        <span>{sub}</span>
      </span>
      {acao && <span className="caixa-ata-acao">{acao}</span>}
    </div>
  )
}


/** A ata escolhida para mandar: sem arquivo, o "Escolher"; com ele, a caixa com o "Trocar" (9.29). */
export function AtaEscolhida({
  arquivos,
  aoMudar,
  titulo,
  rotulo = 'os arquivos do documento',
}: {
  arquivos: ArquivoEscolhido[]
  aoMudar: (a: ArquivoEscolhido[]) => void
  titulo: string
  rotulo?: string
}) {
  // escolhida por aqui: o foco do teclado vai para a caixa, que toma o lugar do "Escolher" (#199, decisão de 21/12/2026)
  const [caixa, focarNaCaixa] = useFocoDepoisDoEnvio<HTMLDivElement>()
  if (arquivos.length === 0) {
    const escolheu = (a: ArquivoEscolhido[]) => {
      focarNaCaixa()
      aoMudar(a)
    }
    return <EscolherArquivos arquivos={arquivos} aoMudar={escolheu} rotulo={rotulo} />
  }
  return (
    <CaixaDaAta
      ref={caixa}
      titulo={titulo}
      sub={`${textoDePartes(arquivos.length)} · escolhida`}
      acao={
        <button type="button" className="botao-link" onClick={() => aoMudar([])}>
          Trocar
        </button>
      }
    />
  )
}

/** A ata que já está no sistema, com o link para abrir. */
/** A ata que já está no sistema, com o "Abrir". `subCelular`: o texto curto do celular (como no desenho da 9.30). */
export function AtaDoSistema({ ata, titulo, sub, subCelular }: { ata: DocumentoIgreja; titulo: string; sub: string; subCelular?: string }) {
  const partes = ata.partes.length > 0 ? ata.partes : [{ arquivo_caminho: ata.arquivo_caminho }]
  const texto = `${sub} · ${textoDePartes(partes.length)}`
  return (
    <CaixaDaAta
      titulo={titulo}
      sub={
        subCelular === undefined ? (
          texto
        ) : (
          <>
            <span className="so-computador">{texto}</span>
            <span className="so-celular">{subCelular}</span>
          </>
        )
      }
      acao={<LinkDocumento caminho={partes[0].arquivo_caminho} />}
    />
  )
}

// ---------------------------------------------------------------------
// Mandar um documento (o tipo, as datas, a natureza ou a diretoria, e as partes)
// ---------------------------------------------------------------------

/** O último dia do ano da data (o alvará vale até 31/12). */
const fimDoAno = (data: string) => `${data.slice(0, 4)}-12-31`

export function FormDocumento({
  igrejaId,
  tipoFixo,
  tipos = ['estatuto', 'cartao_cnpj', 'ata_diretoria', 'alvara', 'outro'],
  naturezaDaIgreja,
  ministros,
  diretoriaAtual,
  presidente,
  antecipado,
  textoBotao = 'Mandar o documento',
  pelaSecretaria = false,
  maxAnos = null,
  aoConcluir,
  rodape,
}: {
  igrejaId: string
  tipoFixo?: TipoDocumentoIgreja
  tipos?: TipoDocumentoIgreja[]
  naturezaDaIgreja: NaturezaJuridica | null
  ministros: OpcaoMinistro[]
  diretoriaAtual: MembroDiretoriaIgreja[]
  presidente?: OpcaoMinistro | null
  /** o documento seguinte: as datas começam depois do atual */
  antecipado?: { de: string } | null
  textoBotao?: string
  /** a secretaria ou a presidência lança pela ficha da igreja: o documento já entra conferido (decisão de 07/12/2026) */
  pelaSecretaria?: boolean
  /** a ata: o mandato máximo pelo estatuto da igreja (só avisa; rodada 40) */
  maxAnos?: number | null
  aoConcluir: Concluir
  rodape?: ReactNode
}) {
  // mandar um documento: a versão nova nunca recarrega sozinha no meio (rodada 40, 13.12)
  useAreaCritica('cadastro', 'o documento')
  const hoje = hojeIso()
  const [tipo, setTipo] = useState<TipoDocumentoIgreja>(tipoFixo ?? tipos[0])
  const [descricao, setDescricao] = useState('')
  // S7-02 (a): começa na natureza da igreja; sem ela, nada marcado (o Cartão CNPJ só sai com a escolha)
  const [natureza, setNatureza] = useState<NaturezaJuridica | null>(() => naturezaInicial(naturezaDaIgreja))
  const [mudaNatureza, setMudaNatureza] = useState(false)
  const inicioAlvara = antecipado?.de ?? hoje
  const [validoDe, setValidoDe] = useState(inicioAlvara)
  const [validoAte, setValidoAte] = useState(fimDoAno(inicioAlvara))
  const [diretoria, setDiretoria] = useState<EstadoDiretoria>(() => {
    const e = diretoriaInicial(diretoriaAtual, presidente)
    return antecipado ? mudarPosse(e, antecipado.de) : e
  })
  const [arquivos, setArquivos] = useState<ArquivoEscolhido[]>([])
  const [subindo, setSubindo] = useState<number | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const tipoAtual = tipoFixo ?? tipo
  const falta =
    arquivos.length === 0
      ? 'Escolha o arquivo do documento.'
      : tipoAtual === 'ata_diretoria'
        ? faltaNaDiretoria(diretoria)
        : tipoAtual === 'outro' && !descricao.trim()
          ? 'Diga que documento é este.'
          : tipoAtual === 'alvara' && (!validoAte || !validoDe)
            ? 'Informe de quando até quando o alvará vale.'
            : problemaNaNatureza(tipoAtual, natureza)

  async function mandar() {
    const r = await enviarDocumentoIgreja(
      igrejaId,
      {
        tipo: tipoAtual,
        descricao: tipoAtual === 'outro' ? descricao : undefined,
        valido_de: tipoAtual === 'alvara' ? validoDe : undefined,
        valido_ate: tipoAtual === 'alvara' ? validoAte : undefined,
        natureza: tipoAtual === 'cartao_cnpj' ? (natureza ?? undefined) : undefined,
        muda_natureza: tipoAtual === 'ata_diretoria' ? mudaNatureza : undefined,
        diretoria: tipoAtual === 'ata_diretoria' ? membrosDaDiretoria(diretoria) : undefined,
        pela_secretaria: pelaSecretaria,
      },
      arquivos,
      (n) => setSubindo(n),
    )
    setSubindo(null)
    if (r.erro === null) avisarQueMandou()
    aoConcluir(r, `${NOME_DO_DOCUMENTO[tipoAtual]}: enviado.`)
    if (r.erro === null) setArquivos([])
  }

  return (
    <form
      className="form-documento"
      aria-label={tipoFixo ? `Mandar: ${NOME_DO_DOCUMENTO[tipoFixo]}` : 'Mandar um documento'}
      onSubmit={(e) => {
        e.preventDefault()
        void umaVez(mandar)
      }}
    >
      {!tipoFixo && (
        <label>
          Documento
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoDocumentoIgreja)}>
            {tipos.map((t) => (
              <option key={t} value={t}>
                {NOME_DO_DOCUMENTO[t]}
              </option>
            ))}
          </select>
        </label>
      )}
      {tipoAtual === 'outro' && (
        <label>
          Que documento é? *
          <input value={descricao} maxLength={300} onChange={(e) => setDescricao(e.target.value)} />
        </label>
      )}
      {tipoAtual === 'alvara' && (
        <div className="grade-form">
          <label>
            Vale a partir de *
            <input type="date" value={validoDe} onChange={(e) => setValidoDe(e.target.value)} />
          </label>
          <label>
            Vale até *
            <input type="date" min={validoDe || undefined} value={validoAte} onChange={(e) => setValidoAte(e.target.value)} />
          </label>
          <p className="detalhe largura-total">
            O alvará de licenciamento já inclui o Corpo de Bombeiros e a Vigilância Sanitária. Ele vale até 31/12; o do ano seguinte
            pode ir antes, e entra sozinho no dia certo.
          </p>
        </div>
      )}
      {tipoAtual === 'cartao_cnpj' && (
        <fieldset className="opcoes-radio">
          <legend>Natureza jurídica (como está no Cartão CNPJ)</legend>
          {(Object.keys(NOME_DA_NATUREZA) as NaturezaJuridica[]).map((n) => (
            <label key={n} className="caixa-marcar">
              <input type="radio" name="natureza-cartao" checked={natureza === n} onChange={() => setNatureza(n)} />
              {NOME_DA_NATUREZA[n]}
            </label>
          ))}
        </fieldset>
      )}
      {tipoAtual === 'ata_diretoria' && (
        <>
          {/* a ata no alto, com o Trocar (9.29, rodada 40) */}
          <AtaEscolhida
            arquivos={arquivos}
            aoMudar={setArquivos}
            titulo={diretoria.posse ? `Ata da eleição de ${formatarData(diretoria.posse)}` : 'A ata da eleição'}
          />
          <FormDiretoria estado={diretoria} aoMudar={setDiretoria} ministros={ministros} maxAnos={maxAnos} />
          {naturezaDaIgreja === 'associacao_privada' && (
            <label className="caixa-marcar">
              <input type="checkbox" checked={mudaNatureza} onChange={(e) => setMudaNatureza(e.target.checked)} />
              Esta ata muda a natureza para organização religiosa (depois dela, o Cartão CNPJ novo tem prazo)
            </label>
          )}
        </>
      )}
      {tipoAtual !== 'ata_diretoria' && <EscolherArquivos arquivos={arquivos} aoMudar={setArquivos} />}
      {rodape}
      {pelaSecretaria && (
        <p className="detalhe">
          Ao mandar por aqui, o documento já entra conferido: fica registrado que foi lançado pela secretaria ou pela presidência.
        </p>
      )}
      {falta && arquivos.length > 0 && <p className="detalhe">{falta}</p>}
      <div className="acoes">
        <button type="submit" className="botao" disabled={enviando || falta !== null}>
          {subindo !== null ? `Enviando ${subindo} de ${arquivos.length}…` : enviando ? 'Enviando…' : textoBotao}
        </button>
      </div>
    </form>
  )
}

/** Os números grandes do alto (regulares, suspensas, sem registro, filiais). */
export function NumerosGrandes({ itens }: { itens: { rotulo: string; valor: number; area: 'financas' | 'pessoas' | 'assembleias' | 'eventos' }[] }) {
  return (
    <ul className="numeros-grandes" aria-label="Os números das igrejas">
      {itens.map((n) => (
        <li key={n.rotulo} className={`area-${n.area}`}>
          <span>{n.rotulo}</span>
          <strong>{n.valor}</strong>
        </li>
      ))}
    </ul>
  )
}

// Os jeitos novos de mudar a diretoria (rodada 40, aprovada em 08/12/2026; issues #125 e #126), usados pela Minha igreja
// (quem preside: espera a secretaria conferir) e pela ficha da igreja (a secretaria e a presidência: entra já conferido):
//   * 9.27 — acrescentar o cargo que faltou à MESMA ata (a posse e o fim vêm da ata);
//   * 9.28 — a eleição parcial: a ata nova só com os cargos eleitos; quem sai deixa o cargo na véspera da posse do
//     eleito, e o eleito fica, por padrão, até o fim da diretoria em vigor (a data muda, se a ata disser outra).
import { Fragment, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icone } from '../../componentes/Icone'
import { Chip } from '../../componentes/Telas'
import { acrescentarCargos, enviarDocumentoIgreja, type DocumentoIgreja, type MembroDiretoriaIgreja, type MembroNovo } from '../../dados/igrejas'
import { avisarQueMandou, useAreaCritica } from '../../estado/versaoNova'
import { useUmaVez } from '../../estado/useUmaVez'
import { formatarData } from '../../utilitarios/formatos'
import { somarDias } from '../../utilitarios/regularizacao'
import { AtaDoSistema, AtaEscolhida, CaixaDaAta, EscolherArquivos, FaixaDoResultado, type ArquivoEscolhido, type Concluir } from './componentes'
import { comoFicaAParcial, faixaDoAcrescimo, pesoDoCargo, recolhidosNoCelular, type Eleito, type OpcaoMinistro } from './regras'

const numero = (n: number) => String(n).padStart(4, '0')

/** O título da página, com a seta de voltar (no celular, o título curto). */
export function TituloDaMudanca({ titulo, curto, voltar, aoVoltar }: { titulo: string; curto: string; voltar: string; aoVoltar?: () => void }) {
  return (
    <div className="titulo-com-voltar titulo-da-mudanca">
      {aoVoltar ? (
        <button type="button" className="voltar-celular voltar-botao" aria-label="Voltar aos cargos" onClick={aoVoltar}>
          <Icone nome="voltar" tamanho={24} traco={2.4} />
        </button>
      ) : (
        <Link to={voltar} className="voltar-celular" aria-label="Voltar à diretoria">
          <Icone nome="voltar" tamanho={24} traco={2.4} />
        </Link>
      )}
      <h1 id="titulo-mudanca">
        <span className="so-computador">{titulo}</span>
        <span className="so-celular">{curto}</span>
      </h1>
    </div>
  )
}

/** "ministro nº 0021" (o ministro associado) ou "nome completo" (quem entrou pelo nome). */
export function EtiquetaDeQuem({ pessoaId, ministros }: { pessoaId: string | null; ministros: OpcaoMinistro[] }) {
  if (!pessoaId) return <span className="chip chip-neutro">nome completo</span>
  const n = ministros.find((m) => m.pessoa_id === pessoaId)?.numero
  return <Chip area="pessoas">{n ? `ministro nº ${numero(n)}` : 'ministro'}</Chip>
}

/** O cargo em cima, em letra pequena, e o nome embaixo (a linha da diretoria nos desenhos da rodada 40). */
export function CargoENome({ cargo, nome, sub, subClasse }: { cargo: string; nome: ReactNode; sub?: ReactNode; subClasse?: string }) {
  return (
    <span className="cargo-e-nome">
      <span className="cargo-rotulo">{cargo}</span>
      <strong>{nome}</strong>
      {sub && <span className={subClasse ?? 'detalhe'}>{sub}</span>}
    </span>
  )
}

/** Quem ocupa o cargo: o ministro associado (da lista) ou o nome completo. */
function QuemOcupa({
  i,
  rotulo,
  pessoaId,
  nome,
  ministros,
  aoMudar,
}: {
  i: number
  rotulo: string
  pessoaId: string
  nome: string
  ministros: OpcaoMinistro[]
  aoMudar: (parte: { pessoa_id?: string; nome?: string }) => void
}) {
  const n = ministros.find((m) => m.pessoa_id === pessoaId)?.numero
  return (
    <span className="quem-ocupa">
      <span className="rotulo-com-dica">
        <span>{rotulo}</span>
        <span className="dica">{pessoaId ? (n ? `ministro nº ${numero(n)}` : 'ministro') : 'nome completo'}</span>
      </span>
      <select aria-label={`${rotulo} ${i + 1}`} value={pessoaId} onChange={(e) => aoMudar({ pessoa_id: e.target.value })}>
        <option value="">Escrever o nome completo</option>
        {ministros.map((m) => (
          <option key={m.pessoa_id} value={m.pessoa_id}>
            {m.nome}
            {m.numero ? ` (nº ${numero(m.numero)})` : ''}
          </option>
        ))}
      </select>
      {!pessoaId && (
        <input aria-label={`Nome completo ${i + 1}`} maxLength={200} value={nome} placeholder="Nome completo" onChange={(e) => aoMudar({ nome: e.target.value })} />
      )}
    </span>
  )
}

const nomeDe = (pessoaId: string, nome: string, ministros: OpcaoMinistro[]) =>
  pessoaId ? (ministros.find((m) => m.pessoa_id === pessoaId)?.nome ?? '') : nome.trim()

// ---------------------------------------------------------------------
// 9.27 — Acrescentar cargo à mesma ata
// ---------------------------------------------------------------------

type CargoNovo = { cargo: string; pessoa_id: string; nome: string; posse: string; fim: string }

export function FormAcrescentarCargo({
  ata,
  vigor,
  ministros,
  recusados = [],
  pelaSecretaria = false,
  aoConcluir,
  aoCancelar,
}: {
  ata: DocumentoIgreja
  /** a diretoria em vigor hoje (para o "como a diretoria vai ficar") */
  vigor: MembroDiretoriaIgreja[]
  ministros: OpcaoMinistro[]
  /** os cargos que a secretaria recusou: voltam preenchidos, para corrigir ali mesmo */
  recusados?: MembroDiretoriaIgreja[]
  pelaSecretaria?: boolean
  aoConcluir: Concluir
  aoCancelar: () => void
}) {
  useAreaCritica('cadastro', 'o formulário')
  const vazio = (): CargoNovo => ({ cargo: '', pessoa_id: '', nome: '', posse: ata.valido_de ?? '', fim: ata.valido_ate ?? '' })
  const [novos, setNovos] = useState<CargoNovo[]>(() =>
    recusados.length > 0
      ? recusados.map((r) => ({
          cargo: r.cargo,
          pessoa_id: r.pessoa_id ?? '',
          nome: r.pessoa_id ? '' : r.nome,
          posse: r.inicio ?? ata.valido_de ?? '',
          fim: r.fim ?? ata.valido_ate ?? '',
        }))
      : [vazio()],
  )
  const [arquivos, setArquivos] = useState<ArquivoEscolhido[]>([])
  const [juntar, setJuntar] = useState(false)
  const [subindo, setSubindo] = useState<number | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const mudar = (i: number, parte: Partial<CargoNovo>) => setNovos((l) => l.map((n, j) => (j === i ? { ...n, ...parte } : n)))

  const membros: MembroNovo[] = novos
    .filter((n) => n.cargo.trim() && (n.pessoa_id || n.nome.trim()))
    .map((n) => ({ cargo: n.cargo.trim(), pessoa_id: n.pessoa_id || null, nome: n.pessoa_id ? undefined : n.nome.trim(), inicio: n.posse, fim: n.fim }))
  const falta =
    membros.length === 0
      ? 'Informe o cargo e quem o ocupa.'
      : membros.some((m) => !m.inicio || !m.fim)
        ? 'Informe a posse e o fim de cada cargo (os da ata).'
        : membros.some((m) => m.fim <= m.inicio)
          ? 'O fim do mandato vem depois da posse.'
          : novos.some((n) => n.cargo.trim() && !n.pessoa_id && n.nome.trim() && n.nome.trim().length < 5)
            ? 'Escreva o nome completo de quem ocupa cada cargo.'
            : null

  // como a diretoria vai ficar: a de hoje e os cargos novos, na ordem dos cargos
  const linhas = [
    ...vigor.map((m) => ({ chave: m.id, cargo: m.cargo, nome: m.nome, novo: false, fim: m.fim ?? '' })),
    ...membros.map((m, i) => ({ chave: `novo-${i}`, cargo: m.cargo, nome: nomeDe(m.pessoa_id ?? '', m.nome ?? '', ministros), novo: true, fim: m.fim })),
  ].sort((a, b) => pesoDoCargo(a.cargo) - pesoDoCargo(b.cargo))

  async function mandar(e: FormEvent) {
    e.preventDefault()
    await umaVez(async () => {
      const r = await acrescentarCargos(ata, membros, arquivos, pelaSecretaria, (n) => setSubindo(n))
      setSubindo(null)
      if (r.erro === null) avisarQueMandou()
      aoConcluir(r, pelaSecretaria ? 'Cargos acrescentados à ata (já conferidos).' : 'Cargos enviados: a secretaria vai conferir pela ata.')
    })
  }

  return (
    <form className="pagina-duas-colunas" aria-label="Acrescentar cargo à ata" onSubmit={(e) => void mandar(e)}>
      <div className="coluna-principal">
        <section className="bloco">
          <AtaDoSistema ata={ata} titulo={`Na ata da eleição de ${formatarData(ata.valido_de)}`} sub="a mesma, já conferida" />
          <p className="detalhe">
            O cargo tem de estar escrito nesta ata: a secretaria confere por ela. A posse e o fim vêm da ata; mude só se ela disser outra data.
          </p>
          <ul className="linhas-acrescentar" aria-label="Cargos para acrescentar">
            {novos.map((n, i) => (
              <li key={i} aria-label={`Cargo novo ${i + 1}`}>
                <label>
                  Cargo
                  <input aria-label={`Cargo ${i + 1}`} maxLength={80} value={n.cargo} onChange={(e) => mudar(i, { cargo: e.target.value })} />
                </label>
                <QuemOcupa i={i} rotulo="Quem ocupa" pessoaId={n.pessoa_id} nome={n.nome} ministros={ministros} aoMudar={(p) => mudar(i, p)} />
                <label>
                  Posse
                  <input type="date" aria-label={`Posse do cargo ${i + 1}`} value={n.posse} onChange={(e) => mudar(i, { posse: e.target.value })} />
                </label>
                <label>
                  Fim
                  <input type="date" aria-label={`Fim do cargo ${i + 1}`} value={n.fim} onChange={(e) => mudar(i, { fim: e.target.value })} />
                </label>
                {novos.length > 1 && (
                  <button type="button" className="botao-texto" aria-label={`Tirar o cargo novo ${i + 1}`} onClick={() => setNovos((l) => l.filter((_, j) => j !== i))}>
                    Tirar
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="acrescentar-rodape">
            <button type="button" className="botao-link" disabled={novos.length >= 30} onClick={() => setNovos((l) => [...l, vazio()])}>
              + Mais um cargo
            </button>
            {!juntar && (
              <span className="detalhe">
                Faltou uma página da ata?{' '}
                <button type="button" className="botao-link" onClick={() => setJuntar(true)}>
                  Juntar aqui
                </button>{' '}
                (opcional)
              </span>
            )}
          </div>
          {juntar && <EscolherArquivos arquivos={arquivos} aoMudar={setArquivos} rotulo="a página que faltou" />}
        </section>
        {falta && membros.length > 0 && <p className="detalhe">{falta}</p>}
        <div className="acoes">
          <button type="button" className="botao botao-secundario" onClick={aoCancelar}>
            Cancelar
          </button>
          <button type="submit" className="botao" disabled={enviando || falta !== null}>
            {subindo !== null ? `Enviando ${subindo} de ${arquivos.length}…` : enviando ? 'Enviando…' : pelaSecretaria ? 'Acrescentar à ata' : 'Mandar para a secretaria conferir'}
          </button>
        </div>
      </div>
      <aside className="coluna-lado">
        <section className="bloco" aria-label="Como a diretoria vai ficar">
          <h2>Como a diretoria vai ficar</h2>
          <ul className="lista-diretoria">
            {linhas.map((l) => (
              <li key={l.chave}>
                <CargoENome cargo={l.cargo} nome={l.nome || '—'} />
                {l.novo ? <Chip area="eventos">{pelaSecretaria ? 'novo' : 'novo · a conferir'}</Chip> : <span className="detalhe">até {formatarData(l.fim)}</span>}
              </li>
            ))}
          </ul>
          <FaixaDoResultado faixa={faixaDoAcrescimo(ata, membros)} />
        </section>
        {!pelaSecretaria && (
          <p className="nota-com-icone so-celular">
            <Icone nome="relogio" tamanho={16} />
            <span>Até a secretaria conferir, a diretoria em vigor fica como está.</span>
          </p>
        )}
      </aside>
    </form>
  )
}

// ---------------------------------------------------------------------
// 9.28 — A eleição parcial: só os cargos eleitos
// ---------------------------------------------------------------------

type Entra = { pessoa_id: string; nome: string; fim: string }
type CargoQueNaoExistia = Entra & { cargo: string }

export function FormEleicaoParcial({
  igrejaId,
  ata,
  principal,
  vigor,
  ministros,
  cargoMarcado,
  pelaSecretaria = false,
  cabecalho,
  aoConcluir,
  aoCancelar,
}: {
  igrejaId: string
  ata: DocumentoIgreja
  /** os cargos da própria ata principal (conferidos), para a conta da validade */
  principal: MembroDiretoriaIgreja[]
  /** a diretoria em vigor hoje */
  vigor: MembroDiretoriaIgreja[]
  ministros: OpcaoMinistro[]
  /** o "Atualizar" ao lado do cargo: a eleição parcial abre com ele marcado */
  cargoMarcado?: string | null
  pelaSecretaria?: boolean
  /** o título da página em cada passo (na ficha, nenhum) */
  cabecalho?: (passo: 'cargos' | 'confira', voltarAosCargos: () => void) => ReactNode
  aoConcluir: Concluir
  aoCancelar: () => void
}) {
  useAreaCritica('cadastro', 'o formulário')
  const fimDaDiretoria = ata.valido_ate ?? ''
  const [passo, setPasso] = useState<'cargos' | 'confira'>('cargos')
  const [posse, setPosse] = useState('')
  const [arquivos, setArquivos] = useState<ArquivoEscolhido[]>([])
  const [marcados, setMarcados] = useState<Record<string, Entra>>(() =>
    cargoMarcado && vigor.some((m) => m.id === cargoMarcado) ? { [cargoMarcado]: { pessoa_id: '', nome: '', fim: fimDaDiretoria } } : {},
  )
  const [novos, setNovos] = useState<CargoQueNaoExistia[]>([])
  const [verTodos, setVerTodos] = useState(false)
  const [subindo, setSubindo] = useState<number | null>(null)
  const [enviando, umaVez] = useUmaVez()

  const eleitos: (Eleito & { pessoa_id: string })[] = [
    ...vigor
      .filter((m) => marcados[m.id])
      .map((m) => {
        const e = marcados[m.id]
        return { substitui_id: m.id, cargo: m.cargo, pessoa_id: e.pessoa_id, nome: nomeDe(e.pessoa_id, e.nome, ministros), inicio: posse, fim: e.fim }
      }),
    ...novos.map((n) => ({ cargo: n.cargo.trim(), pessoa_id: n.pessoa_id, nome: nomeDe(n.pessoa_id, n.nome, ministros), inicio: posse, fim: n.fim })),
  ]
  const curtos = [...Object.values(marcados), ...novos].some((e) => !e.pessoa_id && e.nome.trim() && e.nome.trim().length < 5)
  const saiAntesDaPosse = vigor.find((m) => marcados[m.id] && posse && posse <= (m.inicio ?? ''))
  const falta = !posse
    ? 'Informe a data da posse (a da ata).'
    : posse < (ata.valido_de ?? '') || posse > fimDaDiretoria
      ? `A posse fica dentro do mandato da diretoria (de ${formatarData(ata.valido_de)} a ${formatarData(fimDaDiretoria)}).`
      : arquivos.length === 0
        ? 'Escolha a ata da eleição.'
        : eleitos.length === 0
          ? 'Marque o cargo eleito.'
          : eleitos.some((e) => !e.cargo || !e.nome)
            ? 'Diga quem entra em cada cargo eleito.'
            : curtos
              ? 'Escreva o nome completo de quem entra.'
              : eleitos.some((e) => !e.fim || e.fim <= posse)
                ? 'O fim do mandato de quem entra vem depois da posse.'
                : saiAntesDaPosse
                  ? `A posse de quem entra vem depois da posse de ${saiAntesDaPosse.nome} (${formatarData(saiAntesDaPosse.inicio)}).`
                  : null
  const comoFica = comoFicaAParcial(ata, principal, vigor, eleitos.map((e) => ({ ...e, inicio: posse || (ata.valido_de ?? '') })))
  const mudouOFim = eleitos.some((e) => e.fim && e.fim !== fimDaDiretoria)
  const tituloDaAta = posse ? `Ata da eleição de ${formatarData(posse)}` : 'A ata da eleição'
  // no celular, só os 2 primeiros que continuam ficam à vista; os outros, em "+ N cargos que continuam" (9.28)
  const recolhidos = verTodos ? [] : recolhidosNoCelular(vigor.map((m) => !marcados[m.id]))

  // "Abrir" a ata escolhida, antes de mandar (o arquivo ainda está só no aparelho)
  const link = useMemo(() => (arquivos[0] ? URL.createObjectURL(arquivos[0].blob) : null), [arquivos])
  useEffect(() => () => void (link && URL.revokeObjectURL(link)), [link])

  async function mandar() {
    await umaVez(async () => {
      const r = await enviarDocumentoIgreja(
        igrejaId,
        {
          tipo: 'ata_diretoria',
          recompoe_id: ata.id,
          diretoria: eleitos.map((e) => ({
            cargo: e.cargo,
            pessoa_id: e.pessoa_id || null,
            nome: e.pessoa_id ? undefined : e.nome,
            inicio: posse,
            fim: e.fim,
            substitui_id: e.substitui_id,
          })),
          pela_secretaria: pelaSecretaria,
        },
        arquivos,
        (n) => setSubindo(n),
      )
      setSubindo(null)
      if (r.erro === null) avisarQueMandou()
      aoConcluir(r, pelaSecretaria ? 'Eleição parcial registrada (já conferida).' : 'Eleição parcial enviada: a secretaria vai conferir.')
    })
  }

  if (passo === 'confira') {
    const primeiro = comoFica.linhas.find((l) => l.sai)
    return (
      <>
      {cabecalho?.('confira', () => setPasso('cargos'))}
      <div className="pagina-duas-colunas lado-largo" aria-label="Eleição parcial: confira e mande" role="form">
        <div className="coluna-principal">
          <section className="bloco" aria-label="Como a diretoria vai ficar">
            <h2>Como a diretoria vai ficar</h2>
            <ul className="lista-diretoria">
              {comoFica.linhas.map((l, i) => (
                <li key={i} className={l.eleito ? 'linha-eleito' : undefined}>
                  <CargoENome
                    cargo={l.cargo}
                    nome={
                      l.sai ? (
                        <>
                          <s>{l.sai}</s> → {l.nome}
                        </>
                      ) : (
                        l.nome
                      )
                    }
                    sub={l.eleito ? l.detalhe : undefined}
                    subClasse="detalhe-eleito"
                  />
                  {l.eleito ? <span className="marca-eleito">{l.novo ? 'cargo novo' : 'eleito'}</span> : <span className="detalhe">{l.detalhe}</span>}
                </li>
              ))}
            </ul>
          </section>
        </div>
        <aside className="coluna-lado">
          <section className="bloco so-computador" aria-label="A ata">
            <h2>A ata</h2>
            <CaixaDaAta
              titulo={tituloDaAta}
              sub={`eleição parcial · ${arquivos.length === 1 ? '1 parte' : `${arquivos.length} partes`}`}
              acao={
                link ? (
                  <a href={link} target="_blank" rel="noreferrer">
                    Abrir
                  </a>
                ) : undefined
              }
            />
          </section>
          <FaixaDoResultado faixa={comoFica.faixa} />
          {!pelaSecretaria && primeiro && (
            <p className="nota-com-icone so-computador">
              <Icone nome="relogio" tamanho={16} />
              <span>
                Até a secretaria conferir, a diretoria em vigor fica como está: {primeiro.sai} continua no sistema como {primeiro.cargo.toLowerCase()}.
              </span>
            </p>
          )}
          <div className="acoes">
            <button type="button" className="botao botao-secundario" onClick={() => setPasso('cargos')}>
              Voltar
            </button>
            <button type="button" className="botao" disabled={enviando || falta !== null} onClick={() => void mandar()}>
              {subindo !== null ? `Enviando ${subindo} de ${arquivos.length}…` : enviando ? 'Enviando…' : pelaSecretaria ? 'Registrar a eleição parcial' : 'Mandar para a secretaria conferir'}
            </button>
          </div>
        </aside>
      </div>
      </>
    )
  }

  return (
    <>
    {cabecalho?.('cargos', () => setPasso('cargos'))}
    <form
      className="pagina-duas-colunas lado-largo"
      aria-label="Eleição parcial: os cargos eleitos"
      onSubmit={(e) => {
        e.preventDefault()
        if (falta === null) setPasso('confira')
      }}
    >
      <div className="coluna-principal">
        <section className="bloco" aria-labelledby="titulo-ata-parcial">
          <h2 id="titulo-ata-parcial">1. A ata da eleição</h2>
          <div className="parcial-ata">
            <label>
              <span className="rotulo-com-dica">
                <span>Data da posse</span>
                <span className="dica">a da ata</span>
              </span>
              <input type="date" value={posse} onChange={(e) => setPosse(e.target.value)} />
            </label>
            <AtaEscolhida arquivos={arquivos} aoMudar={setArquivos} titulo={tituloDaAta} rotulo="a ata da eleição parcial" />
          </div>
        </section>
        <section className="bloco" aria-labelledby="titulo-cargos-parcial">
          <h2 id="titulo-cargos-parcial">2. Quais cargos foram eleitos?</h2>
          <ul className="cargos-eleitos" aria-label="Cargos da diretoria em vigor">
            {vigor.map((m, i) => {
              const e = marcados[m.id]
              if (!e) {
                const recolhido = recolhidos.includes(i)
                return (
                  <Fragment key={m.id}>
                    {recolhido && i === recolhidos[0] && (
                      <li className="so-celular mais-cargos">
                        <button type="button" className="botao-texto" onClick={() => setVerTodos(true)}>
                          + {recolhidos.length} cargos que continuam
                        </button>
                      </li>
                    )}
                  <li className={recolhido ? 'recolhido-no-celular' : undefined}>
                    <label className="cargo-marcar">
                      <input
                        type="checkbox"
                        checked={false}
                        onChange={() => setMarcados((x) => ({ ...x, [m.id]: { pessoa_id: '', nome: '', fim: fimDaDiretoria } }))}
                      />
                      <CargoENome cargo={m.cargo} nome={m.nome} />
                    </label>
                    <span className="detalhe">
                      continua<span className="so-computador"> · até {formatarData(fimDaDiretoria)}</span>
                    </span>
                  </li>
                  </Fragment>
                )
              }
              const vespera = posse ? formatarData(somarDias(posse, -1)) : 'a véspera'
              return (
                <li key={m.id} className="cargo-eleito-aberto">
                  <label className="cargo-marcar">
                    <input
                      type="checkbox"
                      checked
                      onChange={() =>
                        setMarcados((x) => {
                          const { [m.id]: _, ...resto } = x
                          return resto
                        })
                      }
                    />
                    <span className="cargo-e-nome">
                      <span className="cargo-rotulo cargo-rotulo-eleito">{m.cargo} · eleito</span>
                      <span>
                        Sai <s>{m.nome}</s> na véspera da posse{posse ? ` (${vespera})` : ''}
                      </span>
                    </span>
                  </label>
                  <div className="cargo-eleito-campos">
                    <QuemOcupa
                      i={vigor.indexOf(m)}
                      rotulo="Quem entra"
                      pessoaId={e.pessoa_id}
                      nome={e.nome}
                      ministros={ministros}
                      aoMudar={(p) => setMarcados((x) => ({ ...x, [m.id]: { ...x[m.id], ...p } }))}
                    />
                    <label>
                      <span className="rotulo-com-dica">
                        <span>Até</span>
                        <span className="dica">{e.fim === fimDaDiretoria ? 'o fim da diretoria' : 'mudado'}</span>
                      </span>
                      <input
                        type="date"
                        aria-label={`Até quando: ${m.cargo}`}
                        value={e.fim}
                        onChange={(ev) => setMarcados((x) => ({ ...x, [m.id]: { ...x[m.id], fim: ev.target.value } }))}
                      />
                    </label>
                  </div>
                </li>
              )
            })}
            {novos.map((n, i) => (
              <li key={`novo-${i}`} className="cargo-eleito-aberto">
                <div className="cargo-eleito-campos">
                  <label>
                    Cargo que não existia
                    <input
                      aria-label={`Cargo novo ${i + 1}`}
                      maxLength={80}
                      value={n.cargo}
                      onChange={(e) => setNovos((l) => l.map((x, j) => (j === i ? { ...x, cargo: e.target.value } : x)))}
                    />
                  </label>
                  <QuemOcupa
                    i={vigor.length + i}
                    rotulo="Quem entra"
                    pessoaId={n.pessoa_id}
                    nome={n.nome}
                    ministros={ministros}
                    aoMudar={(p) => setNovos((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)))}
                  />
                  <label>
                    Até
                    <input
                      type="date"
                      aria-label={`Até quando: cargo novo ${i + 1}`}
                      value={n.fim}
                      onChange={(e) => setNovos((l) => l.map((x, j) => (j === i ? { ...x, fim: e.target.value } : x)))}
                    />
                  </label>
                  <button type="button" className="botao-texto" onClick={() => setNovos((l) => l.filter((_, j) => j !== i))}>
                    Tirar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="botao-link"
            onClick={() => setNovos((l) => [...l, { cargo: '', pessoa_id: '', nome: '', fim: fimDaDiretoria }])}
          >
            + Cargo que não existia
          </button>
        </section>
      </div>
      <aside className="coluna-lado">
        {mudouOFim ? (
          <>
            <FaixaDoResultado faixa={comoFica.faixa} />
            <section className="bloco so-computador" aria-label="Depois do fim da diretoria">
              <h2>E se for depois de {formatarData(fimDaDiretoria)}?</h2>
              <p className="detalhe">
                Também pode. O cargo segue até a data da ata; mas, quando a diretoria toda for eleita de novo, vale a ata nova.
              </p>
            </section>
            <p className="detalhe so-celular">
              Pode ser qualquer dia, antes ou depois de {formatarData(fimDaDiretoria)}. Depois do fim da diretoria, vale a ata nova da diretoria toda.
            </p>
          </>
        ) : (
          <section className="bloco so-computador" aria-label="Como funciona">
            <h2>Como funciona</h2>
            <ul className="lista-com-icones">
              <li>
                <Icone nome="check" tamanho={18} />
                <span>
                  Marque só os cargos eleitos nesta ata. <strong>Os outros continuam</strong> pela ata de {formatarData(ata.valido_de)}.
                </span>
              </li>
              <li>
                <Icone nome="relogio" tamanho={18} />
                <span>
                  Quem entra fica até o <strong>fim da diretoria atual</strong>, {formatarData(fimDaDiretoria)}. Se a ata disser outra data, mude:
                  pode ser qualquer dia.
                </span>
              </li>
              <li>
                <Icone nome="ministros" tamanho={18} />
                <span>
                  Quem sai deixa o cargo na <strong>véspera da posse</strong> do novo.
                </span>
              </li>
            </ul>
          </section>
        )}
        {falta && (posse || arquivos.length > 0 || eleitos.length > 0) && <p className="detalhe">{falta}</p>}
        <div className="acoes">
          <button type="button" className="botao botao-secundario" onClick={aoCancelar}>
            Cancelar
          </button>
          <button type="submit" className="botao" disabled={falta !== null}>
            Continuar
          </button>
        </div>
      </aside>
    </form>
    </>
  )
}

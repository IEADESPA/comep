// Igrejas › Para conferir › Conferir a diretoria (rodada 40, tela 9.30, aprovada em 08/12/2026; issues #125 e #126):
//   * os cargos acrescentados à MESMA ata (/igrejas/conferir/documentos/diretoria/<a ata>): a secretaria confere pela ata que já
//     está no sistema; aceitos, entram na diretoria em vigor com o mandato da ata;
//   * a eleição parcial (/igrejas/conferir/documentos/diretoria/<a ata da eleição parcial>): quem sai, quem entra e até quando;
//     aceita, quem sai deixa o cargo na véspera da posse.
// Passou do mandato máximo do estatuto da igreja? A secretaria vê o aviso aqui (só avisa; resposta 1 da rodada 40).
// Recusou? O motivo vai no sino para quem preside, que corrige ali mesmo. No celular, como no desenho: a seta de voltar
// no alto (à fila, ou à ficha de onde a pessoa veio: R7 da rodada 160), sem o "Ao aceitar" do lado, e os dois botões numa linha. Na parcial do cargo de presidente, o "Ao
// aceitar" diz o que acontece com o acesso de presidente da igreja (N16 da #147; o banco decide). Decidido, volta para a
// ficha da igreja quando a pessoa veio de lá (o "Conferir" da ficha leva a origem; M1 do portão da #177); senão, para a fila.
import { useId, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Aviso, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone, Ladrilho, type NomeIcone } from '../../componentes/Icone'
import { CabecalhoFuncao } from '../../componentes/MenuDoModulo'
import { Selo } from '../../componentes/Telas'
import { buscarIgreja } from '../../dados/cadastros'
import { ok } from '../../dados/cliente'
import {
  acessoAoAceitarParcial,
  conferirCargosAcrescentados,
  conferirDocumentoIgreja,
  documentoIgreja,
  listarDiretoriaIgreja,
  listarDocumentosIgreja,
  mandatoDoEstatuto,
  nomesDasPessoas,
  numerosDosMinistros,
  type AcessoNaParcial,
  type DocumentoIgreja,
  type MembroDiretoriaIgreja,
} from '../../dados/igrejas'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVezComFoco } from '../../estado/useUmaVez'
import { formatarData, formatarDataDeInstante } from '../../utilitarios/formatos'
import { semEnterSegurado } from '../../utilitarios/teclado'
import { AtaDoSistema, FaixaDoResultado } from './componentes'
import {
  aoAceitarAParcial,
  avisoDoEstatutoAoConferir,
  cargosDaAtaPrincipal,
  cargosEmTexto,
  comoFicaAParcial,
  composicaoDaAta,
  diretoriaEmVigor,
  ehParcial,
  frasesDoAcesso,
  mudancasEsperando,
  ondeProcurarNaAta,
  textoDePartes,
} from './regras'

const FILA = '/igrejas/conferir/documentos'
const numero = (n: number) => String(n).padStart(4, '0')
const NUMERAIS = ['', 'o nome', 'os dois nomes', 'os três nomes', 'os quatro nomes', 'os cinco nomes']
const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0]

/** Para onde voltar depois de decidir: a tela das igrejas de onde a pessoa veio, ou a fila (veio dela ou de um link). */
function paraOndeVoltar(estado: unknown): string {
  const voltarPara = (estado as { voltarPara?: unknown } | null)?.voltarPara
  return typeof voltarPara === 'string' && voltarPara.startsWith('/igrejas/') ? voltarPara : FILA
}

/** /igrejas/conferir/documentos/diretoria/:id */
export function ConferirDiretoria() {
  const { id = '' } = useParams()
  // R7 da rodada 160: no celular, a seta do alto volta para onde a decisão volta (a ficha de onde a pessoa veio, ou a fila)
  const volta = paraOndeVoltar(useLocation().state)
  const [carga, recarregar] = useCarregar(async () => {
    const doc = await documentoIgreja(id)
    if (doc.erro !== null) return doc
    if (!doc.dados) return ok(null)
    const igrejaId = doc.dados.igreja_id
    const [igreja, documentos, diretoria] = await Promise.all([buscarIgreja(igrejaId), listarDocumentosIgreja(igrejaId), listarDiretoriaIgreja(igrejaId)])
    if (igreja.erro !== null) return igreja
    if (documentos.erro !== null) return documentos
    if (diretoria.erro !== null) return diretoria
    const pessoas = diretoria.dados.map((m) => m.pessoa_id).filter((p): p is string => p !== null)
    const quem = [doc.dados.enviado_por, ...diretoria.dados.map((m) => m.acrescentado_por)].filter((p): p is string => p !== null)
    // o acesso de presidente, só na parcial esperando: sem ele, a página não abre (a secretaria não aceita sem saber)
    const parcialEsperando = ehParcial(doc.dados) && doc.dados.situacao === 'pendente'
    const [numeros, nomes, estatuto, acesso] = await Promise.all([
      numerosDosMinistros(pessoas),
      nomesDasPessoas(quem),
      mandatoDoEstatuto(igrejaId),
      parcialEsperando ? acessoAoAceitarParcial(id) : Promise.resolve(ok<AcessoNaParcial[]>([])),
    ])
    if (estatuto.erro !== null) return estatuto
    if (acesso.erro !== null) return acesso
    return ok({
      doc: doc.dados,
      igreja: igreja.dados,
      documentos: documentos.dados,
      diretoria: diretoria.dados,
      // sem os números ou os nomes, a página abre assim mesmo (só sem o "nº" e o "por")
      numeros: numeros.erro === null ? numeros.dados : new Map<string, number>(),
      nomes: nomes.erro === null ? nomes.dados : new Map<string, string>(),
      maxAnos: estatuto.dados,
      acesso: acesso.dados,
    })
  })
  return (
    <div className="tela-nova">
      <div className="so-computador">
        <CabecalhoFuncao modulo="Igrejas › Para conferir" titulo="Conferir a diretoria" />
      </div>
      <div className="titulo-com-voltar so-celular">
        <Link to={volta} className="voltar-celular" aria-label={volta === FILA ? 'Voltar à fila' : 'Voltar à igreja'}>
          <Icone nome="voltar" tamanho={24} traco={2.4} />
        </Link>
        <h1>Conferir a diretoria</h1>
      </div>
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(d) => {
          if (!d || !d.igreja) {
            return (
              <Aviso titulo="Nada para conferir aqui">
                <p>
                  A ata não foi encontrada. <Link to={FILA}>Voltar para a fila</Link>
                </p>
              </Aviso>
            )
          }
          const { doc, igreja, documentos, diretoria, numeros, nomes, maxAnos, acesso } = d
          /** A igreja no alto; no celular, embaixo do nome, o que veio (como no desenho). */
          const cabecalho = (oQueVeio: string) => (
            <section className="conferir-diretoria-igreja" aria-label="A igreja">
              <Ladrilho area="pessoas" icone="igreja" tamanho={44} />
              <span>
                <strong>{igreja.nome}</strong>
                <Link to={`/igrejas/${igreja.id}/diretoria`} className="so-computador">
                  Ficha da igreja › Diretoria
                </Link>
                <span className="detalhe so-celular">{oQueVeio}</span>
              </span>
            </section>
          )
          const quem = (m: { pessoa_id: string | null }) =>
            m.pessoa_id ? (numeros.get(m.pessoa_id) ? `ministro nº ${numero(numeros.get(m.pessoa_id) as number)}` : 'ministro') : 'nome completo'
          if (ehParcial(doc)) {
            const principal = documentos.find((x) => x.id === doc.recompoe_id)
            if (doc.situacao !== 'pendente' || !principal) return <JaConferido cabecalho={cabecalho('eleição parcial')} />
            const cargos = diretoria.filter((m) => m.documento_id === doc.id).map((m) => m.cargo)
            return (
              <>
                {cabecalho(cargos.length > 0 ? `eleição parcial · ${cargosEmTexto(cargos)}` : 'eleição parcial')}
                <ConferirParcial
                  parcial={doc}
                  principal={principal}
                  documentos={documentos}
                  diretoria={diretoria}
                  quem={quem}
                  por={nomes.get(doc.enviado_por ?? '')}
                  maxAnos={maxAnos}
                  acesso={acesso}
                />
              </>
            )
          }
          const novos = mudancasEsperando(doc, documentos, diretoria).acrescentados
          if (novos.length === 0) return <JaConferido cabecalho={cabecalho('cargo acrescentado à ata')} />
          return (
            <>
              {cabecalho('cargo acrescentado à ata')}
              <ConferirAcrescentados
                ata={doc}
                novos={novos}
                documentos={documentos}
                diretoria={diretoria}
                quem={quem}
                por={nomes.get(novos[0].acrescentado_por ?? '')}
                maxAnos={maxAnos}
              />
            </>
          )
        }}
      </MostrarCarga>
    </div>
  )
}

function JaConferido({ cabecalho }: { cabecalho: ReactNode }) {
  return (
    <>
      {cabecalho}
      <Aviso titulo="Nada esperando a conferência">
        <p>
          Esta mudança da diretoria já foi conferida. <Link to={FILA}>Voltar para a fila</Link>
        </p>
      </Aviso>
    </>
  )
}

const DIGA_O_MOTIVO = 'Para recusar, diga o motivo (de 3 a 500 letras).'
const curto = (motivo: string) => motivo.trim().length < 3

/** "Recusar" (com o motivo) e "Conferir e aceitar", embaixo do cartão. */
function Decisao({ aoDecidir, rotulo }: { aoDecidir: (aceito: boolean, motivo: string) => Promise<{ erro: string | null }>; rotulo: string }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  // `false` é a volta do "Cancelar", que devolve o foco ao "Recusar"; `null`, a primeira vez na tela, que não mexe no foco
  const [recusando, setRecusando] = useState<boolean | null>(null)
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const idErro = useId()
  const semMotivo = erro === DIGA_O_MOTIVO
  const [enviando, umaVez] = useUmaVezComFoco()
  const decidir = (aceito: boolean) =>
    umaVez(async () => {
      setErro(null)
      const r = await aoDecidir(aceito, motivo.trim())
      if (r.erro !== null) {
        setErro(r.erro)
        return false
      }
      navigate(paraOndeVoltar(state), { state: { mensagem: aceito ? `${rotulo}: conferido e aceito.` : `${rotulo}: recusado. Quem preside recebe o motivo no sino.` } })
      return true
    })
  return (
    <>
      <Mensagem erro={erro} id={idErro} />
      {!recusando ? (
        // o Enter segurado no "Cancelar" cai aqui, no "Recusar", e reabriria o formulário
        <div className="acoes conferir-diretoria-acoes" onKeyDown={semEnterSegurado}>
          <button type="button" className="botao botao-secundario" disabled={enviando} autoFocus={recusando === false} onClick={() => setRecusando(true)}>
            Recusar
          </button>
          <button type="button" className="botao" disabled={enviando} onClick={() => void decidir(true)}>
            Conferir e aceitar
          </button>
        </div>
      ) : (
        <form
          className="bloco"
          aria-label="Recusar a mudança da diretoria"
          onKeyDown={semEnterSegurado}
          onSubmit={(e) => {
            e.preventDefault()
            // só com espaços, passa pelo navegador (o minLength conta os espaços)
            if (curto(motivo)) return setErro(DIGA_O_MOTIVO)
            void decidir(false)
          }}
        >
          <label>
            Motivo *
            <input
              required
              minLength={3}
              maxLength={500}
              autoFocus
              aria-invalid={semMotivo || undefined}
              aria-describedby={semMotivo ? idErro : undefined}
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value)
                if (semMotivo && !curto(e.target.value)) setErro(null)
              }}
            />
          </label>
          <span className="acoes-item">
            <button type="submit" className="botao botao-perigo-cheio" disabled={enviando}>
              Recusar
            </button>
            <button
              type="button"
              className="botao-texto"
              onClick={() => {
                setRecusando(false)
                if (semMotivo) setErro(null)
              }}
            >
              Cancelar
            </button>
          </span>
        </form>
      )}
    </>
  )
}

function ItemComIcone({ icone, children }: { icone: NomeIcone; children: ReactNode }) {
  return (
    <li>
      <Icone nome={icone} tamanho={18} />
      <span>{children}</span>
    </li>
  )
}

function Rotulo({ children }: { children: ReactNode }) {
  return <span className="cargo-rotulo">{children}</span>
}

// ---------------------------------------------------------------------
// Os cargos acrescentados à mesma ata
// ---------------------------------------------------------------------

function ConferirAcrescentados({
  ata,
  novos,
  documentos,
  diretoria,
  quem,
  por,
  maxAnos,
}: {
  ata: DocumentoIgreja
  novos: MembroDiretoriaIgreja[]
  documentos: DocumentoIgreja[]
  diretoria: MembroDiretoriaIgreja[]
  quem: (m: { pessoa_id: string | null }) => string
  por: string | undefined
  maxAnos: number | null
}) {
  const n = novos.length
  // os cargos que a ata já tem (com os eleitos das eleições parciais), sem os que esperam
  const outros = composicaoDaAta(ata, documentos, diretoria)
  const menor = novos.reduce((min, m) => ((m.fim ?? '') < min ? (m.fim ?? '') : min), ata.valido_ate ?? '')
  const encurta = menor !== '' && menor < (ata.valido_ate ?? '')
  return (
    <div className="pagina-duas-colunas lado-largo">
      <div className="coluna-principal">
        <section className="bloco" aria-label="Os cargos acrescentados">
          <span className="linha-selo">
            <Selo tipo="analise">Cargo acrescentado</Selo>
            <span className="detalhe">
              {por ? `por ${por} em ` : 'em '}
              {formatarDataDeInstante(novos[0].acrescentado_em)}
            </span>
          </span>
          <AtaDoSistema
            ata={ata}
            titulo={`Ata da eleição de ${formatarData(ata.valido_de)}`}
            sub={`a mesma, conferida em ${formatarDataDeInstante(ata.conferido_em)}`}
            subCelular="a mesma, já conferida"
          />
          <p className="nota-com-icone nota-procure">
            <Icone nome="busca" tamanho={16} />
            <span>
              {n === 1 ? (
                <>
                  Procure na ata o nome de <strong>{novos[0].nome}</strong>, no cargo de {novos[0].cargo.toLowerCase()}.
                </>
              ) : (
                <>
                  Procure na ata <strong>{NUMERAIS[n] ?? `os ${n} nomes`}</strong>, {ondeProcurarNaAta(novos.map((m) => m.cargo))}.
                </>
              )}
            </span>
          </p>
          <ul className="lista-conferir" aria-label="Cargos para conferir">
            {novos.map((m) => {
              const igual = m.inicio === ata.valido_de && m.fim === ata.valido_ate
              return (
                <li key={m.id}>
                  <Rotulo>{m.cargo} · cargo novo</Rotulo>
                  <span>
                    {m.nome} <span className="detalhe">{quem(m)}</span>
                  </span>
                  <span className={igual ? 'detalhe' : 'detalhe detalhe-atencao'}>
                    de {formatarData(m.inicio)} a {formatarData(m.fim)} · {igual ? 'o mesmo mandato da ata' : 'outro mandato que o da ata'}
                  </span>
                </li>
              )
            })}
            {outros.length > 0 && (
              <li>
                <Rotulo>Os outros {outros.length === 1 ? 'cargo' : `${outros.length} cargos`}</Rotulo>
                <span>{cargosEmTexto(outros.map((m) => m.cargo))}</span>
                <span className="detalhe">{outros.length === 1 ? 'não muda' : 'não mudam'}</span>
              </li>
            )}
          </ul>
          <FaixaDoResultado faixa={avisoDoEstatutoAoConferir(novos, maxAnos)} />
        </section>
        {/* só os cargos desta página: o que chegar depois de ela abrir continua esperando (M1 do portão) */}
        <Decisao
          rotulo={n === 1 ? 'Cargo acrescentado' : 'Cargos acrescentados'}
          aoDecidir={(aceito, motivo) => conferirCargosAcrescentados(ata.id, novos.map((m) => m.id), aceito, motivo)}
        />
      </div>
      <aside className="coluna-lado so-computador">
        <section className="bloco" aria-label="Ao aceitar">
          <h2>Ao aceitar</h2>
          <ul className="lista-com-icones">
            <ItemComIcone icone="check">
              {n === 1 ? 'O cargo entra' : `Os ${n} cargos entram`} na diretoria em vigor, com o mandato {encurta ? 'informado' : 'da ata'}.
            </ItemComIcone>
            <ItemComIcone icone="relogio">
              {encurta ? (
                <>
                  A diretoria passa a valer só até <strong>{formatarData(menor)}</strong>: é o menor mandato.
                </>
              ) : (
                <>
                  A ata é a mesma: a validade da diretoria <strong>não muda</strong> ({formatarData(ata.valido_ate)}).
                </>
              )}
            </ItemComIcone>
            <ItemComIcone icone="sino">Quem preside a igreja recebe o aviso no sino.</ItemComIcone>
          </ul>
          <p className="detalhe">Recusou? O motivo vai para quem preside, que corrige ali mesmo. A ata e os outros cargos não mudam.</p>
        </section>
      </aside>
    </div>
  )
}

// ---------------------------------------------------------------------
// A eleição parcial
// ---------------------------------------------------------------------

function ConferirParcial({
  parcial,
  principal,
  documentos,
  diretoria,
  quem,
  por,
  maxAnos,
  acesso,
}: {
  parcial: DocumentoIgreja
  principal: DocumentoIgreja
  documentos: DocumentoIgreja[]
  diretoria: MembroDiretoriaIgreja[]
  quem: (m: { pessoa_id: string | null }) => string
  por: string | undefined
  maxAnos: number | null
  acesso: AcessoNaParcial[]
}) {
  const posse = parcial.valido_de ?? ''
  const vigor = diretoriaEmVigor(documentos, diretoria).membros
  const eleitos = diretoria.filter((m) => m.documento_id === parcial.id)
  const fimDaDiretoria = principal.valido_ate ?? ''
  const comoFica = comoFicaAParcial(
    principal,
    cargosDaAtaPrincipal(principal, diretoria),
    vigor,
    eleitos.map((e) => ({ substitui_id: e.substitui_id ?? undefined, cargo: e.cargo, nome: e.nome, inicio: e.inicio ?? posse, fim: e.fim ?? '' })),
  )
  const substituidos = new Set(eleitos.map((e) => e.substitui_id).filter(Boolean))
  const continuam = vigor.filter((m) => !substituidos.has(m.id))
  const saem = eleitos.map((e) => ({ e, saiu: vigor.find((m) => m.id === e.substitui_id) ?? diretoria.find((m) => m.id === e.substitui_id) }))
  // cada eleito com a posse dele: quem sai, na véspera dela; quem toma posse depois de hoje, entra na posse (m1, m2)
  const mudancas = aoAceitarAParcial(
    saem.map(({ e, saiu }) => ({ nome: e.nome, inicio: e.inicio, saiu: saiu?.nome })),
    posse,
  )
  const frasesDeAcesso = frasesDoAcesso(acesso, posse)
  const validade =
    comoFica.validade < fimDaDiretoria
      ? `A diretoria passa a valer só até ${formatarData(comoFica.validade)}: é o menor mandato.`
      : `A diretoria continua até ${formatarData(fimDaDiretoria)}.`
  return (
    <div className="pagina-duas-colunas lado-largo">
      <div className="coluna-principal">
        <section className="bloco" aria-label="A eleição parcial">
          <span className="linha-selo">
            <Selo tipo="analise">Eleição parcial</Selo>
            <span className="detalhe">
              {por ? `por ${por} em ` : 'em '}
              {formatarDataDeInstante(parcial.criado_em)}
            </span>
          </span>
          <AtaDoSistema
            ata={parcial}
            titulo={`Ata da eleição parcial de ${formatarData(posse)}`}
            sub={`nova · posse em ${formatarData(posse)}`}
            subCelular={`nova · ${textoDePartes(parcial.partes.length || 1)}`}
          />
          <ul className="lista-conferir" aria-label="Cargos para conferir">
            {saem.map(({ e, saiu }) => {
              const padrao = e.fim === fimDaDiretoria
              return (
                <li key={e.id}>
                  <Rotulo>
                    {e.cargo} · {saiu ? 'eleito' : 'cargo novo'}
                  </Rotulo>
                  <span>
                    {saiu && (
                      <>
                        <s>{saiu.nome}</s> →{' '}
                      </>
                    )}
                    <strong>{e.nome}</strong> <span className="detalhe">{quem(e)}</span>
                  </span>
                  <span className={padrao ? 'detalhe detalhe-eleito' : 'detalhe detalhe-atencao'}>
                    de {formatarData(e.inicio)} a {formatarData(e.fim)} · {padrao ? 'o fim da diretoria atual (o padrão)' : 'outra data que o fim da diretoria'}
                  </span>
                </li>
              )
            })}
            {continuam.length > 0 && (
              <li>
                <Rotulo>Os outros {continuam.length === 1 ? 'cargo continua' : `${continuam.length} cargos continuam`}</Rotulo>
                <span>{cargosEmTexto(continuam.map((m) => m.cargo))}</span>
                <span className="detalhe">
                  pela ata de {formatarData(principal.valido_de)}, até {formatarData(fimDaDiretoria)}
                </span>
              </li>
            )}
          </ul>
          <FaixaDoResultado faixa={avisoDoEstatutoAoConferir(eleitos, maxAnos)} />
        </section>
        {/* no celular, sem o "Ao aceitar" do lado: a nota de quem sai e da validade (como no desenho) */}
        <p className="nota-com-icone so-celular">
          <Icone nome="relogio" tamanho={16} />
          <span>
            {mudancas
              .map((x) =>
                x.tipo === 'sai'
                  ? `${primeiroNome(x.nome)} sai em ${formatarData(x.ate)}, a véspera da posse.`
                  : x.posse
                    ? `${primeiroNome(x.nome)} entra em ${formatarData(x.posse)}, na posse.`
                    : '',
              )
              .filter(Boolean)
              .join(' ')}{' '}
            {validade}
          </span>
        </p>
        {frasesDeAcesso.length > 0 && (
          <p className="nota-com-icone so-celular">
            <Icone nome="chave" tamanho={16} />
            <span>{frasesDeAcesso.join(' ')}</span>
          </p>
        )}
        <Decisao rotulo="Eleição parcial" aoDecidir={(aceito, motivo) => conferirDocumentoIgreja(parcial.id, aceito, motivo)} />
      </div>
      <aside className="coluna-lado so-computador">
        <section className="bloco" aria-label="Confira na ata">
          <h2>Confira na ata</h2>
          <ul className="lista-com-icones">
            {eleitos.map((e) => (
              <ItemComIcone key={e.id} icone="check">
                Que a assembleia elegeu <strong>{e.nome}</strong> para {e.cargo.toLowerCase()}.
              </ItemComIcone>
            ))}
            <ItemComIcone icone="evento">
              A data da posse: <strong>{formatarData(posse)}</strong>.
            </ItemComIcone>
            <ItemComIcone icone="relogio">O fim: se a ata não diz nada, fica o fim da diretoria. Data diferente aparece aqui em amarelo.</ItemComIcone>
          </ul>
        </section>
        <section className="bloco" aria-label="Ao aceitar">
          <h2>Ao aceitar</h2>
          <ul className="lista-com-icones">
            {mudancas.map((x, i) =>
              x.tipo === 'sai' ? (
                <ItemComIcone key={`sai-${i}`} icone="ministros">
                  {x.nome} deixa o cargo em <strong>{formatarData(x.ate)}</strong>, a véspera da posse.
                </ItemComIcone>
              ) : (
                <ItemComIcone key={`entra-${i}`} icone="check">
                  {x.posse ? (
                    <>
                      {x.nome} entra na diretoria em <strong>{formatarData(x.posse)}</strong>, na posse.
                    </>
                  ) : (
                    <>{x.nome} entra na diretoria em vigor.</>
                  )}
                </ItemComIcone>
              ),
            )}
            <ItemComIcone icone="relogio">
              {comoFica.validade < fimDaDiretoria ? (
                <>
                  A diretoria passa a valer só até <strong>{formatarData(comoFica.validade)}</strong>: é o menor mandato.
                </>
              ) : (
                <>
                  A diretoria continua valendo até <strong>{formatarData(fimDaDiretoria)}</strong>.
                </>
              )}
            </ItemComIcone>
            {frasesDeAcesso.map((f) => (
              <ItemComIcone key={f} icone="chave">
                {f}
              </ItemComIcone>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  )
}

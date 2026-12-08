// Minha igreja › Diretoria (rodada 40, aprovada em 08/12/2026; issues #125 e #126):
//   * 9.27 — a diretoria em vigor (cada cargo com o "Atualizar", que abre a eleição parcial com ele marcado) e os três
//     jeitos de mudar: o cargo que faltou na ata (acrescentar à mesma ata), a eleição de um cargo (a eleição parcial) e
//     a diretoria toda (a ata nova). Esperando a secretaria, os cargos novos aparecem com o selo e o "E agora";
//   * as páginas: /minha-igreja/diretoria/acrescentar, /eleicao-parcial[?cargo=] e /ata-nova.
// Os formulários (os mesmos da ficha da igreja, pela secretaria) estão em telas/igrejas/MudancasDaDiretoria.tsx.
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Aviso } from '../../componentes/Basicos'
import { Icone, Ladrilho, type Area, type NomeIcone } from '../../componentes/Icone'
import { Selo } from '../../componentes/Telas'
import type { DocumentoIgreja, MembroDiretoriaIgreja } from '../../dados/igrejas'
import { formatarData, formatarDataDeInstante, hojeIso } from '../../utilitarios/formatos'
import { AtaDoSistema, FormDocumento, type Concluir } from '../igrejas/componentes'
import { CargoENome, EtiquetaDeQuem, FormAcrescentarCargo, FormEleicaoParcial, TituloDaMudanca } from '../igrejas/MudancasDaDiretoria'
import { PassosEmTrilho } from '../pedido/PassosDoPedido'
import { cargosDaAtaPrincipal, diretoriaEmVigor, ehParcial, historicoDaDiretoria, mudancasEsperando, type OpcaoMinistro } from '../igrejas/regras'
import type { DadosDaMinhaIgreja } from './DocumentosDaIgreja'

const DIRETORIA = '/minha-igreja/diretoria'
const numero = (n: number) => String(n).padStart(4, '0')

export function DiretoriaDaMinhaIgreja({
  dados,
  passo,
  maxAnos,
  concluir,
}: {
  dados: DadosDaMinhaIgreja
  passo: string | undefined
  maxAnos: number | null
  concluir: Concluir
}) {
  const navigate = useNavigate()
  const [busca] = useSearchParams()
  const { igreja, documentos, diretoria, ministros } = dados
  const hoje = hojeIso()
  const { vigente, membros } = diretoriaEmVigor(documentos, diretoria, hoje)
  const voltar = () => navigate(DIRETORIA)
  // mandou: a mensagem vai para a diretoria (concluir mostra o erro ali mesmo)
  const depoisDeMandar: Concluir = (r, sucesso) => {
    concluir(r, sucesso)
    if (r.erro === null) navigate(DIRETORIA, { state: { mensagem: sucesso } })
  }

  if (passo === 'ata-nova') {
    return (
      <section className="pagina-mudanca" aria-labelledby="titulo-mudanca">
        <TituloDaMudanca titulo="Mandar a ata nova, com a diretoria" curto="Mandar a ata nova" voltar={DIRETORIA} />
        <FormDocumento
          igrejaId={igreja.id}
          tipoFixo="ata_diretoria"
          naturezaDaIgreja={igreja.natureza_juridica}
          ministros={ministros}
          diretoriaAtual={membros}
          maxAnos={maxAnos}
          textoBotao="Mandar para a secretaria conferir"
          aoConcluir={(r) => depoisDeMandar(r, 'Ata e diretoria enviadas: a secretaria vai conferir.')}
        />
      </section>
    )
  }
  if (passo === 'acrescentar' || passo === 'eleicao-parcial') {
    if (!vigente) {
      return (
        <Aviso titulo="Sem a ata da diretoria em vigor">
          <p>
            Para acrescentar um cargo ou mandar a eleição parcial, a ata da diretoria tem de estar conferida e valendo.{' '}
            <Link to={`${DIRETORIA}/ata-nova`}>Mandar a ata nova, com a diretoria</Link>
          </p>
        </Aviso>
      )
    }
    const esperando = mudancasEsperando(vigente, documentos, diretoria)
    if (passo === 'acrescentar') {
      return (
        <section className="pagina-mudanca" aria-labelledby="titulo-mudanca">
          <TituloDaMudanca titulo={`Acrescentar cargo à ata de ${formatarData(vigente.valido_de)}`} curto="Acrescentar cargo à ata" voltar={DIRETORIA} />
          <FormAcrescentarCargo
            ata={vigente}
            vigor={membros}
            ministros={ministros}
            recusados={esperando.recusados}
            aoConcluir={depoisDeMandar}
            aoCancelar={voltar}
          />
        </section>
      )
    }
    return (
      <section className="pagina-mudanca" aria-labelledby="titulo-mudanca">
        <FormEleicaoParcial
          igrejaId={igreja.id}
          ata={vigente}
          principal={cargosDaAtaPrincipal(vigente, diretoria)}
          vigor={membros}
          ministros={ministros}
          cargoMarcado={busca.get('cargo')}
          cabecalho={(p, voltarAosCargos) =>
            p === 'cargos' ? (
              <TituloDaMudanca titulo="Eleição parcial · só os cargos eleitos" curto="Eleição parcial" voltar={DIRETORIA} />
            ) : (
              <TituloDaMudanca titulo="Eleição parcial · confira e mande" curto="Confira e mande" voltar={DIRETORIA} aoVoltar={voltarAosCargos} />
            )
          }
          aoConcluir={depoisDeMandar}
          aoCancelar={voltar}
        />
      </section>
    )
  }
  return <VisaoDaDiretoria dados={dados} />
}

// ---------------------------------------------------------------------
// 9.27 — A diretoria em vigor e os três jeitos de mudar
// ---------------------------------------------------------------------

function VisaoDaDiretoria({ dados }: { dados: DadosDaMinhaIgreja }) {
  const { documentos, diretoria, ministros } = dados
  const { vigente, proxima, membros } = diretoriaEmVigor(documentos, diretoria)
  const ataNovaEsperando = documentos.some((d) => d.tipo === 'ata_diretoria' && !ehParcial(d) && d.situacao === 'pendente')
  const esperando = vigente ? mudancasEsperando(vigente, documentos, diretoria) : null
  const acrescentados = esperando?.acrescentados ?? []
  const parcial = esperando?.parciais[0]
  const historico = vigente ? historicoDaDiretoria(vigente, documentos, diretoria) : []
  const temMudanca = acrescentados.length > 0 || parcial !== undefined

  return (
    <section className="aba-conteudo diretoria-da-igreja" aria-labelledby="titulo-diretoria-minha-igreja">
      <h3 id="titulo-diretoria-minha-igreja" className="somente-leitor">
        Diretoria da igreja
      </h3>
      <div className="diretoria-colunas">
        <section className="bloco" aria-label="Diretoria em vigor">
          <div className="cabecalho-bloco">
            <h2>{acrescentados.length > 0 ? 'Diretoria' : 'Diretoria em vigor'}</h2>
            {membros.length > 0 && (
              <span className="detalhe">
                {acrescentados.length > 0
                  ? `${membros.length} em vigor · ${acrescentados.length} a conferir`
                  : `${membros.length} ${membros.length === 1 ? 'cargo' : 'cargos'}`}
              </span>
            )}
          </div>
          {esperando && esperando.recusados.length > 0 && (
            <div className="faixa-resultado faixa-perigo faixa-borda" role="status">
              <strong>A secretaria recusou {esperando.recusados.length === 1 ? 'o cargo acrescentado' : 'os cargos acrescentados'}</strong>
              <span>
                {esperando.recusados[0].motivo_recusa} <Link to={`${DIRETORIA}/acrescentar`}>Corrigir</Link>
              </span>
            </div>
          )}
          {esperando?.parcialRecusada && !parcial && (
            <div className="faixa-resultado faixa-perigo faixa-borda" role="status">
              <strong>A secretaria recusou a eleição parcial</strong>
              <span>
                {esperando.parcialRecusada.motivo_recusa} <Link to={`${DIRETORIA}/eleicao-parcial`}>Mandar de novo</Link>
              </span>
            </div>
          )}
          {membros.length === 0 ? (
            <p className="vazio">A diretoria da igreja ainda não foi informada com a ata.</p>
          ) : (
            <ul className="lista-diretoria" aria-label="Diretoria da igreja">
              {[...membros.map((m) => ({ m, novo: false })), ...acrescentados.map((m) => ({ m, novo: true }))]
                .sort((a, b) => ordem(a.m, membros, acrescentados) - ordem(b.m, membros, acrescentados))
                .map(({ m, novo }) => (
                  <LinhaDaDiretoria
                    key={m.id}
                    m={m}
                    ministros={ministros}
                    ata={vigente}
                    novo={novo}
                    eleitoEm={ehDeParcial(m, documentos) ? dataDaParcial(m, documentos) : null}
                    atualizar={!temMudanca && !ataNovaEsperando && vigente ? `${DIRETORIA}/eleicao-parcial?cargo=${m.id}` : null}
                  />
                ))}
            </ul>
          )}
          {vigente && !temMudanca && (
            <>
              <span className="so-computador">
                <AtaDoSistema
                  ata={vigente}
                  titulo={`Ata da eleição de ${formatarData(vigente.valido_de)}`}
                  sub={`conferida · mandato de ${formatarData(vigente.valido_de)} a ${formatarData(vigente.valido_ate)}`}
                />
              </span>
              <span className="so-celular">
                <AtaDoSistema ata={vigente} titulo={`Ata da eleição de ${formatarData(vigente.valido_de)}`} sub={`conferida · até ${formatarData(vigente.valido_ate)}`} />
              </span>
            </>
          )}
          {proxima && <p className="detalhe">A próxima diretoria já foi conferida: entra sozinha em {formatarData(proxima.valido_de)}.</p>}
          {ataNovaEsperando && (
            <p className="linha-selo">
              <Selo tipo="analise">Ata nova esperando a secretaria</Selo>
            </p>
          )}
        </section>

        <div className="diretoria-lado">
          {temMudanca && vigente ? (
            <>
              <section className="bloco" aria-label="E agora">
                <h2>E agora</h2>
                <PassosEmTrilho rotulo="E agora" passos={passosDaMudanca(vigente, acrescentados, parcial, diretoria)} />
              </section>
              <p className="nota-com-icone">
                <Icone nome="sino" tamanho={16} />
                <span>
                  {parcial
                    ? 'Se a secretaria recusar, você recebe o motivo no sino e manda de novo. Até lá, a diretoria em vigor fica como está.'
                    : 'Se a secretaria recusar, você recebe o motivo no sino e corrige ali mesmo. A ata e os outros cargos não mudam.'}
                </span>
              </p>
            </>
          ) : (
            <>
              <section className="bloco" aria-label="Mudou alguma coisa na diretoria?">
                <h2>Mudou alguma coisa na diretoria?</h2>
                <ul className="caminhos-diretoria">
                  {vigente && (
                    <Caminho
                      para={`${DIRETORIA}/acrescentar`}
                      icone="mais"
                      area="financas"
                      titulo="Faltou um cargo nesta ata"
                      texto="Os vices, por exemplo. Acrescente à mesma ata, sem mandar outra: a secretaria confere."
                      curto="Acrescente à mesma ata, sem mandar outra."
                      destaque
                    />
                  )}
                  {vigente && (
                    <Caminho
                      para={`${DIRETORIA}/eleicao-parcial`}
                      icone="ministros"
                      area="eventos"
                      titulo="Houve eleição de um cargo"
                      texto="Renúncia, falecimento ou saída: mande a ata da eleição parcial, só com o cargo eleito."
                      curto="Mande a ata da eleição parcial."
                    />
                  )}
                  <Caminho
                    para={`${DIRETORIA}/ata-nova`}
                    icone="documento"
                    titulo={membros.length > 0 ? 'Elegeram a diretoria toda' : 'Informar a diretoria (com a ata)'}
                    texto={
                      membros.length > 0 ? 'Mande a ata nova. A da próxima diretoria entra sozinha no dia da posse.' : 'Mande a ata da eleição, com a diretoria toda.'
                    }
                    curto="Mande a ata nova, com a diretoria."
                    destaque={!vigente}
                  />
                </ul>
              </section>
              {vigente && (
                <p className="nota-com-icone so-computador">
                  <Icone nome="sino" tamanho={16} />
                  <span>
                    "Atualizar", ao lado de cada cargo, abre a eleição parcial já com o cargo marcado. Você recebe no sino quando a secretaria
                    conferir.
                  </span>
                </p>
              )}
            </>
          )}
          {historico.length > 1 && (
            <section className="bloco" aria-label="O histórico da diretoria">
              <h2>O histórico da diretoria</h2>
              <PassosEmTrilho
                rotulo="O histórico da diretoria"
                passos={historico.map((e) => ({ titulo: e.titulo, detalhe: e.detalhe, estado: 'feito' as const }))}
              />
              <Link to="/minha-igreja/documentos/ata_diretoria/historico" className="link-forte">
                Ver as atas em Documentos
              </Link>
            </section>
          )}
        </div>
      </div>
    </section>
  )
}

/** A ordem na lista: a dos cargos da ata (o acrescentado entra na posição dele). */
function ordem(m: MembroDiretoriaIgreja, membros: MembroDiretoriaIgreja[], acrescentados: MembroDiretoriaIgreja[]) {
  const i = membros.indexOf(m)
  if (i >= 0) return (m.ordem ?? i + 1) * 2
  return (m.ordem ?? membros.length + acrescentados.indexOf(m) + 1) * 2 + 1
}

const ehDeParcial = (m: MembroDiretoriaIgreja, documentos: DocumentoIgreja[]) =>
  documentos.some((d) => d.id === m.documento_id && ehParcial(d))
const dataDaParcial = (m: MembroDiretoriaIgreja, documentos: DocumentoIgreja[]) =>
  documentos.find((d) => d.id === m.documento_id && ehParcial(d))?.valido_de ?? m.inicio

function LinhaDaDiretoria({
  m,
  ministros,
  ata,
  novo,
  eleitoEm,
  atualizar,
}: {
  m: MembroDiretoriaIgreja
  ministros: OpcaoMinistro[]
  ata: DocumentoIgreja | undefined
  novo: boolean
  eleitoEm: string | null
  atualizar: string | null
}) {
  const n = m.pessoa_id ? ministros.find((x) => x.pessoa_id === m.pessoa_id)?.numero : null
  const quem = m.pessoa_id ? (n ? `ministro nº ${numero(n)}` : 'ministro') : 'nome completo'
  const sub = novo
    ? `acrescentado em ${formatarDataDeInstante(m.acrescentado_em)} à ata de ${formatarData(ata?.valido_de)}`
    : eleitoEm
      ? `eleito na eleição parcial de ${formatarData(eleitoEm)}`
      : undefined
  return (
    <li className={novo ? 'linha-esperando' : undefined}>
      <CargoENome cargo={m.cargo} nome={m.nome} sub={sub} subClasse={eleitoEm && !novo ? 'detalhe-eleito' : 'detalhe'} />
      <span className="linha-diretoria-lado">
        {novo ? (
          <Selo tipo="analise">Esperando a secretaria</Selo>
        ) : (
          <>
            <span className="so-computador">
              <EtiquetaDeQuem pessoaId={m.pessoa_id} ministros={ministros} />
            </span>
            {m.fim && <span className="detalhe so-computador">até {formatarData(m.fim)}</span>}
            <span className="detalhe so-celular">
              {quem}
              {m.fim ? ` · até ${formatarData(m.fim)}` : ''}
            </span>
          </>
        )}
        {atualizar && (
          <Link to={atualizar} className="link-forte" aria-label={`Atualizar: ${m.cargo}`}>
            Atualizar
          </Link>
        )}
      </span>
    </li>
  )
}

function Caminho({
  para,
  icone,
  area,
  titulo,
  texto,
  curto,
  destaque = false,
}: {
  para: string
  icone: NomeIcone
  area?: Area
  titulo: string
  texto: string
  curto: string
  destaque?: boolean
}) {
  return (
    <li>
      <Link to={para} className={destaque ? 'caminho-diretoria caminho-destaque' : 'caminho-diretoria'}>
        {area ? <Ladrilho area={area} icone={icone} tamanho={40} /> : <span className="caminho-icone-neutro"><Icone nome={icone} tamanho={20} /></span>}
        <span className="caminho-texto">
          <strong>{titulo}</strong>
          <span className="so-computador">{texto}</span>
          <span className="so-celular">{curto}</span>
        </span>
        <Icone nome="seta" tamanho={18} />
      </Link>
    </li>
  )
}

function passosDaMudanca(
  ata: DocumentoIgreja,
  acrescentados: MembroDiretoriaIgreja[],
  parcial: DocumentoIgreja | undefined,
  diretoria: MembroDiretoriaIgreja[],
): { titulo: string; detalhe: string; estado: 'feito' | 'agora' | 'depois' }[] {
  if (parcial) {
    const eleitos = diretoria.filter((m) => m.documento_id === parcial.id)
    const cargos = eleitos.map((e) => e.cargo).join(', ')
    return [
      { titulo: 'Você mandou a eleição parcial', detalhe: `${formatarDataDeInstante(parcial.criado_em)} · ${cargos}`, estado: 'feito' },
      { titulo: 'A secretaria confere pela ata', detalhe: 'a ata da eleição parcial', estado: 'agora' },
      {
        titulo: eleitos.length === 1 ? `Aceita, ${eleitos[0].nome} entra` : 'Aceita, os eleitos entram',
        detalhe: `na posse, ${formatarData(parcial.valido_de)}; quem sai deixa o cargo na véspera`,
        estado: 'depois',
      },
    ]
  }
  const n = acrescentados.length
  return [
    {
      titulo: n === 1 ? 'Você acrescentou 1 cargo' : `Você acrescentou ${n} cargos`,
      detalhe: `${formatarDataDeInstante(acrescentados[0]?.acrescentado_em)} · à ata de ${formatarData(ata.valido_de)}`,
      estado: 'feito',
    },
    { titulo: 'A secretaria confere pela ata', detalhe: 'é a mesma ata: nada de mandar de novo', estado: 'agora' },
    { titulo: n === 1 ? 'Aceito, entra na diretoria em vigor' : 'Aceitos, entram na diretoria em vigor', detalhe: `até ${formatarData(ata.valido_ate)}, como os outros cargos`, estado: 'depois' },
  ]
}

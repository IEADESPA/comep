import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { MostrarCarga } from '../../componentes/Basicos'
import { Icone, Ladrilho, type NomeIcone } from '../../componentes/Icone'
import { Chip } from '../../componentes/Telas'
import { formatarReais } from '../../dados/configuracoes'
import { exercicioDe, gerarCobrancas, nomeDoExercicio, resumoDoExercicio, type ResumoExercicio } from '../../dados/financeiro'
import { liberarCobranca, situacaoDaLiberacao } from '../../dados/liberacao'
import type { Perfil } from '../../dados/perfis'
import { useCarregar } from '../../estado/useCarregar'
import { useTelaLarga } from '../../estado/useTelaLarga'
import { useUmaVez } from '../../estado/useUmaVez'
import { formatarData, formatarDataDeInstante } from '../../utilitarios/formatos'
import {
  avisoSemAssembleia,
  linhasDaAssembleia,
  linhasDosValores,
  mesesDoExercicio,
  NOME_NA_LIBERACAO,
  nomeDoMes,
  oQueVaiNascer,
  passosDaEspera,
  passosDesdeALiberacao,
  porQueNaoLibera,
  quemLiberou,
  textoDasMensalidades,
  textoDoAnual,
  textoDosAssociados,
  valoresDeDepois,
  type Passo,
  type SituacaoDaLiberacao,
  type Trecho,
} from '../../utilitarios/liberacaoDaCobranca'
import { PassosEmTrilho } from '../pedido/PassosDoPedido'
import { EscolherExercicio } from './comum'
import { useExercicio, type Concluir } from './util'

// Financeiro › Contribuições › Cobranças do ano, com o "Liberar a cobrança automática" (issue #135; a 10.12 revista da
// rodada 42, aprovada pelo presidente em 09/12/2026, R1 e R2 nas recomendadas). As cobranças esperam a liberação
// depois da assembleia que aprova os valores (decisão do presidente de 07/12/2026); a liberação é uma vez só, gera na
// hora as do exercício (a pergunta 3, 09/12/2026) e nenhuma mensalidade nasce vencida. Depois, a rotina das 3 h gera
// sozinha o que faltar. Quatro telas: antes (sem a assembleia, ou já pronta para liberar), a confirmação (no
// computador, uma janela; no celular, uma tela própria), depois de liberada, e a de quem só vê (o Conselho Fiscal).
// O que vale vem do banco (public.situacao_da_liberacao); os textos, de src/utilitarios/liberacaoDaCobranca.ts.

/** O parâmetro do endereço que abre a confirmação (no celular, ela toma a tela: Financeiro.tsx, `cheiaNoCelular`). */
const LIBERAR = 'liberar'

export function CobrancasDoAno({ concluir, perfis, somenteLeitura }: { concluir: Concluir; perfis: Perfil[]; somenteLeitura: boolean }) {
  const [carga, recarregar] = useCarregar(situacaoDaLiberacao)
  return (
    <MostrarCarga carga={carga} recarregar={recarregar}>
      {(s) =>
        s.liberada_em ? (
          <Liberada s={s} concluir={concluir} somenteLeitura={somenteLeitura} />
        ) : (
          <AntesDaLiberacao s={s} perfis={perfis} somenteLeitura={somenteLeitura} concluir={concluir} recarregar={recarregar} />
        )
      }
    </MostrarCarga>
  )
}

// ---------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------

/** Os trechos, com o negrito. */
function Texto({ trechos }: { trechos: Trecho[] }) {
  return (
    <>
      {trechos.map((t, i) => (typeof t === 'string' ? <span key={i}>{t}</span> : <strong key={i}>{t.forte}</strong>))}
    </>
  )
}

/** O botão que ainda não pode (tracejado, com o cadeado): o porquê está na tela, no cartão ao lado. */
function BotaoTravado({ children, porque }: { children: ReactNode; porque: string }) {
  return (
    <button type="button" className="botao-travado" disabled title={porque}>
      <Icone nome="cadeado" tamanho={16} />
      {children}
    </button>
  )
}

/** A tabela "por mês / por ano" de cada categoria, com a assembleia que aprovou (ou a falta dela). */
function TabelaDosValores({ s, rotulo }: { s: SituacaoDaLiberacao; rotulo: string }) {
  const linhas = linhasDosValores(s.valores)
  const assembleias = linhasDaAssembleia(s.valores, formatarDataDeInstante)
  const aviso = avisoSemAssembleia(s.valores)
  const depois = valoresDeDepois(s.valores)
  const celula = (valor: number | null, jubilado: boolean) => (jubilado ? 'não paga' : valor === null ? '—' : formatarReais(valor))
  return (
    <>
      <table className="liberar-tabela" aria-label={rotulo}>
        <thead>
          <tr>
            <th scope="col">Categoria</th>
            <th scope="col">Por mês</th>
            <th scope="col">Por ano</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.categoria}>
              <th scope="row">{NOME_NA_LIBERACAO[l.categoria]}</th>
              <td>{celula(l.mes, l.categoria === 'jubilado')}</td>
              <td>{celula(l.ano, l.categoria === 'jubilado')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {depois.length > 0 && (
        <p className="liberar-nota">
          Também lançado, para depois: {depois.join('; ')}.
        </p>
      )}
      {assembleias.map((trechos, i) => (
        <p key={i} className="liberar-nota liberar-nota-ok">
          <Icone nome="check" tamanho={14} traco={2.6} />
          <span>
            <Texto trechos={trechos} />
          </span>
        </p>
      ))}
      {aviso && (
        <p className="liberar-nota liberar-nota-falta">
          <Icone nome="alerta" tamanho={14} traco={2.4} />
          <span>{aviso}</span>
        </p>
      )}
    </>
  )
}

function Cartao({ titulo, children, classe = '' }: { titulo?: string; children: ReactNode; classe?: string }) {
  const id = useId()
  return (
    <section className={`bloco liberar-cartao ${classe}`} aria-labelledby={titulo ? id : undefined}>
      {titulo && <h2 id={id}>{titulo}</h2>}
      {children}
    </section>
  )
}

function Trilho({ passos, rotulo }: { passos: Passo[]; rotulo: string }) {
  return <PassosEmTrilho passos={passos} rotulo={rotulo} />
}

// ---------------------------------------------------------------------
// 1. Antes da liberação (e 4. quem só vê)
// ---------------------------------------------------------------------

function AntesDaLiberacao({
  s,
  perfis,
  somenteLeitura,
  concluir,
  recarregar,
}: {
  s: SituacaoDaLiberacao
  perfis: Perfil[]
  somenteLeitura: boolean
  concluir: Concluir
  recarregar: () => void
}) {
  const atual = exercicioDe(s.hoje)
  const [exercicio, escolher] = useExercicio()
  const [parametros, setParametros] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const confirmando = !somenteLeitura && s.pode_liberar && parametros.has(LIBERAR)
  const quem = somenteLeitura ? 'so-ver' : perfis.includes('tesouraria') ? 'tesouraria' : 'presidencia'
  const porqueTravado = s.pode_liberar ? '' : 'Os valores ainda não têm a assembleia que os aprovou.'

  function abrir() {
    const novo = new URLSearchParams(parametros)
    novo.set(LIBERAR, '1')
    navigate({ search: novo.toString() }, { state: { daqui: true } })
  }
  function fechar() {
    // aberta por esta tela: volta no histórico (o "voltar" do telefone faz o mesmo); por um link: só tira o parâmetro
    if ((location.state as { daqui?: boolean } | null)?.daqui) navigate(-1)
    else
      setParametros(
        (p) => {
          const novo = new URLSearchParams(p)
          novo.delete(LIBERAR)
          return novo
        },
        { replace: true },
      )
  }

  const larga = useTelaLarga()
  if (confirmando && !larga) return <Confirmar s={s} larga={false} aoFechar={fechar} concluir={concluir} recarregar={recarregar} />

  const espera = (
    <section className="liberar-espera so-computador" aria-labelledby="liberar-espera-titulo">
      <div className="liberar-espera-alto">
        <Ladrilho area="eventos" icone="relogio" tamanho={42} />
        <span>
          <strong id="liberar-espera-titulo">{s.pode_liberar ? 'Os valores da assembleia já estão lançados' : 'A cobrança automática espera a liberação'}</strong>
          <span>{s.pode_liberar ? 'Falta liberar.' : 'Antes dela, nada é gerado: nem às 3 h, nem pelo "Gerar agora".'}</span>
        </span>
      </div>
      <Trilho passos={passosDaEspera(s, quem)} rotulo="Os passos até a liberação" />
    </section>
  )
  const porque = somenteLeitura ? (
    <Cartao titulo="Quem libera" classe="liberar-porque">
      <p>
        A <strong>tesouraria ou a presidência</strong>, depois de lançar os valores com a assembleia que os aprovou. Você vê aqui
        quando e quem liberou.
      </p>
    </Cartao>
  ) : s.pode_liberar ? null : (
    <Cartao titulo="Por que ainda não libera" classe="liberar-porque">
      <p>
        {porQueNaoLibera(s).map((t, i) =>
          typeof t === 'string' ? (
            <span key={i}>{t}</span>
          ) : t.forte === 'Valores e planos' ? (
            <Link key={i} to="/financeiro/contribuicoes/valores" className="liberar-link">
              {t.forte}
            </Link>
          ) : (
            <strong key={i}>{t.forte}</strong>
          ),
        )}
      </p>
    </Cartao>
  )
  const vigor = (
    <Cartao titulo="Os valores em vigor" classe="liberar-vigor">
      <TabelaDosValores s={s} rotulo="Os valores em vigor" />
    </Cartao>
  )
  const nasce = (
    <Cartao titulo="O que vai nascer" classe="liberar-nasce">
      {oQueVaiNascer(s).map((trechos, i) => (
        <p key={i}>
          <Texto trechos={trechos} />
        </p>
      ))}
      <p className="detalhe">Nenhuma cobrança nasce vencida.</p>
    </Cartao>
  )

  return (
    <>
      <div className="fin-barra-acoes cobrancas-barra">
        <span className="so-computador cobrancas-barra-exercicio">
          <EscolherExercicio exercicio={exercicio} aoEscolher={escolher} anos={[atual + 1, atual, atual - 1]} />
          <span className="cobrancas-hoje">hoje, {formatarData(s.hoje)}</span>
        </span>
        {somenteLeitura ? (
          <span className="cobrancas-so-ver so-computador">Você só vê esta tela.</span>
        ) : (
          <span className="cobrancas-botoes">
            <BotaoTravado porque="As cobranças esperam a liberação: até lá, nada é gerado.">Gerar agora</BotaoTravado>
            {s.pode_liberar ? (
              <button type="button" className="botao" onClick={abrir}>
                Liberar a cobrança
              </button>
            ) : (
              <BotaoTravado porque={porqueTravado}>Liberar a cobrança</BotaoTravado>
            )}
          </span>
        )}
      </div>
      <div className="liberar-colunas">
        <div className="liberar-coluna">
          {espera}
          {vigor}
        </div>
        <div className="liberar-coluna">
          {porque}
          {nasce}
        </div>
      </div>
      <ResumoSeHouver exercicio={exercicio} hoje={s.hoje} />
      {confirmando && larga && <Confirmar s={s} larga aoFechar={fechar} concluir={concluir} recarregar={recarregar} />}
    </>
  )
}

/**
 * Antes da liberação, o resumo só aparece no exercício que já tem cobranças (as lançadas à mão na transição): no do
 * desenho aprovado, sem nenhuma, a tela fica como ele.
 */
function ResumoSeHouver({ exercicio, hoje }: { exercicio: number; hoje: string }) {
  const [carga] = useCarregar(() => resumoDoExercicio(exercicio, hoje))
  if (carga.situacao !== 'ok' || carga.dados.cobrancas === 0) return null
  return <NumerosDoExercicio key={exercicio} resumo={carga.dados} exercicio={exercicio} liberadaNoExercicio={false} />
}

// ---------------------------------------------------------------------
// 2. A confirmação
// ---------------------------------------------------------------------

function Confirmar({
  s,
  larga,
  aoFechar,
  concluir,
  recarregar,
}: {
  s: SituacaoDaLiberacao
  larga: boolean
  aoFechar: () => void
  concluir: Concluir
  recarregar: () => void
}) {
  const [conferi, setConferi] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const idErro = useId()
  const idConferi = useId()
  const anual = textoDoAnual(s, !larga)
  const efeitos: { icone: NomeIcone; trechos: Trecho[] }[] = [
    ...(anual ? [{ icone: 'mensalidade' as const, trechos: anual }] : []),
    { icone: 'ministros', trechos: textoDosAssociados(s, !larga) },
    {
      icone: 'olho',
      trechos: larga
        ? ['Fica na auditoria. ', { forte: 'É uma vez só.' }, ' Se outra assembleia mudar o valor, use "Reajustar as em aberto".']
        : ['Na auditoria. ', { forte: 'É uma vez só.' }, ' Valor novo depois: "Reajustar".'],
    },
  ]

  async function liberar() {
    if (!conferi) return
    setErro(null)
    const r = await liberarCobranca()
    if (r.erro !== null) return setErro(r.erro)
    aoFechar()
    concluir(r, `Cobrança automática liberada em ${formatarData(r.dados)}: as cobranças do exercício foram geradas agora.`)
    recarregar()
  }

  const meses = (
    <div className="liberar-quando">
      <span className="liberar-rotulo">O que vai nascer</span>
      <ol className="liberar-meses" aria-label="Os meses do exercício">
        {mesesDoExercicio(s).map((m) => (
          <li key={m.sigla} className={`liberar-mes liberar-mes-${m.estado}`}>
            <strong>{m.sigla}</strong>
            <span>{m.rotulo}</span>
          </li>
        ))}
      </ol>
      <p>
        <Texto trechos={textoDasMensalidades(s)} />
      </p>
    </div>
  )
  const listaDeEfeitos = (
    <ul className="liberar-efeitos">
      {efeitos.map((e) => (
        <li key={e.icone}>
          <Icone nome={e.icone} tamanho={18} />
          <span>
            <Texto trechos={e.trechos} />
          </span>
        </li>
      ))}
    </ul>
  )
  const caixa = (
    <label className="liberar-conferi" htmlFor={idConferi}>
      <input id={idConferi} type="checkbox" checked={conferi} onChange={(e) => setConferi(e.target.checked)} />
      Conferi: são os valores aprovados na assembleia.
    </label>
  )
  const alerta = erro && (
    <p className="erro" role="alert" id={idErro}>
      {erro}
    </p>
  )
  const botao = (
    <button
      type="submit"
      className="botao"
      disabled={!conferi || enviando}
      aria-describedby={erro ? idErro : undefined}
    >
      {enviando ? 'Liberando…' : 'Liberar a cobrança'}
    </button>
  )
  const formulario = (corpo: ReactNode) => (
    <form
      className="liberar-confirmar"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void umaVez(liberar)
      }}
    >
      {corpo}
    </form>
  )

  if (!larga) {
    return formulario(
      <>
        <div className="titulo-com-voltar">
          <button type="button" className="voltar-celular perfis-voltar" aria-label="Voltar para as cobranças do ano" onClick={aoFechar}>
            <Icone nome="voltar" tamanho={24} traco={2.4} />
          </button>
          <h1 id="liberar-titulo">Liberar a cobrança</h1>
        </div>
        <Cartao classe="liberar-cartao-justo">
          <TabelaDosValores s={s} rotulo="Os valores que vão ser usados" />
        </Cartao>
        {meses}
        <Cartao classe="liberar-cartao-justo">{listaDeEfeitos}</Cartao>
        {caixa}
        {alerta}
        <div className="liberar-botoes-celular">{botao}</div>
      </>,
    )
  }
  return (
    <JanelaDaLiberacao aoFechar={aoFechar}>
      {formulario(
        <>
          <div className="liberar-confirmar-alto">
            <h2 id="liberar-titulo">Liberar a cobrança automática?</h2>
            <span>
              Exercício {nomeDoExercicio(s.nasce.exercicio)} · hoje, {formatarData(s.hoje)}
            </span>
          </div>
          <div className="liberar-quando">
            <span className="liberar-rotulo">Os valores que vão ser usados</span>
            <TabelaDosValores s={s} rotulo="Os valores que vão ser usados" />
          </div>
          {meses}
          {listaDeEfeitos}
          {caixa}
          {alerta}
          <div className="liberar-botoes">
            <button type="button" className="botao botao-secundario" onClick={aoFechar}>
              Cancelar
            </button>
            {botao}
          </div>
        </>,
      )}
    </JanelaDaLiberacao>
  )
}

/** A janela por cima da tela (o <dialog> do navegador: prende o foco e fecha com o Esc). */
function JanelaDaLiberacao({ aoFechar, children }: { aoFechar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const janela = ref.current
    if (janela && !janela.open) janela.showModal()
    return () => janela?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="janela-perfil janela-liberar"
      aria-labelledby="liberar-titulo"
      onCancel={(e) => {
        e.preventDefault()
        aoFechar()
      }}
    >
      {children}
    </dialog>
  )
}

// ---------------------------------------------------------------------
// 3. Depois de liberada
// ---------------------------------------------------------------------

function Liberada({ s, concluir, somenteLeitura }: { s: SituacaoDaLiberacao; concluir: Concluir; somenteLeitura: boolean }) {
  const atual = exercicioDe(s.hoje)
  const [exercicio, escolher] = useExercicio()
  const [enviando, umaVez] = useUmaVez()
  const [versao, setVersao] = useState(0)
  const hora = (instante: string) =>
    new Date(instante).toLocaleTimeString('pt-BR', { timeZone: 'America/Belem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).replace(':', 'h')
  const liberadaEm = s.liberada_em ?? ''
  const liberadaNoExercicio = exercicioDe(liberadaEm) === exercicio

  return (
    <>
      <div className="fin-barra-acoes cobrancas-barra so-computador">
        <span className="cobrancas-barra-exercicio">
          <EscolherExercicio exercicio={exercicio} aoEscolher={escolher} anos={[atual + 1, atual, atual - 1]} />
        </span>
        <span className="cobrancas-botoes">
          <Chip area="financas">Liberada em {formatarData(liberadaEm)}</Chip>
          {somenteLeitura ? (
            <span className="cobrancas-so-ver">Você só vê esta tela.</span>
          ) : (
            <button
              type="button"
              className="botao"
              disabled={enviando}
              onClick={() =>
                void umaVez(async () => {
                  const r = await gerarCobrancas(exercicio)
                  const certo = concluir(
                    r,
                    r.erro === null
                      ? r.dados === 0
                        ? `Nenhuma cobrança nova: o exercício ${nomeDoExercicio(exercicio)} já estava gerado para todos.`
                        : `${r.dados} cobrança(s) gerada(s) para o exercício ${nomeDoExercicio(exercicio)}.`
                      : '',
                  )
                  if (certo) setVersao((v) => v + 1)
                })
              }
            >
              Gerar agora
            </button>
          )}
        </span>
      </div>
      <section className="liberar-feito" aria-labelledby="liberar-feito-titulo">
        <span className="liberar-feito-bola" aria-hidden="true">
          <Icone nome="check" tamanho={20} traco={2.8} />
        </span>
        <span>
          <strong id="liberar-feito-titulo">Cobrança automática liberada</strong>
          <span>
            <Texto trechos={quemLiberou(s, hora)} />
          </span>
        </span>
      </section>
      <ResumoLiberado key={`${exercicio}-${versao}`} exercicio={exercicio} hoje={s.hoje} liberadaNoExercicio={liberadaNoExercicio} />
      <Cartao titulo="Desde a liberação" classe="liberar-desde">
        <Trilho passos={passosDesdeALiberacao(s)} rotulo="Desde a liberação" />
      </Cartao>
    </>
  )
}

function ResumoLiberado({ exercicio, hoje, liberadaNoExercicio }: { exercicio: number; hoje: string; liberadaNoExercicio: boolean }) {
  const [carga, recarregar] = useCarregar(() => resumoDoExercicio(exercicio, hoje))
  return (
    <MostrarCarga carga={carga} recarregar={recarregar}>
      {(r) => <NumerosDoExercicio resumo={r} exercicio={exercicio} liberadaNoExercicio={liberadaNoExercicio} />}
    </MostrarCarga>
  )
}

/** Os quatro números do exercício: as cobranças, o previsto, o recebido e o vencido. */
function NumerosDoExercicio({
  resumo: r,
  exercicio,
  liberadaNoExercicio,
}: {
  resumo: ResumoExercicio
  exercicio: number
  liberadaNoExercicio: boolean
}) {
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
  const periodo =
    r.primeiraCompetencia && r.ultimaCompetencia
      ? r.primeiraCompetencia === r.ultimaCompetencia
        ? nomeDoMes(r.primeiraCompetencia, true)
        : `${nomeDoMes(r.primeiraCompetencia, true)} a ${nomeDoMes(r.ultimaCompetencia, true)}`
      : `exercício ${nomeDoExercicio(exercicio)}`
  const vencido = r.vencido > 0 ? 'vencido e não pago' : liberadaNoExercicio ? 'nenhuma nasceu vencida' : 'nada vencido'
  return (
    <ul className="numeros-grandes fin-numeros-cobranca" aria-label={`Resumo do exercício ${nomeDoExercicio(exercicio)}`}>
      <li className="area-assembleias">
        <span>Cobranças</span>
        <strong>{r.cobrancas}</strong>
        <small>
          {plural(r.mensais, 'mensal', 'mensais')} e {plural(r.anuais, 'anual', 'anuais')}
        </small>
      </li>
      <li className="area-assembleias">
        <span>Previsto</span>
        <strong>{formatarReais(r.previsto)}</strong>
        <small>{periodo}</small>
      </li>
      <li className="area-financas">
        <span>Recebido</span>
        <strong>{formatarReais(r.recebido)}</strong>
      </li>
      <li className="area-pessoas">
        <span>Vencido</span>
        <strong>{formatarReais(r.vencido)}</strong>
        <small>{vencido}</small>
      </li>
    </ul>
  )
}

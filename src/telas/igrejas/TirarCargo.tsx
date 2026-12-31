// O cargo lançado por engano na diretoria da igreja (#244; telas aprovadas em 31/12/2026), na ficha da igreja › Diretoria, só para
// a secretaria e a presidência do COMEP:
//   * tirar: o cargo que nunca deveria ter entrado, com como a diretoria vai ficar e o que acontece antes de confirmar. Quem saiu do
//     cargo (renúncia, falecimento) é eleição parcial;
//   * os tirados, no pé da diretoria em vigor, com quem tirou, quando e o motivo, e o "Devolver à diretoria" (ou por que não dá).
// As contas e as recusas são do banco (cargos_para_tirar e cargos_tirados): a tela mostra o que ele diz.
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone, type NomeIcone } from '../../componentes/Icone'
import { CampoMotivo, Janela } from '../../componentes/Janela'
import {
  cargosParaTirar,
  devolverCargo,
  tirarCargoPorEngano,
  type CargoMudou,
  type CargoParaTirar,
  type CargoTirado,
  type DocumentoIgreja,
  type MembroDiretoriaIgreja,
} from '../../dados/igrejas'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { useAreaCritica } from '../../estado/versaoNova'
import { formatarData, formatarDataDeInstante } from '../../utilitarios/formatos'
import { AtaDoSistema, FaixaDoResultado, type Concluir } from './componentes'
import { CargoENome } from './MudancasDaDiretoria'
import { faixaSemOCargo, naOrdemDosCargos } from './regras'

const FALTA_O_ENGANO = 'Escreva por que foi engano (de 3 a 500 letras): fica na auditoria.'
const FALTA_O_PORQUE = 'Escreva por que devolver (de 3 a 500 letras): fica na auditoria.'

/** A mensagem verde: o que falta acertar, ou quem foi avisado. */
const sucessoDe = (feito: string, { pergunta, avisado }: CargoMudou) =>
  feito + (pergunta ? ' Falta acertar quem preside a igreja.' : avisado ? ` ${avisado}, que preside a igreja, foi avisado.` : '')

/** As linhas de "o que acontece", cada uma com o ícone; a que não vale para o caso não aparece. */
function Efeitos({ itens }: { itens: ([NomeIcone, ReactNode] | null | undefined | false | '')[] }) {
  return (
    <ul className="perfis-avisos">
      {itens.map(
        (item, i) =>
          item && (
            <li key={i}>
              <Icone nome={item[0]} tamanho={18} />
              <span>{item[1]}</span>
            </li>
          ),
      )}
    </ul>
  )
}

const PENDENCIA = <strong>“Quem preside a igreja?”</strong>

// ---------------------------------------------------------------------
// Tirar
// ---------------------------------------------------------------------

type DadosDoFormulario = {
  igrejaId: string
  ata: DocumentoIgreja
  /** a diretoria em vigor hoje */
  vigor: MembroDiretoriaIgreja[]
  /** todas as linhas, também as de quem saiu por eleição parcial (quem pode voltar) */
  diretoria: MembroDiretoriaIgreja[]
  aoConcluir: Concluir
  aoCancelar: () => void
}

export function FormTirarCargo(dados: DadosDoFormulario) {
  const [contas, recarregar] = useCarregar(() => cargosParaTirar(dados.igrejaId))
  return (
    <MostrarCarga carga={contas} recarregar={recarregar}>
      {(lista) => <Formulario {...dados} contas={lista} />}
    </MostrarCarga>
  )
}

function Formulario({ ata, vigor, diretoria, contas, aoConcluir, aoCancelar }: DadosDoFormulario & { contas: CargoParaTirar[] }) {
  useAreaCritica('cadastro', 'o formulário')
  const [escolhido, setEscolhido] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const idErro = useId()
  const linha = vigor.find((m) => m.id === escolhido)
  const conta = contas.find((c) => c.id === escolhido)
  const vale = linha && conta && !conta.impede ? { linha, conta } : null
  const volta = vale?.conta.volta_id ? diretoria.find((m) => m.id === vale.conta.volta_id) : undefined
  const fica = vale ? naOrdemDosCargos([...vigor.filter((m) => m.id !== escolhido), ...(volta ? [volta] : [])]) : vigor

  function enviar(e: FormEvent) {
    e.preventDefault()
    if (!vale) return
    const texto = motivo.trim()
    if (texto.length < 3) return setErro(FALTA_O_ENGANO)
    setErro(null)
    void umaVez(async () => {
      const r = await tirarCargoPorEngano(vale.linha.id, texto)
      if (r.erro !== null) return setErro(r.erro)
      aoConcluir({ erro: null }, sucessoDe('Cargo tirado da diretoria.', r.dados))
    })
  }

  return (
    <form className="pagina-duas-colunas tirar-cargo" aria-label="Tirar cargo lançado por engano" noValidate onSubmit={enviar}>
      <div className="coluna-principal">
        <section className="bloco">
          <AtaDoSistema ata={ata} titulo={`Na ata da eleição de ${formatarData(ata.valido_de)}`} sub="a mesma, já conferida" />
          <p className="detalhe">
            Só para o cargo que <strong>nunca deveria ter entrado</strong>. Se a pessoa saiu do cargo (renúncia, falecimento), cancele e registre a eleição parcial.
          </p>
          <fieldset className="tirar-cargo-escolha">
            <legend>Qual cargo foi lançado por engano?</legend>
            {vigor.map((m) => (
              <label key={m.id}>
                <input
                  type="radio"
                  name="cargo"
                  value={m.id}
                  checked={m.id === escolhido}
                  onChange={() => {
                    setEscolhido(m.id)
                    setErro(null)
                  }}
                />
                <span className="tirar-cargo-quem">
                  <strong>{m.nome}</strong>
                  <span>{m.cargo}</span>
                </span>
                {m.fim && <span className="tirar-cargo-ate">até {formatarData(m.fim)}</span>}
              </label>
            ))}
          </fieldset>
          {linha && !vale && (
            <p className="cargo-nao-da" role="status">
              {conta?.impede ?? 'A diretoria mudou. Atualize a página.'}
            </p>
          )}
          <CampoMotivo rotulo="Por que foi engano" valor={motivo} mudar={setMotivo} erroId={erro === FALTA_O_ENGANO ? idErro : undefined} />
          <Mensagem erro={erro} id={idErro} />
        </section>
      </div>
      <aside className="coluna-lado">
        <section className={vale ? 'bloco' : 'bloco so-computador'} aria-label="Como a diretoria vai ficar">
          <h2>
            <span className="so-computador">Como a diretoria vai ficar</span>
            <span className="so-celular">Como fica</span>
          </h2>
          <ul className="lista-diretoria so-computador">
            {fica.map((m) => (
              <li key={m.id}>
                <CargoENome cargo={m.cargo} nome={m.nome} />
                {m.fim && <span className="detalhe">até {formatarData(m.fim)}</span>}
              </li>
            ))}
          </ul>
          {vale && <FaixaDoResultado faixa={faixaSemOCargo(ata, vale.conta)} />}
        </section>
        {vale && (
          <section className="bloco">
            <h2>O que acontece</h2>
            <Efeitos
              itens={[
                ['check', <><strong>{vale.linha.nome}</strong> sai da diretoria na hora. A ata não muda.</>],
                volta && ['check', <><strong>{volta.nome}</strong> volta para o cargo de {volta.cargo}.</>],
                vale.conta.pergunta && ['check', <>O acesso de presidente da igreja <strong>continua com {vale.conta.acesso}</strong>. Nada muda sozinho.</>],
                vale.conta.pergunta && ['alerta', <>Abre a pendência {PENDENCIA}, para a secretaria e a presidência acertarem em 7 dias.</>],
                !vale.conta.pergunta && ['olho', 'Nada se apaga: fica guardado quem tirou, quando e o motivo.'],
                vale.conta.avisado && ['sino', <><strong>{vale.conta.avisado}</strong>{vale.conta.pergunta ? '' : ', que preside a igreja,'} é avisado no sino.</>],
                !vale.conta.pergunta && ['desfazer', 'Se tirar é que foi o engano, dá para devolver.'],
              ]}
            />
          </section>
        )}
      </aside>
      <div className="acoes">
        <button type="button" className="botao botao-secundario" onClick={aoCancelar}>
          Cancelar
        </button>
        <button type="submit" className="botao" disabled={enviando || !vale}>
          Tirar da diretoria
        </button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------
// Os tirados e o devolver
// ---------------------------------------------------------------------

export function CargosTirados({
  tirados,
  ata,
  diretoria,
  concluir,
}: {
  tirados: CargoTirado[]
  /** a ata em vigor (só se devolve à diretoria dela) */
  ata: DocumentoIgreja | undefined
  diretoria: MembroDiretoriaIgreja[]
  concluir: Concluir
}) {
  const [devolvendo, setDevolvendo] = useState<string | null>(null)
  const lista = tirados.filter((t) => !t.devolvido_em)
  const aberto = lista.find((t) => t.id === devolvendo)
  if (lista.length === 0) return null
  return (
    <div className="cargos-tirados">
      <h3>Tirados por engano no lançamento ({lista.length})</h3>
      <ul aria-label="Cargos tirados por engano">
        {lista.map((t) => (
          <li key={t.id}>
            <div>
              <strong>
                {t.linha.cargo}: {t.linha.nome}
              </strong>
              <p className="detalhe">
                {t.tirado_por} tirou em {formatarDataDeInstante(t.tirado_em)}
              </p>
              <p className="detalhe">“{t.motivo}”</p>
              {t.impede && <span className="cargo-nao-da">{t.impede}</span>}
            </div>
            {!t.impede && (
              <button type="button" className="botao botao-secundario" onClick={() => setDevolvendo(t.id)}>
                Devolver à diretoria
              </button>
            )}
          </li>
        ))}
      </ul>
      {aberto && (
        <JanelaDevolver
          tirado={aberto}
          ata={ata}
          sai={diretoria.find((m) => m.id === aberto.sai_id)}
          aoFechar={() => setDevolvendo(null)}
          aoDevolver={(sucesso) => {
            setDevolvendo(null)
            concluir({ erro: null }, sucesso)
          }}
        />
      )}
    </div>
  )
}

function JanelaDevolver({
  tirado,
  ata,
  sai,
  aoFechar,
  aoDevolver,
}: {
  tirado: CargoTirado
  ata: DocumentoIgreja | undefined
  /** quem voltou ao cargo com a retirada, e o deixa de novo */
  sai: MembroDiretoriaIgreja | undefined
  aoFechar: () => void
  aoDevolver: (sucesso: string) => void
}) {
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const idTitulo = useId()
  const idErro = useId()
  const { linha } = tirado
  const ate = formatarData(tirado.valido_ate ?? null)

  function enviar(e: FormEvent) {
    e.preventDefault()
    const texto = motivo.trim()
    if (texto.length < 3) return setErro(FALTA_O_PORQUE)
    setErro(null)
    void umaVez(async () => {
      const r = await devolverCargo(tirado.id, texto)
      if (r.erro !== null) return setErro(r.erro)
      aoDevolver(sucessoDe('Cargo devolvido à diretoria.', r.dados))
    })
  }

  return (
    <Janela tituloId={idTitulo} classe="janela-tirar janela-quem-preside" aoFechar={aoFechar}>
      <form className="perfis-form" noValidate onSubmit={enviar}>
        <h2 id={idTitulo} className="quem-preside-janela-titulo">
          Devolver {linha.nome} à diretoria?
        </h2>
        <p className="quem-preside-janela-texto">Use quando tirar o cargo é que foi o engano.</p>
        <Efeitos
          itens={[
            ['check', <><strong>Volta</strong> o cargo de {linha.cargo}, com o mesmo mandato: de {formatarData(linha.inicio)} a {formatarData(linha.fim)}.</>],
            sai && ['check', <><strong>{sai.nome}</strong> deixa de novo o cargo de {sai.cargo}.</>],
            tirado.valido_ate === ata?.valido_ate
              ? ['check', <>A diretoria continua valendo até <strong>{ate}</strong>.</>]
              : ['check', <>A diretoria passa a valer até <strong>{ate}</strong>, porque vale o menor mandato.</>],
            tirado.pergunta && ['alerta', <>Abre a pendência {PENDENCIA}, para a secretaria e a presidência acertarem.</>],
            tirado.avisado && ['sino', `${tirado.avisado}, que preside a igreja, é avisado no sino.`],
            ['x', <><strong>Não volta</strong> o aviso que já foi mandado. A retirada e a devolução ficam guardadas.</>],
          ]}
        />
        <CampoMotivo rotulo="Por que devolver" valor={motivo} mudar={setMotivo} erroId={erro === FALTA_O_PORQUE ? idErro : undefined} />
        <Mensagem erro={erro} id={idErro} />
        <div className="perfis-botoes">
          <button type="button" className="botao botao-secundario" onClick={aoFechar}>
            Voltar
          </button>
          {/* com `disabled`, o navegador tiraria o foco do botão no meio do envio; o segundo toque, o umaVez ignora */}
          <button type="submit" className="botao" aria-disabled={enviando}>
            Sim, devolver
          </button>
        </div>
      </form>
    </Janela>
  )
}

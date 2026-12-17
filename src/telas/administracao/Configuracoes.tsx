import { useState } from 'react'
import { Link } from 'react-router'
import { Mensagem, MostrarCarga, ParteQueFaltou } from '../../componentes/Basicos'
import { Icone, Ladrilho, type NomeIcone } from '../../componentes/Icone'
import { MioloEmBreve } from '../Simples'
import { CabecalhoFuncao } from '../../componentes/MenuDoModulo'
import { SemAcesso } from '../../componentes/Rotas'
import { Chip } from '../../componentes/Telas'
import { buscarFimDaCargaInicial, salvarFimDaCargaInicial } from '../../dados/cargaInicial'
import { listarItens, listarValores } from '../../dados/configuracoes'
import { buscarConfigAssembleias, salvarConfigAssembleias, type ConfigAssembleias } from '../../dados/encontros'
import { buscarConfigFinanceiro } from '../../dados/financeiro'
import { buscarDadosComep } from '../../dados/site'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { erroDaLeitura } from '../../utilitarios/carga'
import { cargaInicialAberta } from '../../utilitarios/cargaInicial'
import {
  faltasDosDados,
  resumoDaCarga,
  resumoDaMensalidade,
  resumoDasListas,
  resumoDosDados,
  textoDoAviso,
} from '../../utilitarios/configuracoes'
import { formatarData, hojeIso } from '../../utilitarios/formatos'
import { ContasECategorias, TaxaInscricao, Valores, Vencimentos } from '../financeiro/ConfigFinanceiro'
import { CabecalhoConfig } from './configComum'
import { algumDe, EDITAM_VALORES, usePerfisDaConta } from './quemMuda'

// Administração › Configurações em cartões (configuracoes-2, 32.2, rodada 38, aprovada em 27/11/2026): o início com um
// cartão por assunto, e o que falta preencher em laranja, no alto. Cada cartão abre a sua página (as rotas em App.tsx):
// Dados do COMEP (ConfigDadosComep.tsx), Pagamentos ("Em breve" até a fin-lancamento), a carga inicial, As listas
// (ConfigListas.tsx), a mensalidade e os vencimentos, as regras do estatuto, as assembleias e reuniões e o caixa.
// Não há interruptor de módulos (decisão de 26/11/2026): o "Em breve" é do código (src/componentes/menu.ts).

type Retorno = { sucesso?: string; erro?: string }

type Cartao = {
  para: string
  icone: NomeIcone
  titulo: string
  resumo: string
  situacao?: { texto: string; tipo: 'falta' | 'aberta' }
}

/** `faltam`: o que falta preencher. `faltou`: o que não carregou (com o erro, para o aviso e o "Tentar de novo"). */
type Resumo = { cartoes: Cartao[]; faltam: string[]; faltou: string[]; erro: string }

/** O resumo de cada cartão. Uma parte que não carregou fica com o texto geral, sem derrubar o início, e a tela avisa. */
async function carregarResumo(veCaixa: boolean): Promise<{ dados: Resumo; erro: null }> {
  const hoje = hojeIso()
  const [dados, carga, titulos, bairros, valores, financeiro] = await Promise.all([
    buscarDadosComep(),
    buscarFimDaCargaInicial(),
    listarItens('titulos_ministeriais'),
    listarItens('bairros'),
    listarValores(),
    buscarConfigFinanceiro(),
  ])
  const partes = [
    { oQue: 'os dados do COMEP', erro: dados.erro },
    { oQue: 'a data da carga inicial', erro: carga.erro },
    { oQue: 'as listas', erro: titulos.erro ?? bairros.erro },
    { oQue: 'a mensalidade', erro: valores.erro ?? financeiro.erro },
  ].filter((p) => p.erro !== null)
  const faltasDados = dados.erro === null ? faltasDosDados(dados.dados) : []
  const resumoCarga = carga.erro === null ? resumoDaCarga(carga.dados, hoje) : null
  const cartoes: Cartao[] = [
    {
      para: '/configuracoes/dados',
      icone: 'igreja',
      titulo: 'Dados do COMEP',
      resumo: dados.erro === null ? resumoDosDados(faltasDados) : 'O nome, o contato e as redes',
      situacao: faltasDados.length > 0 ? { texto: 'Falta preencher', tipo: 'falta' } : undefined,
    },
    // a chave PIX e a conta são da fin-lancamento (10.10): até ela chegar, a página é "Em breve", sem o "Falta preencher"
    { para: '/configuracoes/pagamentos', icone: 'mensalidade', titulo: 'Pagamentos', resumo: 'A chave PIX, o banco e a conta' },
    {
      para: '/configuracoes/carga-inicial',
      icone: 'ministros',
      titulo: 'Carga inicial dos associados',
      resumo: resumoCarga?.texto ?? 'Só a presidência muda',
      situacao: resumoCarga?.aberta ? { texto: 'Aberta', tipo: 'aberta' } : undefined,
    },
    {
      para: '/configuracoes/listas',
      icone: 'grade',
      titulo: 'As listas',
      resumo:
        titulos.erro === null && bairros.erro === null
          ? resumoDasListas(titulos.dados.length, bairros.dados.length)
          : 'Títulos de ministro e bairros',
    },
    {
      para: '/configuracoes/mensalidade',
      icone: 'financeiro',
      titulo: 'Mensalidade e vencimentos',
      resumo: resumoDaMensalidade(
        valores.erro === null ? [...valores.dados.vigentes, ...valores.dados.historico] : [],
        financeiro.erro === null ? financeiro.dados.dia_vencimento_mensal : null,
        hoje,
      ),
    },
    { para: '/configuracoes/regras', icone: 'documento', titulo: 'Regras do estatuto', resumo: 'Mandato, prazos e regularização' },
    { para: '/configuracoes/assembleias', icone: 'assembleia', titulo: 'Assembleias e reuniões', resumo: 'Os meses da AGO e a reunião mensal' },
  ]
  if (veCaixa) {
    cartoes.push({ para: '/configuracoes/caixa', icone: 'texto', titulo: 'Contas e categorias do caixa', resumo: 'Dinheiro com a tesouraria e o banco' })
  }
  return {
    dados: {
      cartoes,
      faltam: faltasDados.length > 0 ? ['os dados do COMEP (a secretaria preenche)'] : [],
      faltou: partes.map((p) => p.oQue),
      erro: erroDaLeitura(partes[0]?.erro ?? ''),
    },
    erro: null,
  }
}

export function Configuracoes() {
  const perfis = usePerfisDaConta()
  const veCaixa = algumDe(perfis, EDITAM_VALORES)
  const [carga, recarregar] = useCarregar(() => carregarResumo(veCaixa))

  return (
    <div className="config-inicio">
      <CabecalhoFuncao modulo="Administração › Configurações" titulo="Configurações" />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ cartoes, faltam, faltou, erro }) => {
          const aviso = textoDoAviso(faltam)
          return (
            <>
              <ParteQueFaltou faltou={faltou} erro={erro} recarregar={recarregar} />
              {aviso && (
                <div className="config-aviso so-computador" role="note">
                  <Icone nome="alerta" tamanho={20} />
                  <p>
                    <strong>{aviso.inicio}</strong> {aviso.resto}
                  </p>
                </div>
              )}
              <ul className="config-cartoes" aria-label="Partes das configurações">
                {cartoes.map((c) => (
                  <li key={c.para}>
                    <Link to={c.para} className={c.situacao?.tipo === 'falta' ? 'config-cartao config-cartao-falta' : 'config-cartao'}>
                      <span className="config-cartao-icone so-computador">
                        <Ladrilho area="assembleias" icone={c.icone} tamanho={40} />
                      </span>
                      <span className="config-cartao-icone so-celular">
                        <Icone nome={c.icone} tamanho={20} />
                      </span>
                      <strong className="config-cartao-titulo">{c.titulo}</strong>
                      <span className="config-cartao-resumo">{c.resumo}</span>
                      {c.situacao ? (
                        <span className="config-cartao-situacao">
                          <Chip area={c.situacao.tipo === 'falta' ? 'eventos' : 'financas'}>{c.situacao.texto}</Chip>
                        </span>
                      ) : (
                        <span className="config-cartao-seta so-celular" aria-hidden="true">
                          <Icone nome="seta" tamanho={18} />
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="config-nota so-computador">
                <Icone nome="x" tamanho={16} />
                Não há interruptor de módulos: o que ainda não está pronto abre a página "Em breve" sozinho, a cada
                atualização do sistema.
              </p>
            </>
          )
        }}
      </MostrarCarga>
    </div>
  )
}

// ---------------------------------------------------------------------
// Pagamentos: a chave PIX, o banco e a conta (a tela é da fin-lancamento, 10.10; até lá, "Em breve")
// ---------------------------------------------------------------------

export function ConfigPagamentos() {
  return (
    <div className="config-pagina">
      <CabecalhoConfig titulo="Pagamentos" />
      <div className="bloco em-breve-cartao">
        <MioloEmBreve
          area="financas"
          icone="mensalidade"
          nome="Pagamentos"
          titulo="h2"
          frase="Esta parte do sistema está sendo preparada e chega numa próxima atualização."
        />
        <Link to="/configuracoes" className="botao">
          Voltar às Configurações
        </Link>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// Carga inicial dos associados
// ---------------------------------------------------------------------

/**
 * A carga inicial (decisão do presidente de 26/11/2026): o COMEP recomeça do zero, sem lista antiga (a numeração
 * começa do 1). Até a data, quem se cadastra entra como associado anterior ao sistema, sem a AGO. Só a presidência
 * muda a data; o banco confere de novo (supabase/migrations/20261126130500_carga_inicial.sql).
 */
export function ConfigCargaInicial() {
  const podeEditar = usePerfisDaConta().includes('presidencia')
  const [carga, recarregar] = useCarregar(buscarFimDaCargaInicial)
  const [retorno, setRetorno] = useState<Retorno>({})
  const [enviando, umaVez] = useUmaVez()
  return (
    <div className="config-pagina">
      <CabecalhoConfig titulo="Carga inicial dos associados" />
      <section className="painel" id="carga-inicial" aria-label="Carga inicial dos associados">
        <p className="detalhe">
          O COMEP recomeçou do zero, sem lista antiga: o nº de registro começa do 1, na ordem das aprovações. Até esta data
          (inclusive), quem se cadastra entra como associado anterior ao sistema (Art. 7º, a), sem a Assembleia Ordinária:
          pelo "Cadastrar ministro" ou pelo "Aprovar como associado" no pedido. Depois dela, vale o pedido de associação com
          a AGO.
        </p>
        <MostrarCarga carga={carga} recarregar={recarregar}>
          {(fim) => (
            <FormCargaInicial
              key={fim ?? ''}
              fim={fim ?? ''}
              podeEditar={podeEditar}
              enviando={enviando}
              aoSalvar={(novo) =>
                void umaVez(async () => {
                  const r = await salvarFimDaCargaInicial(novo)
                  setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso: `A carga inicial vai até ${formatarData(novo)}.` })
                  if (r.erro === null) recarregar()
                })
              }
            />
          )}
        </MostrarCarga>
        <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
      </section>
    </div>
  )
}

function FormCargaInicial({
  fim,
  podeEditar,
  enviando,
  aoSalvar,
}: {
  fim: string
  podeEditar: boolean
  enviando: boolean
  aoSalvar: (fim: string) => void
}) {
  const [data, setData] = useState(fim)
  return (
    <form
      aria-label="Carga inicial dos associados"
      onSubmit={(e) => {
        e.preventDefault()
        aoSalvar(data)
      }}
    >
      <label className="campo-curto">
        A carga inicial vai até *
        <input type="date" required value={data} disabled={!podeEditar} onChange={(e) => setData(e.target.value)} />
      </label>
      <p className="detalhe">
        {cargaInicialAberta(fim, hojeIso())
          ? `Aberta hoje: vai até ${formatarData(fim)}.`
          : fim
            ? `Terminou em ${formatarData(fim)}.`
            : 'Fechada.'}
        {!podeEditar && ' Só a presidência muda a data.'}
      </p>
      {podeEditar && (
        <div className="acoes">
          <button type="submit" className="botao" disabled={enviando || !data || data === fim}>
            Salvar a data
          </button>
        </div>
      )}
    </form>
  )
}

// ---------------------------------------------------------------------
// Mensalidade e vencimentos; contas e categorias do caixa (as seções do Financeiro)
// ---------------------------------------------------------------------

export function ConfigMensalidade() {
  const podeEditar = algumDe(usePerfisDaConta(), EDITAM_VALORES)
  // A taxa de inscrição grava em "valores": a seção de valores recarrega junto
  const [versaoValores, setVersaoValores] = useState(0)
  const [versaoTaxa, setVersaoTaxa] = useState(0)
  return (
    <div className="config-pagina">
      <CabecalhoConfig titulo="Mensalidade e vencimentos" />
      <Valores key={`valores-${versaoValores}`} podeEditar={podeEditar} aoMudar={() => setVersaoTaxa((v) => v + 1)} />
      <TaxaInscricao key={`taxa-${versaoTaxa}`} podeEditar={podeEditar} aoMudar={() => setVersaoValores((v) => v + 1)} />
      <Vencimentos podeEditar={podeEditar} />
    </div>
  )
}

export function ConfigCaixa() {
  const ve = algumDe(usePerfisDaConta(), EDITAM_VALORES)
  return (
    <div className="config-pagina">
      <CabecalhoConfig titulo="Contas e categorias do caixa" />
      {/* como antes: só a tesouraria e a presidência (o banco também confere) */}
      {ve ? <ContasECategorias semTitulo /> : <SemAcesso />}
    </div>
  )
}

// ---------------------------------------------------------------------
// Regras do estatuto; assembleias e reuniões (os números do estatuto: se o estatuto mudar, muda aqui)
// ---------------------------------------------------------------------

type CampoNumero = Exclude<keyof ConfigAssembleias, 'meses_ago'>

const NUMEROS: Record<CampoNumero, { rotulo: string; min: number; max: number }> = {
  anos_mandato: { rotulo: 'Mandato da diretoria e do Conselho Fiscal, em anos (Art. 12)', min: 1, max: 10 },
  membros_conselho_fiscal: { rotulo: 'Membros do Conselho Fiscal (Art. 14)', min: 1, max: 9 },
  faltas_aviso: { rotulo: 'Faltas seguidas às assembleias, sem justificativa, para avisar o associado', min: 1, max: 12 },
  faltas_pauta: { rotulo: 'Faltas seguidas às assembleias para homologar o desligamento (Art. 8º, IV)', min: 1, max: 12 },
  prazo_pedido_age_dias: { rotulo: 'Dias para colher as assinaturas do pedido de AGE (Art. 16, §3º)', min: 1, max: 180 },
  antecedencia_dias: { rotulo: 'Antecedência mínima da convocação, em dias (Art. 16, §2º)', min: 0, max: 365 },
  minutos_segunda_chamada: { rotulo: 'Minutos até a 2ª chamada (Art. 16, §4º)', min: 0, max: 600 },
  dia_minimo_ago: { rotulo: 'A AGO pode ser a partir do dia (Art. 16, §6º: 2ª quinzena = 16)', min: 1, max: 28 },
}

/** Regras do estatuto: o mandato, o Conselho Fiscal e os prazos (as faltas e o pedido de AGE). */
const DO_ESTATUTO: readonly CampoNumero[] = ['anos_mandato', 'membros_conselho_fiscal', 'faltas_aviso', 'faltas_pauta', 'prazo_pedido_age_dias']
/** Assembleias e reuniões: os meses e o dia da AGO, a convocação e a 2ª chamada. */
const DAS_ASSEMBLEIAS: readonly CampoNumero[] = ['dia_minimo_ago', 'antecedencia_dias', 'minutos_segunda_chamada']

export function ConfigRegras() {
  return (
    <div className="config-pagina">
      <CabecalhoConfig titulo="Regras do estatuto" />
      <RegrasAssembleias
        rotulo="Regras do estatuto"
        campos={DO_ESTATUTO}
        texto="Os números vêm do estatuto de 2021. Se o estatuto for reformado, a presidência ajusta aqui, e o sistema passa a seguir os novos."
      />
      <section className="painel" aria-labelledby="titulo-regras-regularizacao-config">
        <h2 id="titulo-regras-regularizacao-config">A regularização das igrejas</h2>
        <p className="detalhe">
          Os prazos para a igreja mandar os documentos ficam com a regularização, em{' '}
          <Link to="/igrejas/regularizacao">Igrejas › Regularização</Link>. Só a presidência muda.
        </p>
      </section>
    </div>
  )
}

export function ConfigAssembleias() {
  const [dados, recarregar] = useCarregar(buscarDadosComep)
  return (
    <div className="config-pagina">
      <CabecalhoConfig titulo="Assembleias e reuniões" />
      <RegrasAssembleias
        rotulo="Regras das assembleias"
        campos={DAS_ASSEMBLEIAS}
        comMeses
        texto="Os números vêm do estatuto de 2021. Se o estatuto for reformado, a presidência ajusta aqui. A assembleia já convocada continua com a 2ª chamada da regra que valia na convocação."
      />
      <section className="painel" aria-labelledby="titulo-reuniao-mensal-config">
        <h2 id="titulo-reuniao-mensal-config">A reunião mensal</h2>
        <MostrarCarga carga={dados} recarregar={recarregar}>
          {({ reunioes_mensais: reuniao }) => (
            <p className="detalhe">
              {reuniao ? <strong>{reuniao}</strong> : 'Ainda não escrita.'} O dia e o horário aparecem no site e se mudam em{' '}
              <Link to="/configuracoes/dados">Dados do COMEP</Link>.
            </p>
          )}
        </MostrarCarga>
      </section>
    </div>
  )
}

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** As regras são da presidência; quem é do COMEP só vê. As duas páginas gravam a linha inteira (o resto não muda). */
function RegrasAssembleias({
  rotulo,
  campos,
  comMeses = false,
  texto,
}: {
  rotulo: string
  campos: readonly CampoNumero[]
  comMeses?: boolean
  texto: string
}) {
  const podeEditar = usePerfisDaConta().includes('presidencia')
  const [carga, recarregar] = useCarregar(buscarConfigAssembleias)
  const [retorno, setRetorno] = useState<Retorno>({})
  const [enviando, umaVez] = useUmaVez()
  return (
    <section className="painel" id="assembleias" aria-label={rotulo}>
      <p className="detalhe">{texto}</p>
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(config) => (
          <FormRegrasAssembleias
            key={JSON.stringify(config)}
            rotulo={rotulo}
            config={config}
            campos={campos}
            comMeses={comMeses}
            podeEditar={podeEditar}
            enviando={enviando}
            aoSalvar={(nova) =>
              void umaVez(async () => {
                const r = await salvarConfigAssembleias(nova)
                setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso: `${rotulo} salvas.` })
                if (r.erro === null) recarregar()
              })
            }
          />
        )}
      </MostrarCarga>
      <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
    </section>
  )
}

function FormRegrasAssembleias({
  rotulo,
  config,
  campos,
  comMeses,
  podeEditar,
  enviando,
  aoSalvar,
}: {
  rotulo: string
  config: ConfigAssembleias
  campos: readonly CampoNumero[]
  comMeses: boolean
  podeEditar: boolean
  enviando: boolean
  aoSalvar: (config: ConfigAssembleias) => void
}) {
  const [c, setC] = useState(config)
  // o número apagado fica vazio na tela (antes virava 0, que a antecedência e a 2ª chamada aceitam): o navegador pede
  // para preencher, e o vazio não é gravado. O 0 escrito pela presidência continua valendo onde a regra aceita
  const [vazios, setVazios] = useState<readonly CampoNumero[]>([])
  // avisar vem antes de levar à pauta (o banco também confere)
  const faltasInvertidas = campos.includes('faltas_aviso') && vazios.length === 0 && c.faltas_aviso > c.faltas_pauta
  return (
    <form
      aria-label={rotulo}
      onSubmit={(e) => {
        e.preventDefault()
        if (vazios.length === 0) aoSalvar(c)
      }}
    >
      <div className="grade-form">
        {campos.map((campo) => (
          <label key={campo}>
            {NUMEROS[campo].rotulo}
            <input
              type="number"
              min={NUMEROS[campo].min}
              max={NUMEROS[campo].max}
              required
              value={vazios.includes(campo) ? '' : c[campo]}
              disabled={!podeEditar}
              onChange={(e) => {
                const { value } = e.target
                setVazios(value === '' ? [...vazios, campo] : vazios.filter((v) => v !== campo))
                if (value !== '') setC({ ...c, [campo]: Number(value) })
              }}
            />
          </label>
        ))}
      </div>
      {comMeses && (
        <fieldset className="pauta-campos">
          <legend>Meses da Assembleia Geral Ordinária (Art. 16, §6º)</legend>
          <div className="editor-marcas">
            {MESES_CURTOS.map((nome, i) => (
              <label key={nome} className="caixa-marcar">
                <input
                  type="checkbox"
                  disabled={!podeEditar}
                  checked={c.meses_ago.includes(i + 1)}
                  onChange={(e) =>
                    setC({
                      ...c,
                      meses_ago: e.target.checked ? [...c.meses_ago, i + 1].sort((a, b) => a - b) : c.meses_ago.filter((m) => m !== i + 1),
                    })
                  }
                />
                {nome}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {faltasInvertidas && (
        <p className="aviso-texto" role="alert">
          As faltas para avisar o associado não podem ser mais que as faltas para levar à pauta.
        </p>
      )}
      {!podeEditar && <p className="detalhe">Só a presidência muda as regras.</p>}
      {podeEditar && (
        <div className="acoes">
          <button type="submit" className="botao" disabled={enviando || c.meses_ago.length === 0 || faltasInvertidas}>
            Salvar as regras
          </button>
        </div>
      )}
    </form>
  )
}

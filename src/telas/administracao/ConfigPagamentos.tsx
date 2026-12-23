import { useState } from 'react'
import { Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { buscarDadosPagamento, DADOS_MUDARAM, salvarDadosPagamento, type PagamentoGravado } from '../../dados/pagamento'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { cpfValido } from '../../utilitarios/formatos'
import { chaveNoPadrao, escreverChave, NOME_DO_TIPO, telefoneQueTambemECpf, type TipoDeChave } from '../../utilitarios/pix'
import { CabecalhoConfig } from './configComum'
import { algumDe, EDITAM_VALORES, usePerfisDaConta } from './quemMuda'

// Configurações › Pagamentos (issue #182, tela 10.10 da rodada 38, aprovada em 27/11/2026): a chave PIX, em nome de quem
// ela está, o banco, a agência e a conta, que o ministro vê em Minhas mensalidades › Como pagar. Cadastram a tesouraria e
// a presidência; toda mudança avisa a presidência e fica na auditoria (o banco faz os dois).

const CHAVE_ERRADA: Record<TipoDeChave, string> = {
  cnpj: 'Esta chave não é um CNPJ válido. Confira os números.',
  email: 'Esta chave não é um e-mail válido. Confira o endereço.',
  telefone: 'Esta chave não é um telefone válido. Escreva com o DDD.',
  aleatoria: 'Esta chave não é uma chave aleatória válida. Copie e cole do aplicativo do banco.',
}
const E_CPF = 'Este número é um CPF. A chave do CPF de uma pessoa não entra aqui: use o CNPJ, o e-mail ou o telefone do COMEP, ou a chave aleatória.'

const ROTULO = { chave: 'A chave', nome: 'Em nome de', banco: 'Banco', agencia: 'Agência', conta: 'Conta corrente' }
type Campo = keyof typeof ROTULO
type Campos = Record<Campo, string> & { tipo: TipoDeChave }

const paraTela = (d: PagamentoGravado): Campos => ({
  tipo: d.pix_tipo ?? 'cnpj',
  chave: d.pix_tipo && d.pix_chave ? escreverChave(d.pix_tipo, d.pix_chave) : '',
  nome: d.pix_nome ?? '',
  banco: d.banco ?? '',
  agencia: d.agencia ?? '',
  conta: d.conta ?? '',
})

/** O que a pessoa mudou na tela desde `antes` fica; o resto passa a ser o que está gravado. O tipo anda com a chave. */
function juntar(tela: Campos, antes: Campos, gravado: Campos): Campos {
  const junto = { ...gravado }
  for (const c of Object.keys(ROTULO) as Campo[]) if (tela[c] !== antes[c]) junto[c] = tela[c]
  return tela.tipo !== antes.tipo || tela.chave !== antes.chave ? { ...junto, tipo: tela.tipo, chave: tela.chave } : junto
}

export function ConfigPagamentos() {
  const podeEditar = algumDe(usePerfisDaConta(), EDITAM_VALORES)
  const [carga, recarregar] = useCarregar(buscarDadosPagamento)
  return (
    <div className="config-pagina">
      <CabecalhoConfig titulo="Pagamentos" complemento=": os dados para pagar" />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(dados) => <FormPagamentos inicial={dados} podeEditar={podeEditar} />}
      </MostrarCarga>
    </div>
  )
}

function FormPagamentos({ inicial, podeEditar }: { inicial: PagamentoGravado; podeEditar: boolean }) {
  /** o que está gravado, pelo que a tela sabe */
  const [visto, setVisto] = useState(inicial)
  const [f, setF] = useState(() => paraTela(inicial))
  /** a chave que a pessoa marcou que é um telefone, e não um CPF */
  const [telefone, setTelefone] = useState<string | null>(null)
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  const [enviando, umaVez] = useUmaVez()

  const [escrita, nome, banco, agencia, conta] = [f.chave, f.nome, f.banco, f.agencia, f.conta].map((v) => v.trim())
  const { tipo } = f
  const chave = chaveNoPadrao(tipo, escrita)
  const perguntar = chave !== visto.pix_chave && telefoneQueTambemECpf(tipo, chave)

  function salvar() {
    if (!escrita !== !nome) return setRetorno({ erro: 'Preencha a chave e em nome de quem ela está, ou deixe os dois em branco.' })
    if (escrita && !chave) return setRetorno({ erro: cpfValido(escrita) ? E_CPF : CHAVE_ERRADA[tipo] })
    if (perguntar && telefone !== chave) {
      return setRetorno({ erro: 'Este número também é um CPF válido. Marque que a chave é o telefone, ou escolha o tipo certo.' })
    }
    if (new Set([!banco, !agencia, !conta]).size > 1) return setRetorno({ erro: 'Preencha o banco, a agência e a conta, ou deixe os três em branco.' })
    void umaVez(async () => {
      const r = await salvarDadosPagamento(
        {
          pix_tipo: chave ? tipo : null,
          pix_chave: chave,
          pix_nome: nome || null,
          banco: banco || null,
          agencia: agencia.toUpperCase() || null,
          conta: conta.toUpperCase() || null,
        },
        visto.atualizado_em,
      )
      if (r.erro === null) {
        setVisto(r.dados)
        setF((tela) => juntar(tela, f, paraTela(r.dados)))
        return setRetorno({ sucesso: 'Dados para pagar salvos. O ministro já vê em Como pagar.' })
      }
      // os dados mudaram depois de a tela abrir? Então ela passa a mostrar os de agora, menos no que a pessoa escreveu
      const agora = await buscarDadosPagamento()
      if (agora.erro !== null || agora.dados.atualizado_em === visto.atualizado_em) return setRetorno({ erro: r.erro })
      const [antes, gravado] = [paraTela(visto), paraTela(agora.dados)]
      const junto = juntar(f, antes, gravado)
      const nosDois = (Object.keys(ROTULO) as Campo[]).filter((c) => gravado[c] !== antes[c] && gravado[c] !== junto[c])
      setVisto(agora.dados)
      setF((tela) => juntar(tela, antes, gravado))
      setRetorno({
        erro: nosDois.length === 0 ? DADOS_MUDARAM : `${DADOS_MUDARAM} Gravado agora: ${nosDois.map((c) => `${ROTULO[c]}: ${gravado[c] || 'em branco'}`).join('; ')}.`,
      })
    })
  }

  const campo = (qual: Campo, maximo: number, modo?: 'email' | 'tel', nota?: string) => (
    <label className="config-campo">
      {ROTULO[qual]}
      <input
        value={f[qual]}
        maxLength={maximo}
        inputMode={modo}
        autoComplete="off"
        aria-describedby={nota}
        disabled={!podeEditar}
        onChange={(e) => {
          setRetorno({})
          setF((atual) => ({ ...atual, [qual]: e.target.value }))
        }}
      />
    </label>
  )

  return (
    <div className="config-pagamentos">
      <form
        className="config-pagamentos-form"
        aria-label="Os dados para pagar"
        onSubmit={(e) => {
          e.preventDefault()
          salvar()
        }}
      >
        <p className="config-rotulo">PIX</p>
        <div className="config-segmentos config-segmentos-chave" role="group" aria-label="O tipo da chave PIX">
          {(Object.keys(NOME_DO_TIPO) as TipoDeChave[]).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={t === tipo}
              disabled={!podeEditar}
              onClick={() => {
                setRetorno({})
                setF((atual) => ({ ...atual, tipo: t }))
              }}
            >
              {NOME_DO_TIPO[t]}
            </button>
          ))}
        </div>
        {campo('chave', 77, tipo === 'email' ? 'email' : tipo === 'telefone' ? 'tel' : undefined, 'nota-da-chave')}
        <p id="nota-da-chave" className="config-nota">
          Use uma chave do COMEP, de preferência o CNPJ.
        </p>
        {perguntar && chave && (
          <label className="caixa-marcar">
            <input
              type="checkbox"
              checked={telefone === chave}
              onChange={(e) => {
                setRetorno({})
                setTelefone(e.target.checked ? chave : null)
              }}
            />
            <span>
              Este número também é um CPF válido, e a chave do CPF de uma pessoa não entra aqui. Marque só se a chave é mesmo o telefone{' '}
              <strong>{escreverChave(tipo, chave)}</strong>.
            </span>
          </label>
        )}
        {campo('nome', 120)}
        <p className="config-rotulo">Depósito ou transferência</p>
        <div className="config-conta">
          {campo('banco', 60)}
          {campo('agencia', 10)}
          {campo('conta', 30)}
        </div>
        <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
        {podeEditar ? (
          <div className="config-salvar">
            <button type="submit" className="botao" disabled={enviando}>
              Salvar
            </button>
          </div>
        ) : (
          <p className="detalhe">Só a tesouraria e a presidência mudam estes dados.</p>
        )}
        <p className="config-nota so-celular">
          <Icone nome="sino" tamanho={16} />
          Toda mudança avisa a presidência no sino e fica na auditoria.
        </p>
      </form>

      {/* só no computador, como no desenho */}
      <div className="config-pagamentos-lado so-computador">
        <section className="bloco" aria-label="Como o ministro vê">
          <h2>Como o ministro vê</h2>
          <p className="config-ministro">
            {escrita ? (
              <>
                <span>A chave ({NOME_DO_TIPO[tipo]})</span>
                <strong>{chave ? escreverChave(tipo, chave) : escrita}</strong>
              </>
            ) : (
              <span>A chave PIX ainda não foi informada.</span>
            )}
            {(banco || agencia || conta) && (
              <span>{[banco, agencia && `ag. ${agencia}`, conta && `c/c ${conta}`].filter(Boolean).join(' · ')}</span>
            )}
          </p>
          <p className="config-nota">Em Minhas mensalidades › Como pagar.</p>
        </section>
        <section className="bloco" aria-label="Segurança">
          <h2>Segurança</h2>
          <p className="config-para-que-linha">
            <Icone nome="cadeado" tamanho={17} />
            Só a tesouraria e a presidência mudam estes dados.
          </p>
          <p className="config-para-que-linha">
            <Icone nome="sino" tamanho={17} />
            Toda mudança avisa a presidência no sino e fica na auditoria, com o antes e o depois.
          </p>
        </section>
      </div>
    </div>
  )
}

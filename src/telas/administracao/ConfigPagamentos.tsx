import { useState } from 'react'
import { Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { buscarDadosPagamento, salvarDadosPagamento, type DadosPagamento } from '../../dados/pagamento'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { chaveNoPadrao, escreverChave, NOME_DO_TIPO, type TipoDeChave } from '../../utilitarios/pix'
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

function FormPagamentos({ inicial, podeEditar }: { inicial: DadosPagamento; podeEditar: boolean }) {
  const [tipo, setTipo] = useState<TipoDeChave>(inicial.pix_tipo ?? 'cnpj')
  const [f, setF] = useState({
    chave: inicial.pix_tipo && inicial.pix_chave ? escreverChave(inicial.pix_tipo, inicial.pix_chave) : '',
    nome: inicial.pix_nome ?? '',
    banco: inicial.banco ?? '',
    agencia: inicial.agencia ?? '',
    conta: inicial.conta ?? '',
  })
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  const [enviando, umaVez] = useUmaVez()

  const [escrita, nome, banco, agencia, conta] = [f.chave, f.nome, f.banco, f.agencia, f.conta].map((v) => v.trim())
  const chave = chaveNoPadrao(tipo, escrita)

  function salvar() {
    if (!escrita !== !nome) return setRetorno({ erro: 'Preencha a chave e em nome de quem ela está, ou deixe os dois em branco.' })
    if (escrita && !chave) return setRetorno({ erro: CHAVE_ERRADA[tipo] })
    if (new Set([!banco, !agencia, !conta]).size > 1) return setRetorno({ erro: 'Preencha o banco, a agência e a conta, ou deixe os três em branco.' })
    void umaVez(async () => {
      const r = await salvarDadosPagamento({
        pix_tipo: chave ? tipo : null,
        pix_chave: chave,
        pix_nome: nome || null,
        banco: banco || null,
        agencia: agencia.toUpperCase() || null,
        conta: conta.toUpperCase() || null,
      })
      setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso: 'Dados para pagar salvos. O ministro já vê em Como pagar.' })
    })
  }

  const campo = (qual: keyof typeof f, rotulo: string, maximo: number, modo?: 'email' | 'tel') => (
    <label className="config-campo">
      {rotulo}
      <input
        value={f[qual]}
        maxLength={maximo}
        inputMode={modo}
        autoComplete="off"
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
                setTipo(t)
              }}
            >
              {NOME_DO_TIPO[t]}
            </button>
          ))}
        </div>
        {campo('chave', 'A chave', 77, tipo === 'email' ? 'email' : tipo === 'telefone' ? 'tel' : undefined)}
        {campo('nome', 'Em nome de', 120)}
        <p className="config-rotulo">Depósito ou transferência</p>
        <div className="config-conta">
          {campo('banco', 'Banco', 60)}
          {campo('agencia', 'Agência', 10)}
          {campo('conta', 'Conta corrente', 30)}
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

// /minhas-mensalidades/como-pagar — como o ministro paga (issue #182, tela 10.9 da rodada 38, aprovada em 27/11/2026): o PIX
// com o QR e a chave, o depósito e o dinheiro, e o caminho para informar o pagamento. A chave e a conta são as de
// Configurações › Pagamentos; a que a tesouraria ainda não cadastrou não aparece.
import { useState } from 'react'
import { Link } from 'react-router'
import { Aviso, Carregando, Mensagem, MostrarCarga, ParteQueFaltou } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { QrCode } from '../../componentes/QrCode'
import { Chip } from '../../componentes/Telas'
import { ok } from '../../dados/cliente'
import { formatarReais, listarValores } from '../../dados/configuracoes'
import { buscarConfigFinanceiro, exercicioDe, planoDe, situacaoDe } from '../../dados/financeiro'
import { buscarDadosPagamento } from '../../dados/pagamento'
import { useSessao } from '../../estado/contexto'
import { useNaTrilha } from '../../estado/trilha'
import { useCarregar } from '../../estado/useCarregar'
import { erroDaLeitura } from '../../utilitarios/carga'
import { hojeIso } from '../../utilitarios/formatos'
import { codigoPix, escreverChave, NOME_DO_TIPO } from '../../utilitarios/pix'

export function ComoPagar() {
  const { estado } = useSessao()
  useNaTrilha('Como pagar')
  if (estado.situacao !== 'logado' || estado.conta === null) return <Carregando />
  if (estado.conta.tipo !== 'ok') {
    return (
      <Aviso titulo="Cadastro não encontrado">
        <p>Saia e entre de novo.</p>
      </Aviso>
    )
  }
  return <Conteudo key={estado.conta.conta.pessoaId} pessoaId={estado.conta.conta.pessoaId} />
}

async function carregar(pessoaId: string) {
  const [pagamento, situacao, plano, valores, vencimentos] = await Promise.all([
    buscarDadosPagamento(),
    situacaoDe(pessoaId),
    planoDe(pessoaId, exercicioDe(hojeIso())),
    listarValores(),
    buscarConfigFinanceiro(),
  ])
  // o banco não mostra os dados para pagar a quem ainda não é associado: a tela diz isso, e não o erro
  if (situacao.erro === null && situacao.dados === null) return ok(null)
  if (pagamento.erro !== null) return pagamento
  // quanto a pessoa paga é só o texto do alto: se não chegou, a tela avisa, e a chave continua nela
  let quanto: string | null = null
  if (situacao.dados && !situacao.dados.jubilado && plano.dados && valores.dados && vencimentos.dados) {
    const { categoria_contribuicao: categoria } = situacao.dados
    const valor = Number(valores.dados.vigentes.find((v) => v.categoria === categoria && v.tipo === plano.dados)?.valor ?? 0)
    if (valor > 0) {
      quanto = plano.dados === 'anual' ? `Anuidade de ${formatarReais(valor)}` : `Mensalidade de ${formatarReais(valor)} · vence no dia ${vencimentos.dados.dia_vencimento_mensal}`
    }
  }
  return ok({ pagamento: pagamento.dados, quanto, erro: situacao.erro ?? plano.erro ?? valores.erro ?? vencimentos.erro })
}

function Conteudo({ pessoaId }: { pessoaId: string }) {
  const [carga, recarregar] = useCarregar(() => carregar(pessoaId))
  /** a última linha que a pessoa mandou copiar, e se deu certo */
  const [copia, setCopia] = useState<{ linha: string; deu: boolean } | null>(null)
  const copiado = copia?.deu ? copia.linha : null

  async function copiar(linha: string, texto: string) {
    try {
      await navigator.clipboard.writeText(texto)
      setCopia({ linha, deu: true })
    } catch {
      setCopia({ linha, deu: false })
    }
  }

  const linha = (rotulo: string, valor: string, texto = valor) => (
    <div className="como-pagar-linha">
      <span className="como-pagar-dado">
        <span>{rotulo}</span>
        <strong>{valor}</strong>
        {copia?.linha === rotulo && !copia.deu && <Mensagem erro="Não deu para copiar. Selecione o que está escrito e copie." />}
      </span>
      <button type="button" className="botao-link como-pagar-copiar" onClick={() => void copiar(rotulo, texto)}>
        <Icone nome={copiado === rotulo ? 'check' : 'camadas'} tamanho={16} />
        {copiado === rotulo ? 'Copiado' : 'Copiar'}
        <span className="somente-leitor"> {rotulo}</span>
      </button>
    </div>
  )

  const quanto = carga.situacao === 'ok' ? carga.dados?.quanto : null
  return (
    <div className="tela-nova">
      {/* no computador, o nome e quanto a pessoa paga; no celular, a seta e "Como pagar" (como no desenho) */}
      <div className="cabecalho-nova">
        <div className="titulo-com-voltar">
          <Link to="/minhas-mensalidades" className="voltar-celular so-celular" aria-label="Voltar para Minhas mensalidades">
            <Icone nome="voltar" tamanho={24} traco={2.4} />
          </Link>
          <h1>
            <span className="so-computador">Minhas mensalidades</span>
            <span className="so-celular">Como pagar</span>
          </h1>
        </div>
        {quanto && <p className="sub-tela so-computador">{quanto}</p>}
      </div>
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(dados) => {
          if (!dados) {
            return (
              <Aviso titulo="Você ainda não é associado">
                <p>As contribuições começam depois da aprovação do pedido de associação.</p>
              </Aviso>
            )
          }
          const { pix_tipo, pix_chave, pix_nome, banco, agencia, conta } = dados.pagamento
          return (
            <>
              <ParteQueFaltou faltou={dados.erro === null ? [] : ['o valor da mensalidade']} erro={erroDaLeitura(dados.erro ?? '')} recarregar={recarregar} />
              <div className="como-pagar">
                {pix_tipo && pix_chave && pix_nome && (
                  <section className="bloco" aria-labelledby="titulo-pix">
                    <div className="como-pagar-titulo">
                      <h2 id="titulo-pix">PIX</h2>
                      <Chip area="financas">na hora</Chip>
                    </div>
                    <QrCode texto={codigoPix(pix_chave, pix_nome)} rotulo="QR Code do PIX do COMEP" className="como-pagar-qr so-computador" />
                    {linha(`A chave (${NOME_DO_TIPO[pix_tipo]})`, escreverChave(pix_tipo, pix_chave), pix_chave)}
                    <p className="detalhe">Em nome de {pix_nome}.</p>
                  </section>
                )}
                {!pix_chave && !conta && (
                  <section className="bloco" aria-labelledby="titulo-sem-dados">
                    <h2 id="titulo-sem-dados">PIX ou depósito</h2>
                    <p>
                      A chave PIX e a conta do COMEP ainda não foram informadas. Pergunte à tesouraria como pagar, ou pague em dinheiro.
                    </p>
                  </section>
                )}
                <div className="como-pagar-coluna">
                  {banco && agencia && conta && (
                    <section className="bloco" aria-labelledby="titulo-deposito">
                      <h2 id="titulo-deposito">Depósito ou transferência</h2>
                      {linha('Banco', banco)}
                      {linha('Agência', agencia)}
                      {linha('Conta corrente', conta)}
                    </section>
                  )}
                  <section className="bloco" aria-labelledby="titulo-dinheiro">
                    <h2 id="titulo-dinheiro">Em dinheiro</h2>
                    <p>Com a tesouraria, nas reuniões mensais. Você recebe o recibo, e ele aparece aqui sozinho.</p>
                  </section>
                </div>
                <div className="como-pagar-coluna">
                  <div className="config-aviso" role="note">
                    <Icone nome="enviar" tamanho={18} />
                    <p>
                      <strong>Pagou por PIX ou depósito?</strong> Mande o comprovante em{' '}
                      <Link to="/minhas-mensalidades#informar">Informar pagamento</Link>. Em dinheiro, não precisa.
                    </p>
                  </div>
                  <p className="pedido-nota-com-icone so-computador">
                    <Icone nome="cadeado" tamanho={16} />
                    Os dados para pagar são os mesmos para todos. Quem cadastra é a tesouraria, em Configurações › Pagamentos.
                  </p>
                </div>
              </div>
              <p className="somente-leitor" role="status">
                {copiado && `${copiado}: copiado`}
              </p>
            </>
          )
        }}
      </MostrarCarga>
    </div>
  )
}

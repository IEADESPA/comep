import { useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { MensagemNoCartao, Respostas } from '../../componentes/Basicos'
import { Janela } from '../../componentes/Janela'
import { Layout } from '../../componentes/Layout'
import { mudarDeIdeia, type MinhaExclusao } from '../../dados/privacidade'
import { useSessao } from '../../estado/contexto'
import { oQueAcontece } from '../../utilitarios/exclusaoAPedido'
import { diaEMes, formatarData } from '../../utilitarios/formatos'
import { Linhas, OQueFicaGuardado } from './PecasDaExclusao'
import { useBaixarMeusDados } from './useBaixarMeusDados'

// "Os seus dados" (23.8, aprovada em 22/12/2026): quem saiu do COMEP a pedido e espera a exclusão entra e vê uma página só, com a
// data, baixar os dados e voltar atrás. A trava de verdade é do banco (interno.minha_pessoa_id): aqui, só o conforto.

/** Em volta de tudo o que pede login: a pessoa que está na página única não passa daqui, em endereço nenhum. */
export function PortaoDaExclusao() {
  const { estado } = useSessao()
  const { pathname } = useLocation()
  const saiu = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.saiu : null
  if (!saiu) return <Outlet />
  if (pathname !== '/painel') return <Navigate to="/painel" replace />
  return (
    <Layout>
      <OsSeusDados e={saiu} />
    </Layout>
  )
}

function OsSeusDados({ e }: { e: MinhaExclusao }) {
  const { recarregarConta } = useSessao()
  const [perguntando, setPerguntando] = useState(false)
  const { botao: botaoBaixar, folha, retorno } = useBaixarMeusDados()
  const { titulo, texto, dia } = oQueAcontece(e)
  const quando = dia && diaEMes(`${dia}T12:00:00Z`)
  return (
    <div className="tela-nova">
      {folha}
      <div className="cabecalho-nova cabecalho-saiu">
        <h1>{e.saiu_em ? 'Você saiu do COMEP' : 'Os seus dados'}</h1>
        <p className="sub-tela">
          {e.saiu_em && `Em ${formatarData(e.saiu_em)}, como você pediu. `}
          {e.nome}
          {e.numero && `, nº ${e.numero}`}.
        </p>
      </div>
      <section className="bloco" aria-label="A exclusão dos seus dados">
        <div className="exclusao-quando">
          {quando && (
            <span className="data-caixa area-eventos" aria-hidden="true">
              <strong>{quando.dia}</strong>
              <span>{quando.mes}</span>
            </span>
          )}
          <div>
            <h2>{titulo}</h2>
            <p>{texto}</p>
          </div>
        </div>
        <div className="acoes-privacidade exclusao-acoes">
          {e.situacao === 'nos_30_dias' && (
            <button type="button" className="botao" onClick={() => setPerguntando(true)}>
              Mudei de ideia: quero voltar
            </button>
          )}
          {botaoBaixar}
        </div>
        <MensagemNoCartao sucesso={retorno.sucesso} erro={retorno.erro} />
      </section>
      {e.situacao !== 'voltando' && (
        <div className="retirar-colunas">
          <section className="bloco" aria-labelledby="titulo-o-que-sai">
            <h2 id="titulo-o-que-sai">{e.sai_em ? `O que sai em ${formatarData(e.sai_em)}` : 'O que sai'}</h2>
            <Linhas
              linhas={[
                ['perfil', 'A foto, o CPF, o telefone e o e-mail.'],
                ['texto', 'Os nomes dos pais e os documentos que você mandou.'],
                ['cadeado', `O login: ${e.sai_em ? 'depois desse dia' : 'quando os dados saírem'}, esta página também fecha.`],
              ]}
            />
          </section>
          <OQueFicaGuardado numero={e.numero} />
        </div>
      )}
      {perguntando && (
        <QuerVoltar e={e} aoFechar={() => setPerguntando(false)} aoVoltar={() => recarregarConta({ manterNaFalha: true })} />
      )}
    </div>
  )
}

function QuerVoltar({ e, aoFechar, aoVoltar }: { e: MinhaExclusao; aoFechar: () => void; aoVoltar: () => void }) {
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  async function voltar() {
    setEnviando(true)
    const r = await mudarDeIdeia()
    setEnviando(false)
    if (r.erro !== null) return setErro(r.erro)
    aoFechar()
    aoVoltar()
  }
  return (
    <Janela tituloId="titulo-quer-voltar" classe="janela-tirar janela-exclusao" aoFechar={aoFechar}>
      <div className="perfis-form">
        <h2 id="titulo-quer-voltar">Quer voltar atrás?</h2>
        <Linhas
          linhas={[
            [
              'check',
              <>
                <strong>A exclusão é cancelada na hora:</strong> nada é apagado{e.sai_em && ` em ${formatarData(e.sai_em)}`}.
              </>,
            ],
            ...(e.saiu_em
              ? ([
                  [
                    'ministros',
                    <>
                      A secretaria desfaz o seu desligamento, sem assembleia, até {formatarData(e.voltar_ate)}. O número é o mesmo:{' '}
                      <strong>{e.numero}</strong>.
                    </>,
                  ],
                ] as const)
              : []),
            ['sino', 'A secretaria recebe o seu pedido de volta e fala com você.'],
          ]}
        />
        <MensagemNoCartao erro={erro} />
        <Respostas className="perfis-botoes">
          <button type="button" className="botao botao-secundario" onClick={aoFechar}>
            Continuar com a exclusão
          </button>
          <button type="button" className="botao" disabled={enviando} onClick={() => void voltar()}>
            Sim, quero voltar
          </button>
        </Respostas>
      </div>
    </Janela>
  )
}

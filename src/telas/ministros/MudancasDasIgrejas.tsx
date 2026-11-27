import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { CabecalhoFuncao } from '../../componentes/MenuDoModulo'
import { ok } from '../../dados/cliente'
import { desfazerMudancaIgreja, mudancasDasIgrejas, type MudancaDaIgreja } from '../../dados/igrejaEdita'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { formatarDiaEHora } from '../../utilitarios/formatos'
import { oQueMudou, quemMudouNaTabela } from '../../utilitarios/historicoDosDados'

/**
 * /ministros/mudancas — Ministros e inscrições › Mudanças das igrejas (rodada 36, tela 4, aprovada em 25/11/2026): o que
 * quem preside (e o secretário com acesso) mudou direto nos ministros, com "Desfazer" e o motivo. Só a secretaria e a
 * presidência do COMEP (o banco confere). Desfaz só a mudança mais nova daquele dado daquele ministro.
 */
export function MudancasDasIgrejas() {
  const [busca, setBusca] = useState('')
  const buscaAtual = useRef('')
  const [carga, recarregar] = useCarregar(async () => {
    const r = await mudancasDasIgrejas(buscaAtual.current)
    if (r.erro !== null) return r
    const mes = new Date().toLocaleDateString('pt-BR', { month: 'long', timeZone: 'America/Belem' })
    return ok({ ...r.dados, mes })
  })
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})

  // a busca vai ao banco um instante depois de parar de digitar
  useEffect(() => {
    if (buscaAtual.current === busca.trim()) return
    const espera = setTimeout(() => {
      buscaAtual.current = busca.trim()
      recarregar()
    }, 350)
    return () => clearTimeout(espera)
  }, [busca, recarregar])

  const concluir = (r: { erro: string | null }, sucesso: string) => {
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
    if (r.erro === null) recarregar()
  }

  return (
    <div className="tela-nova">
      <CabecalhoFuncao
        modulo="Ministros e inscrições"
        titulo="Mudanças feitas pelas igrejas"
        acoes={
          <label className="campo-busca mudancas-busca">
            <Icone nome="busca" tamanho={18} />
            <input
              type="search"
              aria-label="Buscar ministro ou igreja"
              placeholder="Buscar ministro ou igreja"
              maxLength={100}
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
        }
      />
      <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(d) => (
          <>
            <div className="mudancas-numeros">
              <div className="bloco mudancas-numero">
                <span className="rotulo-caixa-alta">Mudanças feitas pelas igrejas</span>
                <strong className="numero-verde">
                  {d.no_mes} em {d.mes}
                </strong>
              </div>
              <div className="bloco mudancas-numero">
                <span className="rotulo-caixa-alta">Desfeitas pela secretaria</span>
                <strong className="numero-vermelho">{d.desfeitas_no_mes}</strong>
              </div>
              <Link to="/ministros/correcoes" className="bloco mudancas-numero mudancas-numero-link">
                <span className="rotulo-caixa-alta">Pedidos com documento na fila</span>
                <strong className="numero-laranja">{d.pedidos_com_documento}</strong>
              </Link>
            </div>
            {d.mudancas.length === 0 ? (
              <p className="vazio bloco">
                {buscaAtual.current
                  ? 'Nenhuma mudança com esse ministro ou essa igreja.'
                  : 'Nenhuma igreja mudou os dados de um ministro ainda.'}
              </p>
            ) : (
              <div className="bloco mudancas-tabela" role="table" aria-label="Mudanças feitas pelas igrejas">
                <div className="mudancas-linha mudancas-cabeca" role="row">
                  <span role="columnheader">Quando</span>
                  <span role="columnheader">Ministro</span>
                  <span role="columnheader">O que mudou</span>
                  <span role="columnheader">Quem mudou</span>
                  <span role="columnheader">
                    <span className="somente-leitor">Desfazer</span>
                  </span>
                </div>
                {d.mudancas.map((m) => (
                  <LinhaDaMudanca key={m.id} m={m} aoConcluir={concluir} />
                ))}
              </div>
            )}
          </>
        )}
      </MostrarCarga>
      <div className="mudancas-notas">
        <p>
          <Icone nome="olho" tamanho={18} />
          <span>O ministro vê em Meu perfil › Privacidade quem mexeu nos dados dele, e recebe no sino.</span>
        </p>
        <p>
          <Icone nome="desfazer" tamanho={18} />
          <span>Desfazer pede o motivo. Quem mudou recebe o aviso com o motivo.</span>
        </p>
      </div>
    </div>
  )
}

function LinhaDaMudanca({ m, aoConcluir }: { m: MudancaDaIgreja; aoConcluir: (r: { erro: string | null }, s: string) => void }) {
  const [desfazendo, setDesfazendo] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [enviando, umaVez] = useUmaVez()
  const oQue = oQueMudou(m.campo)
  const [dia, hora] = formatarDiaEHora(m.em).split(', ')
  return (
    <div
      className={desfazendo ? 'mudancas-linha mudancas-linha-aberta' : 'mudancas-linha'}
      role="row"
      aria-label={`${m.ministro}: ${oQue}`}
    >
      <span role="cell" className="mudancas-quando">
        {dia}
        <span className="detalhe">{hora}</span>
      </span>
      <span role="cell" className="mudancas-ministro">
        <Link to={`/ministros/${m.pessoa_id}`}>
          <strong>{m.ministro}</strong>
        </Link>
        <span className="detalhe">{m.igreja}</span>
      </span>
      <span role="cell" className="mudancas-oque">
        <span className="mudancas-campo">{oQue}</span>
        <span>
          <s>{m.antes}</s> → <strong>{m.depois}</strong>
        </span>
        {m.observacao && <span className="detalhe mudancas-observacao">Observação (só o COMEP vê): {m.observacao}</span>}
      </span>
      <span role="cell" className="mudancas-quem">
        <strong>{m.quem}</strong>
        <span className="detalhe">{quemMudouNaTabela(m.papel, m.cargo)}</span>
      </span>
      <span role="cell" className="mudancas-acao">
        {m.desfeita_em ? (
          <span className="mudancas-desfeita">Desfeita: {m.motivo_desfazer}</span>
        ) : m.pode_desfazer && !desfazendo ? (
          // o nome completo para o leitor de tela: a tabela tem um "Desfazer" em cada linha
          <button
            type="button"
            className="botao-link mudancas-desfazer"
            aria-label={`Desfazer a mudança de ${m.ministro}`}
            onClick={() => setDesfazendo(true)}
          >
            Desfazer
          </button>
        ) : !m.pode_desfazer ? (
          <span className="detalhe" title="Há uma mudança mais nova deste dado: desfaça aquela primeiro.">
            Há uma mais nova
          </span>
        ) : null}
      </span>
      {desfazendo && (
        <form
          className="mudancas-form-desfazer"
          aria-label={`Desfazer a mudança de ${m.ministro}`}
          onSubmit={(e) => {
            e.preventDefault()
            void umaVez(async () =>
              aoConcluir(
                await desfazerMudancaIgreja(m.id, motivo),
                `Mudança desfeita: ${m.ministro}, ${oQue.toLocaleLowerCase('pt-BR')}. ${m.quem} recebe o motivo no sino.`,
              ),
            )
          }}
        >
          <label>
            Por que desfazer? * <span className="detalhe">(vai no sino de {m.quem})</span>
            <input required minLength={3} maxLength={500} autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </label>
          <div className="acoes">
            <button type="button" className="botao botao-secundario" onClick={() => setDesfazendo(false)}>
              Cancelar
            </button>
            <button type="submit" className="botao botao-perigo-cheio" disabled={enviando}>
              Desfazer a mudança
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

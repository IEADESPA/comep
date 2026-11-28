import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AnexoDoPedido } from '../../componentes/AnexoDoPedido'
import { Mensagem } from '../../componentes/Basicos'
import { Icone, type NomeIcone } from '../../componentes/Icone'
import { Selo } from '../../componentes/Telas'
import type { Igreja } from '../../dados/cadastros'
import { enviarArquivoDaIgreja, type AnexoDoPedido as AnexoGravado, type ArquivoEnviado } from '../../dados/correcoes'
import { pedirCorrecaoDaIgreja, type CampoCorrecaoIgreja, type PedidoCorrecao } from '../../dados/igrejas'
import { useUmaVez } from '../../estado/useUmaVez'
import { AVISO_DA_PROVA, COMO_PROVAR, TIPOS_DA_IGREJA, valorParaLer } from '../../utilitarios/correcao'
import { cnpjValido, formatarCnpj, formatarDataDeInstante, mascararCnpj, problemaNoCnpj } from '../../utilitarios/formatos'

/**
 * /minha-igreja/correcao/:campo — quem preside pede a correção do nome ou do CNPJ da igreja com o cartão CNPJ anexo
 * (rodada 35, tela 1, aprovada em 25/11/2026). No nome, a ata que mudou o estatuto vai junto, se o nome mudou de verdade.
 * A secretaria confere com o cartão aberto ao lado; aceito, o cartão vai para Documentos.
 */
export function PedirCorrecaoDaIgreja({
  igreja,
  campo,
  aoMandar,
}: {
  igreja: Igreja
  campo: CampoCorrecaoIgreja
  /** mandado o pedido: a Minha igreja busca de novo os pedidos (o "Esperando a secretaria" aparece na volta) */
  aoMandar: () => void
}) {
  const navigate = useNavigate()
  const cnpj = campo === 'igreja_cnpj'
  const atual = cnpj ? formatarCnpj(igreja.cnpj) : igreja.nome
  const [valor, setValor] = useState('')
  const [cartao, setCartao] = useState<ArquivoEnviado | null>(null)
  const [ata, setAta] = useState<ArquivoEnviado | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const problema = cnpj ? problemaNoCnpj(valor) : null
  const voltar = '/minha-igreja'
  const titulo = cnpj ? 'o CNPJ' : 'o nome'
  const aceita = Object.keys(TIPOS_DA_IGREJA).join(',')

  async function mandar() {
    if (cnpj ? !cnpjValido(valor) : valor.trim().length < 3) {
      setErro(cnpj ? (problema ?? 'Digite o CNPJ novo.') : 'Digite o nome novo da igreja.')
      return
    }
    if (!cartao) {
      setErro('Anexe o cartão CNPJ: sem o anexo, o pedido não sai.')
      return
    }
    const anexos = [
      { papel: 'prova' as const, caminho: cartao.caminho, documento: 'cartao_cnpj' as const, nome: cartao.nome, tamanho: cartao.tamanho },
      ...(ata && !cnpj
        ? [{ papel: 'ata' as const, caminho: ata.caminho, documento: 'ata_estatuto' as const, nome: ata.nome, tamanho: ata.tamanho }]
        : []),
    ]
    const r = await pedirCorrecaoDaIgreja(igreja.id, campo, valor, anexos)
    if (r.erro !== null) {
      setErro(r.erro)
      return
    }
    navigate(voltar, {
      state: { mensagem: 'Pedido de correção mandado. A secretaria confere com o cartão aberto ao lado; a resposta chega no sino.' },
    })
    aoMandar()
  }

  const botoes = (
    <>
      <Link to={voltar} className="botao botao-secundario">
        Cancelar
      </Link>
      <button type="submit" form="form-correcao-igreja" className="botao" disabled={enviando}>
        Mandar o pedido
      </button>
    </>
  )

  return (
    <>
      <div className="so-celular conferir-topo-celular">
        <div className="titulo-com-voltar">
          <Link to={voltar} className="voltar-celular" aria-label="Voltar aos dados da igreja">
            <Icone nome="voltar" tamanho={24} traco={2.4} />
          </Link>
          <h2 className="titulo-celular">Corrigir {titulo}</h2>
        </div>
        <div className="conferir-botoes-celular">{botoes}</div>
      </div>
      <div className="pedido-com-lado">
        <form
          id="form-correcao-igreja"
          className="bloco pedido-correcao"
          aria-label={`Pedir a correção d${titulo}`}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void umaVez(mandar)
          }}
        >
          <div className="pedido-correcao-topo so-computador">
            <h2>Pedir a correção d{titulo}</h2>
            <Link to={voltar} className="botao-icone" aria-label="Fechar o pedido">
              <Icone nome="x" tamanho={20} />
            </Link>
          </div>
          <div className="como-esta-como-fica como-campos">
            <label className="como-campo">
              <span className="rotulo-caixa-alta">Como está</span>
              <input value={atual || 'Não informado'} disabled />
            </label>
            <span className="como-seta" aria-hidden="true">
              <Icone nome="seta" tamanho={18} traco={2.6} />
            </span>
            <label className="como-campo como-campo-novo">
              <span className="rotulo-caixa-alta">Como deve ficar</span>
              {cnpj ? (
                <input
                  required
                  autoFocus
                  inputMode="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  maxLength={18}
                  placeholder="00.000.000/0000-00"
                  aria-invalid={problema ? true : undefined}
                  value={valor}
                  onChange={(e) => {
                    setValor(mascararCnpj(e.target.value))
                    setErro(null)
                  }}
                />
              ) : (
                <input
                  required
                  autoFocus
                  minLength={3}
                  maxLength={200}
                  autoComplete="off"
                  value={valor}
                  onChange={(e) => {
                    setValor(e.target.value)
                    setErro(null)
                  }}
                />
              )}
            </label>
          </div>
          {problema && valor.length >= 18 && (
            <p className="erro" role="alert">
              {problema}
            </p>
          )}
          <AvisoDaProva texto={AVISO_DA_PROVA[campo] ?? ''} realce="cartão CNPJ" />
          <AnexoDoPedido
            rotulo="o cartão CNPJ"
            textoVazio="Anexe o cartão CNPJ (PDF ou foto, até 5 MB)"
            aceita={aceita}
            arquivo={cartao}
            enviar={(f) => enviarArquivoDaIgreja(igreja.id, f)}
            aoMudar={(a) => {
              setCartao(a)
              setErro(null)
            }}
          />
          {!cnpj && (
            <AnexoDoPedido
              rotulo="a ata que mudou o estatuto"
              textoVazio="A ata que mudou o estatuto (só se o nome mudou de verdade)"
              aceita={aceita}
              arquivo={ata}
              enviar={(f) => enviarArquivoDaIgreja(igreja.id, f)}
              aoMudar={setAta}
            />
          )}
          <Mensagem erro={erro} />
          <div className="acoes acoes-direita so-computador">{botoes}</div>
          <p className="detalhe so-celular">
            Para corrigir o nome da igreja, o pedido pede o cartão CNPJ e, se o nome mudou de verdade, a ata.
          </p>
        </form>
        <aside className="pedido-lado so-computador" aria-label="Como funciona">
          <section className="bloco" aria-labelledby="titulo-que-documento">
            <h2 id="titulo-que-documento">Que documento cada dado pede</h2>
            <ul className="que-documento">
              <li>
                <Icone nome="clipe" tamanho={16} />
                <span>
                  <strong>CNPJ</strong>
                  <span className="detalhe">{COMO_PROVAR.igreja_cnpj}</span>
                </span>
              </li>
              <li>
                <Icone nome="clipe" tamanho={16} />
                <span>
                  <strong>Nome da igreja</strong>
                  <span className="detalhe">{COMO_PROVAR.igreja_nome}</span>
                </span>
              </li>
            </ul>
            <p className="detalhe">O telefone e os outros dados você muda direto, sem pedido e sem documento.</p>
          </section>
          <DepoisDeMandar
            itens={[
              { icone: 'relogio', texto: 'A secretaria confere com o cartão aberto ao lado.' },
              { icone: 'documento', texto: 'Aceito, o cartão novo fica na aba Documentos.' },
              { icone: 'sino', texto: 'A resposta chega no sino.' },
            ]}
          />
        </aside>
      </div>
    </>
  )
}

/** O aviso laranja "Este dado exige prova", com o nome do documento em negrito. */
export function AvisoDaProva({ texto, realce }: { texto: string; realce?: string }) {
  const i = realce ? texto.indexOf(realce) : -1
  return (
    <div className="aviso-da-prova" role="note">
      <Icone nome="alerta" tamanho={20} />
      <div>
        <strong>Este dado exige prova</strong>
        <p>
          {i >= 0 && realce ? (
            <>
              {texto.slice(0, i)}
              <strong>{realce}</strong>
              {texto.slice(i + realce.length)}
            </>
          ) : (
            texto
          )}
        </p>
      </div>
    </div>
  )
}

export function DepoisDeMandar({ itens }: { itens: { icone: NomeIcone; texto: string }[] }) {
  return (
    <section className="bloco" aria-labelledby="titulo-depois-de-mandar">
      <h2 id="titulo-depois-de-mandar">Depois de mandar</h2>
      <ul className="ao-aceitar">
        {itens.map((a) => (
          <li key={a.texto}>
            <Icone nome={a.icone} tamanho={18} />
            <span>{a.texto}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const O_DADO_DA_IGREJA: Record<CampoCorrecaoIgreja, string> = { igreja_cnpj: 'CNPJ', igreja_nome: 'Nome' }

/**
 * "Os pedidos de correção da igreja", em Minha igreja › Dados (rodada 33, opção 2): o que foi pedido, a resposta da
 * secretaria (aceito, esperando ou recusado, com o motivo) e se o pedido levou a ata.
 */
export function PedidosDaIgreja({ igrejaId, pedidos, anexos }: { igrejaId: string; pedidos: PedidoCorrecao[]; anexos: AnexoGravado[] }) {
  const daIgreja = pedidos
    .filter((p) => p.pessoa_id === null && p.igreja_id === igrejaId && (p.campo === 'igreja_cnpj' || p.campo === 'igreja_nome'))
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
  if (daIgreja.length === 0) return null
  return (
    <section className="bloco pedidos-da-igreja" aria-labelledby="titulo-pedidos-da-igreja">
      <h2 id="titulo-pedidos-da-igreja">Os pedidos de correção da igreja</h2>
      <ul className="lista-pedidos-igreja">
        {daIgreja.map((p) => {
          const campo = p.campo as CampoCorrecaoIgreja
          // "de novo": já houve um pedido do mesmo dado antes deste
          const deNovo = daIgreja.some((q) => q.campo === p.campo && q.criado_em < p.criado_em)
          const comAta = anexos.some((a) => a.pedido_id === p.id && a.papel === 'ata')
          return (
            <li key={p.id} aria-label={`Pedido de correção: ${O_DADO_DA_IGREJA[campo]}`}>
              <div className="pedido-igreja-topo">
                <strong>{O_DADO_DA_IGREJA[campo]}</strong>
                {p.situacao === 'atendido' ? (
                  <Selo tipo="aprovado">Aceito em {formatarDataDeInstante(p.respondido_em)}</Selo>
                ) : p.situacao === 'recusado' ? (
                  <Selo tipo="recusado">Recusado em {formatarDataDeInstante(p.respondido_em)}</Selo>
                ) : (
                  <Selo tipo="analise">Esperando a secretaria</Selo>
                )}
              </div>
              <span>
                <s>{valorParaLer(campo, p.valor_atual)}</s> → <strong>{valorParaLer(campo, p.valor_pedido)}</strong>
              </span>
              {p.situacao === 'recusado' && p.resposta ? (
                <span className="detalhe">Motivo: {p.resposta}</span>
              ) : p.situacao === 'pendente' && (deNovo || comAta) ? (
                <span className="detalhe">
                  pedido {deNovo ? 'de novo ' : ''}em {formatarDataDeInstante(p.criado_em)}
                  {comAta ? ', com a ata' : ''}
                </span>
              ) : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

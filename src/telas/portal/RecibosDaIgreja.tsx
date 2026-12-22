// Minha igreja › Recibos (rodada 43, tela 10.14, aprovada em 09/12/2026). Todo pagamento da igreja ao COMEP que a
// tesouraria confirma (hoje, o modelo exclusivo da credencial) ganha um recibo em nome da igreja, com o CNPJ.
//   * A lista do ano: o número (vale ou cancelado), o que a igreja pagou, o valor e Imprimir (ou Ver, o cancelado).
//   * Quem vê (R1): quem preside, sempre; e até 2 ministros da igreja com o acesso "Recibos" que quem preside deu, até a
//     data escolhida ou o fim do mandato, o que vier primeiro (#149: a ata que encurta o mandato encurta o acesso). A
//     página "Quem vê" dá e tira o acesso.
//   * A tesouraria da igreja (quem tem o acesso) vê só esta aba, com a faixa de quem deu o acesso e o "No sino" (R2).
//   * O recibo aberto: a folha (FolhaDoRecibo), Baixar PDF e Imprimir; no celular, Baixar PDF e Compartilhar.
// Só o banco grava e cancela o recibo; aqui só se lê (e quem preside dá e tira o acesso).
import { useState, type ReactNode } from 'react'
import { Link, Navigate } from 'react-router'
import { Aviso, Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone, Ladrilho } from '../../componentes/Icone'
import { Chip } from '../../componentes/Telas'
import { ok } from '../../dados/cliente'
import { formatarReais } from '../../dados/configuracoes'
import {
  avisosDosRecibos,
  buscarRecibo,
  darAcessoRecibos,
  quemVeOsRecibos,
  recibosDaIgreja,
  retirarAcessoRecibos,
  type AcessoAosRecibos,
  type AvisoDoRecibo,
  type QuemVeOsRecibos,
  type ReciboDaIgreja,
} from '../../dados/recibos'
import { buscarDadosComep, type DadosComep } from '../../dados/site'
import { useNaTrilha } from '../../estado/trilha'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { diaMes, formatarData, formatarDataDeInstante, horaCurta, iniciaisDe, numeroDoRegistro } from '../../utilitarios/formatos'
import {
  anosParaEscolher,
  arquivoDoRecibo,
  CAMINHO_DOS_RECIBOS,
  comoPagou,
  numeroDoRecibo,
  oQueAIgrejaPagou,
  opcoesDoAte,
} from '../../utilitarios/recibo'
import { FolhaDoRecibo } from '../financeiro/FolhaDoRecibo'
import { imprimirRecibo } from '../financeiro/imprimirRecibo'
import { AcoesNoCelular, CabecalhoDoRecibo, CartaoDeLinhas, ReciboParaImprimir } from '../financeiro/PecasDoRecibo'

export { CAMINHO_DOS_RECIBOS }

/** A igreja aberta e o meu papel nela: quem preside, ou a tesouraria da igreja (com quem deu o acesso e até quando). */
export type IgrejaDosMeusRecibos = {
  id: string
  nome: string
  papel: 'preside' | 'recibos'
  /** até quando vai o meu acesso (só na tesouraria da igreja) */
  ate?: string | null
  /** quem preside, que deu o acesso (só na tesouraria da igreja) */
  dadoPorNome?: string | null
  /** a igreja suspensa: quem preside vê e tira o acesso, mas dar o acesso espera a igreja voltar a ser regular */
  suspensa?: boolean
}

/** "PIX · pago em 10/05 · confirmado em 11/05", ou "<o motivo> · cancelado em 11/05 pelo estorno". */
function detalheDoRecibo(r: ReciboDaIgreja): string {
  if (r.situacao === 'cancelado') {
    const motivo = (r.motivo_cancelamento ?? '').trim().replace(/\.$/, '')
    return [motivo, r.cancelado_em && `cancelado em ${diaMes(r.cancelado_em)} pelo estorno`].filter(Boolean).join(' · ')
  }
  return `${r.forma} · pago em ${diaMes(`${r.pago_em}T12:00:00Z`)} · confirmado em ${diaMes(r.confirmado_em)}`
}

const paraORecibo = (r: { id: string }) => `${CAMINHO_DOS_RECIBOS}/${r.id}`

// ---------------------------------------------------------------------
// A aba Recibos: a lista do ano e, ao lado, os recibos da igreja e quem vê
// ---------------------------------------------------------------------

export function AbaRecibos({ igreja, meuNome }: { igreja: IgrejaDosMeusRecibos; meuNome: string }) {
  useNaTrilha('Recibos')
  const preside = igreja.papel === 'preside'
  const [carga, recarregar] = useCarregar(async () => {
    const recibos = await recibosDaIgreja(igreja.id)
    if (recibos.erro !== null) return recibos
    // quem preside vê quem tem o acesso; a tesouraria da igreja, os avisos do sino (sem eles, a tela abre sem o cartão)
    const [quem, avisos] = await Promise.all([
      preside ? quemVeOsRecibos(igreja.id) : Promise.resolve(ok<QuemVeOsRecibos | null>(null)),
      preside ? Promise.resolve(ok<AvisoDoRecibo[]>([])) : avisosDosRecibos(recibos.dados),
    ])
    return ok({
      recibos: recibos.dados,
      quem: quem.erro === null ? quem.dados : null,
      avisos: avisos.erro === null ? avisos.dados : [],
    })
  })
  return (
    <MostrarCarga carga={carga} recarregar={recarregar}>
      {({ recibos, quem, avisos }) =>
        preside ? (
          <>
            <div className="so-celular recibos-igreja-celular-topo">
              <TituloNoCelular titulo="Recibos da igreja" voltarPara="/minha-igreja" voltarTexto="Minha igreja" />
              <p className="recibos-igreja-de">
                Minha igreja · <strong>{igreja.nome}</strong>
              </p>
            </div>
            <div className="recibos-igreja-colunas">
              <div className="recibos-igreja-principal">
                <ListaDosRecibos recibos={recibos} />
                <p className="pedido-nota-com-icone so-computador">
                  <Icone nome="cadeado" tamanho={16} />
                  <span>Recibo não se apaga nem se edita. O cancelado pelo estorno continua na lista, marcado, com o motivo.</span>
                </p>
              </div>
              <div className="recibos-igreja-lado">
                <div className="so-computador">
                  <OsRecibosDaIgreja />
                </div>
                <QuemVe quem={quem} meuNome={meuNome} />
                <p className="pedido-nota-com-icone so-celular">
                  <Icone nome="documento" tamanho={16} />
                  <span>Todo pagamento da igreja ao COMEP, confirmado pela tesouraria, ganha aqui um recibo em nome da igreja.</span>
                </p>
              </div>
            </div>
          </>
        ) : (
          <div className="recibos-igreja-tesouraria">
            <div className="so-celular">
              <TituloNoCelular titulo="Recibos da igreja" voltarPara="/painel" voltarTexto="Início" />
            </div>
            <p className="faixa-icone area-assembleias recibos-igreja-faixa">
              <Icone nome="chave" tamanho={18} />
              <span>
                Você vê os recibos desta igreja porque <strong>{igreja.dadoPorNome ?? 'quem preside a igreja'}</strong>, presidente da
                igreja, deu o acesso{igreja.ate && <> até <strong>{formatarData(igreja.ate)}</strong></>}.
              </span>
            </p>
            {avisos.length > 0 && (
              <div className="so-celular">
                <NoSinoDosRecibos avisos={avisos} />
              </div>
            )}
            <ListaDosRecibos recibos={recibos} />
            {avisos.length > 0 && (
              <div className="so-computador">
                <NoSinoDosRecibos avisos={avisos} />
              </div>
            )}
          </div>
        )
      }
    </MostrarCarga>
  )
}

function TituloNoCelular({ titulo, voltarPara, voltarTexto }: { titulo: string; voltarPara: string; voltarTexto: string }) {
  return (
    <div className="titulo-com-voltar">
      <Link to={voltarPara} className="voltar-celular" aria-label={`Voltar para ${voltarTexto}`}>
        <Icone nome="voltar" tamanho={24} traco={2.4} />
      </Link>
      <h1>{titulo}</h1>
    </div>
  )
}

/** "Recibos da igreja", com o ano: no computador, a tabela; no celular, um recibo embaixo do outro. */
function ListaDosRecibos({ recibos }: { recibos: ReciboDaIgreja[] }) {
  const anos = anosParaEscolher(recibos)
  const [ano, setAno] = useState(anos[0])
  const doAno = recibos.filter((r) => r.ano === ano)
  return (
    <section className="bloco recibos-igreja-lista" aria-labelledby="titulo-recibos-da-igreja">
      <div className="recibos-igreja-lista-topo">
        <h2 id="titulo-recibos-da-igreja">Recibos da igreja</h2>
        <label className="recibos-igreja-ano">
          <span>Ano</span>
          <select value={ano} onChange={(e) => setAno(Number(e.target.value))} aria-label="Ano dos recibos">
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
      </div>
      {doAno.length === 0 ? (
        <p className="vazio">
          Nenhum recibo da igreja em {ano}. Quando a tesouraria do COMEP confirmar um pagamento da igreja, o recibo aparece aqui.
        </p>
      ) : (
        <>
          <table className="recibo-tabela recibos-igreja-tabela so-computador">
            <thead>
              <tr>
                <th scope="col">Recibo</th>
                <th scope="col">O que a igreja pagou</th>
                <th scope="col">Valor</th>
                <th scope="col">
                  <span className="somente-leitor">Ação</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {doAno.map((r) => (
                <LinhaDoRecibo key={r.id} recibo={r} />
              ))}
            </tbody>
          </table>
          <ul className="recibos-igreja-cartoes so-celular" aria-label="Recibos da igreja">
            {doAno.map((r) => (
              <CartaoDoRecibo key={r.id} recibo={r} />
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function NumeroESituacao({ recibo: r }: { recibo: ReciboDaIgreja }) {
  const cancelado = r.situacao === 'cancelado'
  return (
    <>
      <strong className={cancelado ? 'recibo-numero recibo-numero-riscado' : 'recibo-numero'}>
        {cancelado && <span className="somente-leitor">Cancelado: </span>}nº {numeroDoRecibo(r)}
      </strong>
      <Chip area={cancelado ? 'pessoas' : 'financas'}>{cancelado ? 'Cancelado' : 'Vale'}</Chip>
    </>
  )
}

function LinhaDoRecibo({ recibo: r }: { recibo: ReciboDaIgreja }) {
  const cancelado = r.situacao === 'cancelado'
  const numero = numeroDoRecibo(r)
  return (
    <tr className={cancelado ? 'recibo-linha recibo-linha-cancelado' : 'recibo-linha'}>
      <td className="recibos-igreja-numero">
        <NumeroESituacao recibo={r} />
      </td>
      <td className="recibo-celula-oque">
        <strong>{oQueAIgrejaPagou(r)}</strong>
        <span className="recibo-celula-detalhe">{detalheDoRecibo(r)}</span>
      </td>
      <td className="recibo-celula-valor">{formatarReais(r.valor)}</td>
      <td className="recibo-celula-acao">
        <Link
          to={paraORecibo(r)}
          className="botao botao-secundario botao-com-icone recibo-botao-imprimir"
          aria-label={cancelado ? `Ver o recibo nº ${numero}, cancelado` : `Imprimir o recibo nº ${numero}`}
        >
          <Icone nome={cancelado ? 'documento' : 'imprimir'} tamanho={17} />
          {cancelado ? 'Ver' : 'Imprimir'}
        </Link>
      </td>
    </tr>
  )
}

function CartaoDoRecibo({ recibo: r }: { recibo: ReciboDaIgreja }) {
  const cancelado = r.situacao === 'cancelado'
  return (
    <li className={cancelado ? 'recibos-igreja-cartao recibo-linha-cancelado' : 'recibos-igreja-cartao'}>
      <span className="recibos-igreja-cartao-topo">
        <NumeroESituacao recibo={r} />
      </span>
      <strong>
        {oQueAIgrejaPagou(r)} · {formatarReais(r.valor)}
      </strong>
      <span className="recibo-celula-detalhe">{detalheDoRecibo(r)}</span>
      {!cancelado && (
        <Link to={paraORecibo(r)} className="recibos-igreja-ver">
          <Icone nome="documento" tamanho={16} />
          Ver o recibo
          <Icone nome="seta" tamanho={15} />
        </Link>
      )}
    </li>
  )
}

function OsRecibosDaIgreja() {
  return (
    <CartaoDeLinhas titulo="Os recibos da igreja" id="titulo-os-recibos-da-igreja">
      <li>
        <Icone nome="check" tamanho={18} />
        <span>
          Todo pagamento da igreja ao COMEP que a tesouraria <strong>confirma</strong> ganha um recibo <strong>em nome da igreja</strong>,
          com o CNPJ: é o papel da prestação de contas da igreja.
        </span>
      </li>
      <li>
        <Icone nome="credencial" tamanho={18} />
        <span>
          Hoje, a igreja paga ao COMEP o <strong>modelo exclusivo da credencial</strong>. Outro pagamento da igreja, confirmado,
          também aparece aqui.
        </span>
      </li>
      <li>
        <Icone nome="baixar" tamanho={18} />
        <span>Abra, baixe em PDF ou imprima quando quiser.</span>
      </li>
    </CartaoDeLinhas>
  )
}

/** "nº 0044 · tesouraria da igreja · até 31/12/2028, o fim do mandato" */
function detalheDoAcesso(a: AcessoAosRecibos, fimDoMandato: string | null): string {
  const ate = a.vale
    ? `até ${formatarData(a.ate)}${a.ate === fimDoMandato ? ', o fim do mandato' : ''}`
    : 'parado: já não é ministro associado desta igreja'
  return [a.numero_registro !== null && `nº ${numeroDoRegistro(a.numero_registro)}`, 'tesouraria da igreja', ate].filter(Boolean).join(' · ')
}

/** "Quem vê", ao lado da lista: quem preside (sempre) e quem tem o acesso; "Mudar" abre a página Quem vê. */
function QuemVe({ quem, meuNome }: { quem: QuemVeOsRecibos | null; meuNome: string }) {
  return (
    <section className="bloco recibos-quem-ve" aria-labelledby="titulo-quem-ve">
      <div className="recibos-quem-ve-topo">
        <h2 id="titulo-quem-ve">Quem vê</h2>
        <Link to={`${CAMINHO_DOS_RECIBOS}/quem-ve`} className="recibos-mudar" aria-label="Mudar quem vê os recibos da igreja">
          Mudar
        </Link>
      </div>
      <ul className="recibos-quem-lista">
        <PessoaQueVe nome={meuNome} detalhe="presidente da igreja (você) · sempre" />
        {(quem?.acessos ?? []).map((a) => (
          <PessoaQueVe
            key={a.id}
            nome={a.nome}
            detalhe={detalheDoAcesso(a, quem?.ate_maximo ?? null)}
          />
        ))}
      </ul>
    </section>
  )
}

function PessoaQueVe({ nome, detalhe, acao }: { nome: string; detalhe: string; acao?: ReactNode }) {
  return (
    <li>
      <span className="iniciais-redondas" aria-hidden="true">
        {iniciaisDe(nome)}
      </span>
      <span className="recibos-quem-texto">
        <strong>{nome}</strong>
        <span>{detalhe}</span>
      </span>
      {acao}
    </li>
  )
}

/** O "No sino" da tesouraria da igreja: os 2 avisos mais novos dos recibos (saiu, ou foi cancelado). */
function NoSinoDosRecibos({ avisos }: { avisos: AvisoDoRecibo[] }) {
  return (
    <section className="bloco recibos-no-sino" aria-labelledby="titulo-recibos-no-sino">
      <h2 id="titulo-recibos-no-sino">No sino</h2>
      <ul>
        {avisos.map((a) => (
          <li key={a.id}>
            <Ladrilho area={a.cancelado ? 'pessoas' : 'financas'} icone={a.cancelado ? 'desfazer' : 'documento'} tamanho={30} />
            <span className="recibos-no-sino-corpo">
              <span>{a.texto}</span>
              <span className="detalhe">
                {formatarDataDeInstante(a.quando)}, {horaCurta(a.quando)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ---------------------------------------------------------------------
// Quem vê os recibos (só quem preside): dar e tirar o acesso "Recibos"
// ---------------------------------------------------------------------

export function QuemVeOsRecibosDaIgreja({ igreja, meuNome }: { igreja: IgrejaDosMeusRecibos; meuNome: string }) {
  useNaTrilha('Recibos › Quem vê')
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  const [carga, recarregar] = useCarregar(() => quemVeOsRecibos(igreja.id))
  const concluir = (r: { erro: string | null }, sucesso: string) => {
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
    if (r.erro === null) recarregar()
  }
  if (igreja.papel !== 'preside') {
    return (
      <Aviso titulo="Só quem preside a igreja">
        <p>Quem preside a igreja dá e tira o acesso aos recibos dela.</p>
      </Aviso>
    )
  }
  return (
    <>
      <div className="so-celular">
        <TituloNoCelular titulo="Quem vê os recibos" voltarPara={CAMINHO_DOS_RECIBOS} voltarTexto="Recibos da igreja" />
      </div>
      <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(q) => (
          <div className="recibos-acesso-colunas">
            <div className="recibos-igreja-principal">
              <section className="bloco recibos-quem-ve" aria-labelledby="titulo-quem-ve-os-recibos">
                <h2 id="titulo-quem-ve-os-recibos">Quem vê os recibos da igreja</h2>
                <ul className="recibos-quem-lista">
                  <PessoaQueVe nome={meuNome} detalhe="presidente da igreja (você) · sempre" />
                  {q.acessos.map((a) => (
                    <AcessoDado key={a.id} a={a} fimDoMandato={q.ate_maximo} concluir={concluir} />
                  ))}
                </ul>
              </section>
              <DarOAcesso igrejaId={igreja.id} suspensa={igreja.suspensa === true} q={q} concluir={concluir} />
            </div>
            <div className="so-computador">
              <CartaoDeLinhas titulo="O que a tesouraria da igreja vê" id="titulo-o-que-a-tesouraria-ve">
                <li>
                  <Icone nome="documento" tamanho={18} />
                  <span>
                    Só a aba <strong>Recibos</strong> de Minha igreja: abre, baixa e imprime. Não vê os documentos, a diretoria nem os
                    ministros.
                  </span>
                </li>
                <li>
                  <Icone nome="sino" tamanho={18} />
                  <span>Recebe o aviso no sino quando sai ou é cancelado um recibo da igreja.</span>
                </li>
                <li>
                  <Icone nome="relogio" tamanho={18} />
                  <span>O acesso acaba sozinho na data escolhida ou no fim do mandato, o que vier primeiro. Você pode tirar antes.</span>
                </li>
                <li>
                  <Icone nome="texto" tamanho={18} />
                  <span>Fica no histórico quem deu, a quem e quando, como no acesso do secretário da igreja.</span>
                </li>
              </CartaoDeLinhas>
            </div>
          </div>
        )}
      </MostrarCarga>
    </>
  )
}

function AcessoDado({
  a,
  fimDoMandato,
  concluir,
}: {
  a: AcessoAosRecibos
  fimDoMandato: string | null
  concluir: (r: { erro: string | null }, sucesso: string) => void
}) {
  const [enviando, umaVez] = useUmaVez()
  return (
    <PessoaQueVe
      nome={a.nome}
      detalhe={detalheDoAcesso(a, fimDoMandato)}
      acao={
        <button
          type="button"
          className="botao-link recibos-tirar"
          disabled={enviando}
          aria-label={`Tirar o acesso de ${a.nome} aos recibos`}
          onClick={() => void umaVez(async () => concluir(await retirarAcessoRecibos(a.id), `${a.nome} já não vê os recibos da igreja.`))}
        >
          Tirar
        </button>
      }
    />
  )
}

function DarOAcesso({
  igrejaId,
  suspensa,
  q,
  concluir,
}: {
  igrejaId: string
  suspensa: boolean
  q: QuemVeOsRecibos
  concluir: (r: { erro: string | null }, sucesso: string) => void
}) {
  const opcoes = q.ate_maximo ? opcoesDoAte(q.ate_maximo) : []
  const [pessoaId, setPessoaId] = useState('')
  const [ate, setAte] = useState(opcoes[0]?.data ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const falta = Math.max(q.maximo - q.acessos.length, 0)

  async function dar() {
    const escolhido = q.candidatos.find((c) => c.pessoa_id === pessoaId)
    if (!escolhido) {
      setErro('Escolha o ministro desta igreja que vai ver os recibos.')
      return
    }
    const r = await darAcessoRecibos(igrejaId, escolhido.pessoa_id, ate)
    setErro(r.erro)
    if (r.erro === null) setPessoaId('')
    concluir(r, `${escolhido.nome} recebeu o acesso aos recibos da igreja, até ${formatarData(ate)}.`)
  }

  return (
    <section className="bloco recibos-dar-acesso" aria-labelledby="titulo-dar-o-acesso">
      <h2 id="titulo-dar-o-acesso">Dar o acesso a mais uma pessoa</h2>
      {suspensa ? (
        <p className="detalhe">
          Com a igreja suspensa, dar o acesso a outra pessoa espera a igreja voltar a ser regular. Você continua vendo os
          recibos e pode tirar o acesso de quem já tem.
        </p>
      ) : !q.ate_maximo ? (
        <p className="detalhe">
          O acesso vai até o fim do mandato, que vem da ata da diretoria conferida pelo COMEP: mande a ata em Minha igreja ›
          Diretoria antes.
        </p>
      ) : falta === 0 ? (
        <p className="detalhe">
          A igreja já deu o acesso a {q.maximo} pessoas, o máximo. Tire o acesso de uma antes de dar a outra.
        </p>
      ) : q.candidatos.length === 0 ? (
        <p className="vazio">Nenhum outro ministro desta igreja está cadastrado no COMEP.</p>
      ) : (
        <form
          className="recibos-dar-acesso-form"
          aria-label="Dar o acesso aos recibos"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void umaVez(dar)
          }}
        >
          <label>
            Ministro desta igreja
            <select value={pessoaId} onChange={(e) => setPessoaId(e.target.value)}>
              <option value="">Escolha o ministro</option>
              {q.candidatos.map((c) => (
                <option key={c.pessoa_id} value={c.pessoa_id}>
                  {c.nome}
                  {c.numero_registro !== null && ` · nº ${numeroDoRegistro(c.numero_registro)}`}
                </option>
              ))}
            </select>
          </label>
          <label>
            Até quando
            <select value={ate} onChange={(e) => setAte(e.target.value)}>
              {opcoes.map((o) => (
                <option key={o.data} value={o.data}>
                  {o.texto}
                </option>
              ))}
            </select>
          </label>
          <p className="detalhe">
            Só ministro desta igreja cadastrado no COMEP. No máximo <strong>{q.maximo} pessoas</strong> além de você: falta {falta}.
          </p>
          <Mensagem erro={erro} />
          <div className="acoes acoes-direita">
            <button type="submit" className="botao" disabled={enviando}>
              Dar o acesso
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

// ---------------------------------------------------------------------
// O recibo aberto (Minha igreja › Recibos › nº 0063/2027)
// ---------------------------------------------------------------------

export function ReciboDaIgrejaAberto({ id }: { id: string }) {
  const [carga, recarregar] = useCarregar(async () => {
    const [recibo, comep] = await Promise.all([buscarRecibo(id), buscarDadosComep()])
    if (recibo.erro !== null) return recibo
    return ok({ recibo: recibo.dados, comep: comep.erro === null ? comep.dados : null })
  })
  const aberto = carga.situacao === 'ok' ? carga.dados.recibo : null
  useNaTrilha(aberto ? `Recibos › nº ${numeroDoRecibo(aberto)}` : 'Recibos')
  return (
    <div className="recibo-tela">
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {({ recibo, comep }) =>
          recibo?.origem === 'contribuicao' ? (
            // o recibo do ministro mora em Minhas mensalidades
            <Navigate to={`/minhas-mensalidades/recibos/${recibo.id}`} replace />
          ) : recibo ? (
            <ReciboAberto recibo={recibo} comep={comep} />
          ) : (
            <>
              <CabecalhoDoRecibo voltarPara={CAMINHO_DOS_RECIBOS} voltarTexto="Minha igreja › Recibos" titulo="Recibo" />
              <Aviso titulo="Recibo não encontrado">
                <p>Este recibo não existe, ou não é da igreja cujos recibos você vê. Os recibos da igreja estão em Minha igreja › Recibos.</p>
              </Aviso>
            </>
          )
        }
      </MostrarCarga>
    </div>
  )
}

function ReciboAberto({ recibo: r, comep }: { recibo: ReciboDaIgreja; comep: DadosComep | null }) {
  const numero = numeroDoRecibo(r)
  const arquivo = arquivoDoRecibo(r)
  const baixar = () => imprimirRecibo(arquivo)
  return (
    <>
      <CabecalhoDoRecibo voltarPara={CAMINHO_DOS_RECIBOS} voltarTexto="Minha igreja › Recibos" titulo={`Recibo nº ${numero}`} />
      <div className="recibo-colunas nao-imprimir">
        <FolhaDoRecibo recibo={r} comep={comep} />
        <div className="recibo-lado">
          <div className="recibo-acoes so-computador">
            <button type="button" className="botao botao-com-icone" onClick={baixar}>
              <Icone nome="baixar" tamanho={19} />
              Baixar PDF
            </button>
            <button type="button" className="botao botao-secundario botao-com-icone" onClick={baixar}>
              <Icone nome="imprimir" tamanho={19} />
              Imprimir
            </button>
          </div>
          <div className="so-computador">
            <CartaoDeLinhas titulo="Este recibo" id="titulo-este-recibo-da-igreja">
              {r.situacao === 'cancelado' ? (
                <>
                  <li className="recibo-linha-cancelada">
                    <Icone nome="desfazer" tamanho={18} />
                    <span>
                      Cancelado{r.cancelado_em && ` em ${formatarDataDeInstante(r.cancelado_em)}`}, quando a tesouraria do COMEP desfez o
                      pagamento (o estorno). Ele não vale mais.
                    </span>
                  </li>
                  {r.motivo_cancelamento && (
                    <li>
                      <Icone nome="texto" tamanho={18} />
                      <span>
                        <strong>Motivo:</strong> {r.motivo_cancelamento}
                      </span>
                    </li>
                  )}
                </>
              ) : (
                <li>
                  <Icone nome="check" tamanho={18} />
                  <span>
                    {oQueAIgrejaPagou(r)}, pago {comoPagou(r.forma)} em {diaMes(`${r.pago_em}T12:00:00Z`)} e confirmado pela tesouraria em{' '}
                    {diaMes(r.confirmado_em)}.
                  </span>
                </li>
              )}
              <li>
                <Icone nome="qr" tamanho={18} />
                <span>O QR e o código mostram a quem receber o papel que o recibo é verdadeiro.</span>
              </li>
              <li>
                <Icone nome="texto" tamanho={18} />
                <span>O número segue a ordem do ano dos recibos do COMEP e nunca se repete.</span>
              </li>
            </CartaoDeLinhas>
          </div>
          <p className="pedido-nota-com-icone so-computador">
            <Icone nome="documento" tamanho={16} />
            <span>
              O PDF sai com o nome <strong>{arquivo}.pdf</strong>.
            </span>
          </p>
        </div>
        <AcoesNoCelular recibo={r} aoBaixar={baixar} />
      </div>
      <ReciboParaImprimir recibo={r} comep={comep} />
    </>
  )
}

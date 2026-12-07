import { useId, useState, type ReactNode } from 'react'
import { AnexoDoPedido } from '../../componentes/AnexoDoPedido'
import { Mensagem } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import type { IgrejaParaEscolher, Titulo } from '../../dados/cadastros'
import { enviarArquivoDaProva, type ArquivoEnviado } from '../../dados/correcoes'
import { NOME_DO_CAMPO, pedirCorrecaoDado, type CampoCorrecao } from '../../dados/igrejas'
import { useUmaVez } from '../../estado/useUmaVez'
import {
  AVISO_DA_PROVA,
  COM_O_DOCUMENTO,
  COMO_PROVAR,
  DOCUMENTOS_DA_PROVA,
  exigeProva,
  NOME_DO_DOCUMENTO,
  TIPOS_DA_PROVA,
  valorParaLer,
  type DocumentoDaProva,
} from '../../utilitarios/correcao'
import { AvisoDaProva } from './CorrecaoDaIgreja'

/** Um dado que pode ser corrigido, com como está hoje (vazio = não informado). */
export type DadoCorrigivel = { campo: CampoCorrecao; atual: string }

/**
 * O pedido de correção (rodada 35, tela 2, aprovada em 25/11/2026): "Qual dado", "Como está" › "Como deve ficar" e, no
 * dado que exige prova, o aviso, "Que documento é" (quem anexa escolhe; pergunta 1 do plano) e o documento anexo. O
 * mesmo formulário serve ao ministro (o próprio cadastro) e a quem preside (o nome, o telefone e o e-mail do ministro).
 * O arquivo sobe para a pasta de quem pede; o banco confere tudo de novo e recusa o pedido sem o documento certo.
 */
export function FormCorrecao({
  pessoaId,
  minhaPessoaId,
  dados,
  titulos,
  igrejas,
  rotulo,
  aoConcluir,
  aoCancelar,
  aoTrocarDeDado,
  doMinistro = false,
  id: idDoForm,
  rodape,
}: {
  pessoaId: string
  /** a pasta do documento no balde: a de quem pede */
  minhaPessoaId: string
  dados: readonly DadoCorrigivel[]
  titulos: readonly Titulo[]
  igrejas: readonly IgrejaParaEscolher[]
  /** o nome do formulário (ex.: "Pedir correção no cadastro de Fulano") */
  rotulo: string
  aoConcluir: (r: { erro: string | null }, sucesso: string) => void
  aoCancelar?: () => void
  /** avisa a tela do dado escolhido (o título "Corrigir o CPF" do celular) */
  aoTrocarDeDado?: (campo: CampoCorrecao) => void
  /** quem preside pede pelo ministro: o texto do documento fala "o documento", não "o seu documento" */
  doMinistro?: boolean
  /** o id do formulário (os botões do alto, no celular, mandam por ele) */
  id?: string
  rodape?: ReactNode
}) {
  const automatico = useId()
  const [campo, setCampo] = useState<CampoCorrecao>(dados[0]?.campo ?? 'nome')
  const [valor, setValor] = useState('')
  const [documento, setDocumento] = useState<DocumentoDaProva | ''>(() => primeiroDocumento(dados[0]?.campo ?? 'nome'))
  const [arquivo, setArquivo] = useState<ArquivoEnviado | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const escolhido = dados.find((d) => d.campo === campo) ?? dados[0]
  const daLista = campo === 'titulo' || campo === 'igreja'
  const prova = exigeProva(campo)
  const documentos = DOCUMENTOS_DA_PROVA[campo]

  function trocarDeDado(novo: CampoCorrecao) {
    setCampo(novo)
    setValor('')
    setDocumento(primeiroDocumento(novo))
    setArquivo(null)
    setErro(null)
    aoTrocarDeDado?.(novo)
  }

  async function enviar() {
    if (!valor.trim()) {
      setErro('Diga como o dado deve ficar.')
      return
    }
    if (prova && (!documento || !arquivo)) {
      setErro(!documento ? 'Diga que documento é o anexo.' : 'Anexe o documento: sem o anexo, o pedido não sai.')
      return
    }
    const anexo =
      prova && documento && arquivo ? { caminho: arquivo.caminho, documento, nome: arquivo.nome, tamanho: arquivo.tamanho } : null
    const r = daLista
      ? await pedirCorrecaoDado(pessoaId, campo, '', valor, anexo)
      : await pedirCorrecaoDado(pessoaId, campo, valor, null, anexo)
    setErro(r.erro)
    aoConcluir(
      r,
      prova
        ? 'Pedido mandado. A secretaria confere com o documento aberto ao lado; a resposta chega no sino.'
        : 'Pedido de correção enviado à secretaria.',
    )
    if (r.erro === null) {
      setValor('')
      setArquivo(null)
    }
  }

  return (
    <form
      id={idDoForm ?? `${automatico}-form`}
      className="form-correcao"
      aria-label={rotulo}
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void umaVez(enviar)
      }}
    >
      <label>
        Qual dado
        <select value={campo} onChange={(e) => trocarDeDado(e.target.value as CampoCorrecao)}>
          {dados.map((d) => (
            <option key={d.campo} value={d.campo}>
              {NOME_DO_CAMPO[d.campo]}
            </option>
          ))}
        </select>
      </label>
      <div className="como-esta-como-fica como-campos">
        <label className="como-campo">
          <span className="rotulo-caixa-alta">Como está</span>
          <input value={valorParaLer(campo, escolhido?.atual || null)} disabled />
        </label>
        <span className="como-seta" aria-hidden="true">
          <Icone nome="seta" tamanho={18} traco={2.6} />
        </span>
        <label className="como-campo como-campo-novo">
          <span className="rotulo-caixa-alta">Como deve ficar</span>
          {daLista ? (
            <select required value={valor} onChange={(e) => setValor(e.target.value)}>
              <option value="">{campo === 'titulo' ? '— Escolha o título —' : '— Escolha a igreja —'}</option>
              {(campo === 'titulo' ? titulos : igrejas).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </select>
          ) : (
            <input
              required
              maxLength={300}
              type={campo === 'email' ? 'email' : campo === 'telefone' ? 'tel' : 'text'}
              inputMode={campo === 'cpf' ? 'numeric' : undefined}
              placeholder={campo === 'cpf' ? '000.000.000-00' : campo === 'telefone' ? '(94) 9____-____' : undefined}
              value={valor}
              onChange={(e) => {
                setValor(e.target.value)
                setErro(null)
              }}
            />
          )}
        </label>
      </div>
      {campo === 'igreja' && (
        <p className="detalhe">É para corrigir um cadastro errado. Mudou de igreja? Peça a troca de igreja, com a data.</p>
      )}
      {prova && (
        <>
          <AvisoDaProva texto={AVISO_DA_PROVA[campo] ?? ''} realce="Sem o anexo, o pedido não sai." />
          {documentos.length > 1 && (
            <label>
              Que documento é
              <select required value={documento} onChange={(e) => setDocumento(e.target.value as DocumentoDaProva)}>
                <option value="">— Escolha o documento —</option>
                {documentos.map((d) => (
                  <option key={d} value={d}>
                    {NOME_DO_DOCUMENTO[d]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <AnexoDoPedido
            rotulo={documento ? `o documento (${NOME_DO_DOCUMENTO[documento]})` : 'o documento'}
            textoVazio="Anexe o documento (PDF ou foto, até 10 MB)"
            aceita={Object.keys(TIPOS_DA_PROVA).join(',')}
            arquivo={arquivo}
            enviar={(f) => enviarArquivoDaProva(minhaPessoaId, f)}
            aoMudar={(a) => {
              setArquivo(a)
              setErro(null)
            }}
          />
          <p className="nota-cadeado">
            <Icone nome="cadeado" tamanho={16} />
            <span>
              <strong>{doMinistro ? 'O documento:' : 'O seu documento:'}</strong> só a secretaria e a presidência abrem, para conferir.
              Depois da resposta, ele é apagado em 30 dias e fica só o registro "conferido{' '}
              {documento ? COM_O_DOCUMENTO[documento] : 'com o documento'}".
            </span>
          </p>
        </>
      )}
      <Mensagem erro={erro} />
      <div className="acoes acoes-direita">
        {aoCancelar && (
          <button type="button" className="botao botao-secundario" onClick={aoCancelar}>
            Cancelar
          </button>
        )}
        <button type="submit" className="botao" disabled={enviando}>
          Mandar o pedido
        </button>
      </div>
      {rodape}
    </form>
  )
}

/** O documento já escolhido quando o dado só aceita um; senão, quem anexa escolhe. */
function primeiroDocumento(campo: CampoCorrecao): DocumentoDaProva | '' {
  const lista = DOCUMENTOS_DA_PROVA[campo]
  return lista.length === 1 ? lista[0] : ''
}

/** O quadro "Que dado pede documento" do Meu perfil › Correções (rodada 35, tela 2). */
export function QueDadoPedeDocumento() {
  const comProva: CampoCorrecao[] = ['nome', 'cpf', 'nome_mae', 'nome_pai', 'titulo']
  const semProva: CampoCorrecao[] = ['telefone', 'email', 'funcao', 'igreja']
  return (
    <section className="bloco" aria-labelledby="titulo-que-dado-pede">
      <h2 id="titulo-que-dado-pede">Que dado pede documento</h2>
      <span className="rotulo-caixa-alta rotulo-laranja">Exige prova: anexo obrigatório</span>
      <ul className="que-documento">
        {comProva.map((c) => (
          <li key={c}>
            <Icone nome="clipe" tamanho={16} />
            <span>
              <strong>{NOME_DO_CAMPO[c]}</strong>
              <span className="detalhe">{COMO_PROVAR[c]}</span>
            </span>
          </li>
        ))}
      </ul>
      <span className="rotulo-caixa-alta rotulo-verde">Sem documento</span>
      <span className="chips">
        {semProva.map((c) => (
          <span key={c} className="chip area-financas">
            {NOME_DO_CAMPO[c]}
          </span>
        ))}
      </span>
    </section>
  )
}

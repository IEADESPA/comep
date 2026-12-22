// Administração › Perfis de acesso: até quando vai o perfil dado à mão (tela 32.3, aprovada em 22/12/2026, issue #102).
// A escolha da data (também no "Dar um perfil"), a janela "Mudar a data" e a de quem deixou o cargo. A regra é do banco:
// a data vai até o fim do mandato da Diretoria, e ninguém muda a própria.
import { useId, useState, type FormEvent } from 'react'
import { Mensagem } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { CampoMotivo, Janela } from '../../componentes/Janela'
import { mudarDataDoPerfil, tirarPerfil } from '../../dados/acessos'
import { NOME_DO_PERFIL } from '../../dados/perfis'
import { formatarData } from '../../utilitarios/formatos'
import { acessoQuePerde, MOTIVO_CURTO, nomeCurto, problemaNaData, type LinhaPerfil, type PrazoDoPerfil, type PrazosDosPerfis } from '../../utilitarios/perfisAMao'

type DaData = { prazos: PrazosDosPerfis; data: string; mudar: (data: string) => void; erroId?: string }

/** O campo "A data", com a máxima à direita. */
function CampoData({ prazos, data, mudar, erroId }: DaData) {
  const id = useId()
  return (
    <div className="perfis-campo">
      <div className="perfis-campo-rotulo">
        <label htmlFor={id}>A data</label>
        <span id={`${id}-dica`}>no máximo, {formatarData(prazos.data_maxima)}</span>
      </div>
      <input
        id={id}
        type="date"
        min={prazos.hoje}
        max={prazos.data_maxima}
        aria-required="true"
        aria-invalid={erroId ? true : undefined}
        aria-describedby={erroId ? `${id}-dica ${erroId}` : `${id}-dica`}
        value={data}
        onChange={(e) => mudar(e.target.value)}
      />
    </div>
  )
}

/** "Fim do mandato" ou "Outra data". Sem o fim do mandato registrado, só o campo da data. */
export function EscolhaDaData({ prazos, data, mudar, erroId, larga }: DaData & { larga: boolean }) {
  const fim = prazos.fim_do_mandato
  const [outra, setOutra] = useState(data !== fim)
  if (!fim) {
    return (
      <>
        <CampoData prazos={prazos} data={data} mudar={mudar} erroId={erroId} />
        <p className="perfis-nota">O fim do mandato da Diretoria ainda não está registrado no sistema.</p>
      </>
    )
  }
  return (
    <>
      <div className="segmentado perfis-segmentado" role="group" aria-label="Até quando">
        <button
          type="button"
          aria-pressed={!outra}
          onClick={() => {
            setOutra(false)
            mudar(fim)
          }}
        >
          Fim do mandato{larga && `: ${formatarData(fim)}`}
        </button>
        <button
          type="button"
          aria-pressed={outra}
          onClick={() => {
            setOutra(true)
            if (!outra) mudar('')
          }}
        >
          Outra data
        </button>
      </div>
      {outra ? <CampoData prazos={prazos} data={data} mudar={mudar} erroId={erroId} /> : !larga && <p className="perfis-nota">Vai até {formatarData(fim)}.</p>}
    </>
  )
}

type DaJanela = {
  linha: LinhaPerfil
  prazo: PrazoDoPerfil
  prazos: PrazosDosPerfis
  larga: boolean
  aoFechar: () => void
  /** a mensagem do que foi feito */
  aoGuardar: (mensagem: string) => void
}

/** O que as duas janelas têm em comum: o motivo, o erro (com o campo dele) e o envio, um de cada vez. */
function useEnvio(aoGuardar: (mensagem: string) => void) {
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<{ campo: 'data' | 'motivo' | null; texto: string } | null>(null)
  const [enviando, setEnviando] = useState(false)
  const idErro = useId()
  return {
    motivo,
    setMotivo,
    erro: erro?.texto ?? null,
    idErro,
    erroDa: (campo: 'data' | 'motivo') => (erro?.campo === campo ? idErro : undefined),
    enviando,
    /** Confere a data e o motivo e chama o banco; `sucesso` é a mensagem que vai para a lista. */
    async enviar(e: FormEvent, problemaDaData: string | null, gravar: (motivo: string) => Promise<{ erro: string | null }>, sucesso: string) {
      e.preventDefault()
      if (enviando) return
      const texto = motivo.trim()
      if (problemaDaData) return setErro({ campo: 'data', texto: problemaDaData })
      if (texto.length < 3) return setErro({ campo: 'motivo', texto: MOTIVO_CURTO })
      setErro(null)
      setEnviando(true)
      const r = await gravar(texto)
      setEnviando(false)
      if (r.erro !== null) return setErro({ campo: null, texto: r.erro })
      aoGuardar(sucesso)
    },
  }
}

const dataNova = (l: LinhaPerfil, data: string) => `Agora o perfil ${NOME_DO_PERFIL[l.perfil]} de ${l.pessoa.nome} vai até ${formatarData(data)}.`

/** "Até quando vai o perfil Secretaria de Lucas Moraes?" No celular, é daqui que se tira o perfil (`aoTirar`). */
export function JanelaMudarData({ linha, prazo, prazos, larga, aoFechar, aoGuardar, aoTirar }: DaJanela & { aoTirar: () => void }) {
  const [data, setData] = useState(prazo.valido_ate ?? prazos.fim_do_mandato ?? '')
  const envio = useEnvio(aoGuardar)
  return (
    <Janela tituloId="data-perfil-titulo" classe="janela-tirar" aoFechar={aoFechar}>
      <form
        className="perfis-form"
        noValidate
        onSubmit={(e) => void envio.enviar(e, problemaNaData(data, prazos), (motivo) => mudarDataDoPerfil(linha.id, data, motivo), dataNova(linha, data))}
      >
        <div>
          <h2 id="data-perfil-titulo">
            Até quando vai o perfil {NOME_DO_PERFIL[linha.perfil]} de {linha.pessoa.nome}?
          </h2>
          <p className="perfis-tirar-sub">Hoje: {prazo.valido_ate ? `até ${formatarData(prazo.valido_ate)}` : 'sem data'}.</p>
        </div>
        <EscolhaDaData prazos={prazos} data={data} mudar={setData} erroId={envio.erroDa('data')} larga={larga} />
        <CampoMotivo valor={envio.motivo} mudar={envio.setMotivo} erroId={envio.erroDa('motivo')} />
        <p className="perfis-nota perfis-nota-icone">
          <Icone nome="sino" tamanho={16} />
          {nomeCurto(linha.pessoa.nome)} recebe a data nova no sino.
        </p>
        <Mensagem erro={envio.erro} id={envio.idErro} />
        <div className="perfis-botoes perfis-botoes-em-pilha">
          <button type="button" className="botao botao-secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" className="botao" disabled={envio.enviando}>
            {envio.enviando ? 'Guardando a data…' : 'Guardar a data'}
          </button>
        </div>
        {!larga && (
          <button type="button" className="botao-texto" onClick={aoTirar}>
            Tirar o perfil
          </button>
        )}
      </form>
    </Janela>
  )
}

/** Quem deixou o cargo com um perfil dado à mão: tirar agora ou marcar outra data. Sem decisão, sai no 7º dia. */
export function JanelaDeixouOCargo({ linha, prazo, prazos, aoFechar, aoGuardar }: DaJanela) {
  const [tirar, setTirar] = useState(true)
  const [data, setData] = useState('')
  const envio = useEnvio(aoGuardar)
  const nome = NOME_DO_PERFIL[linha.perfil]
  const opcoes = [
    { tira: true, titulo: 'Tirar agora', texto: `Perde ${acessoQuePerde(linha.perfil)} na hora${linha.pessoa.associadoAtivo ? '; continua como ministro' : ''}.` },
    { tira: false, titulo: 'Ainda ajuda: marcar outra data', texto: 'Para passar o serviço a quem entrou, por exemplo.' },
  ]
  return (
    <Janela tituloId="deixou-cargo-titulo" classe="janela-tirar" aoFechar={aoFechar}>
      <form
        className="perfis-form"
        noValidate
        onSubmit={(e) =>
          void (tirar
            ? envio.enviar(e, null, (motivo) => tirarPerfil(linha.id, motivo), `Perfil ${nome} tirado de ${linha.pessoa.nome}.`)
            : envio.enviar(e, problemaNaData(data, prazos), (motivo) => mudarDataDoPerfil(linha.id, data, motivo), dataNova(linha, data)))
        }
      >
        <h2 id="deixou-cargo-titulo">
          {linha.pessoa.nome} deixou o cargo de {prazo.deixou?.cargo}
        </h2>
        <p className="perfis-saida">
          O cargo terminou em {formatarData(prazo.deixou?.em)}. O perfil <strong>{nome}</strong> foi dado à mão e não sai com o cargo
          {prazo.nao_sai ? (
            ': é o último de Presidência e não sai sozinho.'
          ) : (
            <>
              : vai até <strong>{formatarData(prazo.valido_ate)}</strong> e sai sozinho.
            </>
          )}
        </p>
        <fieldset className="perfis-opcoes">
          <legend className="somente-leitor">O que fazer com o perfil</legend>
          <div className="perfis-opcoes-pilha">
            {opcoes.map((o) => (
              <label key={o.titulo} className={tirar === o.tira ? 'opcao-cartao escolhida' : 'opcao-cartao'}>
                <input type="radio" name="saida" checked={tirar === o.tira} onChange={() => setTirar(o.tira)} />
                <span>
                  <strong>{o.titulo}</strong>
                  <span>{o.texto}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {!tirar && <CampoData prazos={prazos} data={data} mudar={setData} erroId={envio.erroDa('data')} />}
        <CampoMotivo valor={envio.motivo} mudar={envio.setMotivo} erroId={envio.erroDa('motivo')} />
        <Mensagem erro={envio.erro} id={envio.idErro} />
        <div className="perfis-botoes perfis-botoes-em-pilha">
          <button type="button" className="botao botao-secundario" onClick={aoFechar}>
            Voltar
          </button>
          <button type="submit" className="botao" disabled={envio.enviando}>
            {tirar ? (envio.enviando ? 'Tirando o perfil…' : 'Tirar o perfil') : envio.enviando ? 'Guardando a data…' : 'Guardar a data'}
          </button>
        </div>
      </form>
    </Janela>
  )
}

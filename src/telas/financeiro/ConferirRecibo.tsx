// /conferir-recibo e /conferir-recibo/:codigo — a página pública que o QR do recibo abre (sem login; rodada 39, tela
// 10.11, pergunta 6). Mostra só o número, a data, o valor e se o recibo vale ou foi cancelado: nunca o nome de quem
// pagou, o nº do associado nem o que foi pago (LGPD). Quem tem o papel na mão também digita o código ("confira: 7K3-9QX").
// O recibo da igreja (rodada 43, R4) mostra também "Em nome de", com o nome da igreja (nunca o CNPJ): a igreja não é
// pessoa, e quem recebe o papel vê que o recibo é mesmo daquela igreja. A página tem o desenho da rodada 43 (10.15): a
// faixa e o título na cor do resultado (verde, vale; vermelho, cancelado) e o campo do outro código numa linha só.
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { MostrarCarga } from '../../componentes/Basicos'
import { Icone, Simbolo } from '../../componentes/Icone'
import { Chip } from '../../componentes/Telas'
import { formatarReais } from '../../dados/configuracoes'
import { conferirRecibo, type ReciboConferido } from '../../dados/recibos'
import { useCarregar } from '../../estado/useCarregar'
import { formatarData } from '../../utilitarios/formatos'
import { numeroDoRecibo } from '../../utilitarios/recibo'

/** O código do papel ("confira: 7K3-9QX") a partir do que veio no endereço (com ou sem o traço, maiúscula ou não). */
function codigoDoPapel(texto: string): string | null {
  const limpo = texto.toUpperCase().replace(/[^0-9A-Z]/g, '')
  return /^[2-9A-HJ-NP-Z]{6}$/.test(limpo) ? `${limpo.slice(0, 3)}-${limpo.slice(3)}` : null
}

export function ConferirRecibo() {
  const { codigo = '' } = useParams()
  return (
    <div className="validacao-nova">
      <header className="topo-publico">
        <Simbolo tamanho={30} />
        <span className="nome-comep">COMEP</span>
        <span className="topo-publico-titulo">Conferir recibo</span>
      </header>
      <main className="validacao-corpo conferir-recibo">
        <h1>Conferir recibo</h1>
        {codigo && <Resultado key={codigo} codigo={codigo} />}
        <DigitarOCodigo key={`campo-${codigo}`} conferido={codigo} />
      </main>
    </div>
  )
}

function Resultado({ codigo }: { codigo: string }) {
  const [carga, recarregar] = useCarregar(() => conferirRecibo(codigo))
  return <MostrarCarga carga={carga} recarregar={recarregar}>{(r) => <Achado recibo={r} />}</MostrarCarga>
}

function Achado({ recibo: r }: { recibo: ReciboConferido | null }) {
  if (!r) {
    return (
      <section className="bloco conferir-recibo-resultado" aria-labelledby="titulo-conferido">
        <h2 id="titulo-conferido">Recibo não encontrado</h2>
        <p>Nenhum recibo do COMEP tem este código. Confira se o QR foi lido inteiro ou se o código foi digitado certo.</p>
      </section>
    )
  }
  const vale = r.situacao === 'valido'
  return (
    <section
      className={`bloco conferir-recibo-resultado conferir-recibo-${vale ? 'vale' : 'cancelado'} area-${vale ? 'financas' : 'pessoas'}`}
      aria-labelledby="titulo-conferido"
    >
      <div className="conferir-recibo-titulo">
        <h2 id="titulo-conferido">
          <Icone nome={vale ? 'check' : 'x'} tamanho={24} traco={2.5} />
          {vale ? 'Recibo verdadeiro' : 'Recibo cancelado'}
        </h2>
        <Chip area={vale ? 'financas' : 'pessoas'}>{vale ? 'Vale' : 'Cancelado'}</Chip>
      </div>
      <dl className="conferir-recibo-dados">
        <div>
          <dt>Recibo</dt>
          <dd>nº {numeroDoRecibo(r)}</dd>
        </div>
        <div>
          <dt>Data</dt>
          <dd>{formatarData(r.data)}</dd>
        </div>
        <div>
          <dt>Valor</dt>
          <dd>{formatarReais(r.valor)}</dd>
        </div>
      </dl>
      {r.em_nome_de && (
        <dl className="conferir-recibo-dados conferir-recibo-em-nome">
          <div>
            <dt>Em nome de</dt>
            <dd>{r.em_nome_de}</dd>
          </div>
        </dl>
      )}
      <p className="conferir-recibo-texto">
        {!vale
          ? 'A tesouraria do COMEP cancelou este recibo: ele não vale mais.'
          : r.em_nome_de
            ? 'Emitido pelo sistema do COMEP. É um recibo de igreja: aparece o nome dela, nunca o CNPJ. No recibo de ministro, o nome não aparece.'
            : 'Emitido pelo sistema do COMEP. Para proteger quem pagou, esta página não mostra o nome.'}
      </p>
    </section>
  )
}

/** O campo do código: vazio, para conferir outro; a dica mostra o código do papel que acabou de ser conferido. */
function DigitarOCodigo({ conferido }: { conferido: string }) {
  const navegar = useNavigate()
  const [texto, setTexto] = useState('')
  const exemplo = codigoDoPapel(conferido) ?? '7K3-9QX'
  return (
    <form
      className="bloco conferir-recibo-form"
      onSubmit={(e) => {
        e.preventDefault()
        const limpo = texto.trim()
        if (limpo) navegar(`/conferir-recibo/${encodeURIComponent(limpo)}`)
      }}
    >
      <label htmlFor="codigo-do-recibo">{conferido ? 'Conferir outro código' : 'O código do recibo'}</label>
      <div className="conferir-recibo-linha">
        <input
          id="codigo-do-recibo"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Ex.: 7K3-9QX"
          maxLength={12}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="botao">
          Conferir
        </button>
      </div>
      <p className="detalhe">O código fica embaixo do QR, no recibo: "confira: {exemplo}".</p>
    </form>
  )
}

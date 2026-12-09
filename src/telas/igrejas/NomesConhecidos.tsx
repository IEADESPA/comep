// "Também conhecida como" (rodada 39, tela 9.26, parte 6, aprovada pelo presidente em 08/12/2026): os nomes pelos
// quais o povo chama a igreja, só para achá-la na busca. Quem muda: a secretaria (na ficha da igreja) e quem preside
// a igreja (em Minha igreja › Dados), sem conferência, com a auditoria (salvar_nomes_conhecidos, no banco).
import { useId, useState } from 'react'
import { Icone } from '../../componentes/Icone'
import { buscarIgrejas } from '../../dados/buscaDeIgreja'
import { ok } from '../../dados/cliente'
import { useCarregar } from '../../estado/useCarregar'
import { problemaNoNome } from '../../utilitarios/nomesConhecidos'
import { IgrejaComoAchada } from './BuscaDeIgreja'

/** As etiquetas dos nomes, cada uma com o ×, e o campo "Acrescentar um nome…" (Enter acrescenta). */
export function CampoNomesConhecidos({
  nomes,
  aoMudar,
  form,
}: {
  nomes: readonly string[]
  aoMudar: (nomes: string[]) => void
  /** o formulário do campo, quando ele fica fora do <form> (Minha igreja › Dados) */
  form?: string
}) {
  const id = useId()
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)

  function acrescentar() {
    const nome = texto.replace(/\s+/g, ' ').trim()
    if (!nome) return
    const problema = problemaNoNome(nome, nomes)
    if (problema) return setErro(problema)
    setErro(null)
    aoMudar([...nomes, nome])
    setTexto('')
  }

  return (
    <div className="nomes-conhecidos largura-total">
      <label htmlFor={id} className="nomes-conhecidos-rotulo">
        Também conhecida como
      </label>
      <div className="nomes-conhecidos-campo">
        <ul className="nomes-conhecidos-lista" aria-label="Os nomes pelos quais a igreja é conhecida">
          {nomes.map((n) => (
            <li key={n} className="nomes-conhecidos-etiqueta">
              {n}
              <button type="button" aria-label={`Tirar "${n}"`} onClick={() => aoMudar(nomes.filter((x) => x !== n))}>
                <Icone nome="x" tamanho={15} traco={2.6} />
              </button>
            </li>
          ))}
        </ul>
        <input
          id={id}
          form={form}
          maxLength={80}
          autoComplete="off"
          enterKeyHint="enter"
          placeholder="Acrescentar um nome…"
          aria-describedby={`${id}-dica`}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value)
            setErro(null)
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            acrescentar()
          }}
        />
      </div>
      {erro ? (
        <span className="nomes-conhecidos-erro" role="alert">
          {erro}
        </span>
      ) : (
        <span className="nomes-conhecidos-dica" id={`${id}-dica`}>
          Os nomes pelos quais o povo chama a igreja. Um de cada vez; aperte Enter para acrescentar.
        </span>
      )}
    </div>
  )
}

/**
 * "Quem procurar "Ministério Água Viva" acha": a prova de que o primeiro nome guardado acha a igreja, como o ministro a
 * vê na busca (a do servidor, a mesma do pedido e da troca). Some enquanto procura, se falhar ou se não achar (o nome
 * ainda não salvo não está no servidor). Quem usa remonta pelo nome (key).
 */
export function QuemProcurarAcha({ igrejaId, nome }: { igrejaId: string; nome: string }) {
  const [carga] = useCarregar(async () => {
    const r = await buscarIgrejas(nome)
    return r.erro !== null ? r : ok(r.dados.find((i) => i.id === igrejaId) ?? null)
  })
  if (carga.situacao !== 'ok' || !carga.dados) return null
  return (
    <section className="quem-procurar-acha" aria-label={`Quem procurar "${nome}" acha`}>
      <span className="rotulo">Quem procurar "{nome}" acha</span>
      <IgrejaComoAchada igreja={carga.dados} busca={nome} />
    </section>
  )
}

/** "Para que servem": só para achar a igreja; quem muda. */
export function ParaQueServemOsNomes() {
  return (
    <section className="bloco ajuda-da-busca" aria-labelledby="titulo-para-que-servem">
      <h2 id="titulo-para-que-servem">Para que servem</h2>
      <ul className="linhas-com-icone">
        <li>
          <Icone nome="busca" tamanho={18} />
          <span>
            Só para <strong>achar a igreja</strong> na busca: no "Quero me associar", na troca de igreja e quando a
            secretaria liga um ministro.
          </span>
        </li>
        <li>
          <Icone nome="olho" tamanho={18} />
          <span>Não aparecem na credencial, no recibo nem no site.</span>
        </li>
        <li>
          <Icone nome="chave" tamanho={18} />
          <span>
            Quem muda: a secretaria, na ficha da igreja, e quem preside a igreja, em Minha igreja › Dados. Fica na
            auditoria.
          </span>
        </li>
      </ul>
    </section>
  )
}

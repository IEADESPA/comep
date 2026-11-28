import { Link } from 'react-router'
import type { Parecido } from '../dados/associados'
import { oQueBate, situacaoDoParecido, temFicha } from '../utilitarios/parecidos'

/**
 * "Já existe no cadastro" (decisão de 25/11/2026): quem já está com o mesmo nome, e-mail ou telefone, com o número, a
 * situação, o que bate e a ficha para conferir. No "Cadastrar ministro" e na aprovação da carga inicial (o pedido).
 */
export function ListaDeParecidos({ parecidos }: { parecidos: readonly Parecido[] }) {
  return (
    <ul>
      {parecidos.map((p) => (
        <li key={p.pessoa_id}>
          <strong>{p.nome}</strong>
          {p.numero_registro !== null && ` · nº ${p.numero_registro}`} · {situacaoDoParecido(p.situacao)} — {oQueBate(p.mesmo)}
          {temFicha(p.situacao) && (
            <>
              {' · '}
              <Link to={`/ministros/${p.pessoa_id}`} target="_blank" rel="noreferrer">
                Abrir a ficha
              </Link>
            </>
          )}
        </li>
      ))}
    </ul>
  )
}

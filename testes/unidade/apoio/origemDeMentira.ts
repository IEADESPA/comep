// O react-router sem navegador, para quem quer saber de onde a pessoa veio e para onde a tela a mandou (a página Conferir a
// diretoria, M1 do portão da #177): o teste põe o endereço e o estado da chegada em `endereco`, e cada navegação fica
// anotada em `navegou`. O Link aparece como <a>, com o endereço e o estado que ele leva (`data-estado`).
export const endereco: { pathname: string; params: Record<string, string>; state: unknown } = { pathname: '/', params: {}, state: null }

/** As navegações da tela, na ordem: o destino e o estado levado. */
export const navegou: { para: unknown; estado: unknown }[] = []

export const useParams = () => endereco.params
export const useLocation = () => ({ pathname: endereco.pathname, search: '', hash: '', state: endereco.state, key: 'mentira' })
export const useNavigate = () => (para: unknown, opcoes?: { state?: unknown }) => void navegou.push({ para, estado: opcoes?.state ?? null })
export const useSearchParams = () => [new URLSearchParams(), () => {}]

type PropsDoLink = { to: string; state?: unknown; className?: string; children?: unknown; 'aria-label'?: string }
export const Link = ({ to, state, className, children, 'aria-label': nome }: PropsDoLink) => ({
  type: 'a',
  key: null,
  props: { href: to, 'data-estado': state ?? null, className, 'aria-label': nome, children },
})
export const NavLink = Link

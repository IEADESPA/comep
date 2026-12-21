// O react-router sem navegador, para as telas com abas (Meu perfil): o teste diz em que aba a tela está (`endereco.aba`),
// e os links aparecem como <a>, com o endereço.
export const endereco: { aba?: string } = {}

type PropsDoLink = { to: string; children?: unknown; 'aria-label'?: string }
export const Link = ({ to, children, 'aria-label': nome }: PropsDoLink) => ({ type: 'a', key: null, props: { href: to, 'aria-label': nome, children } })
export const NavLink = Link

export const useParams = () => ({ aba: endereco.aba })
export const useLocation = () => ({ pathname: `/meu-perfil${endereco.aba ? `/${endereco.aba}` : ''}`, search: '', hash: '', state: null })
export const useNavigate = () => () => {}
export const useSearchParams = () => [new URLSearchParams(), () => {}]
/** O redirecionamento (das telas que mudam de endereço; o teste não o segue). */
export const Navigate = () => null

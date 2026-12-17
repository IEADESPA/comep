// O react-router sem navegador: o endereço da tela é sempre o da pessoa p-ficticia, e os links não aparecem.
export const useParams = () => ({ pessoaId: 'p-ficticia' })
export const useLocation = () => ({ pathname: '/', search: '', hash: '', state: null })
export const useNavigate = () => () => {}
export const useSearchParams = () => [new URLSearchParams(), () => {}]
export const Link = () => null
export const NavLink = Link

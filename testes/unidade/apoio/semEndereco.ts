// O react-router sem navegador: o endereço da tela é sempre o da pessoa p-ficticia, com os parâmetros do
// window.location.search que o teste puser, e os links não aparecem.
export const useParams = () => ({ pessoaId: 'p-ficticia' })
export const useLocation = () => ({ pathname: '/', search: '', hash: '', state: null })
export const useNavigate = () => () => {}
export const useSearchParams = () => [new URLSearchParams(globalThis.window?.location?.search ?? ''), () => {}]
export const Link = () => null
export const Navigate = () => null
export const NavLink = Link

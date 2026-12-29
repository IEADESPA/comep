// O react-router sem navegador, para as telas com abas (Meu perfil) ou partes (o Financeiro): o teste diz em que aba ou parte a
// tela está (`endereco.aba`, `endereco.parte`), e os links aparecem como <a>, com o endereço. Nas telas de uma pessoa, também
// quem é ela (`pessoaId`, `contaId`) e o que veio com a navegação (`estado`); `foi` guarda para onde a tela mandou.
export const endereco: { aba?: string; parte?: string; pessoaId?: string; contaId?: string; estado?: unknown; foi?: { para: string; estado?: unknown }[] } = {}

type PropsDoLink = { to: string; children?: unknown; 'aria-label'?: string }
export const Link = ({ to, children, 'aria-label': nome }: PropsDoLink) => ({ type: 'a', key: null, props: { href: to, 'aria-label': nome, children } })
export const NavLink = Link

export const useParams = () => ({ aba: endereco.aba, parte: endereco.parte, pessoaId: endereco.pessoaId, contaId: endereco.contaId })
export const useLocation = () => ({ pathname: `/meu-perfil${endereco.aba ? `/${endereco.aba}` : ''}`, search: '', hash: '', state: endereco.estado ?? null })
const navegar = (para: string, opcoes?: { state?: unknown }) => void endereco.foi?.push({ para, estado: opcoes?.state })
export const useNavigate = () => navegar
export const useSearchParams = () => [new URLSearchParams(), () => {}]
/** O redirecionamento (das telas que mudam de endereço; o teste não o segue). */
export const Navigate = () => null
/** O que está dentro do portão, para o teste ver que ele abriu. */
export const Outlet = () => 'o sistema aberto'

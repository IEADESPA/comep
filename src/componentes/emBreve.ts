// O lançamento de 03/12/2026 (decisão do presidente de 26/11/2026): o menu mostra TODOS os módulos, sem marca nenhuma;
// o módulo que ainda não entra abre a página "Em breve" (src/telas/Simples.tsx), também por quem digita o endereço
// (a Area de src/App.tsx desvia a rota). Nenhuma tela foi apagada: o código do módulo continua aqui, só não abre.
//
// Não há interruptor em Configurações: quem decide é esta lista, que cada atualização do sistema muda. Para liberar um
// módulo, tire o endereço dele daqui (e o teste testes/unidade/emBreve.test.ts, que confere a lista inteira).
// Um item novo no menu (src/componentes/menu.ts) faz o teste falhar até alguém decidir de que lado ele fica.

/** Os módulos que ainda não entram, pelo endereço do item do menu (ITENS_MENU). */
export const MODULOS_EM_BREVE: readonly string[] = [
  '/minha-credencial',
  '/credenciais',
  // a cobrança das mensalidades começa em janeiro de 2027 (decisão do presidente)
  '/minhas-mensalidades',
  '/assembleias',
  '/votacoes',
  '/eventos',
  '/patrimonio',
  '/comissoes',
  '/avisos',
  '/painel-presidencia',
  '/diretoria',
]

/** O endereço é de um módulo que ainda não entra (o próprio item ou uma tela de dentro dele, como o telão). */
export function emBreve(endereco: string): boolean {
  const caminho = endereco.split(/[?#]/)[0]
  return MODULOS_EM_BREVE.some((base) => caminho === base || caminho.startsWith(`${base}/`))
}

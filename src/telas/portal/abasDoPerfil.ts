import type { Aba } from '../../componentes/Telas'

// As abas de Meu perfil: as do associado e as de quem ainda não tem cadastro de ministro. Ficam aqui porque a página
// "Retirar o consentimento" (/meu-perfil/privacidade/retirar) mostra as mesmas abas, com Privacidade marcada.

export const ABAS_ASSOCIADO: readonly Aba[] = [
  { para: '/meu-perfil', nome: 'Meus dados', curto: 'Dados' },
  { para: '/meu-perfil/comep', nome: 'No COMEP' },
  { para: '/meu-perfil/igreja', nome: 'Minha igreja', curto: 'Igreja' },
  { para: '/meu-perfil/seguranca', nome: 'Segurança' },
  { para: '/meu-perfil/privacidade', nome: 'Privacidade' },
  { para: '/meu-perfil/avisos', nome: 'Avisos' },
  { para: '/meu-perfil/correcoes', nome: 'Correções' },
]

export const ABAS_SEM_CADASTRO: readonly Aba[] = [
  { para: '/meu-perfil', nome: 'Meus dados', curto: 'Dados' },
  { para: '/meu-perfil/seguranca', nome: 'Segurança' },
  { para: '/meu-perfil/privacidade', nome: 'Privacidade' },
  { para: '/meu-perfil/avisos', nome: 'Avisos' },
]

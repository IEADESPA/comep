// O aceite e o "Agora não" do Termo quando o banco não respondeu a tempo (o tempo limite, src/utilitarios/tempoLimite.ts;
// reconferência do tempo limite, M-1, 08/12/2026). O aviso geral da gravação ("Pode ter sido gravado: confira na lista
// antes de mandar de novo") não serve na tela do Termo, que não tem lista. Lá, o certo é tocar de novo:
//   * o aceite não se repete no banco: o segundo toque, com o primeiro já gravado, ouve "Você já aceitou esta versão do
//     termo.", e isso é o aceite (a pessoa entra);
//   * o adiamento também não se repete (o banco guarda só o primeiro), e o segundo toque devolve o mesmo prazo.
// Puro, para ser testado sem o Supabase: npm test (testes/unidade/contaComErro.test.ts e testes/banco/termo_privacidade.test.ts).

import { GRAVACAO_SEM_RESPOSTA, mensagemDeErro, type ErroDoBanco } from './mensagemDeErro.ts'

/** A recusa do banco para o segundo aceite da mesma versão (aceitar_termo, 20261121120000_termo_privacidade.sql). */
export const JA_ACEITOU_O_TERMO = 'Você já aceitou esta versão do termo.'

export const ACEITE_SEM_RESPOSTA = 'Não tivemos resposta a tempo. Toque em "Aceitar e continuar" de novo: se o aceite já tiver sido gravado, você entra.'

export const ADIAMENTO_SEM_RESPOSTA = 'Não tivemos resposta a tempo. Toque em "Agora não" de novo.'

/** O erro do aceite que a tela do Termo mostra; `null` quando a recusa quer dizer que o aceite já está gravado. */
export function erroDoAceite(erro: ErroDoBanco): string | null {
  if (erro?.code === 'P0001' && erro.message === JA_ACEITOU_O_TERMO) return null
  const mensagem = mensagemDeErro(erro)
  return mensagem === GRAVACAO_SEM_RESPOSTA ? ACEITE_SEM_RESPOSTA : mensagem
}

/** O erro do "Agora não" que a tela do Termo mostra. */
export function erroDoAdiamento(erro: ErroDoBanco): string {
  const mensagem = mensagemDeErro(erro)
  return mensagem === GRAVACAO_SEM_RESPOSTA ? ADIAMENTO_SEM_RESPOSTA : mensagem
}

// O opcional do termo (receber avisos pelo WhatsApp e aparecer na lista de aniversariantes; S4, 07/12/2026):
//   * sem escolha gravada, o interruptor nasce desligado (vale "não");
//   * na versão nova do termo, o interruptor mostra o que a pessoa já tinha escolhido;
//   * o aceite manda só o que a pessoa mexeu na tela; o resto vai vazio e o banco fica com a escolha que já tinha.

export type Opcional = { receber_whatsapp: boolean; aparecer_aniversariantes: boolean }
export type MudancaNoOpcional = Partial<Opcional>

/** O interruptor na tela: o que a pessoa mexeu agora; senão, o que ela já tinha escolhido; sem escolha, desligado. */
export function ligadoNoTermo(campo: keyof Opcional, mudou: MudancaNoOpcional, gravado: Opcional | null): boolean {
  return mudou[campo] ?? gravado?.[campo] ?? false
}

/** O que vai para o aceite: só o que a pessoa mexeu (o vazio deixa a escolha gravada como está). */
export function opcionalParaAceitar(mudou: MudancaNoOpcional): { receberWhatsapp: boolean | null; aparecerAniversariantes: boolean | null } {
  return { receberWhatsapp: mudou.receber_whatsapp ?? null, aparecerAniversariantes: mudou.aparecer_aniversariantes ?? null }
}

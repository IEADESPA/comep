// O "Agora não" e o "Entrar só como ministro" da digital (#99) valem neste acesso: a tela de entrar os esquece.
import type { PortaoDaDigital } from '../utilitarios/digital'

const CHAVE = 'comep:digital-adiada'

export function digitalAdiada(portao: PortaoDaDigital): boolean {
  try {
    return sessionStorage.getItem(CHAVE) === portao
  } catch {
    return false
  }
}

export function adiarDigital(portao: PortaoDaDigital): void {
  try {
    sessionStorage.setItem(CHAVE, portao)
  } catch {
    // sem armazenamento: vale só nesta tela
  }
}

export function esquecerDigitalAdiada(): void {
  try {
    sessionStorage.removeItem(CHAVE)
  } catch {
    // idem
  }
}

// A versão nova do aplicativo, sem o navegador (rodada 40, tela 13.12, aprovada em 08/12/2026; issue #132). O app fica
// guardado no aparelho (service worker) e abre primeiro a versão guardada; publicada uma nova, o service worker novo
// assume sozinho. O vigia decide o que fazer com a página que está na tela, que é a de antes:
//   * fora de um cadastro, nada na hora, nem o aviso (mesmo com uma busca digitada): a versão nova entra sozinha quando
//     a pessoa muda de tela (a recarga troca a tela que ela pediu, e nada se perde). O aviso é só das áreas críticas
//     (o comentário do presidente na 13.12; M3 do portão de 09/12);
//   * no meio de um cadastro (a "área crítica": cadastros em passos, formulários de documento, entrar e senha) com algo
//     digitado, nunca recarrega sozinho: o aviso no alto, com "Depois" e "Atualizar";
//   * "Depois" fecha o aviso; ele volta quando o cadastro é mandado ("agora dá para atualizar sem perder nada"), e a
//     troca de tela seguinte já leva a versão nova.
// O que vale como "digitou": qualquer campo mexido desde que a pessoa entrou na área crítica, mesmo que o campo já
// tenha saído da tela (os passos anteriores de um cadastro; M1 do portão de 08/12). O digitado fora de uma área (uma
// busca na lista) não entra nessa conta, só o campo dele que ainda estiver na tela (m3 do portão de 09/12); de uma área
// para a outra, a conta segue (o e-mail de "entrar" que vai para o primeiro acesso; C4 do portão de 08/12).

export type TipoDoAviso = 'cadastro' | 'tela' | 'enviado'
/** A área crítica: 'cadastro' (formulário que se manda) ou 'tela' (entrar, primeiro acesso, nova senha). */
export type ModoDaArea = Exclude<TipoDoAviso, 'enviado'>
export type AvisoDaVersao = { tipo: TipoDoAviso; oQue: string }

export type AmbienteDaVersao = {
  recarregar(): void
  agora(): number
  /** o instante da última recarga pela versão nova, nesta aba (0: nenhuma) */
  lerUltimaRecarga(): number
  gravarUltimaRecarga(instante: number): void
  /** algum campo ainda na tela tem o que a pessoa digitou ou escolheu? */
  haCampoMexido(): boolean
}

/** A página que acabou de recarregar pela versão nova não recarrega de novo antes disso (nunca fica em laço). */
export const TRAVA_DA_RECARGA_MS = 30_000

const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Os textos do aviso, os da tela 13.12. `oQue`: "o cadastro", "a ata", "o documento", "o pedido". */
export function TEXTO_DO_AVISO(aviso: AvisoDaVersao): { titulo: string; sub: string } {
  if (aviso.tipo === 'enviado') {
    return {
      titulo: 'Agora dá para atualizar sem perder nada',
      sub: `${maiuscula(aviso.oQue || 'o cadastro')} já foi. A versão nova também entra sozinha quando você mudar de tela.`,
    }
  }
  if (aviso.tipo === 'tela') return { titulo: 'Há uma versão nova do sistema', sub: 'Ao atualizar, o que você digitou nesta tela se apaga.' }
  return {
    titulo: 'Há uma versão nova do sistema',
    sub: `Termine ${aviso.oQue || 'o cadastro'} e mande primeiro: ao atualizar agora, o que você digitou se perde.`,
  }
}

export function criarVigiaDaVersao(amb: AmbienteDaVersao) {
  const areas: { modo: ModoDaArea; oQue: string }[] = []
  const ouvintes = new Set<() => void>()
  let esperando = false
  let mexeu = false
  let aviso: AvisoDaVersao | null = null
  let dispensado = false
  /** depois de mandar: a tela da confirmação fica; a troca de tela seguinte leva a versão nova */
  let segurarUmaTroca = false

  const areaAtual = () => areas.at(-1) ?? null
  function mudarAviso(novo: AvisoDaVersao | null) {
    if (novo?.tipo === aviso?.tipo && novo?.oQue === aviso?.oQue) return
    aviso = novo
    for (const avisar of ouvintes) avisar()
  }
  function recarregar() {
    amb.gravarUltimaRecarga(amb.agora())
    amb.recarregar()
  }
  /** recarrega se a trava deixar; senão, tenta na próxima troca de tela */
  function recarregarSePuder() {
    if (amb.agora() - amb.lerUltimaRecarga() < TRAVA_DA_RECARGA_MS) return
    recarregar()
  }
  /** o aviso no alto, só numa área crítica (fora dela, a troca de tela leva a versão nova) */
  function avisarSeFor() {
    const area = areaAtual()
    if (dispensado || !area) return
    mudarAviso({ tipo: area.modo, oQue: area.oQue })
  }

  return {
    /** A tela é área crítica enquanto estiver aberta; devolve o "saiu". */
    entrarNaArea(modo: ModoDaArea, oQue: string): () => void {
      const area = { modo, oQue }
      areas.push(area)
      return () => {
        const i = areas.lastIndexOf(area)
        if (i >= 0) areas.splice(i, 1)
      }
    },
    /** A pessoa digitou ou escolheu algo num campo (conta só numa área crítica; m3). */
    anotarDigitacao() {
      if (areas.length > 0) mexeu = true
    },
    /**
     * O service worker novo assumiu. `outraVersao`: a versão publicada é outra que a desta página? Se é a mesma (o
     * primeiro service worker da página, a primeira publicação vinda pela rede, o ambiente de teste aberto pela primeira
     * vez com o app oficial guardado), a página já é a nova: nada a fazer (B1/B2).
     */
    versaoNovaAssumiu(outraVersao: boolean) {
      if (!outraVersao || esperando) return
      esperando = true
      if (areas.length > 0 && (mexeu || amb.haCampoMexido())) avisarSeFor()
    },
    /** A pessoa mudou de tela (o endereço mudou). */
    trocouDeTela() {
      if (!esperando) {
        if (areas.length === 0) mexeu = false
        return
      }
      if (segurarUmaTroca) {
        segurarUmaTroca = false
        if (areas.length === 0) mexeu = false
        return
      }
      if (areas.length === 0) {
        mexeu = false
        if (!amb.haCampoMexido()) recarregarSePuder()
        return
      }
      // chegou a um cadastro: sem nada digitado ainda, a versão nova entra já; no meio dele, só o aviso
      if (!mexeu && !amb.haCampoMexido()) recarregarSePuder()
      else avisarSeFor()
    },
    /** O cadastro foi mandado: com a versão nova esperando, o aviso volta, dizendo que agora não se perde nada. */
    mandou() {
      if (!esperando) return
      const area = areaAtual()
      dispensado = false
      mexeu = false
      segurarUmaTroca = true
      mudarAviso({ tipo: 'enviado', oQue: area?.oQue ?? 'o cadastro' })
    },
    depois() {
      dispensado = true
      segurarUmaTroca = false
      mudarAviso(null)
    },
    atualizar() {
      recarregar()
    },
    aviso: () => aviso,
    assinar(avisar: () => void): () => void {
      ouvintes.add(avisar)
      return () => void ouvintes.delete(avisar)
    },
  }
}

export type VigiaDaVersao = ReturnType<typeof criarVigiaDaVersao>

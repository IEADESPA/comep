// A versão nova do aplicativo (rodada 40, tela 13.12, aprovada em 08/12/2026; issue #132). Corrige o que o portão de
// 08/12 barrou no 878edd3 (M1: a recarga sozinha apagava o digitado nos passos de um cadastro; B1/B2: a primeira
// publicação recarregava sem precisar; B4: a trava da recarga repetida sem teste). A conta é sem o navegador: o vigia
// recebe os sinais (a versão nova assumiu, a troca de tela, o "mandou", o "Depois") e decide entre nada, o aviso no
// alto e a recarga. Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { criarVigiaDaVersao, TEXTO_DO_AVISO, TRAVA_DA_RECARGA_MS } from '../../src/utilitarios/versaoNova.ts'

function montar({ campoNaTela = false, ultimaRecarga = 0 } = {}) {
  const r = { recargas: 0, gravadas: [] as number[], agora: 1_000_000, campoNaTela, ultimaRecarga }
  const vigia = criarVigiaDaVersao({
    recarregar: () => void r.recargas++,
    agora: () => r.agora,
    lerUltimaRecarga: () => r.ultimaRecarga,
    gravarUltimaRecarga: (n) => void r.gravadas.push(n),
    haCampoMexido: () => r.campoNaTela,
  })
  return { vigia, r }
}

describe('a versão nova fora de um cadastro: entra sozinha na troca de tela', () => {
  it('não recarrega enquanto a pessoa lê; recarrega quando ela muda de tela, sem aviso nenhum', () => {
    const { vigia, r } = montar()
    vigia.versaoNovaAssumiu(true)
    assert.equal(r.recargas, 0)
    assert.equal(vigia.aviso(), null)
    vigia.trocouDeTela()
    assert.equal(r.recargas, 1)
    assert.deepEqual(r.gravadas, [r.agora])
  })

  it('os dois sinais do mesmo fato (o do Workbox e o do navegador) valem por um', () => {
    const { vigia, r } = montar()
    vigia.versaoNovaAssumiu(true)
    vigia.versaoNovaAssumiu(true)
    vigia.trocouDeTela()
    assert.equal(r.recargas, 1)
  })

  it('sem versão nova, a troca de tela não recarrega', () => {
    const { vigia, r } = montar()
    vigia.trocouDeTela()
    assert.equal(r.recargas, 0)
  })

  it('B1/B2: a versão publicada é a mesma desta página (o primeiro service worker, a primeira publicação): nem recarga nem aviso', () => {
    const { vigia, r } = montar({ campoNaTela: true })
    vigia.versaoNovaAssumiu(false)
    vigia.trocouDeTela()
    assert.equal(r.recargas, 0)
    assert.equal(vigia.aviso(), null)
  })

  it('com algo digitado fora de um cadastro (uma busca), nem aviso nem recarga: a faixa é só das áreas críticas (M3)', () => {
    // o comentário do presidente na 13.12: "essa tarja só pode estar em áreas muito específicas do sistema"
    const { vigia, r } = montar({ campoNaTela: true })
    vigia.anotarDigitacao()
    vigia.versaoNovaAssumiu(true)
    assert.equal(r.recargas, 0)
    assert.equal(vigia.aviso(), null)
    r.campoNaTela = false // a tela da busca saiu
    vigia.trocouDeTela()
    assert.equal(r.recargas, 1)
    assert.equal(vigia.aviso(), null)
  })

  it('digitou numa busca e abriu um cadastro ainda vazio: a versão nova entra na troca de tela, sem aviso (m3)', () => {
    const { vigia, r } = montar({ campoNaTela: true })
    vigia.anotarDigitacao()
    vigia.versaoNovaAssumiu(true)
    r.campoNaTela = false // a busca saiu da tela...
    vigia.entrarNaArea('cadastro', 'o cadastro') // ...e o cadastro vazio entrou (o React liga a área antes do vigia da troca)
    vigia.trocouDeTela()
    assert.equal(r.recargas, 1)
    assert.equal(vigia.aviso(), null)
  })
})

describe('a versão nova no meio de um cadastro: nunca recarrega sozinha (M1)', () => {
  it('na área crítica, o aviso no alto; a troca de passo não recarrega', () => {
    const { vigia, r } = montar()
    vigia.entrarNaArea('cadastro', 'o cadastro')
    vigia.anotarDigitacao()
    vigia.versaoNovaAssumiu(true)
    assert.deepEqual(vigia.aviso(), { tipo: 'cadastro', oQue: 'o cadastro' })
    vigia.trocouDeTela()
    assert.equal(r.recargas, 0)
  })

  it('o passo "Revisar" não tem campo nenhum, e o digitado dos passos de antes saiu da tela: avisa assim mesmo', () => {
    const { vigia, r } = montar({ campoNaTela: false })
    vigia.entrarNaArea('cadastro', 'o cadastro')
    vigia.anotarDigitacao()
    vigia.versaoNovaAssumiu(true)
    assert.equal(r.recargas, 0)
    assert.equal(vigia.aviso()?.tipo, 'cadastro')
  })

  it('o e-mail digitado em "entrar", e a pessoa segue para o primeiro acesso: não recarrega (C4 do portão)', () => {
    const { vigia, r } = montar()
    let sair = vigia.entrarNaArea('tela', '')
    vigia.anotarDigitacao()
    sair() // a tela de entrar sai...
    sair = vigia.entrarNaArea('tela', '') // ...e entra a do primeiro acesso
    vigia.versaoNovaAssumiu(true)
    vigia.trocouDeTela()
    assert.equal(r.recargas, 0)
    assert.equal(vigia.aviso()?.tipo, 'tela')
    sair()
  })

  it('quem chega a um cadastro sem ter digitado nada recebe a versão nova logo, na troca de tela', () => {
    const { vigia, r } = montar()
    vigia.versaoNovaAssumiu(true)
    vigia.entrarNaArea('cadastro', 'o cadastro')
    vigia.trocouDeTela()
    assert.equal(r.recargas, 1)
  })

  it('a área que sai da tela deixa de contar: fora do cadastro, a troca de tela recarrega', () => {
    const { vigia, r } = montar()
    const sair = vigia.entrarNaArea('cadastro', 'o cadastro')
    vigia.anotarDigitacao()
    vigia.versaoNovaAssumiu(true)
    sair() // "Cancelar": volta para a lista
    vigia.trocouDeTela()
    assert.equal(r.recargas, 1)
  })
})

describe('"Depois" e "mandou"', () => {
  it('"Depois" fecha o aviso; ele volta quando o cadastro é mandado, dizendo que agora não se perde nada', () => {
    const { vigia, r } = montar()
    const sair = vigia.entrarNaArea('cadastro', 'o cadastro')
    vigia.anotarDigitacao()
    vigia.versaoNovaAssumiu(true)
    vigia.depois()
    assert.equal(vigia.aviso(), null)
    vigia.trocouDeTela() // o próximo passo do cadastro
    assert.equal(vigia.aviso(), null)
    vigia.mandou()
    assert.deepEqual(vigia.aviso(), { tipo: 'enviado', oQue: 'o cadastro' })
    // a tela do "Cadastro enviado" não recarrega: a pessoa lê o aviso e a confirmação
    sair()
    vigia.trocouDeTela()
    assert.equal(r.recargas, 0)
    assert.equal(vigia.aviso()?.tipo, 'enviado')
    // a troca de tela seguinte já leva a versão nova
    vigia.trocouDeTela()
    assert.equal(r.recargas, 1)
  })

  it('"mandou" sem versão nova esperando não mostra nada', () => {
    const { vigia } = montar()
    vigia.entrarNaArea('cadastro', 'o cadastro')
    vigia.mandou()
    assert.equal(vigia.aviso(), null)
  })

  it('"Atualizar" recarrega na hora, com a pessoa pedindo', () => {
    const { vigia, r } = montar()
    vigia.entrarNaArea('cadastro', 'o cadastro')
    vigia.anotarDigitacao()
    vigia.versaoNovaAssumiu(true)
    vigia.atualizar()
    assert.equal(r.recargas, 1)
  })

  it('quem assina é avisado de cada mudança do aviso', () => {
    const { vigia } = montar()
    let vezes = 0
    const parar = vigia.assinar(() => void vezes++)
    vigia.entrarNaArea('cadastro', 'o cadastro')
    vigia.anotarDigitacao()
    vigia.versaoNovaAssumiu(true)
    vigia.depois()
    parar()
    vigia.mandou()
    assert.equal(vezes, 2)
  })
})

describe('a trava da recarga repetida (B4)', () => {
  it('a página que acabou de recarregar pela versão nova não recarrega de novo antes de 30 s', () => {
    const { vigia, r } = montar({ ultimaRecarga: 1_000_000 - 10_000 })
    vigia.versaoNovaAssumiu(true)
    vigia.trocouDeTela()
    assert.equal(r.recargas, 0)
    r.agora = r.ultimaRecarga + TRAVA_DA_RECARGA_MS + 1
    vigia.trocouDeTela()
    assert.equal(r.recargas, 1)
  })
})

describe('os textos do aviso (os da tela 13.12)', () => {
  it('no meio do cadastro, sem login e depois de mandar', () => {
    assert.deepEqual(TEXTO_DO_AVISO({ tipo: 'cadastro', oQue: 'o cadastro' }), {
      titulo: 'Há uma versão nova do sistema',
      sub: 'Termine o cadastro e mande primeiro: ao atualizar agora, o que você digitou se perde.',
    })
    assert.deepEqual(TEXTO_DO_AVISO({ tipo: 'tela', oQue: '' }), {
      titulo: 'Há uma versão nova do sistema',
      sub: 'Ao atualizar, o que você digitou nesta tela se apaga.',
    })
    assert.deepEqual(TEXTO_DO_AVISO({ tipo: 'enviado', oQue: 'o cadastro' }), {
      titulo: 'Agora dá para atualizar sem perder nada',
      sub: 'O cadastro já foi. A versão nova também entra sozinha quando você mudar de tela.',
    })
    assert.equal(TEXTO_DO_AVISO({ tipo: 'enviado', oQue: 'a ata' }).sub.startsWith('A ata já foi.'), true)
  })
})

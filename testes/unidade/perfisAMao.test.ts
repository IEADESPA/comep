// A tela Perfis de acesso da rodada 38 (perfis-2, 32.1): a ordem da lista, a busca, quem deu e quando, e o "Para quem"
// sem corte calado (S9-05). Nomes fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { iniciaisDe } from '../../src/utilitarios/formatos.ts'
import {
  acessoQuePerde,
  buscarCandidatos,
  filtrarPerfis,
  nomeCurto,
  ordenarPerfis,
  PERFIS_DA_TELA,
  quemDeuLido,
  quemDeuTexto,
  tiraPelaTela,
  type LinhaPerfil,
} from '../../src/utilitarios/perfisAMao.ts'

const linha = (nome: string, perfil: LinhaPerfil['perfil'], criado_em: string, quemDeu: string | null = 'Pr. Paulo Fictício'): LinhaPerfil => ({
  id: `${nome}-${perfil}`,
  perfil,
  criado_em,
  quemDeu,
  pessoa: { id: nome, nome, associadoAtivo: true },
  prazo: null,
})

describe('a lista dos perfis dados à mão', () => {
  it('vem por perfil (Presidência, Secretaria, Tesouraria, Conselho Fiscal, Administrador técnico) e, dentro dele, por data', () => {
    const lista = ordenarPerfis([
      linha('Ir. Rute Fictícia', 'secretaria', '2026-12-01T12:00:00Z'),
      linha('Operador Fictício', 'admin_tecnico', '2026-11-30T12:00:00Z', null),
      linha('Pr. José Fictício', 'conselho_fiscal', '2026-12-01T12:00:00Z'),
      linha('Ir. Lucas Fictício', 'secretaria', '2026-12-03T12:00:00Z'),
      linha('Pr. André Fictício', 'presidencia', '2026-12-01T13:00:00Z'),
      linha('Pr. Carlos Fictício', 'tesouraria', '2026-12-01T12:00:00Z'),
      linha('Pr. Paulo Fictício', 'presidencia', '2026-12-01T12:00:00Z', null),
    ])
    assert.deepEqual(
      lista.map((l) => l.pessoa.nome),
      ['Pr. Paulo Fictício', 'Pr. André Fictício', 'Ir. Rute Fictícia', 'Ir. Lucas Fictício', 'Pr. Carlos Fictício', 'Pr. José Fictício', 'Operador Fictício'],
    )
  })

  it('não corta: com 80 perfis, mostra os 80 (S9-05)', () => {
    const muitas = Array.from({ length: 80 }, (_, i) => linha(`Pessoa Fictícia ${String(i).padStart(2, '0')}`, 'secretaria', '2026-12-01T12:00:00Z'))
    assert.equal(ordenarPerfis(muitas).length, 80)
    assert.equal(filtrarPerfis(muitas, '').length, 80)
  })

  it('a busca acha pelo nome, sem acento e sem diferença de maiúsculas, e pelo nome do perfil', () => {
    const lista = [linha('Ir. Lúcia Fictícia', 'tesouraria', '2026-12-01T12:00:00Z'), linha('Pr. Paulo Fictício', 'presidencia', '2026-12-01T12:00:00Z')]
    assert.deepEqual(filtrarPerfis(lista, 'lucia').map((l) => l.pessoa.nome), ['Ir. Lúcia Fictícia'])
    assert.deepEqual(filtrarPerfis(lista, 'PRESIDÊNCIA').map((l) => l.pessoa.nome), ['Pr. Paulo Fictício'])
    assert.deepEqual(filtrarPerfis(lista, '  '), lista)
  })

  it('quem deu e quando: o nome e a data de Parauapebas; sem quem deu, "na instalação"', () => {
    // 01h30 de 02/12 em UTC ainda é 01/12 em Parauapebas (UTC-3)
    assert.equal(quemDeuTexto(linha('A', 'secretaria', '2026-12-02T01:30:00Z', 'Pr. Paulo Fictício')), 'Pr. Paulo Fictício, 01/12/2026')
    assert.equal(quemDeuTexto(linha('A', 'presidencia', '2026-12-01T12:00:00Z', null)), 'na instalação, 01/12/2026')
  })

  it('o leitor de tela lê a frase inteira: "Dado por" com quem deu, e "Dado na instalação" sem (portão, M-5)', () => {
    assert.equal(quemDeuLido(linha('A', 'secretaria', '2026-12-02T01:30:00Z', 'Pr. Paulo Fictício')), 'Dado por Pr. Paulo Fictício, 01/12/2026')
    assert.equal(quemDeuLido(linha('A', 'admin_tecnico', '2026-12-01T12:00:00Z', null)), 'Dado na instalação, 01/12/2026')
  })
})

describe('dar e tirar', () => {
  it('a tela oferece só os 4 perfis, sem o Administrador técnico (Q11) e sem os automáticos', () => {
    assert.deepEqual(PERFIS_DA_TELA.map((p) => p.perfil), ['presidencia', 'secretaria', 'tesouraria', 'conselho_fiscal'])
    for (const p of PERFIS_DA_TELA) assert.ok(p.libera.length > 5, p.perfil)
  })

  it('o "Para quem" acha pelo nome ou pelo e-mail e diz quando há mais do que mostra', () => {
    const gente = Array.from({ length: 9 }, (_, i) => ({ id: String(i), nome: `Ministro Fictício ${i}`, email: `m${i}@exemplo.test`, numeroRegistro: i + 1 }))
    const todos = buscarCandidatos(gente, 'ministro', 6)
    assert.equal(todos.mostrados.length, 6)
    assert.equal(todos.total, 9)
    assert.deepEqual(buscarCandidatos(gente, 'm3@', 6).mostrados.map((c) => c.nome), ['Ministro Fictício 3'])
    // sem nada escrito, ninguém aparece (a lista inteira não é jogada na tela)
    assert.deepEqual(buscarCandidatos(gente, ' ', 6), { mostrados: [], total: 0 })
  })

  it('o que a pessoa perde, dito do jeito da tela', () => {
    assert.equal(acessoQuePerde('secretaria'), 'o acesso da secretaria')
    assert.equal(acessoQuePerde('tesouraria'), 'o acesso da tesouraria')
    assert.equal(acessoQuePerde('presidencia'), 'o acesso da presidência')
    assert.equal(acessoQuePerde('conselho_fiscal'), 'o acesso do Conselho Fiscal')
    assert.equal(acessoQuePerde('admin_tecnico'), 'o acesso de administrador técnico')
  })

  it('as iniciais do avatar não contam o título "Ir." (o desenho aprovado: Ir. Lucas Moraes = LM)', () => {
    assert.equal(iniciaisDe('Ir. Lucas Fictício'), 'LF')
    assert.equal(iniciaisDe('Ir Rute Fictícia'), 'RF')
    assert.equal(iniciaisDe('Pr. Paulo Fictício'), 'PF')
    // um nome de verdade que começa com "Ir" continua contando
    assert.equal(iniciaisDe('Irene Fictícia'), 'IF')
  })

  it('o nome curto, sem o título (Pr., Ir., Ev.…)', () => {
    assert.equal(nomeCurto('Ir. Lucas Fictício'), 'Lucas')
    assert.equal(nomeCurto('Pr. Paulo Fictício'), 'Paulo')
    assert.equal(nomeCurto('Maria Fictícia'), 'Maria')
  })

  it('o Administrador técnico fica na lista sem o "Tirar": só a IEADESPA o tira, pelo banco (28/11/2026)', () => {
    assert.equal(tiraPelaTela('admin_tecnico'), false)
    for (const p of PERFIS_DA_TELA) assert.equal(tiraPelaTela(p.perfil), true)
  })
})

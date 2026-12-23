// Administração › Perfis de acesso com data (tela 32.3, aprovada em 22/12/2026, issue #102): o que cada linha diz, a faixa de
// quem está sem data, a data que a presidência escolhe e o que aparece no Início. Nomes fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { avisosDosPerfis, faixaSemData, prazoDaLinha, problemaNaData, type LinhaPerfil, type PrazoDoPerfil, type PrazosDosPerfis } from '../../src/utilitarios/perfisAMao.ts'

const HOJE = '2027-01-15'
const prazos = (perfis: PrazoDoPerfil[] = [], mais: Partial<PrazosDosPerfis> = {}): PrazosDosPerfis => ({
  hoje: HOJE,
  marcar_ate: '2027-01-31',
  fim_do_mandato: '2027-05-01',
  data_maxima: '2027-05-01',
  sem_data_ate: '2027-05-01',
  sem_data_no_mandato: true,
  perfis,
  ...mais,
})
const prazo = (mais: Partial<PrazoDoPerfil> = {}): PrazoDoPerfil => ({
  id: 'a',
  pessoa_id: 'p-lucas',
  nome: 'Lucas Fictício',
  perfil: 'secretaria',
  valido_ate: '2027-05-01',
  nao_sai: false,
  guardada: false,
  deixou: null,
  ...mais,
})
const linha = (p: PrazoDoPerfil | null, perfil: LinhaPerfil['perfil'] = p?.perfil ?? 'admin_tecnico'): LinhaPerfil => ({
  id: p?.id ?? 'tecnico',
  perfil,
  criado_em: '2026-12-01T12:00:00Z',
  quemDeu: null,
  pessoa: { id: p?.pessoa_id ?? 'p-tecnico', nome: p?.nome ?? 'Técnico Fictício', associadoAtivo: true },
  prazo: p,
})

describe('até quando vai cada perfil', () => {
  const diz = (p: PrazoDoPerfil | null, minha = false) => {
    const r = prazoDaLinha(linha(p), HOJE, minha)
    return [r.ate, r.aviso, r.area]
  }
  it('com a data longe, só a data', () => {
    assert.deepEqual(diz(prazo()), ['até 01/05/2027', null, null])
    assert.deepEqual(diz(prazo({ valido_ate: '2027-01-23' })), ['até 23/01/2027', null, null]) // faltam 8 dias
  })
  it('nos 7 dias antes, em laranja, até o próprio dia', () => {
    assert.deepEqual(diz(prazo({ valido_ate: '2027-01-22' })), ['até 22/01/2027', 'vence em 7 dias', 'eventos'])
    assert.deepEqual(diz(prazo({ valido_ate: '2027-01-16' })), ['até 16/01/2027', 'vence amanhã', 'eventos'])
    assert.deepEqual(diz(prazo({ valido_ate: HOJE })), ['até 15/01/2027', 'vence hoje', 'eventos'])
  })
  it('sem data: "marque a data", menos na própria linha (ninguém muda a própria data)', () => {
    assert.deepEqual(diz(prazo({ valido_ate: null })), ['sem data', 'marque a data', 'eventos'])
    assert.deepEqual(diz(prazo({ valido_ate: null }), true), ['sem data', null, null])
  })
  it('quem deixou o cargo, em vermelho', () => {
    const deixou = { cargo: '1º tesoureiro', em: '2027-01-10' }
    assert.deepEqual(diz(prazo({ valido_ate: '2027-01-17', deixou })), ['até 17/01/2027', 'deixou o cargo', 'pessoas'])
  })
  it('o último de Presidência não vence: nem perto do dia, nem depois dele', () => {
    for (const valido_ate of ['2027-01-20', '2027-01-10']) {
      const [ate, aviso, area] = diz(prazo({ perfil: 'presidencia', valido_ate, nao_sai: true }))
      assert.deepEqual([ate, aviso, area], [`até ${valido_ate.slice(8)}/01/2027`, 'não sai sozinho', null])
    }
  })
  it('a Presidência guardada diz por que está na lista, mesmo de quem deixou o cargo', () => {
    for (const deixou of [null, { cargo: 'presidente', em: '2027-01-02' }]) {
      const p = prazo({ perfil: 'presidencia', valido_ate: '2027-01-10', guardada: true, nao_sai: true, deixou })
      assert.deepEqual(diz(p), ['guardada', 'só vale se ninguém presidir', null])
    }
  })
  it('o Administrador técnico não tem data: quem cuida dele é a IEADESPA', () => {
    assert.deepEqual(diz(null), ['sem prazo', null, null])
  })
})

describe('a faixa de quem está sem data', () => {
  const sem = (id: string, nome: string, perfil: PrazoDoPerfil['perfil']) => prazo({ id, pessoa_id: `p-${id}`, nome, perfil, valido_ate: null })
  const jose = sem('j', 'José Fictício', 'conselho_fiscal')
  const rute = sem('r', 'Rute Fictícia', 'secretaria')
  const ana = sem('n', 'Ana Fictícia', 'tesouraria')
  const faixa = (perfis: PrazoDoPerfil[], mais: Partial<PrazosDosPerfis> = {}, eu = 'p-eu') => faixaSemData(prazos(perfis, mais), eu)

  it('um só: o nome e o perfil no computador; a frase curta no celular', () => {
    assert.deepEqual(faixa([prazo(), jose]), {
      forte: '1 perfil ainda está sem data: José Fictício, Conselho Fiscal.',
      texto: 'Marque até 31/01/2027. Quem ficar sem data passa a valer até o fim do mandato, 01/05/2027.',
      forteCurto: '1 perfil está sem data.',
      textoCurto: 'Marque até 31/01/2027; depois, vale o fim do mandato, 01/05/2027.',
    })
  })
  it('dois, com os nomes; de três em diante, só quantos (a lista mostra quem)', () => {
    assert.equal(faixa([jose, rute])?.forte, '2 perfis ainda estão sem data: José Fictício, Conselho Fiscal, e Rute Fictícia, Secretaria.')
    assert.equal(faixa([jose, rute])?.forteCurto, '2 perfis estão sem data.')
    assert.equal(faixa([jose, rute, ana])?.forte, '3 perfis ainda estão sem data.')
  })
  it('sem o fim do mandato registrado, diz a data que vai valer, sem falar em mandato', () => {
    const f = faixa([jose], { fim_do_mandato: null, sem_data_no_mandato: false, sem_data_ate: '2028-02-01' })
    assert.equal(f?.texto, 'Marque até 31/01/2027. Quem ficar sem data passa a valer até 01/02/2028.')
    assert.equal(f?.textoCurto, 'Marque até 31/01/2027; depois, vale até 01/02/2028.')
  })
  it('nada a marcar: sem faixa (todos com data; só o próprio sem data; ou passou o dia, e a data se marca sozinha)', () => {
    assert.equal(faixa([prazo()]), null)
    assert.equal(faixa([jose], {}, jose.pessoa_id), null)
    assert.equal(faixa([jose], { hoje: '2027-02-01' }), null)
  })
})

describe('a data que a presidência escolhe', () => {
  it('de hoje até o fim do mandato', () => {
    assert.equal(problemaNaData('', prazos()), 'Escolha a data.')
    assert.equal(problemaNaData(HOJE, prazos()), null)
    assert.equal(problemaNaData('2027-05-01', prazos()), null)
    for (const fora of ['2027-01-14', '2027-05-02']) assert.equal(problemaNaData(fora, prazos()), 'Escolha uma data de hoje até 01/05/2027.')
  })
})

describe('o que aparece no Início da presidência', () => {
  it('quem deixou o cargo vem primeiro, com o "Rever"; depois, quem vence em 7 dias, com o "Mudar a data"', () => {
    const itens = avisosDosPerfis(
      prazos([
        prazo({ id: 'l', valido_ate: '2027-01-22' }),
        prazo({ id: 'longe' }),
        prazo({ id: 'sem', valido_ate: null }),
        prazo({ id: 'c', nome: 'Carlos Fictício', perfil: 'tesouraria', valido_ate: '2027-01-17', deixou: { cargo: '1º tesoureiro', em: '2027-01-10' } }),
      ]),
      'p-eu',
    )
    assert.deepEqual(itens, [
      { id: 'c', deixou: true, forte: 'Carlos Fictício deixou o cargo de 1º tesoureiro.', texto: 'O perfil Tesouraria, dado à mão, sai sozinho em 17/01/2027.' },
      { id: 'l', deixou: false, forte: 'O perfil de Lucas Fictício vence em 7 dias.', texto: 'Secretaria, até 22/01/2027. A pessoa também foi avisada.' },
    ])
  })
  it('o próprio perfil não aparece (outra pessoa da presidência muda), nem o último de Presidência, que não vence', () => {
    assert.deepEqual(avisosDosPerfis(prazos([prazo({ valido_ate: '2027-01-20' })]), 'p-lucas'), [])
    assert.deepEqual(avisosDosPerfis(prazos([prazo({ perfil: 'presidencia', valido_ate: '2027-01-20', nao_sai: true })]), 'p-eu'), [])
  })
  it('a Presidência guardada não pede nada no Início', () => {
    const guardada = prazo({ perfil: 'presidencia', valido_ate: '2027-01-10', guardada: true, deixou: { cargo: 'presidente', em: '2027-01-02' } })
    assert.deepEqual(avisosDosPerfis(prazos([guardada, { ...guardada, deixou: null }]), 'p-eu'), [])
  })
  it('quem deixou o cargo e tem o último de Presidência: o Início não promete que ele sai sozinho', () => {
    const [item] = avisosDosPerfis(prazos([prazo({ perfil: 'presidencia', valido_ate: '2027-01-17', nao_sai: true, deixou: { cargo: 'presidente', em: '2027-01-10' } })]), 'p-eu')
    assert.equal(item.texto, 'O perfil Presidência, dado à mão, não sai sozinho.')
  })
})

// A correção com o documento anexo (rodada 35, 25/11/2026): que documento cada dado pede e como a tela fala dele.
// A regra vale no banco (interno.documentos_do_campo); o teste do banco (correcao_anexo.test.ts) confere que a lista
// daqui é a mesma de lá. Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { COM_O_DOCUMENTO, DOCUMENTOS_DA_PROVA, NOME_DO_DOCUMENTO, exigeProva, nomeDoArquivoDaProva } from '../../src/utilitarios/correcao.ts'

describe('o documento que cada dado pede (rodada 35)', () => {
  it('o nome, o CPF e a filiação pedem o documento de identidade; o título, o certificado ou a ata', () => {
    assert.deepEqual(DOCUMENTOS_DA_PROVA.nome, ['rg', 'cnh', 'certidao_casamento'])
    assert.deepEqual(DOCUMENTOS_DA_PROVA.cpf, ['rg', 'cnh', 'cpf_receita'])
    assert.deepEqual(DOCUMENTOS_DA_PROVA.nome_mae, ['rg', 'certidao_nascimento'])
    assert.deepEqual(DOCUMENTOS_DA_PROVA.nome_pai, ['rg', 'certidao_nascimento'])
    assert.deepEqual(DOCUMENTOS_DA_PROVA.titulo, ['certificado_consagracao', 'ata_consagracao'])
  })

  it('a igreja: o cartão CNPJ (a ata que mudou o estatuto vai à parte, só no nome)', () => {
    assert.deepEqual(DOCUMENTOS_DA_PROVA.igreja_cnpj, ['cartao_cnpj'])
    assert.deepEqual(DOCUMENTOS_DA_PROVA.igreja_nome, ['cartao_cnpj'])
  })

  it('o telefone, o e-mail, a função e a igreja não pedem documento', () => {
    for (const campo of ['telefone', 'email', 'funcao', 'igreja'] as const) {
      assert.deepEqual(DOCUMENTOS_DA_PROVA[campo], [], campo)
      assert.equal(exigeProva(campo), false, campo)
    }
    assert.equal(exigeProva('cpf'), true)
    assert.equal(exigeProva('igreja_cnpj'), true)
  })

  it('cada documento tem o nome da lista e o da frase "conferido com..."', () => {
    assert.equal(NOME_DO_DOCUMENTO.cnh, 'CNH')
    assert.equal(NOME_DO_DOCUMENTO.cpf_receita, 'Comprovante do CPF, da Receita')
    assert.equal(COM_O_DOCUMENTO.cnh, 'com a CNH')
    assert.equal(COM_O_DOCUMENTO.rg, 'com o RG')
    assert.equal(COM_O_DOCUMENTO.certidao_nascimento, 'com a certidão de nascimento')
    assert.deepEqual(Object.keys(COM_O_DOCUMENTO).sort(), Object.keys(NOME_DO_DOCUMENTO).sort())
  })
})

describe('o nome do arquivo no balde (sem o nome original, que pode ter o nome da pessoa)', () => {
  it('vai para a pasta de quem manda, com um nome sorteado e a extensão do tipo', () => {
    const pessoa = '0b7c2f0e-1d2a-4c3b-9e8f-112233445566'
    assert.match(nomeDoArquivoDaProva(pessoa, 'image/jpeg'), new RegExp(`^${pessoa}/[0-9a-f-]{36}\\.jpg$`))
    assert.match(nomeDoArquivoDaProva(pessoa, 'application/pdf'), /\.pdf$/)
    assert.match(nomeDoArquivoDaProva(pessoa, 'image/png'), /\.png$/)
    assert.match(nomeDoArquivoDaProva(pessoa, 'image/webp'), /\.webp$/)
    assert.notEqual(nomeDoArquivoDaProva(pessoa, 'image/png'), nomeDoArquivoDaProva(pessoa, 'image/png'))
  })

  it('o tipo que o balde não aceita não vira nome', () => {
    assert.throws(() => nomeDoArquivoDaProva('0b7c2f0e-1d2a-4c3b-9e8f-112233445566', 'text/html'))
    assert.throws(() => nomeDoArquivoDaProva('../outra-pasta', 'image/png'))
  })
})

// A correção com o documento anexo (rodada 35, 25/11/2026): que documento cada dado pede e como a tela fala dele.
// A regra vale no banco (interno.documentos_do_campo); o teste do banco (correcao_anexo.test.ts) confere que a lista
// daqui é a mesma de lá. Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  AVISO_DA_PROVA,
  CONFIRA_NO_DOCUMENTO,
  COM_O_DOCUMENTO,
  COMO_PROVAR,
  DOCUMENTOS_DA_PROVA,
  NOME_DO_DOCUMENTO,
  exigeProva,
  nomeDoArquivoDaIgreja,
  nomeDoArquivoDaProva,
  valorParaLer,
  oSistemaConferiu,
  PAGINAS_NO_VISOR,
  paginasDoVisor,
  problemaNoArquivo,
  soAGrafia,
  tamanhoParaLer,
} from '../../src/utilitarios/correcao.ts'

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

describe('o arquivo da prova antes de subir (rodada 35)', () => {
  it('o do ministro vai ao balde correcoes: PDF ou foto, até 10 MB', () => {
    assert.equal(problemaNoArquivo({ type: 'image/jpeg', size: 1_200_000 }, 'correcoes'), null)
    assert.equal(problemaNoArquivo({ type: 'image/webp', size: 1_200_000 }, 'correcoes'), null)
    assert.match(problemaNoArquivo({ type: 'text/html', size: 10 }, 'correcoes') ?? '', /PDF ou foto/)
    assert.match(problemaNoArquivo({ type: 'application/pdf', size: 10 * 1024 * 1024 + 1 }, 'correcoes') ?? '', /10 MB/)
    assert.match(problemaNoArquivo({ type: 'application/pdf', size: 0 }, 'correcoes') ?? '', /vazio/)
  })

  it('o da igreja vai ao balde igrejas: PDF, JPG ou PNG, até 5 MB', () => {
    assert.equal(problemaNoArquivo({ type: 'application/pdf', size: 180_000 }, 'igrejas'), null)
    assert.match(problemaNoArquivo({ type: 'image/webp', size: 180_000 }, 'igrejas') ?? '', /PDF, JPG ou PNG/)
    assert.match(problemaNoArquivo({ type: 'image/png', size: 5 * 1024 * 1024 + 1 }, 'igrejas') ?? '', /5 MB/)
  })

  it('o cartão e a ata da igreja: na pasta da igreja, com um nome sorteado', () => {
    const igreja = '1c2d3e4f-5a6b-4c7d-8e9f-a0b1c2d3e4f5'
    assert.match(nomeDoArquivoDaIgreja(igreja, 'application/pdf'), new RegExp(`^${igreja}/correcao-[0-9a-f-]{36}[.]pdf$`))
    assert.throws(() => nomeDoArquivoDaIgreja(igreja, 'image/webp'))
  })

  it('o tamanho para ler, no padrão brasileiro', () => {
    assert.equal(tamanhoParaLer(1_258_291), '1,2 MB')
    assert.equal(tamanhoParaLer(184_320), '180 KB')
    assert.equal(tamanhoParaLer(300), '1 KB')
  })

  it('o quadro "Que dado pede documento" e o aviso do pedido cobrem cada dado que exige prova', () => {
    for (const campo of ['nome', 'cpf', 'nome_mae', 'nome_pai', 'titulo', 'igreja_nome', 'igreja_cnpj'] as const) {
      assert.ok(COMO_PROVAR[campo], campo)
      assert.match(AVISO_DA_PROVA[campo] ?? '', /Sem o anexo, o pedido não sai\./, campo)
    }
    assert.equal(COMO_PROVAR.cpf, 'Um documento com o número do CPF: RG novo, CNH ou o comprovante do CPF da Receita')
  })
})

describe('a página de conferir (rodada 35, telas 3 e 4; pergunta 2: os quadradinhos são obrigatórios)', () => {
  it('o que conferir no documento, como no desenho', () => {
    assert.deepEqual(CONFIRA_NO_DOCUMENTO.cpf, ['O CPF no documento é o do pedido', 'O nome no documento é o do ministro'])
    assert.deepEqual(CONFIRA_NO_DOCUMENTO.igreja_cnpj, [
      'O número do cartão é o do pedido',
      'O nome no cartão é o desta igreja',
      'A situação no cartão está "Ativa"',
    ])
    for (const campo of ['nome', 'nome_mae', 'nome_pai', 'titulo', 'igreja_nome'] as const) {
      assert.ok((CONFIRA_NO_DOCUMENTO[campo] ?? []).length >= 2, campo)
    }
  })

  it('o que o sistema já conferiu: os dígitos e o único só no CPF e no CNPJ', () => {
    assert.deepEqual(oSistemaConferiu('cpf', { exige_prova: true, anexo: true, digitos_ok: true, unico: true }), [
      { texto: 'Os dígitos do CPF novo conferem', ok: true },
      { texto: 'Nenhum outro ministro tem este CPF', ok: true },
      { texto: 'O documento veio anexo', ok: true },
    ])
    assert.deepEqual(oSistemaConferiu('igreja_cnpj', { exige_prova: true, anexo: true, digitos_ok: true, unico: false }), [
      { texto: 'Os dígitos do CNPJ novo conferem', ok: true },
      { texto: 'Nenhuma outra igreja tem este CNPJ', ok: false },
      { texto: 'O cartão CNPJ veio anexo', ok: true },
    ])
    assert.deepEqual(oSistemaConferiu('nome', { exige_prova: true, anexo: true, digitos_ok: null, unico: null }), [{ texto: 'O documento veio anexo', ok: true }])
    // o dado que não pede prova (telefone, e-mail) não fala de documento
    assert.deepEqual(oSistemaConferiu('telefone', { exige_prova: false, anexo: false, digitos_ok: null, unico: null }), [])
  })

  it('o título: se a igreja suspendeu, aceitar não pode (portão de 27/11/2026, I-1)', () => {
    const base = { exige_prova: true, anexo: true, digitos_ok: null, unico: null }
    assert.deepEqual(oSistemaConferiu('titulo', { ...base, titulo_suspenso: false }), [
      { texto: 'O título não está suspenso pela igreja', ok: true },
      { texto: 'O documento veio anexo', ok: true },
    ])
    assert.deepEqual(oSistemaConferiu('titulo', { ...base, titulo_suspenso: true })[0], {
      texto: 'O título está suspenso pela igreja: recuse o pedido',
      ok: false,
    })
    // o banco antigo, sem a informação: não fala da suspensão
    assert.deepEqual(oSistemaConferiu('titulo', base), [{ texto: 'O documento veio anexo', ok: true }])
  })
})

describe('a nota do sistema no cartão do nome da igreja (rodada 35: "Só a grafia: o acento de Cristã")', () => {
  it('só o acento', () => {
    assert.equal(soAGrafia('Comunidade Crista Renovo', 'Comunidade Cristã Renovo'), 'Só a grafia: o acento de "Cristã".')
    assert.equal(
      soAGrafia('Igreja Evangelica Crista', 'Igreja Evangélica Cristã'),
      'Só a grafia: os acentos de "Evangélica" e "Cristã".',
    )
    assert.equal(
      soAGrafia('Igreja Evangelica Crista Missao', 'Igreja Evangélica Cristã Missão'),
      'Só a grafia: os acentos de "Evangélica", "Cristã" e "Missão".',
    )
    // o acento que sai também é só a grafia
    assert.equal(soAGrafia('Comunidade Cristã', 'Comunidade Crista'), 'Só a grafia: o acento de "Crista".')
  })

  it('só as maiúsculas, ou as duas coisas', () => {
    assert.equal(soAGrafia('igreja vida nova', 'Igreja Vida Nova'), 'Só a grafia: as letras maiúsculas e minúsculas.')
    assert.equal(soAGrafia('igreja crista', 'Igreja Cristã'), 'Só a grafia: as letras maiúsculas e o acento de "Cristã".')
  })

  it('o nome que muda de verdade, o igual e o vazio: sem a nota', () => {
    assert.equal(soAGrafia('Igreja Vida Nova', 'Igreja Evangélica Vida Nova'), null)
    assert.equal(soAGrafia('Igreja Vida Nova', 'Igreja Vida Plena'), null)
    assert.equal(soAGrafia('Igreja Vida Nova', 'Igreja Vida Nova'), null)
    assert.equal(soAGrafia(null, 'Igreja Vida Nova'), null)
    assert.equal(soAGrafia('Igreja Vida Nova', null), null)
  })
})

describe('o valor para ler', () => {
  it('o CPF e o CNPJ com a pontuação; o vazio; o e-mail de hoje, que o pedido não guarda (S5-05)', () => {
    assert.equal(valorParaLer('cpf', '12345678909'), '123.456.789-09')
    assert.equal(valorParaLer('telefone', null), '(vazio)')
    assert.equal(valorParaLer('email', null), '(o de hoje não aparece aqui)')
    assert.equal(valorParaLer('email', 'novo@teste.local'), 'novo@teste.local')
  })
})

describe('o visor do documento: o PDF comprido (portão de 27/11/2026, menor 5)', () => {
  it('até 20 páginas, só o total; acima, quantas aparecem e o aviso', () => {
    assert.equal(PAGINAS_NO_VISOR, 20)
    assert.deepEqual(paginasDoVisor(1), { legenda: '1 página', aviso: null })
    assert.deepEqual(paginasDoVisor(20), { legenda: '20 páginas', aviso: null })
    assert.deepEqual(paginasDoVisor(34), {
      legenda: 'mostrando 20 de 34 páginas',
      aviso: 'Este PDF tem 34 páginas e aqui aparecem só as 20 primeiras. Se o dado não estiver nelas, recuse e peça o documento só com as páginas que mostram o dado.',
    })
  })
})

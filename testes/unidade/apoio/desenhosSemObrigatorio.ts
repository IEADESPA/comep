// Os jeitos de um obrigatório sair da credencial pelo editor (PROJETO.md, 4.5), para o teste do editor e o do banco
// conferirem a mesma lista. Desenhos de mentira, tirados dos modelos do sistema.
import { MODELO_PADRAO, MODELO_READEQUACAO, PRONTOS, prontoNoCartao, TAMANHOS, type ChaveObrigatorio, type Elemento, type ModeloCredencial, type TipoModelo } from '../../../src/utilitarios/modeloCredencial.ts'

/** O modelo com cada item passado pela função (null tira o item). */
export function mudar(m: ModeloCredencial, fn: (e: Elemento) => Elemento | null): ModeloCredencial {
  const novo = structuredClone(m)
  for (const lado of ['frente', 'verso'] as const) novo[lado].elementos = novo[lado].elementos.map(fn).filter((e) => e !== null)
  return novo
}

const no = (tipo: Elemento['tipo'], mudanca: object) => (e: Elemento) => (e.tipo === tipo ? ({ ...e, ...mudanca } as Elemento) : e)
/** muda os textos que têm o trecho (o nº está na frente e no rodapé do verso) */
const noTexto = (trecho: string, mudanca: object | ((texto: string) => object)) => (e: Elemento) =>
  e.tipo === 'texto' && e.texto.includes(trecho) ? ({ ...e, ...(typeof mudanca === 'function' ? mudanca(e.texto) : mudanca) } as Elemento) : e
const semLogo = (e: Elemento) => (e.tipo === 'imagem' && e.arquivo === 'logo' ? null : e)

export type Caso = { tipo: TipoModelo; desenho: ModeloCredencial; faltam: ChaveObrigatorio[] }

const padrao = (fn: (e: Elemento) => Elemento | null, ...faltam: ChaveObrigatorio[]): Caso => ({ tipo: 'padrao', desenho: mudar(MODELO_PADRAO, fn), faltam })
const readequacao = (fn: (e: Elemento) => Elemento | null, ...faltam: ChaveObrigatorio[]): Caso => ({ tipo: 'readequacao', desenho: mudar(MODELO_READEQUACAO, fn), faltam })

/** O que o editor e o banco recusam, pela mesma conta. */
export const RECUSADOS: Record<string, Caso> = {
  'o {nome} apagado do texto': padrao(noTexto('{nome}', { texto: 'Fulano' }), 'nome'),
  'o {numero} apagado na frente e no verso': padrao(noTexto('{numero}', (t) => ({ texto: t.replace('{numero}', '') })), 'numero'),
  'a {validade} apagada': padrao(noTexto('{validade}', { texto: '' }), 'validade'),
  'sem o QR Code': padrao((e) => (e.tipo === 'qr' ? null : e), 'qr'),
  'sem a foto': padrao((e) => (e.tipo === 'foto' ? null : e), 'foto'),
  'sem o símbolo do COMEP': padrao(semLogo, 'simbolo'),
  'outra imagem no lugar do símbolo': padrao(no('imagem', { arquivo: 'denominacao' }), 'simbolo'),
  'sem o nome do COMEP (a assinatura não conta)': padrao((e) => (e.tipo === 'texto' && e.texto === 'COMEP' ? null : e), 'comep'),
  'o cartão vazio': padrao(() => null, 'nome', 'numero', 'validade', 'qr', 'foto', 'comep', 'simbolo'),
  'o QR Code com 14,9 mm': padrao(no('qr', { w: 14.9, h: 25 }), 'qr'),
  'a foto com 17,9 mm de largura': padrao(no('foto', { w: 17.9 }), 'foto'),
  'a foto com 23,9 mm de altura': padrao(no('foto', { h: 23.9 }), 'foto'),
  'o símbolo com 4,9 mm': padrao(no('imagem', { w: 4.9 }), 'simbolo'),
  'a foto fora do cartão': padrao(no('foto', { x: 85.6 }), 'foto'),
  'o QR Code pela metade na borda': padrao(no('qr', { x: -12 }), 'qr'),
  'o QR Code girado para fora da borda': padrao(no('qr', { x: 0, rotacao: 45 }), 'qr'),
  'o nome transparente': padrao(noTexto('{nome}', { opacidade: 0 }), 'nome'),
  'o símbolo apagado como marca d’água': padrao(no('imagem', { opacidade: 0.5 }), 'simbolo'),
  'o nome com letra de 5,1 pt': padrao(noTexto('{nome}', { tamanho: 5.1 }), 'nome'),
  'o nome numa caixa estreita': padrao(noTexto('{nome}', { w: 12 }), 'nome'),
  'o nome numa caixa sem altura': padrao(noTexto('{nome}', { h: 0.2 }), 'nome'),
  'o nome empurrado para fora por um texto comprido': padrao(noTexto('{nome}', { texto: `${'x '.repeat(60)}{nome}` }), 'nome'),
  'o nome grande, sem a letra diminuir': padrao(noTexto('{nome}', { tamanho: 20, h: 8, encolher: false }), 'nome'),
  'a readequação sem a faixa': readequacao((e) => (e.tipo === 'faixa' ? null : e), 'faixa'),
  'a faixa com outro aviso': readequacao(no('faixa', { texto: 'Bem-vindo' }), 'faixa'),
  'a faixa fora do cartão': readequacao(no('faixa', { y: 53 }), 'faixa'),
  'a faixa fina como uma linha': readequacao(no('faixa', { h: 0.5 }), 'faixa'),
  'a readequação sem a foto e sem a faixa': readequacao((e) => (e.tipo === 'faixa' || e.tipo === 'foto' ? null : e), 'foto', 'faixa'),
}

const CRACHA = { ...MODELO_PADRAO.cartao, largura: TAMANHOS[1].largura, altura: TAMANHOS[1].altura }

/** O que os dois aceitam. */
export const ACEITOS: Record<string, { tipo: TipoModelo; desenho: ModeloCredencial }> = {
  ...Object.fromEntries(PRONTOS.map((p) => [`o pronto "${p.nome}"`, { tipo: 'grupo' as const, desenho: p.modelo }])),
  ...Object.fromEntries(PRONTOS.map((p) => [`o crachá em pé "${p.nome}"`, { tipo: 'grupo' as const, desenho: prontoNoCartao(p.modelo, CRACHA) }])),
  'o de readequação': { tipo: 'readequacao', desenho: MODELO_READEQUACAO },
  'o crachá em pé de readequação': { tipo: 'readequacao', desenho: prontoNoCartao(MODELO_READEQUACAO, CRACHA) },
  'a faixa antiga, gravada com a frase que saiu': { tipo: 'readequacao', desenho: mudar(MODELO_READEQUACAO, no('faixa', { texto: 'Em readequação · sem direito a voto' })) },
  'o padrão sem faixa nenhuma': { tipo: 'padrao', desenho: MODELO_PADRAO },
  'sem o tamanho do cartão (o modelo antigo)': { tipo: 'padrao', desenho: { versao: 1, frente: MODELO_PADRAO.frente, verso: MODELO_PADRAO.verso } as ModeloCredencial },
  'o QR Code com 15 mm e a foto com 18 × 24 mm, na beirada': {
    tipo: 'padrao',
    desenho: mudar(MODELO_PADRAO, (e) => (e.tipo === 'qr' ? { ...e, x: 0, y: 5.6, w: 15, h: 15 } : e.tipo === 'foto' ? { ...e, x: 0, w: 18, h: 24 } : e)),
  },
  'o nome e o nº na mesma linha': {
    tipo: 'padrao',
    desenho: mudar(MODELO_PADRAO, (e) => (e.tipo === 'texto' && e.texto === '{nome}' ? { ...e, texto: '{nome} · Nº {numero}' } : e.tipo === 'texto' && e.texto.includes('{numero}') ? null : e)),
  },
  'um nome a mais, fora do cartão, com o outro inteiro': {
    tipo: 'padrao',
    desenho: { ...MODELO_PADRAO, verso: { ...MODELO_PADRAO.verso, elementos: [...MODELO_PADRAO.verso.elementos, { ...MODELO_PADRAO.frente.elementos.find((e) => e.tipo === 'foto')!, id: 'foto-2', x: 85 }] } },
  },
  'a carteirinha maior': { tipo: 'padrao', desenho: { ...MODELO_PADRAO, cartao: { ...MODELO_PADRAO.cartao!, largura: TAMANHOS[2].largura, altura: TAMANHOS[2].altura } } },
}

// Os termos do sistema no texto que a pessoa lê. Decisão do presidente de 04/12/2026 (PR #71): "pastor presidente"
// virou "presidente da igreja" em todo texto visível. O comentário de código pode continuar dizendo "pastor presidente";
// a tela, a mensagem de erro e o aviso, não (M2 do portão da rodada 39, 08/12/2026).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../../src/', import.meta.url))

function arquivosDoSite(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
    const caminho = join(pasta, e.name)
    if (e.isDirectory()) return arquivosDoSite(caminho)
    return /\.(ts|tsx)$/.test(e.name) ? [caminho] : []
  })
}

/** O código sem os comentários (/* … *\/, {/* … *\/} e // até o fim da linha, fora de "http://"). */
function semComentarios(fonte: string): string {
  return fonte.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

describe('os termos do sistema no texto visível', () => {
  it('o tira-comentários guarda o texto e tira só o comentário', () => {
    const fonte = 'const a = "Ligar como presidente da igreja" // o pastor presidente\n/* pastor presidente */ <p>{/* x */}Oi</p>\nconst u = "https://x"'
    const limpo = semComentarios(fonte)
    assert.doesNotMatch(limpo, /pastor presidente/i)
    assert.match(limpo, /Ligar como presidente da igreja/)
    assert.match(limpo, /<p>\{ \}Oi<\/p>/)
    assert.match(limpo, /"https:\/\/x"/)
  })

  it('nenhum texto do site diz "pastor presidente" (é "presidente da igreja")', () => {
    const achados = arquivosDoSite(SRC).flatMap((arquivo) =>
      semComentarios(readFileSync(arquivo, 'utf8'))
        .split('\n')
        .filter((linha) => /pastor\s+presidente/i.test(linha))
        .map((linha) => `${arquivo.slice(SRC.length)}: ${linha.trim()}`),
    )
    assert.deepEqual(achados, [])
  })
})

// Monta um pedaço do aplicativo (com as telas em TSX) para os testes de unidade o usarem de verdade: o mesmo rolldown
// do Vite (no package.json, na faixa de versão que o Vite usa) junta os arquivos de src/ num módulo só, com o JSX e um
// import.meta.env de mentira. As bibliotecas (react, react-router, o Supabase) ficam de fora do módulo e vêm do
// node_modules, as mesmas que o teste importa.
// O módulo montado vai para node_modules/.tmp/testes-unidade (fora do Git), é importado de lá e apagado em seguida.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'rolldown'

const RAIZ = fileURLToPath(new URL('../../../', import.meta.url))
const PASTA = path.join(RAIZ, 'node_modules', '.tmp', 'testes-unidade')

/**
 * Junta o `codigo` (com os `import`/`export` de ./src/..., a partir da raiz do projeto) e o importa. `env` é o
 * import.meta.env que o aplicativo vê (as chaves do Supabase são de mentira).
 */
export async function montar<T>(nome: string, codigo: string, env: Record<string, string> = {}): Promise<T> {
  const entrada = path.join(RAIZ, `__entrada-${nome}__.tsx`)
  const resultado = await build({
    input: entrada,
    cwd: RAIZ,
    platform: 'node',
    write: false,
    logLevel: 'warn',
    // o que não é arquivo do projeto (react, react-router, @supabase/...) vem do node_modules
    external: (id) => !id.startsWith('.') && !path.isAbsolute(id) && !id.startsWith('\0'),
    plugins: [
      { name: 'entrada', resolveId: (id) => (id === entrada ? id : null), load: (id) => (id === entrada ? { code: codigo, moduleType: 'tsx' } : null) },
      { name: 'arquivos', load: (id) => (/\.css$/.test(id) ? '' : /\.(svg|png|jpe?g|webp)$/.test(id) ? 'export default "arquivo"' : null) },
    ],
    transform: { jsx: { runtime: 'automatic' }, define: { 'import.meta.env': JSON.stringify(env) } },
    output: { format: 'esm', codeSplitting: false },
  })
  mkdirSync(PASTA, { recursive: true })
  const arquivo = path.join(PASTA, `${nome}-${process.pid}-${Date.now()}.mjs`)
  writeFileSync(arquivo, resultado.output[0].code)
  try {
    return (await import(pathToFileURL(arquivo).href)) as T
  } finally {
    rmSync(arquivo, { force: true })
  }
}

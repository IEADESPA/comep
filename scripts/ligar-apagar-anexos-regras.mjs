// As regras do scripts/ligar-apagar-anexos.mjs, separadas para o teste (testes/unidade/apagarAnexos.test.ts).
// Aqui não se grava nada nem se chama o Supabase.
import { REF_PRODUCAO } from './ligar-avisos-regras.mjs'

export { REF_PRODUCAO, mascararSegredos } from './ligar-avisos-regras.mjs'

/** Uma vez por dia, às 06h30 UTC (03h30 em Parauapebas, America/Belem, sem horário de verão). */
export const AGENDA = '30 6 * * *'

/** O começo do nome da pasta temporária dos arquivos com o segredo (em os.tmpdir(), só da conta de quem roda). */
export const PREFIXO_DA_PASTA = 'comep-apagar-'

/** As opções da linha de comando. */
export function lerArgumentos(argv) {
  const valor = (nome) => argv.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3) ?? null
  const ref = valor('remote')
  return { ref, producao: ref === REF_PRODUCAO, lancamento: argv.includes('--e-o-lancamento') }
}

/** O que impede de começar (a mensagem), ou null se pode seguir. */
export function conferirArgumentos(a) {
  if (!a.ref || !/^[a-z0-9]{20}$/.test(a.ref)) {
    return 'Diga o projeto: node scripts/ligar-apagar-anexos.mjs --remote=<ref do projeto> (20 letras e números).'
  }
  if (a.producao && !a.lancamento) {
    return 'Este é o projeto da produção: a produção só no lançamento (docs/lancamento.md). No dia, rode com --e-o-lancamento.'
  }
  return null
}

/** As pastas temporárias que uma rodada anterior deixou para trás (caiu no meio): o script apaga antes de começar. */
export function sobrasDeQueda(nomes) {
  return nomes.filter((nome) => nome.startsWith(PREFIXO_DA_PASTA) && nome.length > PREFIXO_DA_PASTA.length)
}

// Liga a rotina que apaga o documento da correção 30 dias depois da resposta (LGPD; supabase/functions/apagar-anexos),
// sem mostrar nenhum segredo.
//
// Gera aqui, com o crypto do Node, o segredo da rotina (o cabeçalho x-comep-apagar, com 48 caracteres aleatórios). E
// guarda direto, sem passar pela tela:
//   - nos Secrets das Edge Functions: APAGAR_SEGREDO;
//   - no Vault do banco: apagar_anexos_segredo (o Cron lê dali), e agenda a rotina uma vez por dia (03h30 em
//     Parauapebas).
// Rodar de novo troca o segredo e reagenda (o nome do agendamento é o mesmo): não estraga nada.
//
// Uso, na pasta do projeto, com o Supabase CLI já logado, DEPOIS de publicar a função:
//   npx supabase functions deploy apagar-anexos --remote=<ref do projeto>
//   node scripts/ligar-apagar-anexos.mjs --remote=<ref do projeto>
// Trava: a produção só no lançamento (pede --e-o-lancamento e a confirmação digitada).
// O segredo passa por dois arquivos temporários (o CLI só lê os Secrets e o SQL de arquivo), numa pasta da conta de
// quem roda, apagada no fim, também no Ctrl+C; as sobras de uma rodada que caiu no meio são apagadas antes de começar.
// Se o CLI falhar, a última linha da saída diz o passo e o resumo do erro, sem o segredo.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import {
  AGENDA,
  conferirArgumentos,
  lerArgumentos,
  PREFIXO_DA_PASTA,
  resumoDoErro,
  sobrasDeQueda,
} from './ligar-apagar-anexos-regras.mjs'

const args = lerArgumentos(process.argv.slice(2))
const erro = conferirArgumentos(args)
if (erro) {
  console.error(erro)
  process.exit(1)
}
const { ref } = args

/** A confirmação digitada: sem ela (ou sem quem digite), nada é gravado. */
async function confirmar(pergunta, palavra) {
  if (!process.stdin.isTTY) return false
  const leitor = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return (await leitor.question(`${pergunta}\nPara seguir, digite ${palavra}: `)).trim() === palavra
  } finally {
    leitor.close()
  }
}

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
// no Windows o npx é um .cmd e roda pelo shell: o caminho do arquivo vai entre aspas
const arquivo = (caminho) => (process.platform === 'win32' ? `"${caminho}"` : caminho)
/**
 * Roda o Supabase CLI. Se falhar, para com o passo e o resumo do erro (sem o erro cru). O --output-format json faz o CLI
 * escrever o erro num formato só, na saída, em qualquer terminal.
 */
function rodar(parametros, segredos) {
  try {
    execFileSync(npx, [...parametros, '--output-format', 'json'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    })
  } catch (e) {
    throw new Error(`O passo "supabase ${parametros[1]} ${parametros[2]}" falhou: ${resumoDoErro(e.stdout ?? '', segredos)}`)
  }
}

for (const sobra of sobrasDeQueda(readdirSync(tmpdir()))) {
  rmSync(join(tmpdir(), sobra), { recursive: true, force: true })
  console.log(`· sobra de uma rodada anterior apagada (${sobra})`)
}

if (args.producao && !(await confirmar(`Isto liga a rotina de apagar os documentos na PRODUÇÃO (${ref}).`, 'LANÇAMENTO'))) {
  console.error('Nada foi gravado.')
  process.exit(1)
}

const segredo = randomBytes(36).toString('base64url')
if (segredo.length !== 48) throw new Error('O segredo saiu com o tamanho errado: nada foi gravado.')

const pasta = mkdtempSync(join(tmpdir(), PREFIXO_DA_PASTA))
for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sinal, () => {
    rmSync(pasta, { recursive: true, force: true })
    console.error('Parado no meio: os arquivos temporários foram apagados. Confira o projeto antes de rodar de novo.')
    process.exit(130)
  })
}
const segredos = [segredo]
let falha = ''
try {
  // 1. O Secret da Edge Function (por arquivo, para o valor não ir na linha de comando)
  const env = join(pasta, 'segredo.env')
  writeFileSync(env, `APAGAR_SEGREDO=${segredo}\n`, { mode: 0o600 })
  rodar(['supabase', 'secrets', 'set', `--remote=${ref}`, '--env-file', arquivo(env), '--yes'], segredos)
  console.log('· Secret da Edge Function gravado (APAGAR_SEGREDO)')

  // 2. O Vault e o Cron (o Cron manda o segredo no cabeçalho, lido do Vault)
  const sql = join(pasta, 'cron.sql')
  writeFileSync(
    sql,
    `create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
do $$
declare v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'apagar_anexos_segredo';
  if v_id is null then
    perform vault.create_secret('${segredo}', 'apagar_anexos_segredo', 'Cabeçalho x-comep-apagar da função apagar-anexos');
  else
    perform vault.update_secret(v_id, '${segredo}');
  end if;
end $$;
select cron.schedule('apagar-anexos', '${AGENDA}', $cron$
  select net.http_post(
    url := 'https://${ref}.supabase.co/functions/v1/apagar-anexos',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-comep-apagar', (select decrypted_secret from vault.decrypted_secrets where name = 'apagar_anexos_segredo')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$cron$);
`,
    { mode: 0o600 },
  )
  rodar(['supabase', 'db', 'query', `--remote=${ref}`, '--file', arquivo(sql), '--yes'], segredos)
  console.log('· segredo no Vault (apagar_anexos_segredo) e a rotina agendada uma vez por dia (03h30 em Parauapebas)')
} catch (e) {
  falha = e instanceof Error ? e.message : String(e)
} finally {
  rmSync(pasta, { recursive: true, force: true })
  console.log('· arquivos temporários apagados')
}
// a falha fica na última linha da saída, sem a pilha do Node
if (falha) {
  console.error(falha)
  process.exit(1)
}

console.log(`
Pronto. Para conferir na hora (sem esperar a madrugada), rode a rotina uma vez pelo SQL Editor do projeto:
  select net.http_post(url := 'https://${ref}.supabase.co/functions/v1/apagar-anexos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-comep-apagar',
      (select decrypted_secret from vault.decrypted_secrets where name = 'apagar_anexos_segredo')),
    body := '{}'::jsonb);
  e veja a resposta em net._http_response (apagados, marcados, recusados e lotes_com_falha).`)

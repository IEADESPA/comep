// Banco PostgreSQL de teste que roda dentro do Node (PGlite), sem Docker e sem internet.
// Aplica as mesmas migrações de supabase/migrations e imita o mínimo do Supabase
// (papéis anon/authenticated, tabelas auth.users e auth.sessions e as funções auth.uid() e auth.jwt()).
// Serve para testar as regras de acesso (RLS) antes de cada publicação.
// A conferência final continua sendo no projeto Supabase de teste.

import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const PASTA_MIGRACOES = join(import.meta.dirname, '..', '..', 'supabase', 'migrations')

const IMITACAO_SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;

  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (
    id                 uuid primary key default gen_random_uuid(),
    email              text,
    encrypted_password text,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at         timestamptz default now(),
    last_sign_in_at    timestamptz,
    updated_at         timestamptz
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  create function auth.jwt() returns jsonb language sql stable as $$
    select nullif(current_setting('request.jwt.claims', true), '')::jsonb
  $$;
  grant execute on function auth.jwt() to anon, authenticated, service_role;
  -- Sessões abertas (a troca de senha por código encerra as sessões do login)
  create table auth.sessions (
    id           uuid primary key default gen_random_uuid(),
    user_id      uuid not null,
    created_at   timestamptz default now(),
    refreshed_at timestamp, -- sem fuso, em UTC (como no Supabase)
    user_agent   text,
    ip           inet
  );
  create table auth.refresh_tokens (
    id         bigserial primary key,
    user_id    varchar(255),
    token      varchar(255),
    session_id uuid references auth.sessions (id) on delete cascade
  );
  -- As chaves de acesso (a digital): a chave e a marca de como a sessão entrou (#99)
  create table auth.webauthn_credentials (
    id            uuid primary key default gen_random_uuid(),
    user_id       uuid not null references auth.users (id) on delete cascade,
    friendly_name text not null default '',
    created_at    timestamptz not null default now(),
    last_used_at  timestamptz
  );
  create table auth.mfa_amr_claims (
    id                    uuid primary key default gen_random_uuid(),
    session_id            uuid not null references auth.sessions (id) on delete cascade,
    authentication_method text not null,
    created_at            timestamptz not null default now(),
    updated_at            timestamptz not null default now(),
    unique (session_id, authentication_method)
  );

  -- Extensões no esquema "extensions", como no Supabase
  create schema extensions;
  create extension pgcrypto with schema extensions;

  -- Storage (arquivos): o mínimo para testar as regras de acesso às pastas
  create schema storage;
  grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (
    id                 text primary key,
    name               text not null,
    public             boolean default false,
    file_size_limit    bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id         uuid primary key default gen_random_uuid(),
    bucket_id  text references storage.buckets (id),
    name       text not null,
    owner      uuid default auth.uid(),
    created_at timestamptz default now()
  );
  alter table storage.objects enable row level security;
  grant select on storage.buckets to anon, authenticated;
  grant all on storage.objects to anon, authenticated;
  create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
  declare _parts text[];
  begin
    select string_to_array(name, '/') into _parts;
    return _parts[1:array_length(_parts, 1) - 1];
  end
  $$;
`

const MIGRACOES = readdirSync(PASTA_MIGRACOES)
  .filter((arquivo) => arquivo.endsWith('.sql'))
  .sort()

/** A migração que põe o banco no fuso de Parauapebas (alter database ... set timezone to 'America/Belem'). */
const MIGRACAO_DO_FUSO = '20261112210000'

/** O dia de hoje em Parauapebas (AAAA-MM-DD), o mesmo `current_date` do banco: das 21h à meia-noite, o UTC já é amanhã. */
export function hojeEmBelem(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })
}

/**
 * Um cadastro de muito tempo atrás (`associados.criado_em`), para os testes que geram cobranças. Aqui a cobrança vem
 * liberada "desde sempre" (em `criarBanco`), e quem é cadastrado depois da liberação paga só a partir do cadastro (a
 * pergunta 4, decisão do presidente de 09/12/2026): o associado criado "agora" perderia as mensalidades de antes de
 * hoje, e o teste dependeria do dia em que roda. Não use em quem entra na conta das faltas às assembleias, que também
 * começa no cadastro (`interno.faltas_seguidas`).
 */
export const CADASTRADO_HA_TEMPO = '2000-01-01 10:00:00-03'

async function aplicar(db: PGlite, arquivo: string): Promise<void> {
  try {
    await db.exec(readFileSync(join(PASTA_MIGRACOES, arquivo), 'utf8'))
  } catch (erro) {
    throw new Error(`Falha ao aplicar a migração ${arquivo}: ${(erro as Error).message}`)
  }
  // O `alter database ... set timezone` só vale nas conexões novas (na produção, todas as de depois dela), e o PGlite tem
  // uma conexão só, aberta antes: a sessão passa para Belém aqui, e as migrações seguintes e os testes rodam como na
  // produção. Sem isso, o current_date seria o de UTC, e das 21h à meia-noite de Belém ele já é o dia seguinte.
  // (O criarBanco já abre a sessão em Belém; esta linha fica para quem aplicar a migração do fuso à parte.)
  if (arquivo.startsWith(MIGRACAO_DO_FUSO)) await db.exec(`set timezone to 'America/Belem'`)
}

/**
 * O banco com todas as migrações. Com `antesDe` (o começo do nome de uma migração, ex.: '20261123140000'), para antes
 * dela: serve para provar o que acontece com os dados que já existiam quando a correção chega (aplicarMigracao).
 */
export async function criarBanco(opcoes: { antesDe?: string } = {}): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(IMITACAO_SUPABASE)
  // Em Belém desde a primeira migração: as de antes da do fuso também calculam "hoje" (a 20261112173735 abre as contas
  // no começo do exercício de hoje). Na produção elas rodaram uma vez, em novembro de 2026; aqui rodam a cada teste, e
  // em UTC, das 21h à meia-noite de 31/03, as contas nasciam em 01/04 e o lançamento de hoje ficava antes do início
  // delas (31 testes do Financeiro falhavam).
  await db.exec(`set timezone to 'America/Belem'`)
  for (const arquivo of MIGRACOES) {
    if (opcoes.antesDe && arquivo >= opcoes.antesDe) break
    await aplicar(db, arquivo)
  }
  // A regularização das igrejas suspende a igreja que não mandou os documentos: desde as regras de 26/11/2026, ela tem
  // 30 dias contados da ativação (antes, até o fim da transição). Os testes antigos criam igrejas sem documentos, direto
  // na tabela: aqui elas nascem "ativadas" num dia que não chega (só nos testes), para eles não quebrarem com a
  // passagem do tempo. Quem testa os prazos (regras_regularizacao.test.ts) tira esse padrão ou põe a data que precisa.
  await db.exec(`
    do $$
    begin
      if exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'igrejas' and column_name = 'ativada_em') then
        alter table public.igrejas alter column ativada_em set default '2999-12-31';
      end if;
      if exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'config_igrejas' and column_name = 'transicao_ate') then
        update public.config_igrejas set transicao_ate = '2999-12-31';
      end if;
    end;
    $$`)
  // A carga inicial (26/11/2026) fecha o "Cadastrar ministro" depois de 10/12/2026, e os testes antigos cadastram
  // ministros direto: aqui ela fica aberta. O carga_inicial.test.ts muda a data quando precisa.
  await db.exec(`do $$ begin
    if to_regclass('public.config_carga_inicial') is not null then
      update public.config_carga_inicial set termina_em = '2999-12-31';
    end if;
  end $$`)
  // A cobrança espera a liberação depois da AGO (decisão do presidente de 07/12/2026): na produção, sem
  // ela, nada é gerado, nem pelo botão. Os testes antigos geram pelo botão: aqui ela vem liberada "desde sempre", como no
  // comep-teste. O cobranca_automatica.test.ts volta à nula da produção ou põe o dia que precisa.
  await db.exec(`do $$ begin
    if exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'config_financeiro' and column_name = 'cobranca_automatica_desde') then
      update public.config_financeiro set cobranca_automatica_desde = '2000-01-01' where id;
    end if;
  end $$`)
  // Liberada, só o valor com a data da assembleia e a ata é cobrado (o M1 da #144): os valores do começo, que vêm sem
  // elas, ganham as de mentira, como no comep-teste. O teste que lança um valor e espera a cobrança dele informa as suas.
  await db.exec(`do $$ begin
    if to_regprocedure('interno.tem_assembleia(date, text)') is not null then
      update public.valores_contribuicao v set aprovado_em_assembleia = '2026-03-21', ata = 'Ata de teste (de mentira)'
      where not interno.tem_assembleia(v.aprovado_em_assembleia, v.ata);
    end if;
  end $$`)
  return db
}

/**
 * As cobranças de um exercício inteiro, como a rotina as geraria em 1º de abril dele: nada nasce vencido (a #144), então o
 * "Gerar agora" de hoje já não gera os meses que venceram. Para os testes que precisam de mensalidades do passado.
 */
export async function gerarDesdeAbril(db: PGlite, exercicio: number): Promise<number> {
  const r = await db.query<{ n: number }>(
    `select coalesce(sum(interno.gerar_cobrancas_pessoa(a.pessoa_id, $1, make_date($1, 4, 1))), 0)::int as n
       from (select pessoa_id from public.associados where arquivado_em is null and situacao = 'ativo' order by numero_registro) a`,
    [exercicio],
  )
  // o dia em que nasceram também é o de 1º de abril: dele sai o vencimento do mês que a rotina perdeu na virada
  await db.query('update public.cobrancas set criado_em = make_date($1, 4, 1) where exercicio = $1 and criado_em > make_date($1, 4, 1)', [exercicio])
  return r.rows[0].n
}

/** Aplica uma migração num banco criado com `antesDe` (pelo começo do nome; tem de existir uma só). */
export async function aplicarMigracao(db: PGlite, comecoDoNome: string): Promise<void> {
  const achadas = MIGRACOES.filter((arquivo) => arquivo.startsWith(comecoDoNome))
  if (achadas.length !== 1) throw new Error(`Migração "${comecoDoNome}": ${achadas.length} arquivos com esse começo.`)
  await aplicar(db, achadas[0])
}

/**
 * Simula alguém criando login no app (com metadados extras, ex.: código de acesso), já com uma sessão aberta, de mesmo id
 * do usuário (a que o `como` usa). Devolve o id do usuário.
 */
export async function criarUsuario(
  db: PGlite,
  email: string,
  nome?: string,
  extras: Record<string, string> = {},
): Promise<string> {
  const resultado = await db.query<{ id: string }>(
    'insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id',
    [email, JSON.stringify({ ...(nome ? { nome } : {}), ...extras })],
  )
  await db.query('insert into auth.sessions (id, user_id) values ($1, $1)', [resultado.rows[0].id])
  return resultado.rows[0].id
}

/** Dá um perfil direto pelo dono do banco (como no primeiro acesso, pelo SQL Editor). */
export async function darPerfil(db: PGlite, usuarioId: string, perfil: string): Promise<void> {
  await db.query(
    `insert into public.perfis_acesso (pessoa_id, perfil)
     select id, $2::public.perfil_acesso from public.pessoas where usuario_id = $1`,
    [usuarioId, perfil],
  )
}

/**
 * Roda as consultas como um usuário logado no app (ou como visitante, se usuarioId = null). `sessao`: a sessão que o token traz;
 * sem dizer, é a que o criarUsuario abriu. `entrou`: como ela foi aberta, no "amr" do token (a senha, se não disser).
 */
export async function como<T>(db: PGlite, usuarioId: string | null, acao: () => Promise<T>, sessao: string | null = usuarioId, entrou = 'password'): Promise<T> {
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)", [
    usuarioId ?? '',
    usuarioId ? JSON.stringify({ sub: usuarioId, ...(sessao ? { session_id: sessao, amr: [{ method: entrou, timestamp: 0 }] } : {}) }) : '',
  ])
  await db.exec(usuarioId ? 'set role authenticated' : 'set role anon')
  try {
    return await acao()
  } finally {
    await db.exec('reset role')
    await db.query("select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false)")
  }
}

/** Confere o código de erro do PostgreSQL (ex.: 42501 = sem permissão). */
export function erroComCodigo(codigo: string) {
  return (erro: unknown) => (erro as { code?: string }).code === codigo
}

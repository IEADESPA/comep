// As respostas de erro das funções do banco (issue #203). Rodar: npm test
//
// A regra: quem não tem permissão recebe a mesma resposta (o código e o texto), seja qual for o registro pedido; quem
// tem continua recebendo a de sempre ("não encontrado", "já foi cancelado" etc.). Na função nova, a conferência de quem
// pode vem antes das outras.
//
// A varredura: põe uma linha de mentira em cada tabela de `public` com id (uma para cada situação que ela aceita) e chama
// toda função de `public` que o login executa e que recebe um id (num uuid, numa lista de uuid ou num jsonb), com o id das
// linhas das tabelas que a função cita e com um id ao acaso. Para cada pessoa:
//   . a conta comum e o login sem cadastro não têm permissão em nada: as duas respostas têm de ser iguais, sempre;
//   . quem tem perfil: se uma das duas respostas é "sem permissão" (42501), a outra é igual.
// O que foge disso de propósito está em DE_TODOS e em QUEM_PODE, com o motivo.
//
// A função que confere outra coisa antes do registro pede o argumento ou a linha certa: ponha em ARGUMENTOS ou em VALORES.
// Os testes do fim conferem que quem pode continua recebendo a resposta de sempre.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

const PERFIS = ['ministro', 'presidente_igreja', 'secretaria', 'tesouraria', 'presidencia', 'admin_tecnico', 'conselho_fiscal']

/** O registro é público para quem chama: a resposta pode dizer se ele existe. */
const DE_TODOS: Record<string, string> = {
  aceitar_termo: 'o termo de uso é de todos os que entram no sistema',
  inscrever_no_evento: 'o evento publicado está no site, com o id (eventos_publicos)',
}

/** Quem faz aquela ação (e por isso recebe a resposta de sempre), mas não em todo registro. */
const QUEM_PODE: Record<string, { quem: string[]; motivo: string }> = {
  convocar_encontro: { quem: ['secretaria'], motivo: 'convoca as reuniões; a assembleia é do presidente' },
  cancelar_encontro: { quem: ['secretaria'], motivo: 'cancela as reuniões; a assembleia é do presidente' },
  devolver_balanco: { quem: ['presidencia', 'conselho_fiscal'], motivo: 'cada um devolve no seu passo do balanço' },
  cancelar_inscricao: { quem: ['tesouraria'], motivo: 'cancela a inscrição paga; a outra é da secretaria' },
  gerar_codigo_acesso: { quem: ['secretaria', 'admin_tecnico'], motivo: 'geram o código de qualquer pessoa, menos o de quem é da diretoria, que é da presidência' },
  liberar_digital: { quem: ['secretaria'], motivo: 'libera a digital de qualquer pessoa, menos a de quem é da diretoria, que é da presidência' },
  acrescentar_cargos: { quem: ['secretaria', 'presidencia'], motivo: 'acrescentam na ata de qualquer igreja; sem a ata, a resposta é a de todos' },
  registrar_desligamento: { quem: ['secretaria'], motivo: 'o desligamento de quem é da diretoria é da presidência' },
  preparar_ligacao: { quem: ['secretaria'], motivo: 'liga a conta de qualquer cadastro, menos o de quem é da diretoria, que é da presidência' },
  desistir_ligacao: { quem: ['secretaria'], motivo: 'desiste da ligação de qualquer cadastro, menos o de quem é da diretoria, que é da presidência' },
}

/** O argumento que a função confere antes de olhar o registro (os outros levam um valor qualquer do tipo). */
const ARGUMENTOS: Record<string, Record<string, string>> = {
  assinar_ata: { p_como: `'secretario'` },
  informar_pagamento: { p_comprovante: 'null::text' },
}

/** O valor certo de uma coluna, para a função chegar ao registro (as outras levam um valor qualquer do tipo). */
const VALORES: Record<string, Record<string, unknown>> = {
  // o balanço do exercício futuro fecharia o período de hoje para os pagamentos
  balancos: { exercicio: 2019 },
  credencial_modelos: { tipo: 'exclusivo' },
}

type Coluna = { tabela: string; coluna: string; tipo: string; obrigatoria: boolean; padrao: boolean; valores: string[] | null; aponta: string | null }
type Funcao = { nome: string; assinatura: string; tipos: string[]; nomes: string[]; corpos: string }
type Consulta = { nome: string; assinatura: string; sql: string; linhas: string[] }

describe('as respostas de erro das funções (#203)', () => {
  let db: PGlite
  const quem: Record<string, string> = {}
  /** Os ids das linhas de mentira de cada tabela (o primeiro é o que as outras tabelas apontam). */
  const linhas = new Map<string, string[]>()
  let consultas: Consulta[] = []
  let igrejaDoPresidente: string

  const todas = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows

  /** Uma linha em cada tabela com id, por situação. As travas do banco saem do caminho (só neste banco de teste). */
  async function povoar() {
    const colunas = await todas<Coluna>(`
      select c.relname as tabela, a.attname as coluna, format_type(a.atttypid, null) as tipo, a.attnotnull as obrigatoria,
             a.atthasdef as padrao,
             case when t.typtype = 'e' then array(select enumlabel::text from pg_enum e where e.enumtypid = t.oid order by enumsortorder)
                  when a.attname = 'situacao' then (
                    select array(select m[1] from regexp_matches(pg_get_constraintdef(k.oid), '''(\\w+)''::text', 'g') m)
                    from pg_constraint k where k.conrelid = c.oid and k.contype = 'c' and k.conkey = array[a.attnum] limit 1)
             end as valores,
             (select f.relname::text from pg_constraint k join pg_class f on f.oid = k.confrelid
              where k.conrelid = c.oid and k.contype = 'f' and k.conkey = array[a.attnum] and f.relnamespace = c.relnamespace limit 1) as aponta
      from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
      join pg_type t on t.oid = a.atttypid
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      order by c.relname, a.attnum`)
    const tabelas = new Map<string, Coluna[]>()
    for (const c of colunas) tabelas.set(c.tabela, [...(tabelas.get(c.tabela) ?? []), c])
    for (const [t, cs] of tabelas) if (!cs.some((c) => c.coluna === 'id' && c.tipo === 'uuid')) tabelas.delete(t)

    let n = 0
    const novoId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
    for (const [t, cs] of tabelas) linhas.set(t, (cs.find((c) => c.coluna === 'situacao')?.valores ?? ['']).map(novoId))

    await db.exec(`
      do $$ declare k record; begin
        for k in select conrelid::regclass as t, conname from pg_constraint
                 where contype in ('c', 'u') and connamespace = 'public'::regnamespace loop
          execute format('alter table %s drop constraint %I cascade', k.t, k.conname);
        end loop;
        for k in select i.indexrelid::regclass as t from pg_index i join pg_class c on c.oid = i.indrelid
                 where c.relnamespace = 'public'::regnamespace and i.indisunique
                   and not exists (select 1 from pg_constraint x where x.conindid = i.indexrelid) loop
          execute format('drop index %s', k.t);
        end loop;
      end $$;
      set session_replication_role = replica;`)
    for (const [t, cs] of tabelas) {
      const situacoes = cs.find((c) => c.coluna === 'situacao')?.valores ?? ['']
      for (const [i, situacao] of situacoes.entries()) {
        const valor = (c: Coluna): unknown => {
          const alvo = c.aponta ? linhas.get(c.aponta) : undefined
          if (c.coluna === 'id') return linhas.get(t)![i]
          if (c.coluna === 'situacao' && situacao) return situacao
          if (VALORES[t]?.[c.coluna] !== undefined) return VALORES[t][c.coluna]
          if (alvo) return alvo[0]
          if (!c.obrigatoria || c.padrao) return undefined
          if (c.valores?.length) return c.valores[0]
          if (c.tipo === 'uuid') return crypto.randomUUID()
          if (c.tipo.endsWith('[]')) return '{}'
          if (/^(integer|bigint|smallint|numeric)$/.test(c.tipo)) return 5000 + ++n
          if (c.tipo === 'date') return '2999-01-10'
          if (c.tipo.startsWith('timestamp')) return '2999-01-10 10:00:00-03'
          if (c.tipo === 'boolean') return false
          if (c.tipo === 'jsonb') return '{}'
          return `De mentira ${++n}`
        }
        const uso = cs.map((c) => ({ c, v: valor(c) })).filter((x) => x.v !== undefined)
        await db.query(
          `insert into public.${t} (${uso.map((x) => x.c.coluna).join(', ')}) values (${uso.map((x, k) => `$${k + 1}::${x.c.tipo}`).join(', ')})`,
          uso.map((x) => x.v),
        )
      }
    }
    await db.exec('set session_replication_role = origin')
  }

  /** As chamadas de cada função: um argumento de id por vez, com os outros ids vazios e, depois, ao acaso. */
  async function montar() {
    const funcoes = await todas<Funcao>(`
      select p.proname as nome, p.oid::regprocedure::text as assinatura, coalesce(p.proargnames[1:p.pronargs]::text[], '{}') as nomes,
             array(select format_type(t, null) from unnest(p.proargtypes) with ordinality x(t, n) order by n) as tipos,
             (with recursive chamadas(oid, nivel) as (
                select p.oid, 0
                union
                select q.oid, c.nivel + 1 from chamadas c join pg_proc f on f.oid = c.oid
                join pg_proc q on q.pronamespace = 'interno'::regnamespace and f.prosrc ~ ('interno\\.' || q.proname || '\\M')
                where c.nivel < 2)
              select string_agg(distinct f.prosrc, ' ') from chamadas c join pg_proc f on f.oid = c.oid) as corpos
      from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
        and has_function_privilege('authenticated', p.oid, 'execute')
        and p.proargtypes::regtype[] && array['uuid', 'uuid[]', 'jsonb']::regtype[]
      order by 1, 2`)
    const enums = new Map(
      (await todas<{ tipo: string; valor: string }>(`
        select format_type(t.oid, null) as tipo, (select enumlabel::text from pg_enum e where e.enumtypid = t.oid order by enumsortorder limit 1) as valor
        from pg_type t where t.typtype = 'e'`)).map((e) => [e.tipo, e.valor]),
    )
    const feitas = new Map<string, Consulta>()
    for (const f of funcoes) {
      const citadas = [...new Set([...f.corpos.matchAll(/public\.(\w+)/g)].map((m) => m[1]))].flatMap((t) => linhas.get(t) ?? [])
      const chaves = [...new Set([...f.corpos.matchAll(/->>?\s*'(id|\w+_id)'/g)].map((m) => m[1]))].slice(0, 40)
      const deId = f.tipos.flatMap((t, i) => (/^(uuid(\[\])?|jsonb)$/.test(t) ? [i] : []))
      for (const alvo of deId) {
        for (const outro of ['null::uuid', '$2::uuid']) {
          const argumento = (tipo: string, i: number): string => {
            const certo = ARGUMENTOS[f.nome]?.[f.nomes[i]]
            if (certo) return certo
            if (tipo === 'uuid') return i === alvo ? '$1' : outro
            if (tipo === 'uuid[]') return i === alvo ? 'array[$1]' : 'array[]::uuid[]'
            if (tipo === 'jsonb') return `jsonb_build_object(${(i === alvo ? chaves : []).map((c) => `'${c}', $1`).join(', ')})`
            if (enums.has(tipo)) return `'${enums.get(tipo)}'::${tipo}`
            if (/^(integer|bigint|smallint|numeric)$/.test(tipo)) return `1::${tipo}`
            if (tipo === 'date') return 'current_date'
            if (tipo === 'boolean') return 'true'
            if (tipo === 'text') return `'Texto de teste'`
            if (tipo === 'text[]') return `array['Texto de teste']`
            return `null::${tipo}`
          }
          const args = f.tipos.map(argumento).join(', ')
          const sql = `select string_agg(x::text, '|') from public.${f.nome}(${args}) x where $1::uuid is not null and $2::uuid is not null`
          if (args.includes('$1')) feitas.set(sql, { nome: f.nome, assinatura: f.assinatura, sql, linhas: citadas })
        }
      }
    }
    consultas = [...feitas.values()]
  }

  before(async () => {
    db = await criarBanco()
    quem.comum = await criarUsuario(db, 'comum@respostas.local', 'Conta Comum Fictícia')
    quem.semCadastro = await criarUsuario(db, 'sem.cadastro@respostas.local', 'Login sem Cadastro Fictício')
    await db.query('update public.pessoas set arquivado_em = now() where usuario_id = $1', [quem.semCadastro])
    for (const perfil of PERFIS) {
      quem[perfil] = await criarUsuario(db, `${perfil}@respostas.local`, `Perfil ${perfil} Fictício`)
      await darPerfil(db, quem[perfil], perfil)
    }
    // o presidente de uma igreja regular, antes das linhas de mentira (que tiram as travas do banco)
    const [denominacao] = await todas<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação das Respostas (fictícia)') returning id")
    const [bairro] = await todas<{ id: string }>("insert into public.bairros (nome) values ('Bairro das Respostas (fictício)') returning id")
    const [igreja] = await todas<{ id: string }>(
      `insert into public.igrejas (nome, sigla, denominacao_id, bairro_id, natureza_juridica, cnpj)
       values ('Igreja das Respostas (fictícia)', 'IRF', $1, $2, 'organizacao_religiosa', '11335577000170') returning id`,
      [denominacao.id, bairro.id],
    )
    quem.presidente = await criarUsuario(db, 'presidente@respostas.local', 'Presidente de Igreja Fictício')
    const [pessoa] = await todas<{ id: string }>('select id from public.pessoas where usuario_id = $1', [quem.presidente])
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa.id])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, true)', [pessoa.id, igreja.id])
    igrejaDoPresidente = igreja.id
    await povoar()
    await montar()
    // chama e desfaz: devolve o código e o texto do erro, ou o que a função respondeu (sem o próprio id)
    await db.exec(`
      create schema sonda;
      grant usage on schema sonda to authenticated;
      create function sonda.chamar(p_sql text, p_ids uuid[]) returns table (n integer, resposta text) language plpgsql as $$
      declare v text;
      begin
        for n in 1 .. cardinality(p_ids) loop
          begin
            execute p_sql into v using p_ids[n], gen_random_uuid();
            raise exception using errcode = 'ZZ999', message = coalesce(v, '(nada)');
          exception when others then
            resposta := replace(case sqlstate when 'ZZ999' then 'respondeu' else sqlstate end || ': ' || sqlerrm, p_ids[n]::text, '<id>');
          end;
          return next;
        end loop;
      end $$;`)
  })

  /** A resposta ao id ao acaso e as das linhas que existem, em cada chamada. */
  async function varrer(usuario: string) {
    const saida: { nome: string; assinatura: string; aoAcaso: string; existentes: Set<string> }[] = []
    for (const c of consultas) {
      const ids = [crypto.randomUUID(), ...c.linhas]
      const r = await como(db, usuario, () => db.query<{ resposta: string }>('select resposta from sonda.chamar($1, $2::uuid[]) order by n', [c.sql, ids]))
      const [aoAcaso, ...existentes] = r.rows.map((x) => x.resposta)
      saida.push({ nome: c.nome, assinatura: c.assinatura, aoAcaso, existentes: new Set(existentes) })
    }
    return saida
  }

  it('o controle: a varredura tem linhas em todas as tabelas e chama as funções', () => {
    assert.ok(linhas.size >= 80, `só ${linhas.size} tabelas com linha`)
    const chamadas = new Set(consultas.filter((c) => c.linhas.length).map((c) => c.assinatura))
    // em 22/12/2026, 181 funções com algum id entre os argumentos
    assert.ok(chamadas.size >= 160, `só ${chamadas.size} funções chamadas`)
  })

  for (const [nome, descricao] of [
    ['comum', 'a conta comum'],
    ['semCadastro', 'o login sem cadastro'],
  ]) {
    it(`${descricao}: a resposta é a mesma para o registro que existe e o que não existe`, async () => {
      const respostas = await varrer(quem[nome])
      const diferentes = respostas
        .filter((r) => !DE_TODOS[r.nome])
        .flatMap((r) => [...r.existentes].filter((e) => e !== r.aoAcaso).map((e) => `${r.assinatura}: existe "${e}" x não existe "${r.aoAcaso}"`))
      assert.deepEqual([...new Set(diferentes)], [])
      // a varredura chega às funções: a maioria recusa por permissão (em 22/12/2026, 159 das 181)
      const recusadas = new Set(respostas.filter((r) => r.aoAcaso.startsWith('42501')).map((r) => r.assinatura))
      assert.ok(recusadas.size >= 140, `só ${recusadas.size} funções recusaram por permissão`)
    })
  }

  for (const perfil of [...PERFIS, 'presidente']) {
    it(`${perfil === 'presidente' ? 'o presidente de uma igreja' : `o perfil ${perfil}`}: sem permissão num registro, a resposta é a mesma para o que não existe`, async () => {
      const diferentes = (await varrer(quem[perfil]))
        .filter((r) => !DE_TODOS[r.nome] && !QUEM_PODE[r.nome]?.quem.includes(perfil))
        .flatMap((r) =>
          [...r.existentes].filter((e) => e !== r.aoAcaso && [e, r.aoAcaso].some((x) => x.startsWith('42501'))).map((e) => `${r.assinatura}: existe "${e}" x não existe "${r.aoAcaso}"`),
        )
      assert.deepEqual([...new Set(diferentes)], [])
    })
  }

  describe('quem pode continua recebendo a resposta de sempre', () => {
    const id = () => crypto.randomUUID()
    const chamar = (nome: string, sql: string, params: unknown[]) => como(db, quem[nome], () => db.query(sql, params))
    const recusa = (codigo: string, texto: string) => (erro: unknown) => {
      const e = erro as { code?: string; message: string }
      assert.deepEqual([e.code, e.message], [codigo, texto])
      return true
    }

    for (const [nome, sql, texto] of [
      ['secretaria', 'select public.arquivar_filial($1)', 'Filial não encontrada.'],
      ['secretaria', "select public.salvar_filial($1, null, '{}')", 'Filial não encontrada.'],
      ['secretaria', 'select public.arquivar_registro_comissao($1)', 'Registro não encontrado.'],
      ['secretaria', 'select public.convocar_encontro($1)', 'Encontro não encontrado.'],
      ['secretaria', "select public.cancelar_encontro($1, 'Motivo')", 'Encontro não encontrado.'],
      ['secretaria', "select public.cancelar_inscricao($1, 'Motivo')", 'Inscrição não encontrada (ou já cancelada).'],
      ['tesouraria', "select public.cancelar_inscricao($1, 'Motivo')", 'Inscrição não encontrada (ou já cancelada).'],
      ['tesouraria', "select public.cancelar_emprestimo($1, 'Motivo')", 'Só se cancela um pedido antes da retirada.'],
      ['tesouraria', "select public.desfazer_pagamento_exclusivo($1, 'Motivo')", 'Este modelo não tem pagamento para desfazer.'],
      ['tesouraria', "select public.escolher_plano($1, 2026, 'mensal')", 'Só associado ativo tem plano de contribuição.'],
      ['presidencia', "select public.encerrar_mandato($1, current_date, 'Motivo')", 'Mandato não encontrado.'],
      ['presidencia', "select public.devolver_balanco($1, 'Motivo')", 'Balanço não encontrado.'],
      ['conselho_fiscal', "select public.devolver_balanco($1, 'Motivo')", 'Balanço não encontrado.'],
    ]) {
      it(`${nome}: ${sql.replace(/^select public\./, '').replace(/\(.*/, '')}, "${texto}"`, async () => {
        await assert.rejects(chamar(nome, sql, [id()]), recusa('P0001', texto))
      })
    }

    it('o presidente da igreja cuida das filiais dela; a de outra igreja e a que não existe têm a mesma resposta', async () => {
      const dados = JSON.stringify({ tipo: 'congregacao', nome: 'Congregação das Respostas' })
      const salvar = (filial: string | null) => chamar('presidente', 'select public.salvar_filial($1, $2, $3::jsonb) as id', [filial, igrejaDoPresidente, dados])
      const minha = ((await salvar(null)).rows[0] as { id: string }).id
      await salvar(minha)
      const texto = 'Só o presidente da igreja (regular), a secretaria ou a presidência cuidam das filiais.'
      for (const filial of [linhas.get('igreja_filiais')![0], id()]) {
        await assert.rejects(salvar(filial), recusa('42501', texto))
        await assert.rejects(chamar('presidente', 'select public.arquivar_filial($1)', [filial]), recusa('42501', texto))
      }
      await chamar('presidente', 'select public.arquivar_filial($1)', [minha])
    })

    it('a inscrição no evento: o inscrito cancela a dele, e a paga de outra pessoa responde como a que não existe', async () => {
      const [comum] = await todas<{ id: string }>('select id from public.pessoas where usuario_id = $1', [quem.comum])
      const [evento] = linhas.get('eventos')!
      const inscrever = async (pessoa: string | null, pago: string | null) => {
        // sem os gatilhos: o pagamento de verdade entra pelo caixa
        await db.exec('set session_replication_role = replica')
        const [inscricao] = await todas<{ id: string }>(
          `insert into public.evento_inscricoes (evento_id, numero, nome, telefone, situacao, valor, aceite_em, aceite_texto, pessoa_id, pago_em)
           values ($1, 9001, 'Inscrição Fictícia', '94900000000', 'confirmada', 0, now(), 'Aceito', $2, $3) returning id`,
          [evento, pessoa, pago],
        )
        await db.exec('set session_replication_role = origin')
        return inscricao.id
      }
      const cancelar = (nome: string, inscricao: string) => chamar(nome, "select public.cancelar_inscricao($1, 'Motivo')", [inscricao])
      const paga = await inscrever(null, '2026-12-01')
      for (const inscricao of [paga, id()]) {
        await assert.rejects(cancelar('comum', inscricao), recusa('42501', 'Só a secretaria, a presidência ou o próprio inscrito cancelam a inscrição.'))
      }
      await assert.rejects(cancelar('secretaria', paga), recusa('P0001', 'A inscrição já foi paga: a devolução é com a tesouraria.'))
      const minha = await inscrever(comum.id, null)
      await cancelar('comum', minha)
      await assert.rejects(cancelar('comum', minha), recusa('P0001', 'Inscrição não encontrada (ou já cancelada).'))
    })

    it('a foto da credencial: só a própria pessoa, a secretaria ou a presidência a registram', async () => {
      const [credencial] = linhas.get('credenciais')!
      const [{ codigo }] = await todas<{ codigo: string }>('select codigo from public.credenciais where id = $1', [credencial])
      for (const nome of ['comum', 'semCadastro', 'tesouraria']) {
        await assert.rejects(
          chamar(nome, 'select public.registrar_foto_publica($1, $2)', [codigo, `${codigo}/foto.webp`]),
          recusa('42501', 'Sem permissão para esta credencial.'),
        )
      }
    })
  })
})

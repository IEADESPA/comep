-- Revisão permanente, bloco 14 (27/11/2026), antes do lançamento de 03/12/2026.
--
-- S9-02: o código de acesso gerado ANTES de a pessoa ganhar um perfil da diretoria ou do Conselho Fiscal continuava
-- valendo os 7 dias. A regra "o código de quem dirige só a presidência gera" (revisão da Fase 1, item 1, Alto; da
-- Fase 2, item 3, Bloqueante) só era conferida na hora de gerar. No lançamento os perfis são dados à mão, depois do
-- cadastro, justamente quando mais se geram códigos.
--
-- O conserto: quando a pessoa passa a ter poder de direção (um perfil da diretoria, do Conselho Fiscal ou de
-- administrador técnico dado à mão, ou um mandato registrado), os códigos dela ainda não usados são ARQUIVADOS (nada
-- se apaga; a auditoria registra quem deu o perfil). Depois disso, só a presidência gera o código novo, pela regra
-- que já existe. O roteiro do lançamento já manda: primeiro o perfil, depois o código.
--
-- Por que arquivar ao dar o perfil, e não conferir a regra no uso do código: no uso, o banco precisaria saber quem
-- gerou o código e se essa pessoa tinha (ou tem) a presidência, o que repetiria fora de `tenho_perfil` a regra dos
-- perfis e dos mandatos, numa função que roda para o visitante (a troca de senha e o primeiro login). Arquivar no
-- momento em que a pessoa passa a dirigir deixa a regra num lugar só (a geração) e o estado à vista (o código
-- arquivado). Os dois únicos caminhos para ganhar poder de direção são o INSERT em `perfis_acesso` (o perfil
-- arquivado não volta: gatilho proibir_desarquivar_perfil; o app só muda `arquivado_em`) e o INSERT em `mandatos`
-- (só pelas funções da Diretoria).
--
-- A corrida: a secretaria gerando o código no mesmo instante em que a presidência dá o perfil. As duas pontas pegam a
-- mesma trava por pessoa (pg_advisory_xact_lock): quem chega depois espera o outro terminar e já vê o que ele fez.

-- ---------------------------------------------------------------------
-- 1. Ganhou poder de direção: os códigos pendentes são arquivados
-- ---------------------------------------------------------------------
create function interno.arquivar_codigos_de_quem_passa_a_dirigir()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('codigo_acesso'), hashtext(new.pessoa_id::text));
  update public.codigos_acesso
  set arquivado_em = now()
  where pessoa_id = new.pessoa_id and usado_em is null and arquivado_em is null;
  return null;
end;
$$;

comment on function interno.arquivar_codigos_de_quem_passa_a_dirigir() is
  'S9-02 (27/11/2026): quem passa a ter perfil da diretoria, do Conselho Fiscal ou de administrador técnico (ou um '
  'mandato) perde os códigos de acesso pendentes; o código novo, só a presidência gera.';

revoke all on function interno.arquivar_codigos_de_quem_passa_a_dirigir() from public;

-- Os mesmos perfis de interno.tem_poder_de_direcao
create trigger arquivar_codigos_ao_dar_perfil
  after insert on public.perfis_acesso
  for each row
  when (new.arquivado_em is null
        and new.perfil in ('secretaria', 'tesouraria', 'presidencia', 'admin_tecnico', 'conselho_fiscal'))
  execute function interno.arquivar_codigos_de_quem_passa_a_dirigir();

-- Todo mandato em vigor (ou futuro) dá poder de direção (interno.tem_poder_de_direcao)
create trigger arquivar_codigos_ao_registrar_mandato
  after insert on public.mandatos
  for each row
  when (new.arquivado_em is null and coalesce(new.encerrado_em - 1, new.fim) >= current_date)
  execute function interno.arquivar_codigos_de_quem_passa_a_dirigir();


-- ---------------------------------------------------------------------
-- 2. A geração do código pega a mesma trava por pessoa antes de conferir a regra
--    (o resto igual a 20261114140000_revisao_fase4.sql)
-- ---------------------------------------------------------------------
create or replace function interno.gerar_codigo_acesso(p_pessoa_id uuid, p_finalidade public.finalidade_codigo)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario   uuid;
  v_arquivada timestamptz;
  v_codigo    text;
  v_id        uuid;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia', 'admin_tecnico')) then
    raise exception 'Só a secretaria, a presidência ou o administrador técnico geram códigos de acesso.' using errcode = '42501';
  end if;

  -- S9-02: se a presidência está dando um perfil a esta pessoa agora, espera; a conferência abaixo já vê o perfil
  perform pg_advisory_xact_lock(hashtext('codigo_acesso'), hashtext(p_pessoa_id::text));

  select usuario_id, arquivado_em into v_usuario, v_arquivada from public.pessoas where id = p_pessoa_id;
  if not found or v_arquivada is not null then
    raise exception 'Pessoa não encontrada.' using errcode = 'P0001';
  end if;

  if interno.tem_poder_de_direcao(p_pessoa_id) and not (select interno.tenho_perfil('presidencia')) then
    raise exception 'Esta pessoa tem cargo ou perfil da diretoria ou do Conselho Fiscal: só a presidência gera o código de acesso dela.'
      using errcode = '42501';
  end if;

  if p_finalidade = 'primeiro_acesso' and v_usuario is not null then
    raise exception 'Esta pessoa já tem login. Para trocar a senha, gere um código de nova senha.' using errcode = 'P0001';
  end if;
  if p_finalidade = 'nova_senha' and v_usuario is null then
    raise exception 'Esta pessoa ainda não tem login. Gere um código de primeiro acesso.' using errcode = 'P0001';
  end if;

  update public.codigos_acesso
  set arquivado_em = now()
  where pessoa_id = p_pessoa_id and finalidade = p_finalidade and usado_em is null and arquivado_em is null;

  v_codigo := interno.novo_codigo();
  insert into public.codigos_acesso (pessoa_id, finalidade, expira_em)
  values (p_pessoa_id, p_finalidade, now() + interval '7 days')
  returning id into v_id;
  insert into interno.codigos_segredos (codigo_id, hash) values (v_id, interno.hash_codigo(v_codigo));

  return v_codigo;
end;
$$;

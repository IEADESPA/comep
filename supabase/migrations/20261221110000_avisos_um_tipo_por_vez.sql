-- Meu perfil › Avisos com duas abas do navegador abertas (issue #194): cada toque manda só o tipo tocado
-- ("receber": {"mural": false}), e o banco liga ou desliga só ele, na própria linha da pessoa. Antes, ia a lista inteira dos
-- tipos desligados, e a aba aberta de antes religava, sem avisar, o tipo que a pessoa tinha desligado na outra.
-- A lista inteira ("tipos_desligados") continua valendo para o aplicativo de antes, ainda aberto em algum aparelho.
-- O resto da função é o da 20261120230000.
--
-- p_dados: { "resposta": "ativar" | "agora_nao", "receber": { "<tipo>": true | false, ... },
--            "tipos_desligados": [...], "silencio_noite": bool } (todos opcionais; "receber" ou "tipos_desligados", não os dois)

create or replace function interno.salvar_preferencias_avisos(p_dados jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_tipos constant text[] := array['assembleias', 'votacoes', 'mural', 'mensalidade', 'documentos'];
  v_eu uuid := (select interno.minha_pessoa_id());
  v_tipos text[];
begin
  if v_eu is null then
    raise exception 'Entre no sistema para escolher os seus avisos.' using errcode = '42501';
  end if;
  if p_dados ? 'resposta' and p_dados ->> 'resposta' not in ('ativar', 'agora_nao') then
    raise exception 'Resposta inválida.' using errcode = 'P0001';
  end if;
  if p_dados ? 'tipos_desligados' then
    if jsonb_typeof(p_dados -> 'tipos_desligados') <> 'array' then
      raise exception 'A lista do que não chega está num formato inválido.' using errcode = 'P0001';
    end if;
    select coalesce(array_agg(distinct t), '{}') into v_tipos from jsonb_array_elements_text(p_dados -> 'tipos_desligados') t;
    if not v_tipos <@ c_tipos then
      raise exception 'Assunto de aviso desconhecido.' using errcode = 'P0001';
    end if;
  end if;
  if p_dados ? 'receber' then
    if p_dados ? 'tipos_desligados' or jsonb_typeof(p_dados -> 'receber') <> 'object'
       or exists (select 1 from jsonb_each(p_dados -> 'receber') e where jsonb_typeof(e.value) <> 'boolean') then
      raise exception 'A escolha do que chega está num formato inválido.' using errcode = 'P0001';
    end if;
    if exists (select 1 from jsonb_object_keys(p_dados -> 'receber') k where k <> all (c_tipos)) then
      raise exception 'Assunto de aviso desconhecido.' using errcode = 'P0001';
    end if;
  end if;

  insert into public.notificacao_preferencias (pessoa_id) values (v_eu)
  on conflict (pessoa_id) where arquivado_em is null do nothing;

  -- o "receber" é calculado sobre a lista que está na linha na hora do update (que trava a linha): duas abas que gravam
  -- juntas não perdem o tipo uma da outra
  update public.notificacao_preferencias
  set ativou_em = case p_dados ->> 'resposta' when 'ativar' then coalesce(ativou_em, now()) when 'agora_nao' then null else ativou_em end,
      recusou_em = case p_dados ->> 'resposta' when 'agora_nao' then now() when 'ativar' then null else recusou_em end,
      tipos_desligados = case
        when p_dados ? 'receber' then array(
          select t from unnest(tipos_desligados) t where not (p_dados -> 'receber') ? t
          union
          select e.key from jsonb_each(p_dados -> 'receber') e where e.value = 'false'::jsonb
          order by 1
        )
        else coalesce(v_tipos, tipos_desligados)
      end,
      silencio_noite = coalesce((p_dados ->> 'silencio_noite')::boolean, silencio_noite)
  where pessoa_id = v_eu and arquivado_em is null;
end;
$$;

-- Permissões (create or replace mantém as de antes; repetidas aqui para ficar claro)
revoke all on function interno.salvar_preferencias_avisos(jsonb) from public;
grant execute on function interno.salvar_preferencias_avisos(jsonb) to authenticated;

-- =====================================================================
-- O AVISO COM DATA QUE NASCE DEPOIS DO MARCO CHEGA AO CELULAR (issue #114; o S3-02 da revisão das notificações)
--
-- Os avisos do dia nascem no marco: 60 e 30 dias antes de vencer, o dia em que a igreja ficou suspensa, 31/01/2027 para
-- rever os perfis dados à mão. Quando o aviso nasce DEPOIS do marco, ele levava a data do marco, no passado:
--   * o alvará conferido a 20 dias do vencimento (o marco de 30 dias ficou 10 dias para trás);
--   * o pastor presidente ligado à igreja que já estava suspensa (o aviso urgente com a data do começo da suspensão);
--   * a presidência dada em fevereiro, ainda na janela do lembrete de 31/01.
-- O envio ao celular só pega os avisos dos últimos 3 dias (interno.push_pendentes, n.quando > now() - 3 dias): esse aviso
-- nunca ia ao celular e, no sino, ia para o fim da lista, com a data antiga.
--
-- Agora cada aviso do dia nasce às 8h do dia em que a rotina o vê. No marco, é o mesmo de antes (o dia do marco é o dia
-- de hoje); depois dele, é hoje. O dia do marco continua na chave de cada aviso, que não muda: nenhum aviso se repete.
--
-- interno.gerar_avisos_do_dia_em é a de 20261221100000_avisos_pelo_mandato.sql, letra por letra, com só estas mudanças:
-- a constante v_hora_do_aviso e as três horas de aviso (a igreja suspensa, o vencimento e a revisão dos perfis) trocadas
-- por ela. O create or replace guarda as permissões e o comentário. Nenhuma tabela nem dado muda: os avisos que já
-- nasceram ficam como estão. O site de antes funciona com o banco novo.
-- O teste: testes/banco/avisos_atrasados.test.ts.
-- =====================================================================

create or replace function interno.gerar_avisos_do_dia_em(p_hoje date, p_forcar boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- o dia em que a presidência revê os perfis dados à mão (o mesmo de src/utilitarios/perfisAMao.ts)
  c_revisao_perfis constant date := date '2027-01-31';
  v_hoje date := p_hoje;
  -- a hora de cada aviso: as 8h do dia em que ele nasce (#114). No marco, é o próprio marco; depois dele (o alvará
  -- conferido a 20 dias do vencimento, o pastor ligado à igreja já suspensa), é hoje, e não o marco no passado
  v_hora_do_aviso constant timestamptz := (p_hoje + time '08:00') at time zone 'America/Belem';
  v_criadas integer := 0;
  v_igreja record;
  v_s jsonb;
  v_ate date;
  v_item text;
  v_dias integer;
  v_marco integer;
  v_nome_item text;
  v_doc text;
  v_vencidos text;
  v_falta boolean;
  v_quando text;
  v_titulo text;
  v_texto text;
begin
  if v_hoje is null then
    raise exception 'Falta o dia dos avisos.' using errcode = '22004';
  end if;
  -- dois ao mesmo tempo não geram em dobro
  perform pg_advisory_xact_lock(hashtext('comep: avisos do dia'));
  if not p_forcar and exists (select 1 from public.config_notificacoes where id and ultimo_dia_gerado = v_hoje) then
    return 0;
  end if;

  for v_igreja in
    select g.id, g.nome from public.igrejas g where g.arquivado_em is null and g.cadastro = 'completo'
  loop
    if cardinality(interno.pastores_da_igreja(v_igreja.id)) = 0 then
      continue;
    end if;
    v_s := interno.situacao_igreja(v_igreja.id, v_hoje);
    if v_s ->> 'situacao' = 'suspensa' and not coalesce((v_s ->> 'perfil_bloqueado')::boolean, false) then
      select string_agg(case x
               when 'estatuto' then 'o estatuto'
               when 'cartao_cnpj' then 'o Cartão CNPJ'
               when 'natureza_juridica' then 'a natureza jurídica'
               when 'ata_diretoria' then 'a ata da diretoria'
               else 'o alvará' end, ', ')
        into v_vencidos
      from jsonb_array_elements_text(v_s -> 'vencidos') x;
      v_criadas := v_criadas + interno.notificar(
        interno.pastores_da_igreja(v_igreja.id), 'documentos', 'A igreja está suspensa',
        v_igreja.nome || ': mande ' || coalesce(v_vencidos, 'o documento vencido') || ' até '
          || to_char((v_s ->> 'prazo_ate')::date, 'DD/MM/YYYY') || '. Depois, o perfil de presidente da igreja é bloqueado.',
        '/minha-igreja', 'igreja-suspensa:' || v_igreja.id || ':' || (v_s ->> 'suspensa_desde'), true,
        v_hora_do_aviso);
    elsif v_s ->> 'situacao' = 'regular' and v_s ->> 'proximo_vencimento' is not null then
      v_ate := (v_s ->> 'proximo_vencimento')::date;
      v_dias := v_ate - v_hoje;
      if v_dias > 60 then
        continue;
      end if;
      v_marco := case when v_dias <= 30 then 30 else 60 end;
      v_falta := false;
      v_item := case
        when v_s ->> 'alvara_ate' = v_s ->> 'proximo_vencimento' then 'alvara'
        when v_s ->> 'mandato_ate' = v_s ->> 'proximo_vencimento' then 'ata_diretoria'
        when v_s ->> 'natureza_prazo' = v_s ->> 'proximo_vencimento' then 'natureza_juridica'
      end;
      if v_item is null then
        v_item := v_s -> 'pendencias' ->> 0;
        v_falta := true;
      end if;
      if v_item is null then
        continue;
      end if;
      v_nome_item := case v_item
        when 'estatuto' then 'Estatuto'
        when 'cartao_cnpj' then 'Cartão CNPJ'
        when 'natureza_juridica' then 'Natureza jurídica'
        when 'ata_diretoria' then 'Ata da diretoria'
        else 'Alvará' end;
      v_doc := case v_item when 'natureza_juridica' then 'cartao_cnpj' else v_item end;
      v_quando := case v_dias when 0 then 'hoje' when 1 then 'amanhã' else 'em ' || v_dias || ' dias' end;
      if v_falta then
        v_titulo := v_nome_item || ': o prazo acaba ' || v_quando;
        v_texto := v_igreja.nome || ': mande ' || lower(left(v_nome_item, 1)) || substr(v_nome_item, 2) || ' até '
          || to_char(v_ate, 'DD/MM/YYYY') || '. Depois, a igreja fica suspensa.';
      elsif v_item = 'natureza_juridica' then
        v_titulo := 'Associação privada: o prazo acaba ' || v_quando;
        v_texto := v_igreja.nome || ': até ' || to_char(v_ate, 'DD/MM/YYYY')
          || ', mude para organização religiosa e mande o Cartão CNPJ novo. Depois, a igreja fica suspensa.';
      else
        v_titulo := v_nome_item || ' vence ' || v_quando;
        v_texto := v_igreja.nome || ': vale até ' || to_char(v_ate, 'DD/MM/YYYY')
          || '. Mande o novo antes de vencer: ele entra sozinho no dia certo, e a igreja não fica suspensa.';
      end if;
      v_criadas := v_criadas + interno.notificar(
        interno.pastores_da_igreja(v_igreja.id), 'documentos', v_titulo, v_texto,
        '/minha-igreja/documentos/' || v_doc || '/atualizar',
        'igreja-vence:' || v_igreja.id || ':' || v_item || ':' || v_ate || ':' || v_marco, false,
        v_hora_do_aviso);
    end if;
  end loop;

  -- 31/01/2027: a presidência do dia (dada à mão ou pelo mandato) revê os perfis dados à mão (uma vez; se a rotina não
  -- rodar no dia, até o fim de fevereiro)
  if v_hoje between c_revisao_perfis and c_revisao_perfis + 28 then
    v_criadas := v_criadas + interno.notificar(
      interno.pessoas_com_perfil_ou_cargo_em(array['presidencia']::public.perfil_acesso[], v_hoje), 'recado',
      'Rever os perfis de acesso',
      'Hoje é o dia de rever a lista dos perfis de acesso dados à mão: confira se cada pessoa ainda precisa do perfil '
        || 'e tire, com o motivo, o que não precisa mais.',
      '/acessos', 'revisar-perfis:' || c_revisao_perfis, false,
      v_hora_do_aviso);
  end if;

  update public.config_notificacoes set ultimo_dia_gerado = v_hoje where id;
  return v_criadas;
end;
$$;

-- O verso da credencial não fala mais da validade (issue #163; texto aprovado pela coordenação em 22/12/2026). Ela já está
-- na frente, com ou sem a data do fim do mandato: dita num lugar só, um lado não contradiz o outro.
-- Troca o texto padrão e o gravado; o gravado, só se ninguém o tiver mudado.

alter table public.config_credencial alter column texto_verso set default
  'Credencial pessoal e intransferível de associado do Conselho de Ministros Evangélicos de Parauapebas (COMEP). '
  || 'A situação atual (se está ativo e em dia com a contribuição) é conferida pelo QR Code.';

update public.config_credencial
set texto_verso = default
where id
  -- o texto padrão de antes, de 20261113150100_credencial_texto_verso.sql
  and texto_verso =
    'Credencial pessoal e intransferível de associado do Conselho de Ministros Evangélicos de Parauapebas (COMEP), '
    || 'válida até o fim do mandato da diretoria. A situação atual — ativo e em dia com a contribuição — é conferida pelo QR Code.';

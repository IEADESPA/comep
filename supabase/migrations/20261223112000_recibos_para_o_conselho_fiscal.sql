-- O Conselho Fiscal vê os recibos (decisão da coordenação do projeto de 22/12/2026, pergunta 15), como já vê as
-- mensalidades, os comprovantes e o caixa: só para ver. Ninguém grava nem muda recibo pela API, e isso continua igual.
-- O resto da regra de leitura é o da 20261209120000.

alter policy recibos_quem_le on public.recibos
  using (
    pessoa_id = (select interno.minha_pessoa_id())
    or (select interno.tenho_perfil('tesouraria', 'presidencia', 'conselho_fiscal'))
    or igreja_id in (select x from interno.igrejas_dos_meus_recibos() x)
  );

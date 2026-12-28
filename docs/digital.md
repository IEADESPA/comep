# A digital ou o rosto do aparelho (issue #99)

Quem tem perfil de acesso, e quem preside uma igreja, entra com a digital ou o rosto do aparelho (a chave de acesso, *passkey*). O
ministro comum continua com o e-mail e a senha; para ele, é opcional. Telas: 23.10, aprovada em 22/12/2026.

**Nasce desligada.** Publicar o código e a migração não muda a entrada de ninguém: Meu perfil › Segurança continua dizendo "Em breve".

## As regras

- São **30 dias** para cadastrar, contados do dia em que se liga. Até lá, a senha basta.
- Passou o prazo sem a digital: a pessoa entra só como ministro. O perfil não é tirado e volta na hora do cadastro. Quem trava é o banco
  (`interno.falta_a_digital`, dentro de `interno.tenho_perfil` e das funções de quem preside a igreja), e não só a tela.
- Quem já cadastrou e entra com a senha num aparelho confirma com a digital. A conexão vale 30 dias naquele aparelho.
- **Perdeu o celular:** a secretaria ou a presidência libera um cadastro novo, com o motivo (na auditoria), nos Perfis de acesso ou na
  ficha do ministro › Acesso. Para alguém da presidência, só outra pessoa da presidência; sem outra, a IEADESPA.
- A digital não sai do aparelho. O sistema guarda uma chave que prova que é a pessoa, o nome do aparelho e a data.

## Ligar

O recurso do Supabase está em versão beta ("pode mudar sem aviso"): ligar primeiro no teste. Antes, conferir com a coordenação a lista de
condições, que fica com ela.

1. **Painel do Supabase** › Authentication › Passkeys: ligar. Nome: `COMEP`. Domínio (*Relying Party ID*): `ieadespa.github.io`. Endereço
   (*origin*): `https://ieadespa.github.io`. No projeto de teste, para o computador, o domínio é `localhost`, com o endereço do `vite`.
2. **Conferir antes de ligar no banco:** no SQL Editor, `select * from auth.webauthn_credentials limit 1;` não dá erro.
3. **A trava nas oito funções:** a consulta de "A ordem das migrações", abaixo, tem de devolver 8.
4. **No banco:** `select interno.ligar_digital('<nome de quem liga>');` devolve o último dia do prazo; o nome fica na auditoria. A função se
   recusa a ligar se uma das oito estiver sem a trava, ou se faltar a tabela ou a permissão de que a digital precisa. Ela também cria os dois
   gatilhos nas tabelas da Auth (`auth.sessions` e `auth.users`), apaga as chaves que não estão cadastradas no sistema e agenda a rotina
   `limpar-digital`, de hora em hora.
5. **Conferir a rotina:** `select jobname from cron.job where jobname = 'limpar-digital';`. No `comep-teste` ela não é agendada: rodar à mão
   `select interno.limpar_digital();`.
6. Entrar com um perfil de acesso e cadastrar a digital, no celular e no computador. A presidência acompanha quem falta em Administração ›
   Perfis de acesso.

A chave fica presa ao domínio. **Se o endereço do sistema mudar, todos cadastram de novo:** desligar, trocar o domínio no
painel, liberar todos pelo banco (as sessões deles fecham) e ligar outra vez, com prazo novo:

```sql
select interno.soltar_digitais(d.pessoa_id, 'Mudou o endereço do sistema')
from (select distinct pessoa_id from public.digitais where arquivado_em is null) d;
```

## A ordem das migrações

A trava está dentro de `tenho_perfil`, `meus_perfis` e das seis funções de quem preside a igreja. Uma migração mais antiga aplicada **depois** da
`20261223190000`, ou uma nova que reescreva uma delas, tiraria a trava. Por isso, a `20261223140000` e a `20261223160000` (com as que vêm junto)
entram **antes**, em cada banco. A conferência, depois de toda migração que mexa nestas funções, tem de devolver **8**:

```sql
select count(*) from pg_proc
where pronamespace = 'interno'::regnamespace and strpos(prosrc, 'interno.falta_a_digital()') > 0
  and proname in ('tenho_perfil', 'meus_perfis', 'igrejas_que_presido', 'presido_a_igreja', 'igrejas_que_cuido',
                  'igrejas_dos_meus_recibos', 'minha_igreja', 'minhas_igrejas_dos_recibos');
```

## Desligar

`select interno.desligar_digital('<nome de quem desliga>');` vale na hora: todos voltam a entrar só com a senha, com os perfis de sempre. As
digitais ficam guardadas. Depois, desligar também no painel.

## Se o banco for restaurado de uma cópia

Com a digital ligada, fechar as sessões abertas antes de devolver o sistema: `delete from auth.sessions;`. Todos entram de novo.

## Sem outra pessoa da presidência

O dono do banco (a IEADESPA), depois de conferir quem é, por telefone ou pessoalmente:
`select interno.soltar_digitais('<id da pessoa>', '<motivo>');`

## Onde está

- Banco: `supabase/migrations/20261223190000_digital_ligada.sql`; testes em `testes/banco/digital.test.ts`.
- Telas: `src/telas/acesso/Digital.tsx` (logo depois de entrar), `src/telas/privacidade/CartaoDaDigital.tsx` (Segurança),
  `src/componentes/LiberarDigital.tsx`, os Perfis de acesso e a ficha do ministro.
- Quem redefinir `interno.tenho_perfil`, `interno.meus_perfis` ou `interno.meus_dados` numa migração depois desta redefine a versão
  `_sem_digital`: a de fora só põe a trava e as digitais.

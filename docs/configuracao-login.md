# Configuração de login (Supabase Auth)

O sistema **não envia e-mails** (PROJETO.md, seção 4.1). Por isso o login dos projetos do Supabase precisa desta configuração. Ela é aplicada pelo Supabase CLI com um arquivo **mínimo**: só o que muda. O resto do projeto fica como está.

## O que muda

| Item | Valor | Por quê |
|---|---|---|
| `site_url` | `https://ieadespa.github.io/comep/` | Endereço do app |
| `additional_redirect_urls` | `https://ieadespa.github.io/comep/` | Único endereço autorizado |
| `enable_signup` | `true` | O candidato cria o próprio acesso ("Quero me associar") e o associado antigo também, com o código de primeiro acesso |
| `email.enable_confirmations` | `false` | Sem e-mail não há confirmação. Ninguém ganha acesso só por criar login: perfil só vem com a aprovação em assembleia ou com o código da secretaria |
| `minimum_password_length` | `8` | Senha mínima |
| `password_requirements` | `letters_digits` | Letras e números. A conferência de senhas vazadas só existe no plano pago |

Arquivo usado (`supabase/config.toml` numa pasta temporária, fora do repositório):

```toml
project_id = "comep-teste"   # ou comep-producao

[auth]
site_url = "https://ieadespa.github.io/comep/"
additional_redirect_urls = ["https://ieadespa.github.io/comep/"]
enable_signup = true
minimum_password_length = 8
password_requirements = "letters_digits"

[auth.email]
enable_confirmations = false
```

Comandos, sempre conferindo antes:

```sh
npx supabase config diff --remote=<ref do projeto> --workdir <pasta temporária>
npx supabase config push --remote=<ref do projeto> --workdir <pasta temporária>
```

O `diff` mostra só o que muda; as propriedades que o arquivo não declara ficam como estão.

## Situação

| Projeto | Aplicado em | Observação |
|---|---|---|
| `comep-teste` | 11/11/2026 | Conferido pelos testes de ponta a ponta: criar acesso, primeiro acesso com código e nova senha com código |
| `comep-producao` | 12/11/2026 | Preparado para o lançamento; o site oficial passa a usar a produção no passo 1 de `docs/lancamento.md` |

## Limite de logins

O Supabase aceita **30 logins ou cadastros a cada 5 minutos por endereço de internet**. Para pessoas usando o sistema, é folgado.

Nos testes automáticos, cada usuário fictício entra **uma vez** no começo (`testes/e2e/autenticacao.setup.ts`), e os testes reaproveitam a sessão. Assim a bateria fica bem abaixo do limite sem precisar mexer nele.

## O prazo de 30 dias conectado

A pessoa fica conectada em cada aparelho por **30 dias, contados da entrada**; depois, entra de novo. O prazo vale nos dois lados:

- **No aplicativo:** ele confere a hora da entrada e sai sozinho, com a mensagem na tela "Entrar".
- **No servidor:** de hora em hora, a rotina `encerrar-sessoes-vencidas` (`interno.encerrar_sessoes_vencidas`, pelo `pg_cron`) encerra as sessões com mais de 30 dias, e o login delas não se renova mais. O acesso já emitido ainda vale até vencer (a validade do JWT do projeto; o padrão do Supabase é 1 hora). No comep-teste, a rotina não é agendada.
- **A mensagem** aparece também quando é o servidor que encerra primeiro. Só falta quando o navegador bloqueia o armazenamento do site ou o relógio do aparelho está atrasado: a pessoa entra de novo do mesmo jeito.

O tempo máximo da sessão do próprio Supabase Auth faz o mesmo, mas só existe no plano pago. Se o plano mudar, dá para usá-lo no lugar da rotina.

## Senha esquecida e primeiro acesso

Não usam e-mail: a secretaria, a presidência ou o administrador técnico gera um **código** na ficha da pessoa e manda pelo WhatsApp. (A tela "Perfis de acesso" nova, da rodada 38, não gera código.)

- O código vale **7 dias** e serve **uma vez**. Gerar outro cancela o anterior.
- No banco fica só o resumo (hash) do código, numa tabela interna, fora da API e da auditoria.
- A senha nova é gravada pelo próprio banco no formato do Supabase (bcrypt). Ninguém da diretoria fica sabendo a senha.
- Quem **já abriu uma conta pelo site** não usa o primeiro acesso, que criaria outra: a secretaria liga a conta à ficha (aba Acesso), e a pessoa digita o código em "Tenho um código", com a conta aberta. O e-mail e a senha continuam os mesmos.

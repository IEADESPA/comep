# Avisos no celular — como ligar o envio

Fase 5.5, parte 11 (versão 5.5.0-teste.15); o jeito de ligar foi revisto na parte 14 (versão 5.5.0-teste.18). O sistema já tem:

- a tabela de notificações e o sino;
- as preferências de cada pessoa (o que chega e o silêncio à noite);
- a inscrição de cada aparelho;
- a função de envio, no repositório: `supabase/functions/enviar-avisos`.

Sem o envio ligado, os avisos aparecem só no **sino**. Com ele, chegam também ao **celular**: é a notificação do próprio navegador, sem custo, sem e-mail e sem SMS.

> **Segredos:** a chave **privada** e o segredo do envio ficam só nos *Secrets* das Edge Functions e no *Vault* do banco. Nunca no repositório, no `HANDOFF.md`, na memória, na conversa ou na tela. A chave **pública** pode ser vista: vai para as variáveis do GitHub.

## Onde está ligado

| Projeto | Situação |
| --- | --- |
| **comep-teste** (`ykayxhwhosgaqwxmlutb`) | **Ligado** desde 21/11/2026: os Secrets, a função publicada, o Cron a cada 5 minutos lendo o segredo do Vault e a variável `TESTE_VAPID_PUBLICA` no GitHub. O `VAPID_CONTATO` é o endereço do site (`https://ieadespa.github.io/comep/`). |
| **Produção** | Só no lançamento (`docs/lancamento.md`), com o script abaixo. |

## Como ligar (o script)

O script `scripts/ligar-avisos.mjs` faz tudo o que tem segredo, sem mostrar nada:

1. gera, com o `crypto` do Node, o par de chaves do envio (VAPID, curva P-256; a pública no formato não comprimido, em base64url) e o segredo do envio (48 caracteres aleatórios);
2. grava nos **Secrets das Edge Functions**: `VAPID_PUBLICA`, `VAPID_PRIVADA`, `VAPID_CONTATO` e `ENVIO_SEGREDO` (por um arquivo temporário, que apaga no fim e também no Ctrl+C; se uma rodada anterior caiu no meio, as sobras dela são apagadas antes de começar);
3. grava o segredo no **Vault** do banco, com o nome `envio_avisos_segredo`;
4. agenda no **Cron** (`pg_cron` + `pg_net`) a chamada da função a cada 5 minutos, com o cabeçalho `x-comep-envio` lido do Vault;
5. mostra só a chave **pública**.

Se o Supabase CLI falhar, o script para e a **última linha** da saída diz o passo e o resumo do erro, sem os segredos: é ela que se copia para pedir ajuda. Por exemplo, sem o login:

```
O passo "supabase secrets list" falhou: Access token not provided. Supply an access token by running `supabase login`
```

Se o script não reconhecer o erro, a linha traz só o código dele.

Na pasta do projeto, com o Supabase CLI logado:

```bash
node scripts/ligar-avisos.mjs --remote=<ref do projeto>
```

O contato padrão é o endereço do site. Para outro, use `--contato=https://...` ou `--contato=mailto:...` (exigido pelos serviços de push; não recebe nada do sistema).

Depois do script:

1. **Publicar a função:**

   ```bash
   npx supabase functions deploy enviar-avisos --remote=<ref do projeto>
   ```

   O `supabase/config.toml` já diz que ela não exige o login do Supabase (`verify_jwt = false`). Ela confere o próprio segredo, no cabeçalho `x-comep-envio`.

2. **A chave pública no GitHub:** repositório → **Settings → Secrets and variables → Actions → Variables**:

   | Variável | Valor |
   | --- | --- |
   | `TESTE_VAPID_PUBLICA` | a chave pública do comep-teste |
   | `VAPID_PUBLICA` | a chave pública do site oficial (no lançamento; até lá, a mesma do teste) |

   A verificação (`.github/workflows/verificar-e-publicar.yml`) passa essas variáveis para o build. No computador, ponha `VITE_VAPID_PUBLICA=<a chave pública>` no `.env.local`.

3. **Publicar a `main` de novo**, para o build pegar a variável.

> Rodar o script de novo **troca as chaves**: quem já ativou os avisos precisa ativar de novo no aparelho. Por isso, no comep-teste, só se a chave vazar. O script tem duas travas: se o projeto já tem as chaves, ele para e pede `--trocar-as-chaves` e a palavra TROCAR digitada; na produção, ele pede `--e-o-lancamento` e a palavra LANÇAMENTO digitada.

Cada rodada do envio também gera os avisos com data: os documentos da igreja 60 e 30 dias antes de vencer, e a igreja suspensa.

## Conferir

1. Entre no site pelo celular e toque em **"Sim, ativar"** no Início (ou em Meu perfil › Avisos › "Receber os avisos neste aparelho").
2. Com outra conta, faça algo que gere aviso. Por exemplo, a secretaria pode usar "Mandar pelo aplicativo" na ficha do ministro.
3. Em até 5 minutos, a notificação chega.
4. **Administração › Avisos e notificações** mostra:
   - quantos ativaram;
   - os aparelhos;
   - o último envio;
   - quantos avisos esperam o envio e desde quando.

Se a tela disser **"avisos atrasados"**, veja se o Cron está chamando a função e o que ela responde (Edge Functions › enviar-avisos › Logs). O atraso (issue #229) conta depois de 30 minutos: o envio passa a cada 5 minutos e desiste do aviso na 5ª tentativa, então, com a rotina funcionando, em uns 25 minutos ele já saiu da fila. Das 22h às 7h, o que espera o silêncio da noite não conta como atraso; o que entrou na fila depois das 21h30 conta a partir das 7h. O aviso de que o envio desistiu não aparece como atrasado. E só há atraso com a rotina parada (issue #253): se nos últimos 15 minutos houve um envio certo ou uma tentativa, a fila está andando. Quem recebe 20 avisos de uma vez, por exemplo, leva uns 35 minutos para receber todos, 3 por rodada.

Se a tela disser **"Os últimos envios ao celular falharam"** (issue #253), a função rodou, mas ninguém recebeu. Pode ter sido uma queda que já passou: sem aviso novo na fila, nada sai, e o destaque continua. A secretaria, a tesouraria ou a presidência manda um recado de teste a um ministro que ativou os avisos: na ficha dele, "Falar pelo WhatsApp" e depois "Mandar pelo aplicativo" (o administrador técnico não manda recado). Das 22h às 7h, quem escolheu o silêncio só recebe às 7h. Se ele chegar, o destaque some. Se não chegar em 15 minutos, veja nos Logs da função o que o serviço respondeu e, em Edge Functions › Secrets, se as chaves do envio (VAPID) são as mesmas com que os aparelhos se inscreveram.

O destaque acende quando 2 pessoas ou mais têm, cada uma, 3 tentativas ou mais sem receber, somadas de todos os avisos dela, em 15 minutos ou mais, e nenhum envio deu certo depois. Ler o aviso no sino não apaga a conta. Um aparelho só não acende, nem a inscrição que o navegador encerrou (404 ou 410). A conta usa o que o banco já guarda (`interno.situacao_dos_avisos`, migração `20261228120000_envios_falhando.sql`).

O que ele não vê, e por isso, **com poucos aparelhos ligados, confira também a data do "Último envio ao celular"**:

- com duas pessoas ligadas, a falha em que só uma delas teve aviso: parece defeito daquele aparelho. Acende quando a outra também deixar de receber;
- o aviso que já podia sair antes do último envio certo e só depois começou a falhar. O próximo aviso de cada pessoa já conta;
- a falha de um tipo de celular só, enquanto os outros recebem.

## Como funciona

- **Quem recebe:** só quem ativou, e só no aparelho em que ativou.
- **Quem sai do sistema num aparelho para de receber ali** (issue #101), e os outros aparelhos da pessoa continuam:
  - no "Sair", o aparelho sai da lista dos que recebem e o navegador cancela a inscrição;
  - quando acabam os 30 dias conectado (issue #206), o mesmo, se é o aplicativo que sai. Se o servidor encerrou a sessão antes, é como a sessão encerrada em outro lugar, abaixo: o navegador cancela a inscrição quando o sistema é aberto ali, e o envio seguinte a tira da lista (404 ou 410). Até lá, o aparelho ainda aparece nela, e pode aparecer duas vezes se a pessoa entrar de novo antes;
  - sem internet, ou com o banco sem responder em 3 segundos, a pessoa sai do mesmo jeito: a inscrição cancelada no navegador basta, e o envio seguinte a arquiva (404 ou 410);
  - o aparelho guarda que a pessoa saiu (issue #210). Se o navegador não cancelar a inscrição na hora, o aviso que ainda chegar não aparece, e a inscrição é cancelada ali mesmo, sem precisar de internet. Quem entra depois nesse aparelho tenta esse cancelamento de novo, e a marca só sai quando o banco registra o aparelho para quem entrou: até lá, nenhum aviso de quem saiu aparece, e daí em diante os de quem entrou aparecem. O Chrome pode mostrar, no lugar do aviso escondido, uma frase dele mesmo, dizendo que o site foi atualizado em segundo plano: ela não traz nada do aviso. A marca fica no armazenamento do navegador que o service worker (`public/avisos-sw.js`) lê, uma para cada endereço do sistema (o site oficial e o de teste dividem o mesmo armazenamento), e guarda, no máximo, o endereço da inscrição, que o próprio navegador já tem: nenhum dado da pessoa;
  - em "Sair de todos os outros aparelhos" (Meu perfil › Segurança), os outros saem da lista, e este continua recebendo. Se desligar os avisos falhar, a saída deles vale do mesmo jeito, e a tela avisa para tentar de novo;
  - ao trocar a senha em Meu perfil › Segurança (issue #207), o mesmo: os outros aparelhos saem e deixam de receber, e este continua. Se a saída ou o desligamento falhar, a senha nova vale do mesmo jeito, e a tela pede para tocar em "Sair de todos os outros aparelhos";
  - a sessão encerrada em outro lugar: o navegador cancela a inscrição quando o sistema é aberto naquele aparelho, ou na hora em que o login de uma aba aberta seria renovado, e o aparelho guarda a saída do mesmo jeito;
  - ao entrar de novo, em qualquer tela, quem tinha ativado volta a receber naquele aparelho, menos quem tinha parado de receber ali. O sistema confere isso uma vez, quando a pessoa entra ou abre o sistema já conectada, e nunca pede a permissão do navegador sem um toque dela. Se a conferência falhar (sem internet, por exemplo), o Início tenta de novo. Meu perfil › Avisos mostra como está e tem o botão "Receber os avisos neste aparelho";
  - registrar o aparelho pede o login aberto (issue #166). Se o banco não aceitar o registro, ninguém vê erro ao entrar: Meu perfil › Avisos diz que o aparelho não está recebendo, e o botão pede para entrar de novo no sistema. A tela só diz que os avisos chegam quando o aparelho está na lista do banco.
- **"Parar de receber neste aparelho" dura** (issue #159): a escolha fica guardada no aparelho, separada por pessoa. Abrir o sistema, ou sair e entrar de novo, não liga os avisos; "Receber os avisos neste aparelho" liga. Os outros aparelhos da pessoa, e quem mais usa aquele aparelho, não mudam. "Tirar" este aparelho da lista é o mesmo que parar nele. Com os dados do site apagados ou bloqueados no navegador, a escolha se perde.
- **O que chega:**
  - os assuntos que a pessoa deixou ligados;
  - o recado da secretaria e o pedido de associação chegam sempre (do pedido: a pendência, o "vai para a Assembleia Ordinária", a aprovação, com o número de associado, e a recusa, sem o motivo, que fica no Meu pedido; issue #154);
  - para a secretaria, o recado "Aviso tirado do mural" (issue #237) também chega sempre: diz qual aviso a presidência tirou, quem foi e quando. Como os outros recados, espera o fim do silêncio da noite.
- **Quem mandou** (issue #208): o recado ("Mandar pelo aplicativo", da secretaria, da tesouraria ou da presidência) chega ao celular com o título que tem no sino, e o texto começa com a linha "Mandado por <nome>", a mesma que o sino mostra embaixo do recado. No celular ela vem primeiro porque o fim do texto longo é cortado na notificação fechada. Os avisos automáticos chegam como antes. Quem monta o texto é o banco (`interno.push_pendentes`, migração `20261221180000_recado_remetente.sql`): a função de envio e o service worker não mudaram.
- **Silêncio à noite (22h às 7h):** só o urgente chega, por exemplo, a igreja suspensa. O resto espera as 7h.
- **O que não vai:** aviso já lido no sino, aviso com mais de 3 dias e aviso do mural com a validade vencida (issue #229). O vencido sai só da fila do celular: no mural e no sino, nada muda, e, se a secretaria puser uma validade nova, ele volta à fila. A regra da fila é uma só, para o envio e para a tela (`interno.fila_do_celular`, migração `20261228110000_situacao_dos_avisos.sql`).
- **O aviso do mural corrigido ou tirado** (issue #225): o título novo vai para o sino e para o que ainda não saiu, sem avisar de novo quem já leu ou já recebeu; o tirado sai do sino e não vai mais. Como a função manda em grupos, ela pergunta ao banco, antes de cada grupo, o que ainda vale (`public.push_conferir`, migração `20261222160000_mural_sino.sql`). O que já foi entregue ao serviço do navegador não volta: o celular desligado ou sem internet pode mostrá-lo quando voltar, em até 1 dia. Quando quem tira é a presidência, a secretaria recebe um recado (issue #237, em "O que chega").
- **Aparelho que não existe mais** (o navegador responde 404 ou 410): a inscrição é arquivada.
- **iPhone:** só recebe com o aplicativo adicionado à tela de início (Compartilhar › Adicionar à Tela de Início).
- **Os testes automáticos** simulam a inscrição (não deixam aparelho falso ativo) e não dependem de o sino estar quieto.

## Os limites do envio (revisão de segurança de 25/11/2026)

Os números ficam como constantes, com comentário, na migração `20261125132435_seguranca_avisos_no_celular.sql` e em `supabase/functions/enviar-avisos/envio.ts`.

- **Só os serviços de push dos navegadores:** o endereço do aparelho tem de ser do Google (Chrome, Edge, Opera, Samsung e Android), da Mozilla (Firefox), da Microsoft (Edge no Windows) ou da Apple (Safari). O navegador que usa outro serviço recebe a mensagem para usar um desses. O domínio reservado `.invalid`, que não existe na internet, é o da inscrição falsa do ponta a ponta: vale só no banco marcado como de teste (a tabela `interno.ambiente`, que nasce "não" e o dono do banco marca à mão só no comep-teste); na produção é recusado como qualquer outro.
- **Até 10 aparelhos por pessoa:** quando entra o 11º, o mais antigo sai.
- **A vez de cada um:** cada lote leva no máximo 3 avisos de cada pessoa, e o 1º aviso de todos vai antes do 2º de alguém. O aviso vai inteiro, para todos os aparelhos da pessoa.
- **Os envios saem em grupos de 10**, ao mesmo tempo, e cada um tem 10 segundos para o serviço responder. O resultado é gravado a cada grupo. Depois de 60 segundos, a função não começa grupo novo: o resto vai na rodada seguinte, 5 minutos depois.
- **As tentativas:** se nenhum aparelho recebeu o aviso, ele ganha uma tentativa por rodada e sai da fila com 5. O aparelho só conta falha quando o serviço responde com erro; a rede caída ou o tempo esgotado não derrubam o aparelho.
- **O recado pelo aplicativo:** no máximo 30 por dia de quem manda para a mesma pessoa.
- **Depois de mudar a função**, publique de novo, como no passo 1 acima, sempre dizendo o projeto (`npx supabase functions deploy enviar-avisos --remote=<ref do projeto>`). Se a mudança vier com migração (como a da issue #225, `20261222160000`), primeiro o banco, depois a função. Para conferir, mande um recado de teste a um aparelho da equipe ("Mandar pelo aplicativo"): ele tem de chegar, e o "Último envio ao celular" da situação dos avisos tem de mudar.

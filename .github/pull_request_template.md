## O que muda

<!-- Em poucas linhas, para quem vai revisar. E a issue: "Closes #N". -->

## Fase e versão

- Fase:
- Versão: <!-- ex.: 1.1.0 (o versionamento do CHANGELOG.md) -->

## Travas de revisão (PROJETO.md, seção 14)

- [ ] **Trava 1 — Verificação automática:** lint, testes das regras do banco e build verdes neste pull request
- [ ] **Trava 2 — Revisão técnica no banco de teste:** migração aplicada no `comep-teste`, verificador de segurança do Supabase sem alertas, visitante sem login recusado
- [ ] **Trava 3 — Teste de uso:** testes de ponta a ponta verdes (banco de teste, usuários fictícios, computador e celular); telas novas com testes novos; problemas registrados e corrigidos em `docs/revisoes/fase-N.md`
- [ ] **Trava 4 — Aceite e lançamento:** aceite registrado; migração aplicada no `comep-producao`; conferência em produção

> Pull requests que não lançam versão (documentação, ajustes de teste) marcam só os itens que se aplicam, aqui e abaixo, e dizem por quê.

## Definição de Pronto (Regras de Gestão, seção 3.3)

- [ ] **Tempo real:** as horas registradas na issue (`**Tempo real (preencher ao concluir):** N h`)
- [ ] **`CHANGELOG.md`:** uma linha em "[Ainda não lançado]", em linguagem de quem usa (ou: não muda nada para quem usa)
- [ ] **Manual:** atualizado, se muda o que se vê (`docs/manual/`, quando existir)

## Mudanças no banco

- [ ] Não há migração nova
- [ ] Há migração nova, e ela **só acrescenta** (não apaga coluna, tabela ou dado)
- [ ] As regras de acesso novas ganharam testes em `testes/banco/`

## Plano de volta (a produção só por pull request)

- [ ] **Cópia do banco** de produção feita antes de aplicar a migração (o número da execução do "Backup semanal")
- [ ] **Como voltar**, escrito abaixo: o que se desfaz e como. Sem migração, `git revert -m 1 <merge>`; com migração, o merge não se reverte: o SQL que desfaz (ou por que não precisa)

<!-- O plano de volta: -->

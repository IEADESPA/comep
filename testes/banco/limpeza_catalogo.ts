// O que FICA quando a limpeza apaga os dados de quem saiu (#97), coluna por coluna, com o motivo. O que SAI está no banco:
// interno.limpeza_o_que_sai(). O teste limpeza_dados.test.ts lê o catálogo de hoje: a coluna que não está em um dos dois lugares o
// derruba. Quem criar uma coluna decide aqui: é dado de uma pessoa? Então entra na lista do banco; se tem de ficar, entra aqui,
// no grupo do motivo.
//
// Não entram: o identificador, a ligação com outra tabela, o sim ou não e as colunas que toda tabela tem (SEM_DADO).

/** O que toda tabela tem: quem gravou a linha e quando. */
export const SEM_DADO = new Set(['id', 'criado_por', 'criado_em', 'atualizado_em', 'arquivado_em'])

/**
 * O que fica de quem é ou já foi associado, e sai de quem só teve o pedido de associação: sem número, não há registro a guardar. Estas
 * colunas estão nos dois lugares, na lista do banco (no grupo de quem nunca foi associado) e em FICA.
 */
export const SAI_DE_QUEM_NUNCA_FOI_ASSOCIADO = new Set([
  'pessoas.nome',
  'pedidos_associacao.igreja_informada',
  'pedidos_associacao.igreja_bairro',
  'pedidos_associacao.denominacao_informada',
  'pedidos_associacao.funcao',
  'pedidos_associacao.titulo_desde',
  'pedidos_associacao.igreja_id',
  'pedidos_associacao.titulo_id',
  'evento_inscricoes.nome',
  'evento_inscricoes.igreja',
])

type Grupo = { motivo: string; colunas: Record<string, string> }

export const FICA: Grupo[] = [
  {
    motivo: 'não é de uma pessoa: é regra, conta, igreja, evento, bem ou documento da entidade',
    colunas: {
      'interno.geracoes_isentas': 'exercicio gerado_em',
      'interno.limpeza_config': 'por_dia ligada_em marca',
      'interno.numeracao_associados': 'ultimo',
      'interno.numeracao_recibos': 'ano ultimo',
      avisos: 'titulo texto valido_ate',
      bairros: 'nome',
      balanco_eventos: 'acao texto',
      balancos:
        'exercicio situacao resumo nota_tesouraria fechado_em analise_diretoria analisado_em parecer parecer_texto parecer_em assembleia_data assembleia_ata motivo_devolucao',
      categorias_financeiras: 'nome tipo ordem sistema',
      comissao_registros: 'tipo data titulo texto',
      comissoes: 'nome tipo area finalidade inicio fim encerrada_em motivo_encerramento',
      config_assembleias:
        'antecedencia_dias meses_ago dia_minimo_ago minutos_segunda_chamada faltas_aviso faltas_pauta anos_mandato membros_conselho_fiscal prazo_pedido_age_dias',
      config_carga_inicial: 'termina_em prazo_ligar_igreja',
      config_credencial: 'fim_mandato texto_verso',
      config_digital: 'ligada_em prazo_ate mudada_por falhou_em falha',
      config_financeiro: 'dia_vencimento_mensal dia_vencimento_anual prazo_taxa_inscricao cobranca_automatica_desde',
      config_igrejas:
        'transicao_ate dias_para_mandar dias_cartao_cnpj readequacao_ate dias_tolerancia_alvara dias_apos_recusa dias_natureza dias_readequacao',
      config_notificacoes: 'ultimo_dia_gerado',
      config_patrimonio: 'antecedencia_dias prazo_maximo_dias texto_termo',
      conselho_meses: 'competencia decisao ressalva entradas saidas lancamentos saldo_inicio saldo_fim decidido_em impressao',
      contas_financeiras: 'nome tipo saldo_inicial saldo_inicial_em',
      credencial_modelos: 'nome descricao tipo prioridade regra exclusivo_valor exclusivo_pago_em',
      dados_comep: 'cnpj endereco_sede telefone whatsapp email instagram facebook youtube reunioes_mensais nome sigla',
      dados_pagamento: 'pix_tipo pix_chave pix_nome banco agencia conta',
      denominacoes: 'nome sigla tradicao logotipo logotipo_em',
      emprestimo_itens: 'quantidade devolvida',
      encontro_portarias: 'segredo',
      esclarecimentos: 'competencia pergunta perguntado_em resposta resposta_arquivo respondido_em',
      eventos:
        'tipo titulo descricao local inicio fim orcamento orcamento_aprovado_em inscricao_ate vagas taxa situacao publicado_em cancelado_em motivo_cancelamento orcamento_definido_em',
      igreja_analise_itens: 'item situacao motivo decidido_em',
      igreja_documento_partes: 'ordem arquivo_caminho nome_arquivo tamanho acrescentada_em',
      igreja_documentos:
        'tipo descricao arquivo_caminho situacao motivo_recusa conferido_em valido_de valido_ate natureza canal motivo_conferencia conferir_quem_preside_em',
      igreja_filiais: 'tipo nome latitude longitude',
      igrejas:
        'nome cnpj endereco bairro telefone presidente_nome sigla cadastro natureza_juridica natureza_prazo fundada_em membros cep email site convencao ativada_em natureza_desde nomes_conhecidos mandato_max_anos',
      modelos_credencial: 'modelo descricao',
      orcamento_itens: 'valor',
      orcamentos: 'exercicio plano_trabalho aprovado_em_assembleia ata enviado_em',
      patrimonio_baixas: 'quantidade motivo data',
      patrimonio_itens: 'nome categoria descricao quantidade forma_aquisicao adquirido_em valor_unitario local_guarda',
      plano_atividades: 'titulo mes descricao responsavel valor',
      reajustes_cobrancas: 'exercicio vigente_desde a_partir_de aprovado_em_assembleia ata cobrancas associados diferenca papel',
      resolucoes: 'ano numero texto protocolada_em anulada_em motivo_anulacao',
      termos_uso: 'versao resumo partes mudancas vale_a_partir publicado_em',
      titulos_ministeriais: 'nome ordem',
      valores_contribuicao: 'categoria tipo valor vigente_desde aprovado_em_assembleia ata observacao assembleia_informada_em',
    },
  },
  {
    motivo: 'o registro do COMEP: o nome e o número de associado, prometidos na tela',
    colunas: {
      associados: 'numero_registro situacao forma_admissao admitido_em assembleia_data assembleia_ata observacoes',
      evento_inscricoes: 'numero nome igreja situacao valor pago_em cancelada_em motivo aceite_em aceite_texto',
      pessoas: 'nome',
    },
  },
  {
    motivo: 'o registro das assembleias, dos cargos e das comissões (Estatuto)',
    colunas: {
      atas: 'texto arquivo_caminho assinada_secretario_em assinada_presidente_em assinada_secretario_cargo assinada_presidente_cargo',
      comissao_membros: 'desde ate',
      conselho_assinaturas: 'assinado_em',
      deliberacoes: 'maioria votantes a_favor contra abstencoes desligamento_inciso observacao',
      desligamentos: 'inciso data observacao',
      encontro_convidados: 'nome quem_e chegou_em',
      encontro_pauta: 'ordem titulo descricao maioria origem incluido_em',
      encontro_presencas: 'confirmou_em presente_em registrado_por forma',
      encontros:
        'tipo titulo inicio local edital fundamento situacao convocado_em convocado_por cancelado_em motivo_cancelamento presenca_encerrada_em presenca_encerrada_por instalada_em chamada aptos_na_instalacao presentes_aptos_na_instalacao segunda_chamada_minutos presentes_na_instalacao roteiro_abertura roteiro_atual',
      justificativas_falta: 'enviada_em situacao decidida_por decidida_em motivo_decisao',
      mandatos: 'cargo inicio fim encerrado_em motivo_encerramento tirado_pela_assembleia_em documento',
      pedido_age_assinaturas: 'assinado_em retirada_em',
      pedidos_age:
        'titulo justificativa pauta prazo situacao atingido_em atingido_por conta_no_atingimento cancelado_em motivo_cancelamento',
      votacao_apuracao: 'votos',
      votacao_opcoes: 'ordem texto papel',
      votacao_votantes: 'votou_em opcoes',
      votacoes: 'tipo titulo descricao quem_vota max_escolhas maioria fecha_em situacao aberta_em encerrada_em aptos motivo_cancelamento',
    },
  },
  {
    motivo: 'a prova do consentimento, do pedido atendido e do dever de guardar (LGPD, arts. 8º, § 2º, e 16)',
    colunas: {
      'interno.limpezas_dados': 'o_que',
      'interno.limpeza_guardas': 'motivo',
      pedidos_titular: 'tipo situacao resposta respondido_em responder_ate desistiu_em como_desistiu situacao_antes volta_confirmada_em',
      termo_aceites: 'aceito_em aparelho',
      termo_adiamentos: 'primeiro_em',
    },
  },
  {
    motivo: 'a contabilidade: o prazo ainda vai ser definido',
    colunas: {
      // desde quando a pessoa não paga mensalidade, e até quando: explica a cobrança que não existe; o porquê não está escrito
      'interno.isencoes': 'desde ate',
      cobrancas:
        'exercicio tipo competencia vencimento categoria valor situacao pago_em valor_pago forma_pagamento confirmado_em observacao cancelada_como meses_do_anual',
      cobrancas_reajustadas: 'valor_antes valor_depois anual_novo',
      emprestimos:
        'retirada devolucao finalidade situacao termo_texto termo_aceito_em decidido_em motivo retirado_em retirado_por_nome devolvido_em observacao_devolucao',
      informes_pagamento: 'data_pagamento valor forma comprovante_caminho observacao situacao motivo_recusa analisado_em',
      lancamentos: 'tipo data valor descricao comprovante_caminho transferencia_id situacao autorizado_em motivo',
      planos_contribuicao: 'exercicio tipo',
      recibos:
        'ano numero codigo nome numero_registro valor tipo competencia exercicio forma pago_em confirmado_em recebido_por_nome recebido_por_papel situacao motivo_cancelamento cancelado_em cancelado_por_nome origem igreja_cnpj comep_cnpj',
    },
  },
  {
    motivo: 'o título, as igrejas e a função (mostram a fé e são a história do COMEP): o prazo ainda vai ser definido',
    colunas: {
      duvidas_quem_preside: 'eleito_nome cargo posse prazo acerto motivo_acerto acertada_em',
      igreja_acessos_recibos: 'ate retirado_em',
      igreja_diretoria: 'cargo nome inicio fim ordem encerrado_em acrescentado_em conferencia conferido_em motivo_recusa',
      igreja_editores: 'cargo ate retirado_em',
      ministros_a_ligar: 'igreja_informada funcao ligado_em',
      mudancas_igreja: 'campo antes depois valor_anterior valor_novo observacao papel desfeita_em motivo_desfazer',
      titulos_pessoa: 'desde observacao suspenso_em',
      vinculos_igreja: 'funcao inicio fim',
    },
  },
  {
    motivo: 'o que a secretaria e a presidência escreveram ou decidiram: o prazo ainda vai ser definido',
    colunas: {
      notas_da_secretaria: 'tipo texto',
      pedidos_associacao:
        'situacao titulo_desde igreja_informada denominacao_informada funcao declaracoes_em enviado_em mensagem_pendencia aceite_diretor_em assembleia_data assembleia_ata motivo_recusa decisao_em conferindo_desde igreja_bairro',
      pedidos_associacao_itens: 'item situacao motivo conferido_em',
      pedidos_correcao: 'situacao respondido_em campo',
      pedidos_troca_igreja: 'igreja_informada funcao a_partir_de situacao motivo_recusa decidido_em',
      perfis_acesso: 'perfil motivo motivo_retirada valido_ate motivo_data data_antes_da_saida guardada_desde',
    },
  },
  {
    motivo: 'a digital (#99): se sai com os dados da pessoa, a coordenação ainda vai dizer, antes de ligar a digital ou a limpeza',
    colunas: { digitais: 'aparelho motivo_arquivo' },
  },
  {
    motivo: 'o histórico de mudanças de antes da limpeza: o prazo ainda vai ser definido (a gravação da limpeza vai sem o valor apagado)',
    colunas: { auditoria: 'tabela registro_id operacao dados_antes dados_depois usuario_id ocorrido_em' },
  },
  {
    motivo: 'só código técnico ou data, sem dizer nada da pessoa',
    colunas: {
      'interno.codigos_segredos': 'hash',
      'interno.digital_sessoes': 'sessao_id confirmada_em',
      codigos_acesso: 'finalidade expira_em usado_em',
      credenciais: 'codigo substituida_em motivo_substituicao valida_ate renovada_em',
      digitais: 'chave_id',
      inscricoes_push: 'ultimo_envio_em falhas motivo_arquivo',
      // divergencias: só o nome do campo que era diferente ("cpf"), nunca o valor. ligado_em: sem ela, a limpeza não acha a segunda ficha
      ligacoes_cadastro: 'divergencias ligado_em desistiu_por',
      notificacao_preferencias: 'ativou_em recusou_em tipos_desligados',
      notificacoes: 'tipo link chave quando lida_em push_enviado_em push_tentativas',
      // o nome do arquivo já é neutro ("rg.pdf"): interno.nome_neutro_do_anexo
      pedidos_correcao_anexos: 'papel balde caminho documento nome_arquivo tamanho apagar_em apagado_em',
    },
  },
]

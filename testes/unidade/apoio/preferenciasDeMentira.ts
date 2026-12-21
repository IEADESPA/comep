// O que o banco faz com a escolha de Meu perfil › Avisos (interno.salvar_preferencias_avisos, migração 20261221110000),
// para os servidores de mentira dos testes de unidade: "receber" liga ou desliga só os tipos dados (#194); a lista
// inteira, "tipos_desligados", troca tudo (o aplicativo de antes da #194); "silencio_noite" troca o silêncio à noite.
// O banco de verdade é conferido em testes/banco/notificacoes.test.ts.

export type PreferenciasNoBanco = { tipos_desligados: string[]; silencio_noite: boolean }
export type GravacaoDePreferencias = { receber?: Record<string, boolean>; tipos_desligados?: string[]; silencio_noite?: boolean }

export function gravarPreferencias<P extends PreferenciasNoBanco>(banco: P, dados: GravacaoDePreferencias): P {
  const receber = Object.entries(dados.receber ?? {})
  const ficam = dados.tipos_desligados ?? banco.tipos_desligados.filter((tipo) => !receber.some(([dado]) => dado === tipo))
  const desligados = receber.filter(([, chega]) => !chega).map(([tipo]) => tipo)
  return {
    ...banco,
    tipos_desligados: [...new Set([...ficam, ...desligados])].sort(),
    silencio_noite: dados.silencio_noite ?? banco.silencio_noite,
  }
}

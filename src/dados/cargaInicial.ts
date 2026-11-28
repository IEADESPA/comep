// A carga inicial (decisão do presidente de 26/11/2026): a data de fim, nas Configurações. Quem é do COMEP lê; só a
// presidência muda. A regra está em src/utilitarios/cargaInicial.ts e no banco (20261126130500_carga_inicial.sql).
import { cliente, falha, ok, type Resultado } from './cliente'

/** A data de fim (aaaa-mm-dd), ou null se não veio (a tela trata como fechada). */
export async function buscarFimDaCargaInicial(): Promise<Resultado<string | null>> {
  const { data, error } = await cliente()
    .from('config_carga_inicial')
    .select('termina_em')
    .maybeSingle<{ termina_em: string }>()
  return error ? falha(error) : ok(data?.termina_em ?? null)
}

/** Só a presidência muda: sem permissão, o banco não grava nenhuma linha, e a mensagem diz isso. */
export async function salvarFimDaCargaInicial(terminaEm: string): Promise<Resultado<null>> {
  const { data, error } = await cliente()
    .from('config_carga_inicial')
    .update({ termina_em: terminaEm })
    .eq('id', true)
    .select('termina_em')
  if (error) return falha(error)
  if (!data || data.length === 0) return { dados: null, erro: 'Só a presidência muda a data da carga inicial.' }
  return ok(null)
}

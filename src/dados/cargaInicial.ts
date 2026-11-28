// A carga inicial (decisão do presidente de 26/11/2026): a data de fim, nas Configurações. Quem é do COMEP lê; só a
// presidência muda. A regra está em src/utilitarios/cargaInicial.ts e no banco (20261126130500_carga_inicial.sql).
import { cliente, falha, ok, type Resultado } from './cliente'

/**
 * A data de fim (aaaa-mm-dd), ou null se não veio (a tela trata como fechada). Pela função pública (revisão do delta,
 * I-1): o candidato sem perfil e o visitante do site também leem a data (só ela; a configuração continua fechada).
 */
export async function buscarFimDaCargaInicial(): Promise<Resultado<string | null>> {
  const { data, error } = await cliente().rpc('fim_da_carga_inicial')
  return error ? falha(error) : ok((data as string | null) ?? null)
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

/**
 * O prazo do ministro aprovado com a igreja escrita (a regra de 27/11/2026): até essa data (padrão: a AGO de
 * 28/04/2027), ele procura a igreja e a secretaria liga ao cadastro dele; até lá, fica "em regularização". Só a
 * presidência muda (supabase/migrations/20261127140000_ministro_em_regularizacao.sql).
 */
export async function buscarPrazoLigarIgreja(): Promise<Resultado<string | null>> {
  const { data, error } = await cliente()
    .from('config_carga_inicial')
    .select('prazo_ligar_igreja')
    .maybeSingle<{ prazo_ligar_igreja: string }>()
  return error ? falha(error) : ok(data?.prazo_ligar_igreja ?? null)
}

/** Só a presidência muda: sem permissão, o banco não grava nenhuma linha, e a mensagem diz isso. */
export async function salvarPrazoLigarIgreja(prazo: string): Promise<Resultado<null>> {
  const { data, error } = await cliente()
    .from('config_carga_inicial')
    .update({ prazo_ligar_igreja: prazo })
    .eq('id', true)
    .select('prazo_ligar_igreja')
  if (error) return falha(error)
  if (!data || data.length === 0) return { dados: null, erro: 'Só a presidência muda o prazo para ligar a igreja.' }
  return ok(null)
}

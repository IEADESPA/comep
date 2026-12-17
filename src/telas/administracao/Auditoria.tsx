import { useState } from 'react'
import { Carregando } from '../../componentes/Basicos'
import { listarAuditoria, type RegistroLido } from '../../dados/auditoria'
import {
  formatarReais,
  NOME_DA_CATEGORIA,
  NOME_DO_TIPO_VALOR,
  type CategoriaContribuicao,
  type TipoValor,
} from '../../dados/configuracoes'
import { NOME_DO_PERFIL, type Perfil } from '../../dados/perfis'
import { useEmPartes } from '../../estado/useEmPartes'
import { formatarDataHora } from '../../utilitarios/formatos'

const NOME_DA_TABELA: Record<string, string> = {
  pessoas: 'Pessoas',
  perfis_acesso: 'Perfis de acesso',
  associados: 'Associados',
  titulos_pessoa: 'Títulos dos ministros',
  vinculos_igreja: 'Vínculos com igreja',
  igrejas: 'Igrejas',
  denominacoes: 'Denominações',
  titulos_ministeriais: 'Lista de títulos',
  bairros: 'Bairros',
  valores_contribuicao: 'Valores da contribuição',
  dados_comep: 'Dados do COMEP',
  pedidos_associacao: 'Pedidos de associação',
  pedidos_troca_igreja: 'Pedidos de troca de igreja',
  codigos_acesso: 'Códigos de acesso',
  cobrancas: 'Cobranças',
  informes_pagamento: 'Pagamentos informados',
  planos_contribuicao: 'Planos de contribuição',
  config_financeiro: 'Vencimentos',
  lancamentos: 'Lançamentos do caixa',
  contas_financeiras: 'Contas do caixa',
  categorias_financeiras: 'Categorias do caixa',
  balancos: 'Balanços anuais',
  balanco_eventos: 'Histórico dos balanços',
  orcamentos: 'Orçamentos',
  orcamento_itens: 'Itens do orçamento',
}

const CAMPOS_IGNORADOS = new Set(['atualizado_em', 'criado_em', 'criado_por', 'id'])

function descreverOperacao(r: RegistroLido): string {
  if (r.operacao === 'INSERT') return 'Criação'
  if (r.operacao === 'DELETE') return 'Exclusão'
  if (!r.dados_antes?.arquivado_em && r.dados_depois?.arquivado_em) return 'Arquivamento'
  if (r.dados_antes?.arquivado_em && !r.dados_depois?.arquivado_em) return 'Desarquivamento'
  return 'Alteração'
}

/** Nome legível do registro alterado: o nome (pessoa, igreja), o perfil e de quem é, o nº de registro… */
function descreverRegistro(r: RegistroLido): string {
  const dados = r.dados_depois ?? r.dados_antes ?? {}
  const pessoa = typeof dados.pessoa_id === 'string' ? r.nomes[dados.pessoa_id] : undefined
  const partes: string[] = []
  if (typeof dados.nome === 'string') partes.push(dados.nome)
  if (typeof dados.perfil === 'string') partes.push(NOME_DO_PERFIL[dados.perfil as Perfil] ?? dados.perfil)
  if (typeof dados.numero_registro === 'number') partes.push(`Nº ${dados.numero_registro}`)
  if (typeof dados.categoria === 'string' && typeof dados.tipo === 'string') {
    partes.push(
      `${NOME_DA_CATEGORIA[dados.categoria as CategoriaContribuicao]} · ${NOME_DO_TIPO_VALOR[dados.tipo as TipoValor]}: ${formatarReais(Number(dados.valor))}`,
    )
  }
  if (pessoa) partes.push(r.tabela === 'perfis_acesso' ? `de ${pessoa}` : pessoa)
  if (partes.length === 0 && r.registro_id) partes.push(`registro ${r.registro_id.slice(0, 8)}`)
  return partes.join(' ')
}

function valorLegivel(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '(vazio)'
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(valor)) return formatarDataHora(valor)
  return typeof valor === 'object' ? JSON.stringify(valor) : String(valor)
}

function camposAlterados(r: RegistroLido): { campo: string; antes: string; depois: string }[] {
  const antes = r.dados_antes ?? {}
  const depois = r.dados_depois ?? {}
  const campos = new Set([...Object.keys(antes), ...Object.keys(depois)])
  return [...campos]
    .filter((c) => !CAMPOS_IGNORADOS.has(c))
    .filter((c) => JSON.stringify(antes[c] ?? null) !== JSON.stringify(depois[c] ?? null))
    .map((c) => ({ campo: c.replaceAll('_', ' '), antes: valorLegivel(antes[c]), depois: valorLegivel(depois[c]) }))
}

export function Auditoria() {
  const [tabela, setTabela] = useState('')
  return (
    <>
      <h1>Auditoria</h1>
      <p className="detalhe">
        Toda criação, alteração e arquivamento fica registrado aqui automaticamente pelo banco de dados. Este histórico
        não pode ser alterado nem apagado.
      </p>

      <label className="busca">
        Mostrar
        <select value={tabela} onChange={(e) => setTabela(e.target.value)}>
          <option value="">Todas as áreas</option>
          {Object.entries(NOME_DA_TABELA).map(([valor, nome]) => (
            <option key={valor} value={valor}>
              {nome}
            </option>
          ))}
        </select>
      </label>

      {/* outra área é outra lista: com a key, a antiga sai da tela na hora */}
      <ListaDaAuditoria key={tabela} tabela={tabela} />
    </>
  )
}

function ListaDaAuditoria({ tabela }: { tabela: string }) {
  const { itens, temMais, carregando, erro, carregarMais } = useEmPartes<RegistroLido>((ultimo) => listarAuditoria(tabela, ultimo?.id ?? null))
  return (
    <>
      {itens.length > 0 && (
        <ol className="lista" aria-label="Registros da auditoria">
          {itens.map((r) => {
            const alterados = camposAlterados(r)
            const registro = descreverRegistro(r)
            return (
              <li key={r.id} className="lista-item lista-item-estatico">
                <strong>
                  {descreverOperacao(r)} · {NOME_DA_TABELA[r.tabela] ?? r.tabela}
                  {registro && ` · ${registro}`}
                </strong>
                <span>
                  {formatarDataHora(r.ocorrido_em)} — {r.usuario_id ? (r.quem ?? 'usuário sem cadastro') : 'sistema'}
                </span>
                {alterados.length > 0 && (
                  <details>
                    <summary>O que mudou ({alterados.length})</summary>
                    <ul className="mudancas">
                      {alterados.map((m) => (
                        <li key={m.campo}>
                          <strong>{m.campo}:</strong> {m.antes} → {m.depois}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            )
          })}
        </ol>
      )}

      {carregando ? (
        <Carregando />
      ) : erro !== null ? (
        <div className="erro-carga" role="alert">
          <p>{erro}</p>
          <button type="button" className="botao botao-secundario" onClick={carregarMais}>
            Tentar de novo
          </button>
        </div>
      ) : itens.length === 0 ? (
        <p className="vazio">Nenhum registro.</p>
      ) : (
        temMais && (
          <div className="acoes">
            <button type="button" className="botao botao-secundario" onClick={carregarMais}>
              Carregar mais
            </button>
          </div>
        )
      )}
    </>
  )
}

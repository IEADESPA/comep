// CPF e filiação (pai e mãe): vão na credencial do associado (Fase 3.1).
// O próprio ministro preenche enquanto estão vazios; depois, só a secretaria corrige (o banco garante).
import { useId, type ComponentProps } from 'react'
import { Link } from 'react-router'
import type { IdentidadeGravada } from '../dados/credencial'
import { cpfValido, formatarCpf } from '../utilitarios/formatos'
import type { Identidade } from '../utilitarios/identidade'
import { Icone } from './Icone'

/**
 * Um dado da pessoa. Travado (só a secretaria corrige), tem o cadeado e, com `corrigirEm`, o link "Pedir correção"
 * (Meu perfil, desenho "perfil", aprovado em 17/11/2026).
 */
export function CampoDaPessoa({ rotulo, corrigirEm, ...campo }: { rotulo: string; corrigirEm?: string } & ComponentProps<'input'>) {
  const id = useId()
  return (
    <div className="campo-com-link">
      <span className="rotulo-com-link">
        <label htmlFor={id} className={campo.disabled ? 'rotulo-com-cadeado' : undefined}>
          {campo.disabled && <Icone nome="cadeado" tamanho={16} />}
          {rotulo}
        </label>
        {campo.disabled && corrigirEm && (
          <Link to={corrigirEm} className="link-pequeno" aria-label={`Pedir correção: ${rotulo}`}>
            Pedir correção
          </Link>
        )}
      </span>
      <input id={id} {...campo} />
    </div>
  )
}

export function CamposIdentidade({
  valor,
  gravada,
  aoMudar,
  livre = false,
  obrigatorio = false,
  corrigirEm,
}: {
  valor: Identidade
  gravada: IdentidadeGravada
  aoMudar: (v: Identidade) => void
  /** Secretaria/presidência: corrige mesmo o que já foi preenchido */
  livre?: boolean
  /** Pedido de associação: CPF e nome da mãe obrigatórios */
  obrigatorio?: boolean
  /** O endereço do pedido de correção (Meu perfil); sem ele, o dado travado manda falar com a secretaria */
  corrigirEm?: string
}) {
  const travado = (campo: keyof IdentidadeGravada) => !livre && gravada[campo] !== null
  const algumTravado = (['cpf', 'nome_pai', 'nome_mae'] as const).some(travado)
  return (
    <>
      <CampoDaPessoa
        rotulo={obrigatorio ? 'CPF *' : 'CPF'}
        corrigirEm={corrigirEm}
        inputMode="numeric"
        autoComplete="off"
        placeholder="000.000.000-00"
        required={obrigatorio}
        disabled={travado('cpf')}
        value={valor.cpf}
        onChange={(e) => aoMudar({ ...valor, cpf: e.target.value })}
        onBlur={() => cpfValido(valor.cpf) && aoMudar({ ...valor, cpf: formatarCpf(valor.cpf) })}
      />
      <CampoDaPessoa
        rotulo={obrigatorio ? 'Nome da mãe *' : 'Nome da mãe'}
        corrigirEm={corrigirEm}
        required={obrigatorio}
        disabled={travado('nome_mae')}
        value={valor.nome_mae}
        onChange={(e) => aoMudar({ ...valor, nome_mae: e.target.value })}
      />
      <CampoDaPessoa
        rotulo="Nome do pai"
        corrigirEm={corrigirEm}
        disabled={travado('nome_pai')}
        value={valor.nome_pai}
        onChange={(e) => aoMudar({ ...valor, nome_pai: e.target.value })}
      />
      {algumTravado && (
        <p className="detalhe largura-total">
          CPF e filiação vão na credencial: depois de preenchidos, só a secretaria corrige.
          {!corrigirEm && ' Achou um erro? Fale com a secretaria.'}
        </p>
      )}
    </>
  )
}

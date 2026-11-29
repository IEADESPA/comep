import { useState } from 'react'
import { Mensagem, MostrarCarga } from '../../componentes/Basicos'
import { Icone, MarcaCaixa } from '../../componentes/Icone'
import { buscarDadosComep, salvarDadosComep, type CampoDoFormulario, type DadosComep } from '../../dados/site'
import { useCarregar } from '../../estado/useCarregar'
import { useUmaVez } from '../../estado/useUmaVez'
import { linhasDoRodape } from '../../utilitarios/configuracoes'
import { cnpjValido, formatarCnpj, limparCnpj } from '../../utilitarios/formatos'
import { CabecalhoConfig } from './configComum'
import { algumDe, EDITAM_LISTAS, usePerfisDaConta } from './quemMuda'

// Configurações › Dados do COMEP (configuracoes-2, 32.2, rodada 38): o nome, a sigla, o CNPJ, a sede, o contato, as
// redes e a reunião mensal, com a prévia de como aparecem no rodapé do site. A secretaria preenche depois de entrar
// (decisão de 26/11/2026); a presidência e o administrador técnico também mudam. O que estiver vazio não aparece no
// site. O logotipo fica "Em breve" (decidido em 28/11/2026: ainda não há onde guardar o arquivo). A chave PIX e a conta
// NÃO ficam aqui: o visitante lê esta tabela (Configurações › Pagamentos, da fin-lancamento).

type Formulario = Record<CampoDoFormulario, string>

const ROTULOS: Record<CampoDoFormulario, { rotulo: string; dica?: string; tipo?: string; max?: number }> = {
  nome: { rotulo: 'Nome', max: 120 },
  sigla: { rotulo: 'Sigla', max: 20 },
  cnpj: { rotulo: 'CNPJ', dica: 'só os números' },
  endereco_sede: { rotulo: 'Endereço da sede', dica: 'Rua, número, bairro' },
  whatsapp: { rotulo: 'WhatsApp da secretaria', dica: '(94) 9 0000-0000', tipo: 'tel' },
  email: { rotulo: 'E-mail', dica: 'o e-mail da secretaria', tipo: 'email' },
  instagram: { rotulo: 'Instagram', dica: '@usuario' },
  youtube: { rotulo: 'YouTube', dica: 'opcional' },
  reunioes_mensais: { rotulo: 'A reunião mensal', dica: 'Ex.: Toda primeira quinta-feira, às 19h30, na sede' },
}

export function ConfigDadosComep() {
  const podeEditar = algumDe(usePerfisDaConta(), EDITAM_LISTAS)
  const [carga, recarregar] = useCarregar(buscarDadosComep)
  return (
    <div className="config-pagina">
      <CabecalhoConfig titulo="Dados do COMEP" />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(dados) => <FormDadosComep inicial={dados} podeEditar={podeEditar} />}
      </MostrarCarga>
    </div>
  )
}

function FormDadosComep({ inicial, podeEditar }: { inicial: DadosComep; podeEditar: boolean }) {
  const [f, setF] = useState<Formulario>({
    nome: inicial.nome,
    sigla: inicial.sigla,
    cnpj: formatarCnpj(inicial.cnpj),
    endereco_sede: inicial.endereco_sede ?? '',
    whatsapp: inicial.whatsapp ?? '',
    email: inicial.email ?? '',
    instagram: inicial.instagram ?? '',
    youtube: inicial.youtube ?? '',
    reunioes_mensais: inicial.reunioes_mensais ?? '',
  })
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  const [enviando, umaVez] = useUmaVez()

  const cnpj = limparCnpj(f.cnpj)
  const previa = linhasDoRodape({ ...inicial, ...f, cnpj: cnpj || null, nome: f.nome.trim() || inicial.nome, sigla: f.sigla.trim() || inicial.sigla })

  function salvar() {
    if (cnpj && !cnpjValido(cnpj)) {
      setRetorno({ erro: 'CNPJ inválido. Confira os números ou deixe em branco.' })
      return
    }
    void umaVez(async () => {
      const r = await salvarDadosComep({ ...f, cnpj })
      setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso: 'Dados do COMEP salvos. Já aparecem no site.' })
    })
  }

  const campo = (nome: CampoDoFormulario) => {
    const r = ROTULOS[nome]
    return (
      <label className="config-campo">
        {r.rotulo}
        <input
          value={f[nome]}
          placeholder={r.dica}
          type={r.tipo ?? 'text'}
          maxLength={r.max}
          required={nome === 'nome' || nome === 'sigla'}
          disabled={!podeEditar}
          onChange={(e) => setF((atual) => ({ ...atual, [nome]: e.target.value }))}
        />
      </label>
    )
  }

  return (
    <form
      className="config-dados"
      aria-label="Dados do COMEP"
      onSubmit={(e) => {
        e.preventDefault()
        salvar()
      }}
    >
      <div className="config-dados-coluna">
        <p className="config-rotulo">O COMEP</p>
        {campo('nome')}
        <div className="config-dupla">
          {campo('sigla')}
          {campo('cnpj')}
        </div>
        {campo('endereco_sede')}
        <div className="config-logotipo">
          <MarcaCaixa tamanho={40} />
          <span className="config-logotipo-texto">
            <strong>O logotipo</strong>
            <span>hoje, o símbolo provisório</span>
          </span>
          <span className="config-logotipo-acao">Em breve</span>
        </div>
        {/* no celular, o desenho não tem a nota */}
        <p className="config-nota so-computador">
          <Icone nome="check" tamanho={16} />
          O que estiver vazio não aparece no site. A secretaria preenche depois de entrar; toda mudança fica na auditoria.
        </p>
      </div>

      <div className="config-dados-coluna">
        <p className="config-rotulo">Contato e redes</p>
        <div className="config-dupla">
          {campo('whatsapp')}
          {campo('email')}
        </div>
        <div className="config-dupla">
          {campo('instagram')}
          {campo('youtube')}
        </div>
        {campo('reunioes_mensais')}
        {/* no celular, o fim da tela (como no desenho: o logotipo e, depois, o Salvar) */}
        <div className="config-dados-fim">
          <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
          {podeEditar ? (
            <div className="config-salvar">
              <button type="submit" className="botao" disabled={enviando}>
                Salvar
              </button>
            </div>
          ) : (
            <p className="detalhe">Só a secretaria, a presidência e o administrador técnico mudam estes dados.</p>
          )}
        </div>
        <div className="config-previa so-computador">
          <p className="config-rotulo">Como aparece no site</p>
          <div className="config-previa-rodape" aria-label="Como aparece no rodapé do site" role="group">
            <span className="config-previa-marca">
              <MarcaCaixa tamanho={26} />
              <strong>{previa.titulo}</strong>
            </span>
            {previa.linhas.map((l) => (
              <span key={l}>{l}</span>
            ))}
          </div>
        </div>
      </div>
    </form>
  )
}

import { useState } from 'react'
import { Link } from 'react-router'
import { BotaoConfirmarNaLinha, MensagemNoCartao } from '../../componentes/Basicos'
import { Icone, Ladrilho } from '../../componentes/Icone'
import { Chip } from '../../componentes/Telas'
import type { Resultado } from '../../dados/cliente'
import { cadastrarDigital, entrarComDigital, tirarDigital, type MinhaDigital } from '../../dados/digital'
import { nomeDoAparelho } from '../../estado/avisosNoAparelho'
import { useSessao } from '../../estado/contexto'
import { nomesDosPerfis, usadaEm } from '../../utilitarios/digital'
import { formatarDataDeInstante } from '../../utilitarios/formatos'

const UNICA = 'Esta é a sua única digital. Se você tirar, cadastre outra em seguida, entrando com o e-mail e a senha.'

/** Meu perfil › Segurança: a digital ligada, no lugar do "Em breve" (#99, tela 23.10). */
export function CartaoDaDigital({ digital }: { digital: MinhaDigital & { ligada: true } }) {
  const { recarregarConta } = useSessao()
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string | null }>({})
  const [enviando, setEnviando] = useState(false)
  const { aparelhos, confirmada, obrigatoria, perfis } = digital
  const tem = aparelhos.length > 0

  async function fazer(acao: () => Promise<Resultado<null>>, sucesso: string) {
    setRetorno({})
    setEnviando(true)
    const r = await acao()
    setEnviando(false)
    if (r.erro !== null) return setRetorno({ erro: r.erro })
    setRetorno({ sucesso })
    recarregarConta({ manterNaFalha: true })
  }

  return (
    <section className="bloco digital-cartao" aria-labelledby="titulo-digital">
      <div className="digital-topo">
        <Ladrilho area="financas" icone="digital" tamanho={44} />
        <div>
          <h2 id="titulo-digital">A digital ou o rosto</h2>
          <span className="detalhe">
            {obrigatoria ? `Obrigatória para o seu perfil: ${nomesDosPerfis(perfis)}.` : 'Opcional: com ela, você entra sem escrever a senha.'}
          </span>
        </div>
        {tem ? <Chip area="financas">Ligada</Chip> : obrigatoria && <Chip area="eventos">Falta</Chip>}
      </div>
      {tem && (
        <ul className="lista-linhas" aria-label="Os aparelhos com a digital">
          {aparelhos.map((a) => (
            <li key={a.id}>
              <span className="aparelho-linha">
                <Icone nome={a.aparelho.startsWith('Computador') ? 'telao' : 'aparelho'} />
                <span>
                  <strong>{a.aparelho}</strong>
                  <small>{['cadastrada em ' + formatarDataDeInstante(a.cadastrada_em), usadaEm(a.usada_em)].filter(Boolean).join(' · ')}</small>
                </span>
              </span>
              {confirmada && (
                <BotaoConfirmarNaLinha
                  texto="Tirar"
                  confirmar="Confirmar — tirar"
                  aviso={aparelhos.length > 1 ? undefined : obrigatoria ? `${UNICA} Depois do prazo, sem a digital, você entra só como ministro.` : UNICA}
                  desabilitado={enviando}
                  aoConfirmar={() => void fazer(() => tirarDigital(a.id), 'Digital tirada: ela não vale mais neste sistema.')}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="digital-acoes">
        {tem && !confirmada ? (
          // sem a confirmação, quem só tem a senha poria a própria digital aqui (o banco também não deixa)
          <button type="button" className="botao botao-secundario" disabled={enviando} onClick={() => void fazer(entrarComDigital, 'Pronto: este aparelho está confirmado.')}>
            Confirmar com a digital ou o rosto
          </button>
        ) : (
          <button
            type="button"
            className="botao botao-secundario"
            disabled={enviando}
            onClick={() => void fazer(() => cadastrarDigital(nomeDoAparelho()), 'Digital cadastrada: das próximas vezes, entre com ela.')}
          >
            {tem ? 'Cadastrar em outro aparelho' : 'Cadastrar a digital ou o rosto'}
          </button>
        )}
        <Link to="/meu-perfil/seguranca/como-funciona" className="link-forte">
          Como funciona a digital
        </Link>
      </div>
      <MensagemNoCartao sucesso={retorno.sucesso} erro={retorno.erro} />
      <p className="perfis-nota-celular">
        <Icone nome="aparelho" tamanho={18} />
        <span>Cadastre em dois aparelhos: se perder um, você entra pelo outro.</span>
      </p>
    </section>
  )
}

import { useState } from 'react'
import { Outlet } from 'react-router'
import { Mensagem } from '../../componentes/Basicos'
import { Icone } from '../../componentes/Icone'
import { Chip } from '../../componentes/Telas'
import { cadastrarDigital, entrarComDigital, type MinhaDigital } from '../../dados/digital'
import { nomeDoAparelho } from '../../estado/avisosNoAparelho'
import { useSessao } from '../../estado/contexto'
import { adiarDigital, digitalAdiada } from '../../estado/digitalAdiada'
import { chipDosPerfis, faltamDias, oQueVolta, portaoDaDigital, semOQue, type PortaoDaDigital } from '../../utilitarios/digital'
import { formatarData } from '../../utilitarios/formatos'
import { TelaAcesso } from './TelaAcesso'

// A digital de quem tem perfil de acesso ou preside a igreja (#99, tela 23.10, aprovada em 22/12/2026), logo depois de entrar:
//   * no prazo, o convite, com o "Agora não";
//   * passou o prazo, "Falta a sua digital"; quem já cadastrou e entrou com a senha confirma com ela (rodada 20);
//   * ninguém fica trancado: "Entrar só como ministro" abre o sistema com o que o banco deixa ver.
// Com a digital desligada no banco, nada disto aparece.

/** O portão como rota, por fora do portão do termo (src/App.tsx). Sem a conta, quem cuida da tela são os de dentro. */
export function PortaoDaDigitalRota() {
  const { estado } = useSessao()
  const digital = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.digital : undefined
  const portao = portaoDaDigital(digital)
  const [adiado, setAdiado] = useState<PortaoDaDigital | null>(null)
  if (!digital?.ligada || !portao || adiado === portao || digitalAdiada(portao)) return <Outlet />
  return (
    <TelaDaDigital
      key={portao}
      digital={digital}
      portao={portao}
      aoAdiar={() => {
        adiarDigital(portao)
        setAdiado(portao)
      }}
    />
  )
}

export function TelaDaDigital({ digital, portao, aoAdiar }: { digital: MinhaDigital & { ligada: true }; portao: PortaoDaDigital; aoAdiar: () => void }) {
  const { recarregarConta } = useSessao()
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const { perfis } = digital
  const confirmar = portao === 'confirmar'

  async function usarADigital() {
    setErro(null)
    setEnviando(true)
    const r = confirmar ? await entrarComDigital() : await cadastrarDigital(nomeDoAparelho())
    setEnviando(false)
    if (r.erro !== null) setErro(r.erro)
    else recarregarConta()
  }

  return (
    <TelaAcesso compacto>
      <div className="digital-tela">
        <span>
          <Chip area="pessoas">{chipDosPerfis(perfis)}</Chip>
        </span>
        <h1>{confirmar ? 'Confirme que é você' : portao === 'prazo' ? 'Falta a sua digital' : 'Cadastre a sua digital'}</h1>
        {confirmar ? (
          <p>É a primeira vez que você entra por este aparelho.</p>
        ) : portao === 'prazo' ? (
          <p>
            O prazo terminou em {formatarData(digital.prazo_ate)}. Sem ela, você entra só como ministro, sem {semOQue(perfis)}.
          </p>
        ) : (
          <p>Quem tem perfil de acesso passa a entrar com a digital ou o rosto. Leva menos de um minuto.</p>
        )}
        {!confirmar && (
          <ol className="digital-passos">
            {['Toque no botão abaixo', 'O aparelho pede a digital ou o rosto', 'Pronto: das próximas vezes, entre com ela'].map((passo, i) => (
              <li key={passo}>
                <span className="numero-passo" aria-hidden="true">
                  {i + 1}
                </span>
                {passo}
              </li>
            ))}
          </ol>
        )}
        <Mensagem erro={erro} />
        <button type="button" className="botao botao-cheio botao-com-icone digital-botao" disabled={enviando} onClick={() => void usarADigital()}>
          <Icone nome="digital" tamanho={22} />
          {enviando ? 'Esperando o aparelho…' : confirmar ? 'Confirmar com a digital ou o rosto' : 'Cadastrar a digital ou o rosto'}
        </button>
        {confirmar && <p className="digital-nota so-computador">No computador, aparece um QR Code: leia com o celular onde está a sua chave.</p>}
        <button type="button" className="botao botao-secundario botao-cheio" disabled={enviando} onClick={aoAdiar}>
          {portao === 'convite' ? 'Agora não' : 'Entrar só como ministro'}
        </button>
        {portao === 'convite' ? (
          <>
            <p className="digital-nota">
              Até <strong>{formatarData(digital.prazo_ate)}</strong>, você ainda entra só com a senha. {faltamDias(digital.dias)}
            </p>
            <p className="digital-nota">A sua digital não sai do aparelho: o sistema guarda só uma chave que prova que é você.</p>
          </>
        ) : (
          <p className="digital-nota">
            <strong>O seu perfil não foi tirado:</strong> {confirmar ? 'confirmou' : 'cadastrou'}, {oQueVolta(perfis)}.
          </p>
        )}
        {confirmar && (
          <p className="digital-nota">
            <strong>Perdeu o celular?</strong> Fale com {perfis.includes('presidencia') ? 'outra pessoa da presidência' : 'a secretaria'}: ela libera um cadastro novo.
          </p>
        )}
      </div>
    </TelaAcesso>
  )
}

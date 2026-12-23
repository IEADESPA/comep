import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Aviso, MensagemNoCartao, MostrarCarga } from '../../componentes/Basicos'
import { Icone, Ladrilho } from '../../componentes/Icone'
import { Interruptor } from '../../componentes/Interruptor'
import { MioloEmBreve } from '../Simples'
import { DIAS_CONECTADO, entrouEm, sairDosOutrosAparelhos } from '../../dados/autenticacao'
import {
  meusDados,
  minhaPrivacidade,
  NOME_DA_SITUACAO_DO_TITULAR,
  NOME_DO_PEDIDO_DO_TITULAR,
  salvarPrivacidade,
  type MeusDados,
  type MinhaPrivacidade,
} from '../../dados/privacidade'
import { historicoDosMeusDados } from '../../dados/igrejaEdita'
import { buscarDadosComep, type DadosComep } from '../../dados/site'
import { desligarOsOutros, tipoDesteAparelho } from '../../estado/avisosNoAparelho'
import { useSessao } from '../../estado/contexto'
import { useCarregar } from '../../estado/useCarregar'
import { useEscolhas, useEscolhasGravadas } from '../../estado/useEscolhas'
import { formatarData, formatarDataDeInstante, formatarDiaEHora, hojeIso, horaCurta } from '../../utilitarios/formatos'
import { historicoParaMostrar } from '../../utilitarios/historicoDosDados'
import { imprimirRecibo } from '../financeiro/imprimirRecibo'
import { CartaoDaDigital } from './CartaoDaDigital'
import { FolhaDosMeusDados } from './FolhaDosMeusDados'

// Meu perfil › Privacidade e Meu perfil › Segurança (rodadas 19, 20 e 22; parte 13).

/** Meu perfil › Privacidade: o termo aceito, os meus dados, quem mexeu nos dados e as escolhas (rodada 19, "meus-dados"). */
export function MinhaPrivacidadeAba() {
  const [carga, recarregar] = useEscolhasGravadas('privacidade', minhaPrivacidade)
  return <MostrarCarga carga={carga} recarregar={recarregar}>{(p) => <ConteudoPrivacidade p={p} recarregar={recarregar} />}</MostrarCarga>
}

type Escolhas = Pick<MinhaPrivacidade, 'receber_whatsapp' | 'aparecer_aniversariantes'>

function ConteudoPrivacidade({ p, recarregar }: { p: MinhaPrivacidade; recarregar: () => void }) {
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string | null }>({})
  const { escolhas, escolher, retorno: dasEscolhas } = useEscolhas<Escolhas>('privacidade', p, {
    gravar: salvarPrivacidade,
    recarregar,
    guardou: 'Escolha guardada.',
  })
  const [enviando, setEnviando] = useState(false)
  const [papel, setPapel] = useState<{ dados: MeusDados; comep: DadosComep | null } | null>(null)
  const [atual, ...antes] = p.aceites
  // a folha já está montada: a janela de imprimir abre (cada toque no botão lê os dados de novo)
  useEffect(() => {
    if (papel) imprimirRecibo(`meus-dados-comep-${hojeIso()}`)
  }, [papel])

  async function baixar() {
    setEnviando(true)
    const [r, comep] = await Promise.all([meusDados(), buscarDadosComep()])
    setEnviando(false)
    if (r.erro !== null) {
      setRetorno({ erro: r.erro })
      return
    }
    setRetorno({ sucesso: 'O arquivo está pronto: na janela de imprimir, escolha "Salvar como PDF".' })
    setPapel({ dados: r.dados, comep: comep.erro === null ? comep.dados : null })
  }

  return (
    <div className="privacidade">
      {papel && <FolhaDosMeusDados {...papel} />}
      <div className="privacidade-colunas">
        <div className="privacidade-coluna">
          <section className="bloco" aria-labelledby="titulo-termo-aceito">
            <h2 id="titulo-termo-aceito">O termo que você aceitou</h2>
            {atual ? (
              <>
                <p>
                  <strong>Versão {atual.versao}</strong>, aceita em {formatarDataDeInstante(atual.aceito_em)}, às {horaCurta(atual.aceito_em)}
                  {/* "pelo computador · Chrome": só o tipo do aparelho fica em minúscula; o nome do navegador, não */}
                  {atual.aparelho ? `, pelo ${atual.aparelho.charAt(0).toLowerCase()}${atual.aparelho.slice(1)}` : ''}.
                </p>
                {antes.length > 0 && (
                  <p className="detalhe">
                    Antes: {antes.map((a) => `versão ${a.versao}, aceita em ${formatarDataDeInstante(a.aceito_em)}`).join('; ')}.
                  </p>
                )}
              </>
            ) : (
              <p>Você ainda não aceitou o termo.</p>
            )}
            <Link to="/termo-de-uso" className="link-forte">
              Ver o termo
            </Link>
          </section>

          <section className="bloco" aria-labelledby="titulo-seus-dados">
            <h2 id="titulo-seus-dados">Os seus dados</h2>
            <div className="acoes-privacidade">
              <button type="button" className="botao botao-secundario botao-com-icone" disabled={enviando} onClick={() => void baixar()}>
                <Icone nome="baixar" tamanho={18} />
                Baixar os meus dados (PDF)
              </button>
              <Link to="/meu-perfil/correcoes" className="botao botao-secundario">
                Pedir correção
              </Link>
              {/* rodada 38 (termo-lgpd-3): o "Pedir a exclusão" virou "Retirar o consentimento", com a página do pedido */}
              <Link to="/meu-perfil/privacidade/retirar" className="botao botao-secundario">
                Retirar o consentimento
              </Link>
            </div>
            <MensagemNoCartao sucesso={retorno.sucesso} erro={retorno.erro} />
            <p className="privacidade-retirar-nota">
              {/* portão de 28/11/2026: o termo promete "pedir a exclusão" em Privacidade; a frase diz que a retirada também a pede */}
              <strong>Retirar o consentimento</strong> é pedir para sair do COMEP e, junto, pedir a exclusão dos seus dados: o que a lei
              não manda guardar é apagado. A secretaria responde em até 15 dias.
            </p>
            {p.pedidos.length > 0 && (
              <ul className="lista-linhas" aria-label="Os seus pedidos">
                {p.pedidos.map((x) => (
                  <li key={x.id} className="linha-aparelho">
                    <span className="linha-corpo">
                      <strong>
                        {NOME_DA_SITUACAO_DO_TITULAR[x.situacao]} · {formatarDataDeInstante(x.criado_em)}
                      </strong>
                      <span>
                        {NOME_DO_PEDIDO_DO_TITULAR[x.tipo]}
                        {x.texto && `: ${x.texto}`}
                      </span>
                      {x.situacao === 'pendente' && <span>A secretaria responde até {formatarData(x.responder_ate)}.</span>}
                      {x.resposta && <span>Resposta: {x.resposta}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="privacidade-coluna">
          <QuemMexeuNosMeusDados />

          <section className="bloco" aria-labelledby="titulo-aparicoes">
            <h2 id="titulo-aparicoes">Avisos e aparições (opcional)</h2>
            <Interruptor
              rotulo="Receber avisos pelo WhatsApp"
              ligado={escolhas.receber_whatsapp}
              aoMudar={(v) => void escolher({ receber_whatsapp: v })}
            />
            <Interruptor
              rotulo="Aparecer na lista de aniversariantes"
              ligado={escolhas.aparecer_aniversariantes}
              aoMudar={(v) => void escolher({ aparecer_aniversariantes: v })}
            />
            <MensagemNoCartao {...dasEscolhas} />
            <span className="detalhe">
              Sem e-mail: os avisos chegam no sino e no celular (Meu perfil › Avisos). A lista de aniversariantes ainda vai ser feita; a sua
              escolha já fica guardada para ela.
            </span>
          </section>
        </div>
      </div>
    </div>
  )
}

/**
 * "Quem mexeu nos meus dados" (rodada 36, tela 4 no celular, aprovada em 25/11/2026): a frase completa de cada mudança
 * dos últimos 90 dias, com quem mexeu e o papel dele ("Pr. André Souza (preside a Igreja Vida Nova) mudou o seu título:
 * Presbítero → Evangelista"), inclusive o que eu mesmo mudei. Algo errado? O pedido de correção.
 */
function QuemMexeuNosMeusDados() {
  const [carga, recarregar] = useCarregar(historicoDosMeusDados)
  return (
    <section className="bloco quem-mexeu" aria-labelledby="titulo-quem-mexeu">
      <h2 id="titulo-quem-mexeu">Quem mexeu nos meus dados</h2>
      <Link to="/meu-perfil/correcoes" className="botao botao-secundario quem-mexeu-corrigir">
        Algo errado? Pedir correção
      </Link>
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(itens) =>
          itens.length === 0 ? (
            <p className="vazio">Ninguém mexeu nos seus dados nos últimos 90 dias.</p>
          ) : (
            <ul className="lista-quem-mexeu" aria-label="Quem mexeu nos meus dados">
              {historicoParaMostrar(itens).map(({ em, frase: f, vezes }, i) => {
                return (
                  <li key={`${em}-${i}`}>
                    <span className="detalhe">
                      {formatarDiaEHora(em)}
                      {vezes > 1 && ` · ${vezes} vezes`}
                    </span>
                    <span>
                      <strong>{f.quem}</strong>
                      {f.papel && ` (${f.papel})`} {f.acao}
                      {(f.antes || f.depois) && (
                        <>
                          : <s>{f.antes || '—'}</s> → <strong>{f.depois || '—'}</strong>
                        </>
                      )}
                    </span>
                    {f.nota && <span className="detalhe">{f.nota}</span>}
                  </li>
                )
              })}
            </ul>
          )
        }
      </MostrarCarga>
      <p className="nota-rodape">Os últimos 90 dias. Cada mudança feita pela igreja também chega no sino.</p>
    </section>
  )
}

// ---------------------------------------------------------------------
// Meu perfil › Segurança (rodadas 20 e 22; a digital "Em breve" e os aparelhos: em-breve-2, aprovada em 27/11/2026)
// ---------------------------------------------------------------------

const A_DIGITAL_VEM = 'Entrar com a digital chega numa próxima atualização. Por enquanto, entre com o seu e-mail e a sua senha.'
/** A digital ligada no banco (#99); null: ainda "Em breve". */
function useDigitalLigada() {
  const { estado } = useSessao()
  const digital = estado.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.digital : undefined
  return digital?.ligada ? digital : null
}

/** O botão dos aparelhos; a troca da senha (#207) o indica quando não consegue tirar os outros. */
export const SAIR_DOS_OUTROS = 'Sair de todos os outros aparelhos'

/**
 * A digital (a chave de acesso): enquanto está desligada no banco, a parte dela mostra "Em breve" e todos entram com o
 * e-mail e a senha; ligada (#99, tela 23.10), os aparelhos com ela. Ao lado, os aparelhos em que a pessoa entrou; embaixo, a troca da senha.
 */
export function MinhaSeguranca({ trocarSenha }: { trocarSenha: ReactNode }) {
  const digital = useDigitalLigada()
  const [desde, setDesde] = useState<Date | null>(null)
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string | null }>({})
  const [enviando, setEnviando] = useState(false)
  useEffect(() => {
    void entrouEm().then(setDesde)
  }, [])

  return (
    <div className="seguranca">
      <div className="seguranca-grade">
        {digital ? (
          <CartaoDaDigital digital={digital} />
        ) : (
          <section className="bloco" aria-label="A digital: em breve">
            <MioloEmBreve
              area="pessoas"
              icone="digital"
              nome="A digital"
              titulo="h2"
              tamanho="menor"
              frase={A_DIGITAL_VEM}
            />
          </section>
        )}

        <section className="bloco" aria-labelledby="titulo-aparelhos">
          <h2 id="titulo-aparelhos" className="titulo-bloco-menor">
            Os aparelhos em que você entrou
          </h2>
          <p className="aparelho-linha">
            <Icone nome={tipoDesteAparelho() === 'Computador' ? 'telao' : 'aparelho'} />
            <span>
              <strong>Este {tipoDesteAparelho().toLowerCase()}</strong>
              <small>{desde ? `entrou em ${formatarDataDeInstante(desde.toISOString())}, às ${horaCurta(desde.toISOString())}${digital ? ` · conectado por ${DIAS_CONECTADO} dias` : ''}` : 'conectado agora'}</small>
            </span>
          </p>
          <button
            type="button"
            className="botao-linha alinhar-esquerda"
            disabled={enviando}
            onClick={async () => {
              setEnviando(true)
              const r = await sairDosOutrosAparelhos()
              // quem saiu não recebe mais os avisos ali (#101); se isso falhar, a saída dos outros vale do mesmo jeito
              const desligou = r.erro === null && (await desligarOsOutros())
              setEnviando(false)
              if (r.erro !== null) setRetorno({ erro: r.erro })
              else if (desligou) setRetorno({ sucesso: 'Pronto: os outros aparelhos saíram. Este continua conectado.' })
              else setRetorno({ erro: 'Os outros aparelhos saíram, mas não deu para desligar os avisos deles agora. Tente de novo em instantes.' })
            }}
          >
            <Icone nome="sair" tamanho={17} />
            {SAIR_DOS_OUTROS}
          </button>
          <MensagemNoCartao sucesso={retorno.sucesso} erro={retorno.erro} />
        </section>

        {trocarSenha}
      </div>
    </div>
  )
}

/**
 * /meu-perfil/seguranca/como-funciona (rodada 22, "seguranca-3"): no celular e no computador. Com a digital desligada, sem
 * link: quem chega pelo endereço lê primeiro que ela ainda não existe.
 */
export function ComoFuncionaADigital() {
  const ligada = useDigitalLigada() !== null
  const coluna = (icone: 'aparelho' | 'grade', titulo: string, sub: string, passos: ReactNode[], nota: ReactNode) => (
    <section className="bloco como-funciona" aria-label={titulo}>
      <span className="como-funciona-topo">
        <Ladrilho area="pessoas" icone={icone} tamanho={44} />
        <span>
          <strong>{titulo}</strong>
          <span className="detalhe">{sub}</span>
        </span>
      </span>
      <ol>
        {passos.map((p, i) => (
          <li key={i}>{p}</li>
        ))}
      </ol>
      <p className="como-funciona-nota">{nota}</p>
    </section>
  )
  return (
    <div className="tela-nova">
      <p className="trilha">
        <Link to="/meu-perfil/seguranca">← Meu perfil › Segurança</Link>
      </p>
      <h1>Como funciona a digital</h1>
      <p className="sub-tela">Para quem tem perfil de acesso e para o presidente da igreja</p>
      {!ligada && (
        <Aviso titulo="Em breve">
          <p>{A_DIGITAL_VEM} Quando ela chegar, vai funcionar assim:</p>
        </Aviso>
      )}
      <div className="como-funciona-colunas">
        {coluna(
          'aparelho',
          'No celular',
          'o jeito da maioria',
          [
            'Entre com o e-mail e a senha.',
            <>
              Se você tem perfil de acesso ou é presidente de igreja, o sistema pede para <strong>cadastrar a digital</strong> no seu celular. É
              uma vez só.
            </>,
            'Das próximas vezes, entre só com a digital.',
          ],
          <>
            <strong>Não precisa de computador.</strong> Quem só usa o celular faz tudo por ele.
          </>,
        )}
        {coluna(
          'grade',
          'No computador',
          'só para quem usa',
          [
            'Entre com o e-mail e a senha.',
            'O computador pede a confirmação: se ele tem leitor de digital, confirme ali; se não tem, aparece um QR Code: leia com o seu celular e confirme com a digital dele.',
            `Pronto: como no celular, você fica conectado por ${DIAS_CONECTADO} dias, sem pedir de novo.`,
          ],
          'É o caso da secretaria, que trabalha no computador da sede.',
        )}
      </div>
      {ligada ? (
        <p>
          <strong>O ministro comum</strong> continua entrando só com o e-mail e a senha. A digital é obrigatória apenas para quem tem perfil
          de acesso e para o presidente da igreja.
        </p>
      ) : (
        <p>
          <strong>O ministro comum</strong> vai continuar entrando só com o e-mail e a senha. A digital vai ser obrigatória apenas para quem
          tem perfil de acesso e para o presidente da igreja, porque ela também vai assinar os documentos.
        </p>
      )}
    </div>
  )
}

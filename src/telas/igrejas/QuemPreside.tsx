// Quem preside a igreja? (#160; tela 9.32 da rodada 160, aprovada em 21/12/2026). Quando a eleição parcial conferida não
// deixa claro se quem preside a igreja mudou, o acesso de presidente continua com quem tem, e a dúvida vira pendência da
// secretaria e da presidência, com o prazo de 7 dias da posse. Aqui, na ficha da igreja › Diretoria, só enquanto há a
// dúvida: o bloco no alto (o que a parcial diz, quem tem o acesso, a faixa e os dois caminhos) e, no cabeçalho da ficha, o
// selo. "Continua com ..." confirma numa janela (a de Perfis de acesso), com "Como você conferiu", que fica na auditoria.
// "Mudou de presidente" mostra ali mesmo os dois casos, que se resolvem na ficha do ministro: marcar ou desmarcar o
// presidente ali já acerta a pendência (o banco). Nada muda sozinho no prazo: em atraso, o selo e a faixa ficam vermelhos.
// Decisões da coordenação de 22/12/2026: ninguém confirma o próprio acesso (para quem tem o acesso, a frase no lugar dos dois
// caminhos: a ficha do ministro também não deixa a pessoa se marcar nem se desmarcar), e o caso de quem já é associado tem os dois passos, porque a ficha não troca o presidente sozinha.
// #254 (28/12/2026): a mesma pendência vem também da ata da diretoria toda; só muda a frase do que a ata diz. E, desde 29/12/2026,
// da ata que não traz ninguém como presidente, quando quem tem o acesso não aparece nela (sem eleito nem cargo).
// #244 (31/12/2026): e do cargo de presidente tirado da diretoria por ter sido lançado por engano, com o prazo de 7 dias da retirada.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Mensagem } from '../../componentes/Basicos'
import { Icone, Ladrilho } from '../../componentes/Icone'
import { CampoMotivo, Janela } from '../../componentes/Janela'
import { Chip, Selo } from '../../componentes/Telas'
import { continuaQuemPreside, DUVIDA_JA_ACERTADA, DUVIDA_MUDOU, NINGUEM_CONFIRMA_O_PROPRIO, type DuvidaQuemPreside } from '../../dados/igrejas'
import { useUmaVez } from '../../estado/useUmaVez'
import { formatarData, hojeIso, numeroDoRegistro } from '../../utilitarios/formatos'
import { emAtraso, igrejaComArtigo } from '../../utilitarios/quemPreside'
import { somarDias } from '../../utilitarios/regularizacao'
import type { Concluir } from './componentes'

const COMO_CURTO = 'Escreva como você conferiu (de 3 a 500 letras): fica na auditoria.'
const NOME_DE_OUTRO_JEITO = ' O nome pode estar abreviado ou escrito de outro jeito: confira na ata ou com a igreja.'
const MARCAR = '"Marcar como presidente desta igreja"'
const DESMARCAR = '"Desmarcar presidente da igreja"'
const PRESIDENTE_DA_NOVA = '"Presidente da nova igreja"'

/** O selo do cabeçalho da ficha, em qualquer aba: "acertar até dd/mm" no prazo; depois, "atrasado". */
export function SeloQuemPreside({ duvida }: { duvida: DuvidaQuemPreside }) {
  return emAtraso(duvida.prazo, hojeIso()) ? (
    <Chip area="pessoas">Quem preside: atrasado</Chip>
  ) : (
    <Chip area="eventos">Quem preside: acertar até {formatarData(duvida.prazo).slice(0, 5)}</Chip>
  )
}

/** O bloco no alto da aba Diretoria, enquanto há a dúvida. `eu`: a pessoa que está vendo. */
export function BlocoQuemPreside({
  duvida,
  eu,
  concluir,
  recarregar,
}: {
  duvida: DuvidaQuemPreside
  eu: string | null
  concluir: Concluir
  recarregar: () => void
}) {
  const [vista, setVista] = useState<'caminhos' | 'mudou' | 'confirmar'>('caminhos')
  const vistaDeAntes = useRef(vista)
  const tituloMudou = useRef<HTMLElement>(null)
  const botaoMudou = useRef<HTMLButtonElement>(null)
  // o "Mudou de presidente" e o "Voltar" saem da tela ao ser tocados: o foco vai para o título e volta para o botão
  useEffect(() => {
    if (vista === 'mudou') tituloMudou.current?.focus()
    else if (vistaDeAntes.current === 'mudou') botaoMudou.current?.focus()
    vistaDeAntes.current = vista
  }, [vista])
  const idTitulo = useId()
  const atraso = emAtraso(duvida.prazo, hojeIso())
  const quem = duvida.quem_tem
  const numero = duvida.quem_tem_numero === null ? null : numeroDoRegistro(duvida.quem_tem_numero)
  const prazo = formatarData(duvida.prazo)
  const conferida = formatarData(duvida.conferida_em)
  const [ata, diz, como] = duvida.parcial ? ['A eleição parcial', 'elegeu', 'para'] : ['A ata da diretoria', 'traz', 'como']
  const soPeloNome = duvida.eleito_ligado ? '' : ', escrito só pelo nome'
  const ninguem = duvida.eleito === null
  return (
    <section className="bloco quem-preside" aria-labelledby={idTitulo}>
      <div className="quem-preside-cabeca">
        <h2 id={idTitulo} className="quem-preside-titulo">
          Quem preside a igreja?
        </h2>
        {atraso ? (
          <Chip area="pessoas">
            <span className="so-computador">atrasado desde {formatarData(somarDias(duvida.prazo, 1))}</span>
            <span className="so-celular">atrasado</span>
          </Chip>
        ) : (
          <Selo tipo="analise">
            <span className="so-computador">Acertar até {prazo}</span>
            <span className="so-celular">até {prazo.slice(0, 5)}</span>
          </Selo>
        )}
      </div>
      {duvida.cargo_tirado ? (
        <p className="quem-preside-texto">
          <span className="so-computador">
            O cargo de {duvida.cargo} (<strong>{duvida.eleito}</strong>) foi tirado da diretoria em <strong>{formatarData(duvida.posse)}</strong>: tinha sido lançado por engano. Sem esse
            cargo, o sistema não sabe quem preside a igreja. Hoje o acesso de presidente da igreja é de <strong>{quem}</strong>
            {numero && `, ministro nº ${numero}`}.
          </span>
          <span className="so-celular">
            O cargo de {duvida.cargo} (<strong>{duvida.eleito}</strong>) foi tirado em <strong>{formatarData(duvida.posse)}</strong>, por engano no lançamento. Hoje o acesso é de{' '}
            <strong>{quem}</strong>
            {numero && ` (nº ${numero})`}.
          </span>
        </p>
      ) : (
        <p className="quem-preside-texto">
          <span className="so-computador">
            {ata} com posse em {formatarData(duvida.posse)}, conferida em <strong>{conferida}</strong>,{' '}
            {ninguem ? (
              'não traz ninguém como presidente, e o sistema não encontrou nela quem tem hoje o acesso de presidente da igreja: '
            ) : (
              <>
                {diz} <strong>{duvida.eleito}</strong> {como} {duvida.cargo}
                {soPeloNome}.{' '}
                {duvida.eleito_ligado ? 'O sistema não sabe se quem preside a igreja mudou: hoje o acesso de presidente da igreja é de ' : 'O sistema não sabe se é a mesma pessoa que tem hoje o acesso de presidente da igreja: '}
              </>
            )}
            <strong>{quem}</strong>
            {numero && `, ministro nº ${numero}`}.{ninguem && NOME_DE_OUTRO_JEITO}
          </span>
          <span className="so-celular">
            {ata} {!duvida.parcial && `com posse em ${formatarData(duvida.posse)}, `}conferida em <strong>{conferida}</strong>
            {!duvida.parcial && ','}{' '}
            {ninguem ? (
              'não traz ninguém como presidente, e o sistema não encontrou nela '
            ) : (
              <>
                {diz} <strong>{duvida.eleito}</strong> {como} {duvida.cargo}
                {soPeloNome}. {duvida.eleito_ligado ? 'Não dá para saber se quem preside a igreja mudou: hoje o acesso é de ' : 'Não dá para saber se é '}
              </>
            )}
            <strong>{quem}</strong>
            {numero && ` (nº ${numero})`}
            {duvida.eleito_ligado ? '.' : ', que tem hoje o acesso de presidente da igreja.'}
            {ninguem && NOME_DE_OUTRO_JEITO}
          </span>
        </p>
      )}
      {vista !== 'mudou' &&
        (atraso ? (
          <div className="faixa-resultado faixa-perigo faixa-borda">
            <strong className="so-computador">O prazo de 7 dias passou em {prazo}</strong>
            <strong className="so-celular">
              O prazo passou em {prazo}: o acesso continua com {quem}
            </strong>
            <span className="so-computador">Nada mudou sozinho: o acesso continua com {quem}, e o item fica em atraso no Início até alguém acertar.</span>
          </div>
        ) : (
          <div className="faixa-resultado faixa-borda">
            <strong>O acesso continua com {quem} até alguém acertar</strong>
            <span className="so-computador">Nada muda sozinho. Ele entra e manda os documentos da igreja como antes.</span>
          </div>
        ))}
      {vista === 'mudou' ? (
        <div className="quem-preside-mudou">
          <div className="quem-preside-mudou-cabeca">
            <strong ref={tituloMudou} tabIndex={-1} className="quem-preside-mudou-titulo">
              Mudou: quem preside a igreja agora?
            </strong>
            <button type="button" className="botao-texto" onClick={() => setVista('caminhos')}>
              Voltar
            </button>
          </div>
          <div className="quem-preside-casos">
            <div className="quem-preside-caso">
              <span className="so-computador">
                <Ladrilho area="pessoas" icone="ministros" tamanho={40} />
              </span>
              <span className="quem-preside-caso-corpo">
                <strong>Já é ministro associado ao COMEP</strong>
                <ol>
                  <li>
                    Primeiro, na ficha de {quem}, toque em <strong>{DESMARCAR}</strong>. <strong>Este aviso vai sumir. Falta marcar o novo presidente.</strong>
                  </li>
                  <li>
                    Depois, na ficha do novo presidente, toque em <strong>{MARCAR}</strong>. Se ele está em outra igreja, registre ali a troca de igreja, com{' '}
                    <strong>{PRESIDENTE_DA_NOVA}</strong> marcado.
                  </li>
                </ol>
                <Link to="/ministros" className="botao botao-secundario">
                  Procurar nos ministros
                </Link>
              </span>
            </div>
            <div className="quem-preside-caso">
              <span className="so-computador">
                <Ladrilho area="pessoas" icone="perfil" tamanho={40} />
              </span>
              <span className="quem-preside-caso-corpo">
                <strong>Ainda não é associado</strong>
                <span>
                  Na ficha de {quem}, toque em <strong>{DESMARCAR}</strong>. A igreja fica sem o acesso até o novo presidente se associar.
                </span>
                <Link to={`/ministros/${duvida.quem_tem_id}/igreja`} className="botao botao-secundario">
                  Abrir a ficha de {quem}
                </Link>
              </span>
            </div>
          </div>
          <p className="quem-preside-nota">
            <Icone nome="check" tamanho={17} />
            <span>Marcou ou desmarcou na ficha do ministro: esta pendência some sozinha, aqui e no Início.</span>
          </p>
        </div>
      ) : duvida.quem_tem_id === eu ? (
        <p className="quem-preside-texto">{NINGUEM_CONFIRMA_O_PROPRIO}</p>
      ) : (
        <div className="quem-preside-caminhos">
          <div className="quem-preside-caminho">
            <strong className="so-computador">Nada mudou</strong>
            <span className="so-computador">{quem} continua presidindo a igreja. Confira na ata ou com a igreja antes.</span>
            <button type="button" className="botao" onClick={() => setVista('confirmar')}>
              Continua com {quem}
            </button>
          </div>
          <div className="quem-preside-caminho">
            <strong className="so-computador">Mudou</strong>
            <span className="so-computador">Passe o acesso pela ficha do ministro. Marcar ou desmarcar ali já acerta esta pendência.</span>
            <button ref={botaoMudou} type="button" className="botao botao-secundario" onClick={() => setVista('mudou')}>
              Mudou de presidente
            </button>
          </div>
        </div>
      )}
      {vista === 'confirmar' && (
        <JanelaContinua
          duvida={duvida}
          numero={numero}
          aoFechar={() => setVista('caminhos')}
          aoAcertar={(sucesso) => {
            setVista('caminhos')
            concluir({ erro: null }, sucesso)
          }}
          aoMudar={() => {
            setVista('caminhos')
            concluir({ erro: DUVIDA_MUDOU }, '')
            recarregar()
          }}
        />
      )}
    </section>
  )
}

/** "Continua com ...": a janela de confirmação, com "Como você conferiu" (fica na auditoria, com quem e quando). */
function JanelaContinua({
  duvida,
  numero,
  aoFechar,
  aoAcertar,
  aoMudar,
}: {
  duvida: DuvidaQuemPreside
  numero: string | null
  aoFechar: () => void
  /** acertada agora, ou antes, por outra pessoa: a janela fecha, e a ficha carrega de novo com a mensagem */
  aoAcertar: (sucesso: string) => void
  /** chegou outra ata, que esta janela não mostrou: ela fecha, e a ficha carrega de novo */
  aoMudar: () => void
}) {
  const [como, setComo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, umaVez] = useUmaVez()
  const idTitulo = useId()
  const idErro = useId()
  const quem = duvida.quem_tem

  function enviar(e: FormEvent) {
    e.preventDefault()
    const texto = como.trim()
    if (texto.length < 3) return setErro(COMO_CURTO)
    setErro(null)
    void umaVez(async () => {
      const r = await continuaQuemPreside(duvida, texto)
      if (r.erro === DUVIDA_MUDOU) return aoMudar()
      if (r.erro === DUVIDA_JA_ACERTADA) return aoAcertar('Esta pendência já foi acertada.')
      if (r.erro !== null) return setErro(r.erro)
      aoAcertar(`Quem preside a igreja: acertado. O acesso continua com ${quem}.`)
    })
  }

  return (
    <Janela tituloId={idTitulo} classe="janela-tirar janela-quem-preside" aoFechar={aoFechar}>
      <form className="perfis-form" noValidate onSubmit={enviar}>
        <h2 id={idTitulo} className="quem-preside-janela-titulo">
          {quem} continua presidindo a igreja?
        </h2>
        <p className="quem-preside-janela-texto">Confirme só depois de conferir, na ata ou com a igreja, que quem preside {igrejaComArtigo(duvida.igreja)} não mudou.</p>
        <ul className="perfis-avisos">
          <li>
            <Icone nome="check" tamanho={18} />
            <span>
              O acesso de presidente da igreja <strong>continua com {quem}</strong>
              {numero && ` (ministro nº ${numero})`}.
            </span>
          </li>
          <li>
            <Icone nome="check" tamanho={18} />
            <span>A pendência sai do Início da secretaria e da presidência.</span>
          </li>
          <li>
            <Icone nome="olho" tamanho={18} />
            <span>Fica na auditoria: quem confirmou, quando e como conferiu.</span>
          </li>
        </ul>
        <CampoMotivo rotulo="Como você conferiu" valor={como} mudar={setComo} erroId={erro === COMO_CURTO ? idErro : undefined} />
        <Mensagem erro={erro} id={idErro} />
        <div className="perfis-botoes">
          <button type="button" className="botao botao-secundario" onClick={aoFechar}>
            Voltar
          </button>
          {/* com `disabled`, o navegador tiraria o foco do botão no meio do envio; o segundo toque, o umaVez ignora */}
          <button type="submit" className="botao" aria-disabled={enviando}>
            Sim, continua com {quem}
          </button>
        </div>
      </form>
    </Janela>
  )
}

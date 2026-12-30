import { useEffect, useRef, useState, type ComponentProps, type ReactNode, type SyntheticEvent } from 'react'
import type { Resumo } from '../estado/resumos'
import type { Carga } from '../estado/useCarregar'
import { useUmaVezComFoco } from '../estado/useUmaVez'
import { juntarComE } from '../utilitarios/configuracoes'

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <div className="carregando" role="status" aria-live="polite">
      <span className="girador" aria-hidden="true" />
      {texto}
    </div>
  )
}

/** Faixa no topo de todas as telas quando o app está ligado ao banco de teste. */
export function FaixaAmbiente() {
  if (import.meta.env.VITE_AMBIENTE !== 'teste') return null
  return (
    <div className="faixa-teste" role="note">
      Versão de teste: não cadastre dados reais.
    </div>
  )
}

export function Aviso({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="aviso" role="note">
      <h2>{titulo}</h2>
      <div>{children}</div>
    </section>
  )
}

/**
 * O cadastro de quem entrou não chegou (sem internet, ou o servidor não respondeu a tempo): a mensagem e o "Tentar de
 * novo". O Início, as telas dos módulos, a aba Módulos, o Meu pedido e o Meu perfil mostram o mesmo aviso; nos
 * módulos, ele fica no lugar do "Sem acesso", que seria engano (o perfil da pessoa não mudou).
 */
export function ErroDaConta({ mensagem, tentarDeNovo }: { mensagem: string; tentarDeNovo: () => void }) {
  return (
    <Aviso titulo="Algo deu errado">
      <p>{mensagem}</p>
      <button type="button" className="botao" onClick={tentarDeNovo}>
        Tentar de novo
      </button>
    </Aviso>
  )
}

/** O login de quem entrou não está ligado a um cadastro (o Início e a aba Módulos). */
export function SemCadastro({ email }: { email?: string | null }) {
  return (
    <Aviso titulo="Cadastro não encontrado">
      <p>
        O seu login ({email ?? 'sem e-mail'}) ainda não está ligado a um cadastro no Conselho. Procure a secretaria.
      </p>
    </Aviso>
  )
}

/**
 * Mostra "Carregando…", o erro (com "Tentar de novo") ou o conteúdo. Se a recarga falhou e a tela ficou com os dados
 * de antes (`erroDaRecarga`), o erro vem num aviso em cima do conteúdo, que continua na tela.
 */
export function MostrarCarga<T>({
  carga,
  recarregar,
  children,
}: {
  carga: Carga<T>
  recarregar: () => void
  children: (dados: T) => ReactNode
}) {
  if (carga.situacao === 'carregando') return <Carregando />
  if (carga.situacao === 'erro') {
    return (
      <div className="erro-carga" role="alert">
        <p>{carga.erro}</p>
        <button type="button" className="botao botao-secundario" onClick={recarregar}>
          Tentar de novo
        </button>
      </div>
    )
  }
  return (
    <>
      {carga.erroDaRecarga && (
        <div className="erro-carga erro-recarga" role="alert">
          <p>
            <strong>A tela não se atualizou.</strong> {carga.erroDaRecarga} O que está na tela pode estar desatualizado.
          </p>
          <button type="button" className="botao botao-secundario" onClick={recarregar}>
            Tentar de novo
          </button>
        </div>
      )}
      {children(carga.dados)}
    </>
  )
}

/**
 * Uma parte da tela não chegou, e o resto está nela: diz o que faltou, com o "Tentar de novo" (o mesmo aviso da recarga
 * que falhou). Nada faltou: não aparece.
 */
export function ParteQueFaltou({ faltou, erro, recarregar }: { faltou: readonly string[]; erro: string; recarregar: () => void }) {
  if (faltou.length === 0) return null
  return (
    <div className="erro-carga erro-recarga" role="alert">
      <p>
        <strong>Não carregou: {juntarComE(faltou)}.</strong> {erro}
      </p>
      <button type="button" className="botao botao-secundario" onClick={recarregar}>
        Tentar de novo
      </button>
    </div>
  )
}

/**
 * Um bloco montado com várias buscas (src/estado/resumos.ts): o que chegou, com o aviso do que faltou. O `vazio` ("Nada
 * esperando por você agora.") só aparece quando tudo chegou e não há nada mesmo.
 */
export function MostrarResumo<T>({
  carga,
  recarregar,
  vazio,
  children,
}: {
  carga: Carga<Resumo<T>>
  recarregar: () => void
  vazio: ReactNode
  children: (itens: T[]) => ReactNode
}) {
  return (
    <MostrarCarga carga={carga} recarregar={recarregar}>
      {({ itens, faltou, erro }) => (
        <>
          <ParteQueFaltou faltou={faltou} erro={erro} recarregar={recarregar} />
          {itens.length > 0 ? children(itens) : faltou.length === 0 && vazio}
        </>
      )}
    </MostrarCarga>
  )
}

/**
 * Mensagem de resultado de uma ação: sucesso (status) ou erro (alert). O `id` vai no erro, para o campo com problema
 * apontar para ele (aria-describedby).
 */
export function Mensagem({ sucesso, erro, id }: { sucesso?: string | null; erro?: string | null; id?: string }) {
  if (erro) {
    return (
      <p className="erro" role="alert" id={id}>
        {erro}
      </p>
    )
  }
  if (sucesso) {
    return (
      <p className="sucesso" role="status">
        {sucesso}
      </p>
    )
  }
  return null
}

/**
 * A `Mensagem` depois do botão tocado, no cartão dele (#181): não empurra o botão e, se o lugar dela está fora da janela (o
 * celular), fica à vista embaixo. Se cobriu o botão, que estava no pé da janela, a tela rola só o que falta para ele
 * aparecer: o dedo continua nele ou na mensagem, e o segundo toque não cai em outro botão.
 */
export function MensagemNoCartao({ sucesso, erro }: { sucesso?: string | null; erro?: string | null }) {
  const lugar = useRef<HTMLDivElement>(null)
  const tocado = useRef<Element | null>(null)
  useEffect(() => {
    const cartao = lugar.current?.parentElement
    const guardar = (evento: Event) => {
      tocado.current = (evento.target as Element).closest('button')
    }
    cartao?.addEventListener('click', guardar, true)
    return () => cartao?.removeEventListener('click', guardar, true)
  }, [])
  useEffect(() => {
    if (!tocado.current || !lugar.current) return
    // duas medidas: com o cartão ainda no pé da janela, a mensagem só sobe até o lugar dela depois de rolar
    for (let vez = 0; vez < 2; vez++) {
      const botao = tocado.current.getBoundingClientRect()
      const mensagem = lugar.current.getBoundingClientRect()
      if (botao.top >= mensagem.bottom || botao.bottom <= mensagem.top) return
      lugar.current.closest('main')?.scrollBy(0, botao.bottom - mensagem.top)
    }
  }, [sucesso, erro])
  return (
    <div className="mensagem-no-cartao" ref={lugar}>
      <Mensagem sucesso={sucesso} erro={erro} />
    </div>
  )
}

/** Botão de ação que pede confirmação na própria tela (sem janelas do navegador). */
export function BotaoConfirmar({
  texto,
  confirmar,
  aviso,
  aoConfirmar,
  desabilitado,
}: {
  texto: string
  confirmar: string
  aviso: string
  aoConfirmar: () => void
  desabilitado?: boolean
}) {
  return (
    <details className="confirmar">
      <summary className="botao botao-perigo">{texto}</summary>
      <div className="confirmar-caixa">
        <p>{aviso}</p>
        <button type="button" className="botao botao-perigo-cheio" onClick={aoConfirmar} disabled={desabilitado}>
          {confirmar}
        </button>
      </div>
    </details>
  )
}

/** O toque duplo do sistema do celular: 300 ms entre um toque e o outro, mais o tempo do dedo na tela. */
const TOQUE_DUPLO = 400

/**
 * As respostas ("Confirmar — …" e "Não") de uma pergunta aberta no lugar do botão tocado: o segundo clique do clique duplo
 * cai nelas e não vale como resposta (#186); a pergunta fica, com o foco onde estava. Quem conta os cliques é o navegador
 * (`detail`: 1 no clique sozinho, 0 no teclado). No toque, nem todo navegador conta (o WebKit, do iPhone, não):
 * ali vale o tempo desde que a pergunta apareceu.
 */
export function Respostas(props: ComponentProps<'span'>) {
  const [apareceu] = useState(() => performance.now())
  const barrar = (evento: SyntheticEvent, repetido: boolean) => {
    if (!repetido) return
    evento.preventDefault()
    evento.stopPropagation()
  }
  return (
    <span
      className="confirmar-linha"
      {...props}
      onMouseDownCapture={(e) => barrar(e, e.detail > 1)}
      onClickCapture={(e) => barrar(e, e.detail > 1)}
      onTouchEndCapture={(e) => barrar(e, performance.now() - apareceu < TOQUE_DUPLO)}
    />
  )
}

/**
 * Ação sem volta, na própria linha: o primeiro clique só pergunta ("Confirmar — …" ou "Não"). O foco, como no `BotaoArquivar`.
 * Com `desabilitado` durante o envio, o botão perde o foco: `aoConfirmar` devolve `false` se o banco recusou, e ele volta (#259).
 */
export function BotaoConfirmarNaLinha({
  texto,
  confirmar,
  aoConfirmar,
  desabilitado,
}: {
  texto: string
  confirmar: string
  aoConfirmar: () => void | Promise<boolean | undefined>
  desabilitado?: boolean
}) {
  const [perguntando, setPerguntando] = useState<boolean | null>(null)
  const quemAbriu = useRef<HTMLButtonElement>(null)
  const [, comFoco] = useUmaVezComFoco(quemAbriu)
  if (!perguntando) {
    return (
      <button type="button" className="botao-texto" ref={quemAbriu} disabled={desabilitado} autoFocus={perguntando === false} onClick={() => setPerguntando(true)}>
        {texto}
      </button>
    )
  }
  return (
    <Respostas>
      <button
        type="button"
        className="botao-texto texto-perigo"
        disabled={desabilitado}
        onClick={() => {
          setPerguntando(false)
          void comFoco(async () => (await aoConfirmar()) !== false)
        }}
      >
        {confirmar}
      </button>
      <button type="button" className="botao-texto" autoFocus onClick={() => setPerguntando(false)}>
        Não
      </button>
    </Respostas>
  )
}

/**
 * "Arquivar" que pergunta antes, na própria linha: o primeiro clique só pede a confirmação. Um botão toma o lugar do outro,
 * e o foco do teclado acompanha: na pergunta, começa no "Não" (a tecla Enter segurada não confirma sozinha).
 */
export function BotaoArquivar({ rotulo, aoConfirmar }: { rotulo: string; aoConfirmar: () => void }) {
  const [perguntando, setPerguntando] = useState<boolean | null>(null)
  if (!perguntando) {
    return (
      // `false` é a volta da pergunta; `null`, a primeira vez na tela, que não mexe no foco
      <button type="button" className="botao-texto" aria-label={rotulo} autoFocus={perguntando === false} onClick={() => setPerguntando(true)}>
        Arquivar
      </button>
    )
  }
  return (
    <Respostas role="group" aria-label={`${rotulo}?`}>
      <button
        type="button"
        className="botao-texto texto-perigo"
        aria-label={`Confirmar — ${rotulo}`}
        onClick={() => {
          setPerguntando(false)
          aoConfirmar()
        }}
      >
        Confirmar arquivamento
      </button>
      <button type="button" className="botao-texto" autoFocus onClick={() => setPerguntando(false)}>
        Não
      </button>
    </Respostas>
  )
}

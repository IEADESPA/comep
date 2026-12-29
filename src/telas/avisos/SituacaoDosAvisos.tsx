import { MostrarCarga } from '../../componentes/Basicos'
import { CabecalhoFuncao } from '../../componentes/MenuDoModulo'
import { situacaoDosAvisos, type SituacaoDosAvisos } from '../../dados/notificacoes'
import { chavePublicaDoEnvio } from '../../estado/avisosNoAparelho'
import { useCarregar } from '../../estado/useCarregar'
import { formatarDataDeInstante, horaCurta } from '../../utilitarios/formatos'
import { algumDe, MANDAM_RECADO, usePerfisDaConta } from '../administracao/quemMuda'
import { plural } from '../financeiro/util'
import { FaixaDeAviso } from '../pedido/PecasDoPedido'

// Administração › Avisos e notificações (parte 11; o desenho da rodada 19 só trazia o item no menu de Configurações):
// quantos ativaram os avisos no celular, os aparelhos, o último envio e o que o sistema avisa sozinho.

const O_QUE_AVISA: readonly [string, string][] = [
  ['Assembleia ou reunião convocada', 'a todos os associados, na hora da convocação'],
  ['Pedido de AGE', 'a quem pode assinar, quando o pedido é aberto'],
  ['Votação ou enquete aberta', 'a quem pode votar, quando ela abre'],
  ['Aviso novo no mural', 'a quem é do COMEP, quando a secretaria publica'],
  ['Recibo do pagamento', 'a quem pagou, quando a tesouraria confirma (em dinheiro ou pelo PIX): um aviso só, com o número'],
  ['Comprovante conferido', 'a quem pagou, quando a tesouraria confirma uma contribuição de R$ 0,00 (que não dá recibo)'],
  ['Comprovante não confirmado', 'a quem pagou, quando a tesouraria recusa o comprovante, com o motivo'],
  ['Pagamento estornado', 'a quem pagou, quando a tesouraria estorna o pagamento, com o motivo'],
  ['Recibo da igreja', 'a quem preside a igreja e a quem tem o acesso "Recibos", quando a tesouraria recebe o pagamento do modelo exclusivo e quando o pagamento é desfeito (o recibo cancelado, com o motivo)'],
  ['Acesso aos recibos da igreja', 'ao ministro, quando quem preside a igreja dá ou tira o acesso "Recibos"'],
  ['Os dados para pagar mudaram', 'à presidência, quando a chave PIX ou a conta do COMEP muda em Configurações › Pagamentos'],
  ['Pendência no pedido de associação', 'a quem pediu'],
  ['Documentos da igreja', 'ao presidente da igreja, 60 e 30 dias antes de vencer, e se a igreja ficar suspensa'],
  ['Item da igreja devolvido', 'a quem mandou, quando a secretaria devolve um documento ou um item da análise'],
  ['Nome conhecido retirado', 'ao presidente da igreja, quando um nome de "Também conhecida como" vira a sigla de outra igreja'],
  ['Lembrete da contribuição', 'quando a tesouraria aperta "Lembrar todos"'],
  ['Recado do COMEP', 'quando a secretaria, a tesouraria ou a presidência usa "Mandar pelo aplicativo", na ficha do ministro'],
]

const diaEHora = (instante: string) => `${formatarDataDeInstante(instante)} às ${horaCurta(instante)}`

/** "desde 28/12/2026 às 14h32"; com mais de um, "o mais antigo desde…". */
const desde = (n: number, instante: string | null) => (instante ? `, ${n > 1 ? 'o mais antigo ' : ''}desde ${diaEHora(instante)}` : '')

/** "3 avisos esperam o envio, o mais antigo desde 28/12/2026 às 14h32." */
const espera = (s: SituacaoDosAvisos) =>
  `${plural(s.esperando_envio, 'aviso espera', 'avisos esperam')} o envio${desde(s.esperando_envio, s.esperando_desde)}.`

export function SituacaoDosAvisosPagina() {
  const [carga, recarregar] = useCarregar(situacaoDosAvisos)
  const chave = chavePublicaDoEnvio() !== null
  const mandaRecado = algumDe(usePerfisDaConta(), MANDAM_RECADO)
  return (
    <div className="tela-nova">
      <CabecalhoFuncao
        modulo="Administração"
        titulo="Avisos e notificações"
        sub="O sino e a notificação no celular, pelo navegador. Sem e-mail e sem SMS."
      />
      <MostrarCarga carga={carga} recarregar={recarregar}>
        {(s) => (
          <>
            <div className="numeros-avisos">
              <span className="numero-aviso">
                <span className="detalhe">Ativaram os avisos</span>
                <strong>
                  {s.ativaram} de {s.pessoas}
                </strong>
                <span className="detalhe">{s.recusaram} responderam "Agora não"</span>
              </span>
              <span className="numero-aviso">
                <span className="detalhe">Aparelhos recebendo</span>
                <strong>{s.aparelhos}</strong>
                <span className="detalhe">de {s.pessoas_com_aparelho} pessoas</span>
              </span>
              <span className="numero-aviso">
                <span className="detalhe">Avisos nos últimos 7 dias</span>
                <strong>{s.notificacoes_7_dias}</strong>
                <span className="detalhe">no sino de cada pessoa</span>
              </span>
              <span className="numero-aviso">
                <span className="detalhe">Último envio ao celular</span>
                <strong>{s.ultimo_envio ? formatarDataDeInstante(s.ultimo_envio) : '—'}</strong>
                <span className="detalhe">{s.ultimo_envio ? `às ${horaCurta(s.ultimo_envio)}` : 'nenhum ainda'}</span>
              </span>
            </div>

            <section className="bloco" aria-labelledby="titulo-envio-celular">
              <h2 id="titulo-envio-celular">O envio para o celular</h2>
              {chave && s.pessoas_sem_receber > 0 ? (
                <>
                  <FaixaDeAviso area="eventos" icone="alerta">
                    <strong>Os últimos envios ao celular falharam.</strong> Nenhum deu certo{' '}
                    {s.ultimo_envio ? `desde ${diaEHora(s.ultimo_envio)}` : 'até agora'}, e os avisos de {s.pessoas_sem_receber} pessoas
                    ficaram só no sino. Para saber se já estão chegando,{' '}
                    {mandaRecado
                      ? 'mande um recado de teste a um ministro que ativou os avisos: na ficha dele, "Falar pelo WhatsApp" e depois "Mandar pelo aplicativo".'
                      : 'peça à secretaria que mande um recado de teste a um ministro que ativou os avisos.'}{' '}
                    Se chegar ao celular, este destaque some. Se não chegar em 15 minutos,{' '}
                    {mandaRecado ? 'avise a equipe técnica' : 'siga o roteiro em docs/avisos-no-celular.md'}. À noite, quem escolheu o
                    silêncio só recebe a partir das 7h.
                  </FaixaDeAviso>
                  {s.esperando_envio > 0 && <p className="detalhe">{espera(s)}</p>}
                </>
              ) : chave && s.ultimo_envio ? (
                s.atrasados > 0 ? (
                  <>
                    <FaixaDeAviso area="eventos" icone="relogio">
                      <strong>{plural(s.atrasados, 'aviso atrasado', 'avisos atrasados')}</strong>
                      {desde(s.atrasados, s.atrasados_desde)}. O normal é o aviso sair em poucos minutos; depois de 30, conta como
                      atraso. O envio pode ter parado: avise a equipe técnica.
                    </FaixaDeAviso>
                    {s.esperando_envio > s.atrasados && <p className="texto-bloco">Ao todo, {s.esperando_envio} avisos esperam o envio.</p>}
                  </>
                ) : (
                  <>
                    <p className="texto-bloco">
                      Ligado. Os avisos chegam ao celular de quem ativou, respeitando o que cada um escolheu e o silêncio à noite.
                    </p>
                    <p className="detalhe">
                      {s.esperando_envio > 0
                        ? `${espera(s)} O sistema manda a cada 5 minutos; quem escolheu o silêncio à noite recebe a partir das 7h.`
                        : 'Nenhum aviso está esperando o envio.'}
                    </p>
                  </>
                )
              ) : (
                <>
                  <p className="texto-bloco">
                    {chave
                      ? 'A chave pública já está no aplicativo, mas ainda não houve envio. Confira se a função de envio está publicada e agendada.'
                      : 'Ainda não ligado: os avisos aparecem no sino de cada pessoa, mas não chegam ao celular.'}
                    {s.esperando_envio > 0 ? ` ${espera(s)}` : ''}
                  </p>
                  <p className="detalhe">
                    Para ligar, a equipe técnica segue o roteiro em docs/avisos-no-celular.md (as chaves do envio, a função e o
                    agendamento).
                  </p>
                </>
              )}
            </section>

            <section className="bloco" aria-labelledby="titulo-o-que-avisa">
              <h2 id="titulo-o-que-avisa">O que o sistema avisa sozinho</h2>
              <ul className="lista-linhas" aria-label="O que o sistema avisa">
                {O_QUE_AVISA.map(([o, quando]) => (
                  <li key={o} className="linha-aparelho">
                    <span className="linha-corpo">
                      <strong>{o}</strong>
                      <span>{quando}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="detalhe">Cada pessoa escolhe o que chega no celular em Meu perfil › Avisos. No sino, aparece tudo.</p>
            </section>
          </>
        )}
      </MostrarCarga>
    </div>
  )
}

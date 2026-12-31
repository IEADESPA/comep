import type { ReactNode } from 'react'
import { Icone, type NomeIcone } from '../../componentes/Icone'

// As peças das telas da exclusão a pedido (23.7, 23.8 e 23.9): as linhas com ícone e o "O que fica guardado".

/** Linhas curtas, cada uma com o seu ícone. */
export function Linhas({ linhas }: { linhas: readonly (readonly [NomeIcone, ReactNode])[] }) {
  return (
    <ul className="linhas-com-icone">
      {linhas.map(([icone, texto], i) => (
        <li key={i}>
          <Icone nome={icone} tamanho={18} />
          <span>{texto}</span>
        </li>
      ))}
    </ul>
  )
}

/** Quem retirou o consentimento e depois deu um sinal de volta (aceitou o termo, ganhou um cargo): nada é apagado, e a pessoa fica sabendo. */
export function AvisoDeVolta({ sinal }: { sinal: string }) {
  return (
    <p className="faixa-icone area-eventos" role="status">
      <Icone nome="alerta" tamanho={18} traco={2.4} />
      <span>
        <strong>Os seus dados não vão ser apagados.</strong>{' '}
        {`Você retirou o consentimento, mas depois houve um sinal de volta: ${sinal}. Por isso, nada é apagado. Se ainda quiser sair, peça de novo nesta página; se quer ficar, confirme com a secretaria.`}
      </span>
    </p>
  )
}

/** O que fica de quem é, ou foi, associado (rodada 38, "termo-lgpd-3"): tudo o que interno.limpeza_o_que_sai() não apaga. */
export function OQueFicaGuardado({ numero }: { numero?: string | null }) {
  return (
    <section className="bloco retirar-guardado" aria-labelledby="titulo-fica-guardado">
      <h2 id="titulo-fica-guardado">O que fica guardado</h2>
      <Linhas
        linhas={[
          [
            'ministros',
            <>
              Para sempre: o <strong>nome</strong> e o <strong>número de associado</strong>
              {numero && ` (${numero})`}, que é o registro do COMEP. O número não é dado a outra pessoa.
            </>,
          ],
          [
            'relogio',
            'Até o COMEP definir o prazo: o título, as igrejas, as atas e o histórico de mudanças, que guarda também o que estava escrito antes, como um telefone antigo.',
          ],
          [
            'texto',
            'Também: as anotações da secretaria (que podem ter um telefone), os aceites do termo e o seu nome nas inscrições em eventos.',
          ],
          ['financeiro', 'Os pagamentos: pelo prazo que a lei contábil manda.'],
        ]}
      />
    </section>
  )
}

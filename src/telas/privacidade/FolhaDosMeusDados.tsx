// A folha do "Baixar os meus dados (PDF)" (#98; o botão é o do desenho termo-lgpd, "Meu perfil › Privacidade"): só existe
// no papel. A tela lê os dados, monta a folha escondida e abre a janela de imprimir, que salva em PDF (o jeito dos recibos).
// Vai direto no <body> para a impressão esconder o aplicativo inteiro de uma vez (src/estilos.css, .folha-dados).
import { createPortal } from 'react-dom'
import { Simbolo } from '../../componentes/Icone'
import type { MeusDados } from '../../dados/privacidade'
import type { DadosComep } from '../../dados/site'
import { formatarCnpj } from '../../utilitarios/formatos'
import { folhaDosMeusDados } from './conteudoDosMeusDados'

export function FolhaDosMeusDados(props: { dados: MeusDados; comep: DadosComep | null }) {
  return createPortal(<PapelDosMeusDados {...props} />, document.body)
}

export function PapelDosMeusDados({ dados, comep }: { dados: MeusDados; comep: DadosComep | null }) {
  const { nome, geradoEm, secoes, semRegistro } = folhaDosMeusDados(dados)
  const sede = [comep?.cnpj ? `CNPJ ${formatarCnpj(comep.cnpj)}` : null, comep?.endereco_sede].filter(Boolean).join(' · ')
  return (
    <article className="folha-dados" lang="pt-BR">
      <header className="folha-recibo-topo">
        <span className="folha-recibo-marca" aria-hidden="true">
          <Simbolo tamanho={26} />
        </span>
        <span className="folha-recibo-comep">
          <strong>{comep?.sigla ?? 'COMEP'}</strong>
          <span>{comep?.nome ?? 'Conselho de Ministros Evangélicos de Parauapebas'}</span>
          {sede && <span className="folha-recibo-sede">{sede}</span>}
        </span>
      </header>
      <h1>Os meus dados no COMEP</h1>
      <p>
        <strong>{nome}</strong>. Tirado do sistema em {geradoEm}.
      </p>
      <p>
        Aqui está o que o sistema do COMEP guarda sobre você. No lugar do nome de outra pessoa, aparece só o papel dela (&quot;o COMEP&quot;,
        &quot;a sua igreja&quot;). Para que o COMEP usa cada dado, e por quanto tempo, está no termo de uso de dados. Algo errado? Peça a correção em
        Meu perfil › Correções.
      </p>
      {/* igual para todos: não diz se há ou não anotação sobre esta pessoa */}
      <p>
        A secretaria pode ter anotações internas, de trabalho, que não vêm neste arquivo. Quer saber se há alguma sobre você? Peça à secretaria,
        ou em Meu perfil › Privacidade, no botão &quot;Pedir correção&quot;.
      </p>
      {secoes.map((s) => (
        <section key={s.titulo}>
          <h2>{s.titulo}</h2>
          {s.nota && <p className="folha-dados-nota">{s.nota}</p>}
          {s.fichas?.map((f, i) => (
            <div key={i} className="folha-dados-ficha">
              <h3>{f.nome}</h3>
              <dl>
                {f.linhas.map(([rotulo, valor], j) => (
                  <div key={j}>
                    <dt>{rotulo}</dt>
                    <dd>{valor}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
          {s.tabela && s.tabela.linhas.length > 0 && (
            <table>
              <thead>
                <tr>
                  {s.tabela.colunas.map((c) => (
                    <th key={c} scope="col">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.tabela.linhas.map((l, i) => (
                  <tr key={i}>
                    {l.map((celula, j) => (
                      // só o endereço comprido (um link num recado) quebra no meio; data, valor e palavra, nunca
                      <td key={j} className={/\S{30}/.test(celula) ? 'folha-dados-longa' : undefined}>
                        {celula || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ))}
      {semRegistro.length > 0 && (
        <section>
          <h2>Sem nada guardado</h2>
          <p>O sistema não tem registro seu em: {semRegistro.join('; ')}.</p>
        </section>
      )}
    </article>
  )
}

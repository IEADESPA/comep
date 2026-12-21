// A folha do recibo (rodada 39, tela 10.11): sempre branca (é um documento), no claro e no escuro, na tela, no papel e
// no PDF. O COMEP (o nome, o CNPJ e a sede, dos Dados do COMEP), o número antes do ano, o valor, o nome e o nº do
// associado, o que foi pago, a forma, as datas, quem recebeu e o QR que abre a página pública "Conferir recibo".
// O recibo cancelado leva o carimbo CANCELADO por cima. O recibo da igreja (rodada 43, tela 10.14) é o mesmo papel com o
// titular trocado: "Recebemos da Igreja …, CNPJ …", referente ao que a igreja pagou. O CNPJ do COMEP do recibo da igreja é o
// guardado nele, no dia (#149); o recibo da igreja de antes dele e o do ministro mostram o dos Dados do COMEP.
import { Simbolo } from '../../componentes/Icone'
import { QrCode } from '../../componentes/QrCode'
import { formatarReais } from '../../dados/configuracoes'
import { urlConferirRecibo, type Recibo } from '../../dados/recibos'
import type { DadosComep } from '../../dados/site'
import { formatarCnpj, formatarData, numeroDoRegistro } from '../../utilitarios/formatos'
import { confirmadoNoRecibo, daIgreja, dataDoRecibo, numeroDoRecibo, referenteNoRecibo, valorPorExtenso } from '../../utilitarios/recibo'

/** `papel`: a versão de imprimir (preto no branco, sem a borda), a mesma do PDF. */
export function FolhaDoRecibo({ recibo: r, comep, papel = false }: { recibo: Recibo; comep: DadosComep | null; papel?: boolean }) {
  const [antes, destaque, depois] = referenteNoRecibo(r)
  const cnpjDoComep = (r.origem === 'modelo_exclusivo' ? r.comep_cnpj : null) ?? comep?.cnpj
  const sede = [cnpjDoComep ? `CNPJ ${formatarCnpj(cnpjDoComep)}` : null, comep?.endereco_sede].filter(Boolean).join(' · ')
  const cancelado = r.situacao === 'cancelado'
  return (
    <article
      className={['folha-recibo', papel ? 'folha-recibo-papel' : '', cancelado ? 'folha-recibo-cancelada' : ''].filter(Boolean).join(' ')}
      aria-label={`Recibo nº ${numeroDoRecibo(r)}${cancelado ? ', cancelado' : ''}`}
    >
      <header className="folha-recibo-topo">
        <span className="folha-recibo-marca" aria-hidden="true">
          <Simbolo tamanho={26} />
        </span>
        <span className="folha-recibo-comep">
          <strong>{comep?.sigla ?? 'COMEP'}</strong>
          <span>{comep?.nome ?? 'Conselho de Ministros Evangélicos de Parauapebas'}</span>
          {sede && <span className="folha-recibo-sede">{sede}</span>}
        </span>
        <span className="folha-recibo-numero">
          <strong>RECIBO</strong>
          <span>nº {numeroDoRecibo(r)}</span>
        </span>
      </header>
      <div className="folha-recibo-valor">
        <span className="folha-recibo-rotulo">Valor recebido</span>
        <strong>{formatarReais(r.valor)}</strong>
      </div>
      <p className="folha-recibo-texto">
        {r.origem === 'modelo_exclusivo' ? (
          <>
            Recebemos {daIgreja(r.nome)} <strong>{r.nome}</strong>
            {r.igreja_cnpj && `, CNPJ ${formatarCnpj(r.igreja_cnpj)}`}
          </>
        ) : (
          <>
            Recebemos de <strong>{r.nome}</strong>
            {r.numero_registro !== null && `, associado nº ${numeroDoRegistro(r.numero_registro)}`}
          </>
        )}
        , a quantia de{' '}
        <strong>
          {formatarReais(r.valor)} ({valorPorExtenso(r.valor)})
        </strong>
        , referente {antes}
        <strong>{destaque}</strong>
        {depois}.
      </p>
      <dl className="folha-recibo-dados">
        <div>
          <dt>Forma</dt>
          <dd>{r.forma}</dd>
        </div>
        <div>
          <dt>Pago em</dt>
          <dd>{formatarData(r.pago_em)}</dd>
        </div>
        <div>
          <dt>Confirmado em</dt>
          <dd>{confirmadoNoRecibo(r.confirmado_em)}</dd>
        </div>
      </dl>
      <p className="folha-recibo-cidade">{dataDoRecibo(r.confirmado_em)}</p>
      <div className="folha-recibo-pe">
        <span className="folha-recibo-quem">
          <span className="folha-recibo-rotulo">Recebido por</span>
          <strong>{r.recebido_por_nome ?? 'Tesouraria do COMEP'}</strong>
          <span>{[r.recebido_por_papel, 'registrado no sistema'].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="folha-recibo-qr">
          <QrCode texto={urlConferirRecibo(r.codigo)} rotulo={`QR Code para conferir o recibo nº ${numeroDoRecibo(r)}`} />
          <span>confira: {r.codigo}</span>
        </span>
      </div>
      <p className="folha-recibo-rodape">
        Recibo emitido pelo sistema do COMEP. Vale sem assinatura à mão: o QR ou o código, em "Conferir recibo" no site do
        COMEP, mostram se ele é verdadeiro.
      </p>
      {cancelado && (
        <span className="folha-recibo-carimbo" aria-hidden="true">
          CANCELADO
        </span>
      )}
    </article>
  )
}

/** A folha A4 em pé: o recibo na metade de cima e a linha pontilhada para cortar (a prévia e a impressão). */
export function PaginaDoRecibo({ recibo, comep }: { recibo: Recibo; comep: DadosComep | null }) {
  return (
    <div className="pagina-recibo">
      <FolhaDoRecibo recibo={recibo} comep={comep} papel />
      <div className="pagina-recibo-corte" aria-hidden="true">
        <span>corte aqui</span>
      </div>
    </div>
  )
}


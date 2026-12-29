import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router'
import { FaixaAmbiente } from './componentes/Basicos'
import { Layout } from './componentes/Layout'
import { LimiteDeErro } from './componentes/LimiteDeErro'
import { ITENS_MENU } from './componentes/menu'
import { ExigeFuncao, ExigePerfil, RotaProtegida } from './componentes/Rotas'
import { bancoConfigurado } from './dados/cliente'
import { ProvedorSessao } from './estado/ProvedorSessao'
import { VigiaDaTrocaDeTela } from './estado/versaoNova'
import { ConferirDiretoria } from './telas/igrejas/ConferirDiretoria'
import { Acessos } from './telas/administracao/Acessos'
import { Auditoria } from './telas/administracao/Auditoria'
import { ConfigDadosComep } from './telas/administracao/ConfigDadosComep'
import { ConfigListas } from './telas/administracao/ConfigListas'
import { ConfigPagamentos } from './telas/administracao/ConfigPagamentos'
import {
  ConfigAssembleias,
  ConfigCaixa,
  ConfigCargaInicial,
  ConfigMensalidade,
  ConfigRegras,
  Configuracoes,
} from './telas/administracao/Configuracoes'
import { NovaSenha, PrimeiroAcesso } from './telas/acesso/PrimeiroAcesso'
import { CredencialDe, ImprimirCredenciais, ImprimirMinhaCredencial, ListaCredenciais, MinhaCredencial } from './telas/credencial/Credenciais'
import { EditorTelaInteira } from './telas/credencial/EditorModelo'
import { GaleriaModelos, PaginaOrdem, QuemRecebe } from './telas/credencial/Modelos'
import { BibliotecaDeSimbolos } from './telas/credencial/Simbolos'
import { ValidadeEVerso } from './telas/credencial/ValidadeEVerso'
import { DetalheEncontro, EditarEncontro, ListaEncontros, NovoEncontro } from './telas/assembleias/Assembleias'
import { FaltasEJustificativas, PresencaDoEncontro, PresencaEnderecoAntigo, TelaDaPortaria } from './telas/assembleias/Presenca'
import { ConducaoDoEncontro, ConducaoEnderecoAntigo } from './telas/assembleias/Conducao'
import { FechamentoDoEncontro } from './telas/assembleias/Fechamento'
import { TelaoDoEncontro } from './telas/assembleias/Telao'
import { EscolherEncontro } from './telas/assembleias/comum'
import { DetalhePedidoAge, ListaPedidosAge, NovoPedidoAge } from './telas/assembleias/PedidosAge'
import { DetalheComissao, EditarComissao, ListaComissoes, NovaComissao } from './telas/comissoes/Comissoes'
import { DetalheEvento, EditarEvento, ListaEventos, NovoEvento } from './telas/eventos/Eventos'
import { MuralDeAvisos, PainelDaPresidencia } from './telas/avisos/Avisos'
import { SituacaoDosAvisosPagina } from './telas/avisos/SituacaoDosAvisos'
import { ComoFuncionaADigital } from './telas/privacidade/Privacidade'
import { PortaoDaExclusao } from './telas/privacidade/OsSeusDados'
import { EtapasDaExclusaoPagina } from './telas/privacidade/PedidosDeExclusao'
import { ApagarOsMeusDados } from './telas/privacidade/PrivacidadeDoPedido'
import { RetirarConsentimento } from './telas/privacidade/RetirarConsentimento'
import { PortaoDaDigitalRota } from './telas/acesso/Digital'
import { PortaoDoTermoRota, TermoCompleto } from './telas/privacidade/Termo'
import { TermoSecretaria } from './telas/privacidade/TermoSecretaria'
import { DetalheEmprestimo, Patrimonio } from './telas/patrimonio/Patrimonio'
import { DetalheVotacao, EditarVotacao, ListaVotacoes, NovaVotacao } from './telas/votacoes/Votacoes'
import { Diretoria } from './telas/diretoria/Diretoria'
import { ValidarCredencial } from './telas/credencial/ValidarCredencial'
import { ConferirCorrecao } from './telas/correcoes/ConferirCorrecao'
import { Entrar } from './telas/Entrar'
import { DocumentosConselho, Esclarecimentos, MesDoConselhoPagina, PainelConselho, ParecerDoAno } from './telas/conselho/ConselhoFiscal'
import { Financeiro } from './telas/financeiro/Financeiro'
import { ComoPagar } from './telas/financeiro/ComoPagar'
import { ConferirRecibo } from './telas/financeiro/ConferirRecibo'
import { MinhasMensalidades } from './telas/financeiro/MinhasMensalidades'
import { PagamentosDoMinistro } from './telas/financeiro/PagamentosDoMinistro'
import { ReciboDoMinistro } from './telas/financeiro/ReciboDoMinistro'
import { ReciboNaTesouraria } from './telas/financeiro/ReciboNaTesouraria'
import { CadastrarIgreja } from './telas/igrejas/CadastrarIgreja'
import { CentralRegularizacao } from './telas/igrejas/CentralRegularizacao'
import { AnaliseIgreja, ParaConferir } from './telas/igrejas/Conferencia'
import { CorrecoesDaIgreja } from './telas/igrejas/CorrecoesDaIgreja'
import { Denominacoes } from './telas/igrejas/Denominacoes'
import { FichaIgreja } from './telas/igrejas/FichaIgreja'
import { PainelIgrejas, TabelaIgrejas } from './telas/igrejas/ListaIgrejas'
import { Inicio } from './telas/inicio/Inicio'
import { Modulos } from './telas/inicio/Modulos'
import { DetalheInscricao, ListaInscricoes } from './telas/inscricoes/Inscricoes'
import { ConferirConta } from './telas/ministros/ConferirConta'
import { DetalheMinistro } from './telas/ministros/DetalheMinistro'
import { CadastroArquivado, DesistirDaLigacao } from './telas/ministros/LigacaoDaFicha'
import { LigarAIgreja } from './telas/ministros/LigarAIgreja'
import { ListaMinistros } from './telas/ministros/ListaMinistros'
import { NovoMinistro } from './telas/ministros/NovoMinistro'
import { CorrecoesPedidas } from './telas/ministros/CorrecoesPedidas'
import { MudancasDasIgrejas } from './telas/ministros/MudancasDasIgrejas'
import { ComoSeAssociar, CartazAssociar, CriarAcessoPedido } from './telas/pedido/Associar'
import { MeuPedido } from './telas/pedido/MeuPedido'
import { TenhoUmCodigo } from './telas/pedido/TenhoUmCodigo'
import { MeuPerfil } from './telas/portal/MeuPerfil'
import { CadastroDaMinhaIgreja } from './telas/portal/CadastroDaMinhaIgreja'
import { MinhaIgreja } from './telas/portal/MinhaIgreja'
import { ConfiguracaoAusente, EmBreve } from './telas/Simples'
import {
  AgendaPagina,
  ConvocacaoPublicaPagina,
  DiretoriaPagina,
  EventoPublicoPagina,
  IgrejasPagina,
  PaginaInicial,
  PaginaNaoEncontrada,
} from './telas/Site'

// "/comep/" vira "/comep"; com VITE_BASE=/ fica sem prefixo
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || undefined

/**
 * Área do menu: só abre para os perfis do item (a proteção real está no banco). O módulo que ainda não entrou no sistema
 * (`pronto: false`, src/componentes/menu.ts) abre a página "Em breve" no lugar de qualquer tela dele, também para quem
 * digita o endereço; as telas de tela inteira (fora da moldura) levam ao endereço do módulo, que mostra a página.
 */
function Area({ caminho, telaInteira = false }: { caminho: string; telaInteira?: boolean }) {
  const item = ITENS_MENU.find((i) => i.caminho === caminho)
  if (!item) throw new Error(`Item de menu inexistente: ${caminho}`)
  return (
    <ExigePerfil item={item}>
      {item.pronto ? <Outlet /> : telaInteira ? <Navigate to={item.caminho} replace /> : <EmBreve item={item} />}
    </ExigePerfil>
  )
}

export default function App() {
  if (!bancoConfigurado) return <ConfiguracaoAusente />

  return (
    // o limite de erro da moldura: uma exceção ao desenhar nunca mais deixa a página toda branca (07/12/2026); cada rota
    // da moldura tem o seu, no Layout
    <LimiteDeErro telaInteira>
    <ProvedorSessao>
      <FaixaAmbiente />
      <BrowserRouter basename={basename}>
        <Routes>
          {/* Site institucional (público) */}
          <Route index element={<PaginaInicial />} />
          {/* O pedido de associação (rodada 38, 13.9): o "Como se associar", o cartaz do telão e o passo 1 */}
          <Route path="associar" element={<ComoSeAssociar />} />
          <Route path="associar/cartaz" element={<CartazAssociar />} />
          <Route path="associar/pedido" element={<CriarAcessoPedido />} />
          <Route path="entrar" element={<Entrar />} />
          <Route path="primeiro-acesso" element={<PrimeiroAcesso />} />
          <Route path="nova-senha" element={<NovaSenha />} />
          {/* Validação pública da credencial (o QR Code abre aqui, sem login) */}
          <Route path="validar/:codigo" element={<ValidarCredencial />} />
          {/* Conferir o recibo do pagamento (o QR do recibo abre aqui, sem login; rodada 39, tela 10.11) */}
          <Route path="conferir-recibo" element={<ConferirRecibo />} />
          <Route path="conferir-recibo/:codigo" element={<ConferirRecibo />} />
          {/* Convocações das assembleias (edital e pauta), para qualquer pessoa */}
          <Route path="convocacoes/:id" element={<ConvocacaoPublicaPagina />} />
          <Route path="agenda" element={<AgendaPagina />} />
          <Route path="agenda/:id" element={<EventoPublicoPagina />} />
          <Route path="diretoria-do-comep" element={<DiretoriaPagina />} />
          <Route path="igrejas-do-comep" element={<IgrejasPagina />} />

          {/* Portal do membro (exige login); logo depois de entrar, o termo de uso de dados (parte 13) */}
          <Route element={<RotaProtegida />}>
          {/* quem saiu do COMEP e espera a exclusão dos dados: uma página só, em qualquer endereço (23.8) */}
          <Route element={<PortaoDaExclusao />}>
          <Route element={<PortaoDaDigitalRota />}>
          <Route element={<PortaoDoTermoRota />}>
            {/* o termo completo (para ler e baixar), na tela inteira */}
            <Route path="termo-de-uso" element={<TermoCompleto />} />
            {/* O editor do modelo da credencial ocupa a tela inteira (rodada 8, opção 1): fora da moldura */}
            <Route path="credenciais/modelos/:id/editar" element={<Area caminho="/credenciais" telaInteira />}>
              <Route index element={<EditorTelaInteira />} />
            </Route>
            {/* O telão da assembleia (rodada 15, asm-conducao): para a TV ou o projetor, fora da moldura */}
            <Route path="assembleias/telao/:id" element={<Area caminho="/assembleias" telaInteira />}>
              <Route index element={<TelaoDoEncontro />} />
            </Route>
            {/* A tela da portaria, no aparelho deixado na entrada: fora da moldura, sem o menu, a busca e o sino (revisão da parte 14) */}
            <Route path="assembleias/presenca/:id/portaria" element={<Area caminho="/assembleias" telaInteira />}>
              <Route index element={<TelaDaPortaria />} />
            </Route>
            <Route element={<Layout />}>
              <Route path="painel" element={<Inicio />} />
              <Route path="modulos" element={<Modulos />} />
              <Route path="meu-pedido" element={<MeuPedido />} />
              {/* a conta aberta no site passa a abrir a ficha que a secretaria já fez (#112, 13.15) */}
              <Route path="tenho-um-codigo" element={<TenhoUmCodigo />} />
              <Route path="meu-perfil" element={<MeuPerfil />} />
              <Route path="meu-perfil/:aba" element={<MeuPerfil />} />
              <Route path="meu-perfil/seguranca/como-funciona" element={<ComoFuncionaADigital />} />
              <Route path="meu-perfil/privacidade/retirar" element={<RetirarConsentimento />} />
              <Route path="meu-perfil/privacidade/apagar" element={<ApagarOsMeusDados />} />

              <Route path="minhas-mensalidades" element={<Area caminho="/minhas-mensalidades" />}>
                <Route index element={<MinhasMensalidades />} />
                <Route path="como-pagar" element={<ComoPagar />} />
                <Route path="recibos/:id" element={<ReciboDoMinistro />} />
              </Route>

              {/* Cada função do módulo tem endereço próprio (menu do módulo, src/componentes/menu.ts) */}
              <Route path="financeiro" element={<Area caminho="/financeiro" />}>
                <Route index element={<Financeiro />} />
                {/* O recibo do pagamento na tesouraria (rodada 39, tela 10.11): imprimir, o cancelado e os de cada ministro */}
                <Route path="recibos/:id" element={<ReciboNaTesouraria />} />
                {/* o recibo da igreja (rodada 43, tela 10.15): em Caixa › Modelos exclusivos */}
                <Route path="caixa/modelos/recibos/:id" element={<ReciboNaTesouraria />} />
                <Route path="contribuicoes/ministros/:pessoaId" element={<PagamentosDoMinistro />} />
                <Route path=":parte" element={<Financeiro />} />
                <Route path=":parte/:sub" element={<Financeiro />} />
                {/* o reajuste das cobranças em aberto (#136): /financeiro/contribuicoes/cobrancas/reajustar */}
                <Route path=":parte/:sub/:mais" element={<Financeiro />} />
              </Route>
              {/* O Conselho Fiscal mês a mês (Fase 5.5, parte 10) */}
              <Route path="conselho-fiscal" element={<Area caminho="/conselho-fiscal" />}>
                <Route index element={<PainelConselho />} />
                <Route path="meses/:mes" element={<MesDoConselhoPagina />} />
                <Route path="esclarecimentos" element={<Esclarecimentos />} />
                <Route path="parecer" element={<ParecerDoAno />} />
                <Route path="documentos" element={<DocumentosConselho />} />
              </Route>

              <Route path="minha-credencial" element={<Area caminho="/minha-credencial" />}>
                <Route index element={<MinhaCredencial />} />
                <Route path="imprimir" element={<ImprimirMinhaCredencial />} />
              </Route>
              <Route path="credenciais" element={<Area caminho="/credenciais" />}>
                <Route index element={<ListaCredenciais />} />
                <Route path="imprimir" element={<ImprimirCredenciais />} />
                <Route path="modelos" element={<GaleriaModelos />} />
                <Route path="modelos/ordem" element={<PaginaOrdem />} />
                <Route path="modelos/:id/quem-recebe" element={<QuemRecebe />} />
                {/* o editor antigo (um modelo só) virou a galeria dos modelos */}
                <Route path="modelo" element={<Navigate to="/credenciais/modelos" replace />} />
                <Route path="simbolos" element={<BibliotecaDeSimbolos />} />
                <Route path="validade" element={<ValidadeEVerso />} />
                <Route path=":pessoaId" element={<CredencialDe />} />
              </Route>
              <Route path="assembleias" element={<Area caminho="/assembleias" />}>
                <Route index element={<ListaEncontros />} />
                <Route path="novo" element={<NovoEncontro />} />
                <Route path="faltas" element={<FaltasEJustificativas />} />
                <Route path="pedidos" element={<ListaPedidosAge />} />
                <Route path="pedidos/novo" element={<NovoPedidoAge />} />
                <Route path="pedidos/:id" element={<DetalhePedidoAge />} />
                {/* parte 14: a presença (com a tela da portaria), a condução ao vivo e o fechamento, cada uma com endereço */}
                <Route path="presenca" element={<EscolherEncontro funcao="presenca" />} />
                <Route path="presenca/:id" element={<PresencaDoEncontro />} />
                <Route path="conducao" element={<EscolherEncontro funcao="conducao" />} />
                <Route path="conducao/:id" element={<ConducaoDoEncontro />} />
                <Route path="fechamento" element={<EscolherEncontro funcao="fechamento" />} />
                <Route path="fechamento/:id" element={<FechamentoDoEncontro />} />
                <Route path=":id" element={<DetalheEncontro />} />
                <Route path=":id/presenca" element={<PresencaEnderecoAntigo />} />
                <Route path=":id/conducao" element={<ConducaoEnderecoAntigo />} />
                <Route path=":id/editar" element={<EditarEncontro />} />
              </Route>
              <Route path="diretoria" element={<Area caminho="/diretoria" />}>
                <Route index element={<Diretoria />} />
              </Route>
              <Route path="avisos" element={<Area caminho="/avisos" />}>
                <Route index element={<MuralDeAvisos />} />
              </Route>
              <Route path="painel-presidencia" element={<Area caminho="/painel-presidencia" />}>
                <Route index element={<PainelDaPresidencia />} />
              </Route>
              <Route path="eventos" element={<Area caminho="/eventos" />}>
                <Route index element={<ListaEventos />} />
                <Route path="novo" element={<NovoEvento />} />
                <Route path=":id" element={<DetalheEvento />} />
                <Route path=":id/editar" element={<EditarEvento />} />
              </Route>
              <Route path="comissoes" element={<Area caminho="/comissoes" />}>
                <Route index element={<ListaComissoes />} />
                <Route path="nova" element={<NovaComissao />} />
                <Route path=":id" element={<DetalheComissao />} />
                <Route path=":id/editar" element={<EditarComissao />} />
              </Route>
              <Route path="votacoes" element={<Area caminho="/votacoes" />}>
                <Route index element={<ListaVotacoes />} />
                <Route path="nova" element={<NovaVotacao />} />
                <Route path=":id" element={<DetalheVotacao />} />
                <Route path=":id/editar" element={<EditarVotacao />} />
              </Route>
              <Route path="patrimonio" element={<Area caminho="/patrimonio" />}>
                <Route index element={<Patrimonio />} />
                <Route path=":aba" element={<Patrimonio />} />
                <Route path="emprestimos/:id" element={<DetalheEmprestimo />} />
              </Route>
              <Route path="minha-igreja" element={<Area caminho="/minha-igreja" />}>
                <Route index element={<MinhaIgreja />} />
                <Route path=":aba" element={<MinhaIgreja />} />
                {/* os recibos da igreja (rodada 43, tela 10.14): o recibo aberto e quem vê */}
                <Route path="recibos/quem-ve" element={<MinhaIgreja />} />
                <Route path="recibos/:reciboId" element={<MinhaIgreja />} />
                <Route path="ministros/:pessoaId" element={<MinhaIgreja />} />
                <Route path="correcao/:campo" element={<MinhaIgreja />} />
                <Route path="documentos/:tipo" element={<MinhaIgreja />} />
                <Route path="documentos/:tipo/:parte" element={<MinhaIgreja />} />
                {/* mudar a diretoria (rodada 40): acrescentar cargo, a eleição parcial e a ata nova */}
                <Route path="diretoria/:passo" element={<MinhaIgreja />} />
              </Route>
              <Route path="cadastrar-minha-igreja" element={<Area caminho="/cadastrar-minha-igreja" />}>
                <Route index element={<CadastroDaMinhaIgreja />} />
              </Route>

              <Route path="inscricoes" element={<Area caminho="/inscricoes" />}>
                <Route index element={<ListaInscricoes />} />
                <Route path=":id" element={<DetalheInscricao />} />
              </Route>

              <Route path="igrejas" element={<Area caminho="/igrejas" />}>
                <Route index element={<PainelIgrejas />} />
                <Route path="lista" element={<TabelaIgrejas />} />
                <Route path="lista/:filtro" element={<TabelaIgrejas />} />
                <Route path="conferir" element={<ParaConferir parte="novas" />} />
                <Route path="conferir/documentos" element={<ParaConferir parte="documentos" />} />
                <Route path="conferir/correcoes" element={<CorrecoesDaIgreja />} />
                <Route path="conferir/correcoes/:id" element={<ConferirCorrecao daIgreja />} />
                {/* os cargos acrescentados à ata e a eleição parcial (rodada 40, 9.30) */}
                <Route path="conferir/documentos/diretoria/:id" element={<ConferirDiretoria />} />
                <Route path="conferir/:id" element={<AnaliseIgreja />} />
                <Route path="regularizacao" element={<CentralRegularizacao />} />
                <Route path="nova" element={<CadastrarIgreja />} />
                <Route path="denominacoes" element={<Denominacoes />} />
                <Route path=":id" element={<FichaIgreja />} />
                <Route path=":id/:aba" element={<FichaIgreja />} />
              </Route>

              <Route path="ministros" element={<Area caminho="/ministros" />}>
                <Route index element={<ListaMinistros />} />
                <Route path="novo" element={<NovoMinistro />} />
                <Route path="correcoes" element={<CorrecoesPedidas />} />
                <Route path="correcoes/:id" element={<ConferirCorrecao daIgreja={false} />} />
                <Route path="mudancas" element={<MudancasDasIgrejas />} />
                <Route path=":pessoaId" element={<DetalheMinistro />} />
                {/* a secretaria liga o ministro "em regularização" a uma igreja (9.26, parte 5) */}
                <Route path=":pessoaId/ligar" element={<LigarAIgreja />} />
                <Route path=":pessoaId/:aba" element={<DetalheMinistro />} />
                {/* "Tenho um código" (#112, 13.14 e 13.17): abaixo da aba Acesso */}
                <Route path=":pessoaId/acesso/conta/:contaId" element={<ConferirConta />} />
                <Route path=":pessoaId/acesso/desistir" element={<DesistirDaLigacao />} />
                <Route path=":pessoaId/acesso/arquivado" element={<CadastroArquivado />} />
              </Route>

              <Route path="acessos" element={<Area caminho="/acessos" />}>
                <Route index element={<Acessos />} />
              </Route>

              <Route path="configuracoes" element={<Area caminho="/configuracoes" />}>
                <Route index element={<Configuracoes />} />
                {/* as páginas dos cartões (configuracoes-2, rodada 38) */}
                <Route path="dados" element={<ConfigDadosComep />} />
                <Route path="pagamentos" element={<ConfigPagamentos />} />
                <Route path="carga-inicial" element={<ConfigCargaInicial />} />
                <Route path="listas" element={<ConfigListas />} />
                <Route path="mensalidade" element={<ConfigMensalidade />} />
                <Route path="regras" element={<ConfigRegras />} />
                <Route path="assembleias" element={<ConfigAssembleias />} />
                <Route path="caixa" element={<ConfigCaixa />} />
                <Route
                  path="avisos"
                  element={
                    <ExigeFuncao caminho="/configuracoes/avisos">
                      <SituacaoDosAvisosPagina />
                    </ExigeFuncao>
                  }
                />
                <Route
                  path="termo"
                  element={
                    <ExigeFuncao caminho="/configuracoes/termo">
                      <TermoSecretaria />
                    </ExigeFuncao>
                  }
                />
                {/* as etapas de um pedido de exclusão (23.9) */}
                <Route
                  path="termo/:pedidoId"
                  element={
                    <ExigeFuncao caminho="/configuracoes/termo">
                      <EtapasDaExclusaoPagina />
                    </ExigeFuncao>
                  }
                />
              </Route>

              <Route path="auditoria" element={<Area caminho="/auditoria" />}>
                <Route index element={<Auditoria />} />
              </Route>

              {/* Os módulos desenhados que vêm depois do lançamento: por enquanto, só a página "Em breve" (a Area) */}
              <Route path="relatorios" element={<Area caminho="/relatorios" />} />
              <Route path="comunicacao" element={<Area caminho="/comunicacao" />} />
              <Route path="educacao" element={<Area caminho="/educacao" />} />
              <Route path="assessoria" element={<Area caminho="/assessoria" />} />
            </Route>
          </Route>
          </Route>
          </Route>

          </Route>
          <Route path="*" element={<PaginaNaoEncontrada />} />
        </Routes>
        {/* a versão nova que espera entra quando a pessoa muda de tela, fora de um cadastro (rodada 40, 13.12) */}
        <VigiaDaTrocaDeTela />
      </BrowserRouter>
    </ProvedorSessao>
    </LimiteDeErro>
  )
}

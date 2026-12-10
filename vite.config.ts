import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Caminho onde o app é publicado. No GitHub Pages da IEADESPA: https://ieadespa.github.io/comep/
// Numa migração futura (domínio próprio do Conselho), basta definir VITE_BASE=/ no build.
const base = process.env.VITE_BASE ?? '/comep/'
// O ambiente de teste é publicado junto, em /comep/teste/, ligado ao banco de teste (PROJETO.md, seção 14.3)
const ehTeste = process.env.VITE_AMBIENTE === 'teste'
// A marca deste build (issue #132): vai no código (__VERSAO_DO_APP__) e no versao.json, que fica fora do que o
// aparelho guarda. Quando o service worker novo assume, a página compara as duas: igual, ela já é a nova (a primeira
// publicação, o ambiente de teste aberto com o app oficial guardado) e nada muda na tela (B1/B2 do portão de 08/12).
const versaoDoApp = `${new Date().toISOString()}-${Math.random().toString(36).slice(2, 8)}`

export default defineConfig({
  base,
  define: { __VERSAO_DO_APP__: JSON.stringify(versaoDoApp) },
  plugins: [
    react(),
    {
      name: 'versao-do-app',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'versao.json', source: JSON.stringify({ versao: versaoDoApp }) })
      },
    },
    VitePWA({
      registerType: 'autoUpdate',
      pwaAssets: { config: true, overrideManifestIcons: true },
      manifest: {
        name: ehTeste ? 'COMEP — Sistema de Gestão (teste)' : 'COMEP — Sistema de Gestão',
        short_name: ehTeste ? 'COMEP teste' : 'COMEP',
        description: 'Sistema de Gestão do Conselho de Ministros Evangélicos de Parauapebas',
        lang: 'pt-BR',
        theme_color: '#b91c1c',
        background_color: '#ffffff',
        display: 'standalone',
        // O app instalado no celular abre direto no Portal do membro
        start_url: `${base}painel`,
        scope: base,
      },
      workbox: {
        // Guarda só os arquivos do app (telas, estilos, ícones) para abrir com internet ruim.
        // Respostas do banco (dados pessoais) NÃO são guardadas no aparelho.
        // Sem o "webmanifest": o plugin já põe o manifest.webmanifest na lista. Com ele aqui, o arquivo ia duas vezes,
        // com revisões diferentes, e o Workbox recusava a lista inteira: o service worker ficava sem nada guardado e
        // sem a rota das telas (de 11/11 a 08/12/2026; issue #132)
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // o leitor de PDF (pdf.js) só abre na tela da secretaria que confere a correção: não vai para todo aparelho
        globIgnores: ['**/assets/leitorPdf-*.js'],
        // O app instalado do site oficial não responde pelos endereços do ambiente de teste (com ou sem a barra final:
        // /comep/teste e /comep/teste/...; B3 do portão de 08/12)
        navigateFallbackDenylist: [new RegExp(`^${base}teste(/|$)`)],
        // Os avisos no celular (Fase 5.5, parte 11): mostrar a notificação e abrir o sistema ao tocar (public/avisos-sw.js)
        importScripts: ['avisos-sw.js'],
      },
    }),
  ],
})

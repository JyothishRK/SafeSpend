import { loadEnv, type Plugin } from 'vite'
import { PAGES, readOwner, readStyles, renderPage } from '../server/src/lib/pages'

/** Puts the public pages (server/pages) next to the web app. */
export function publicPages(): Plugin {
  const owner = readOwner()
  let api: string | undefined
  return {
    name: 'public-pages',
    configResolved(config) {
      api = process.env.VITE_API_URL ?? loadEnv(config.mode, config.root, 'VITE_').VITE_API_URL
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = req.url?.split('?')[0]
        if (file === '/pages.css') return void res.setHeader('Content-Type', 'text/css').end(readStyles())
        const name = PAGES.find((p) => file === `/${p}.html`)
        if (!name) return next()
        res.setHeader('Content-Type', 'text/html').end(renderPage(name, owner, api))
      })
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        if (!owner.operator || !owner.email) this.warn('server/pages/owner.json is not filled in: the public pages show placeholders')
        for (const name of PAGES) this.emitFile({ type: 'asset', fileName: `${name}.html`, source: renderPage(name, owner, api) })
        this.emitFile({ type: 'asset', fileName: 'pages.css', source: readStyles() })
        // Render serves 404.html for a path without a file, so /login or a reset link opens the app even
        // where no rewrite rule is set.
        const index = bundle['index.html']
        if (index?.type === 'asset') this.emitFile({ type: 'asset', fileName: '404.html', source: index.source })
      },
    },
  }
}

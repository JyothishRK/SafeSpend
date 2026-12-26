import { readFileSync } from 'node:fs'
import path from 'node:path'
import { loadEnv, type Plugin } from 'vite'
import { PAGES, renderPage, type Owner } from './render'

export function publicPages(): Plugin {
  const owner = JSON.parse(readFileSync(path.join(import.meta.dirname, 'owner.json'), 'utf8')) as Owner
  let api: string | undefined
  return {
    name: 'public-pages',
    configResolved(config) {
      api = process.env.VITE_API_URL ?? loadEnv(config.mode, config.root, 'VITE_').VITE_API_URL
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = PAGES.find((p) => req.url?.split('?')[0] === `/${p}.html`)
        if (!name) return next()
        res.setHeader('Content-Type', 'text/html').end(renderPage(name, owner, api))
      })
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        if (!owner.operator || !owner.email) this.warn('site/owner.json is not filled in: the public pages show placeholders')
        for (const name of PAGES) this.emitFile({ type: 'asset', fileName: `${name}.html`, source: renderPage(name, owner, api) })
        // Render serves 404.html for a path without a file, so /login or a reset link opens the app even
        // where no rewrite rule is set.
        const index = bundle['index.html']
        if (index?.type === 'asset') this.emitFile({ type: 'asset', fileName: '404.html', source: index.source })
      },
    },
  }
}

import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Public pages (privacy, terms, support, connector guide) as plain HTML, so that they open without the app,
 * an account or JavaScript. The API serves them, which keeps the connector and all that it links to at one
 * address, and the web app's build (site/plugin.ts) emits the same pages. They live in server/pages, because
 * the host gives the API only the server folder. owner.json holds who runs SafeSpend and how to reach them.
 */
export const PAGES = ['connect', 'support', 'privacy', 'terms'] as const
const NAV = { connect: 'Claude', support: 'Support', privacy: 'Privacy', terms: 'Terms' }
const DEFAULT_API = 'https://safespend-3f05.onrender.com'

const read = (file: string) => readFileSync(path.join(import.meta.dirname, '../../pages', file), 'utf8')

export interface Owner {
  operator: string
  email: string
  updated: string
}

export const readOwner = () => JSON.parse(read('owner.json')) as Owner
export const readStyles = () => read('pages.css')

export function renderPage(name: (typeof PAGES)[number], owner: Owner, apiUrl?: string): string {
  const [, title, source] = /^<title>(.*?)<\/title>\n([\s\S]*)$/.exec(read(`${name}.html`))!
  const values: Record<string, string> = {
    operator: owner.operator || '[name to be added]',
    email: owner.email ? `<a href="mailto:${owner.email}">${owner.email}</a>` : '[contact address to be added]',
    updated: owner.updated,
    mcp: `${(apiUrl || DEFAULT_API).replace(/\/+$/, '')}/mcp`,
  }
  const body = source.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key])
  const nav = PAGES.map((p) => `<a href="/${p}.html"${p === name ? ' aria-current="page"' : ''}>${NAV[p]}</a>`).join('')
  const heading = title.startsWith('SafeSpend') ? title : `${title} · SafeSpend`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/pages.css">
</head>
<body>
<header><a class="brand" href="/"><img src="/favicon.svg" alt="" width="28" height="28">SafeSpend</a><nav aria-label="Pages">${nav}</nav></header>
<main><h1>${title}</h1>
${body}</main>
</body>
</html>
`
}

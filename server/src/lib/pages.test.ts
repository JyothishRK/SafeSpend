import { expect, it } from 'vitest'
import { PAGES, renderPage } from './pages.js'

const owner = { operator: 'Someone', email: 'help@example.com', updated: 'today' }

it.each(PAGES)('%s fills in every value and links only to pages that exist', (name) => {
  const html = renderPage(name, owner, 'https://api.example.com/')
  expect(html).not.toMatch(/\{\{|undefined|to be added/)
  for (const [, page] of html.matchAll(/href="\/(\w+)\.html"/g)) expect(PAGES).toContain(page)
  if (name === 'connect') {
    expect(html).toContain('https://api.example.com/mcp')
    expect(html).toContain('href="https://claude.ai/directory/safespend"')
  } else expect(html).toContain('help@example.com')
})

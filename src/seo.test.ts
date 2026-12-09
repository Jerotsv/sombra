import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
const robots = readFileSync(resolve(process.cwd(), 'public/robots.txt'), 'utf8')

describe('publicación', () => {
  it('Sombra se puede indexar (al contrario que el portfolio)', () => {
    expect(html).not.toMatch(/name="robots"[^>]*noindex/)
    expect(robots).toMatch(/Allow: \//)
    expect(robots).not.toMatch(/^Disallow: \/\s*$/m)
    expect(html).toContain('<link rel="canonical" href="https://jerotsv.github.io/sombra/" />')
    expect(html).toMatch(/<meta name="description" content="[^"]{50,}"/)
  })

  it('las visitas se cuentan con el contador del autor en GoatCounter', () => {
    expect(html).toContain('data-goatcounter="https://jerots.goatcounter.com/count"')
    expect(html).toContain('src="https://gc.zgo.at/count.js"')
  })
})

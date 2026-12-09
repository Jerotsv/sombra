import { describe, expect, it } from 'vitest'
import { ShadeGrid, castShadows } from './shade'
import { astar, mainNetwork, nearestNode, routeFor, segmentShade, type Graph } from './route'
import { sunAt } from './sun'

describe('sombras', () => {
  it('un edificio de 10 m con el sol a 45° proyecta 10 m de sombra hacia el este', () => {
    const g = new ShadeGrid(0, 0, 60, 20, 1)
    castShadows(g, [{ h: 10, ring: [0, 0, 10, 0, 10, 10, 0, 10] }], [], [1, 0], 1)
    expect(g.isShade(5, 5)).toBe(true) // huella
    expect(g.isShade(15, 5)).toBe(true) // sombra
    expect(g.isShade(19.4, 5)).toBe(true)
    expect(g.isShade(21, 5)).toBe(false) // fuera
  })
  it('la copa de un árbol da sombra desplazada', () => {
    const g = new ShadeGrid(-20, -20, 20, 20, 1)
    castShadows(g, [], [{ x: 0, y: 0, h: 10, r: 3 }], [0, -1], 1)
    expect(g.isShade(0, -7)).toBe(true)
    expect(g.isShade(0, 5)).toBe(false)
  })
  it('con el sol bajo, la sombra de la copa se alarga (es una elipse, no un círculo)', () => {
    const shaded = (ratio: number) => {
      const g = new ShadeGrid(-80, -80, 80, 80, 1)
      castShadows(g, [], [{ x: 0, y: 0, h: 10, r: 3 }], [0, -1], ratio)
      let n = 0
      for (let y = -79.5; y < 80; y++) for (let x = -79.5; x < 80; x++) if (g.isShade(x, y)) n++
      return n
    }
    // sol a 45° (ratio 1): elipse de 3 m × 4,2 m; sol a ~11° (ratio 5): mucho más larga
    expect(shaded(5)).toBeGreaterThan(shaded(1) * 3)
    // a lo ancho no crece
    const g = new ShadeGrid(-80, -80, 80, 80, 1)
    castShadows(g, [], [{ x: 0, y: 0, h: 10, r: 3 }], [0, -1], 5)
    expect(g.isShade(0, -35)).toBe(true)
    expect(g.isShade(5, -35)).toBe(false)
  })
  it('en una calle con aceras, cuenta la acera con sombra', () => {
    const g = new ShadeGrid(-20, -20, 120, 20, 1)
    g.fillPolygon([0, 3, 100, 3, 100, 8, 0, 8]) // franja de sombra en la acera norte
    expect(segmentShade(g, [[0, 0], [100, 0]], 5)).toBeGreaterThan(0.95)
    expect(segmentShade(g, [[0, 0], [100, 0]], 0)).toBe(0)
  })
})

describe('sol', () => {
  it('en Madrid a mediodía de julio el sol está alto y al sur, y la sombra va al norte', () => {
    const s = sunAt(new Date('2026-07-15T12:15:00Z'), [-3.7038, 40.4168])
    expect(s.up).toBe(true)
    expect(s.altitude).toBeGreaterThan(1.1) // > 63°
    expect(s.shadowDir[1]).toBeGreaterThan(0.9)
  })
  it('de noche no hay sol', () => {
    expect(sunAt(new Date('2026-07-15T23:00:00Z'), [-3.7038, 40.4168]).up).toBe(false)
  })
})

describe('ruta', () => {
  // Dos caminos de 0 a 3: uno directo al sol (200 m) y otro con rodeo a la sombra (240 m).
  const g: Graph = {
    xy: [[0, 0], [100, 0], [0, 120], [200, 0]],
    adj: [[], [], [], []],
  }
  const link = (a: number, b: number, len: number, shade: number) => {
    g.adj[a].push({ to: b, len, shade, pts: [g.xy[a], g.xy[b]] })
    g.adj[b].push({ to: a, len, shade, pts: [g.xy[b], g.xy[a]] })
  }
  link(0, 1, 100, 0)
  link(1, 3, 100, 0)
  link(0, 2, 120, 1)
  link(2, 3, 120, 1)
  it('la más corta ignora el sol', () => {
    expect(astar(g, 0, 3, 0)!.length).toBe(200)
  })
  it('con preferencia por la sombra elige el rodeo si cabe en el +30 %', () => {
    const r = routeFor(g, 0, 3, 'max')!
    expect(r.route.length).toBe(240)
    expect(r.route.shadeLen).toBe(240)
    expect(r.shortest.length).toBe(200)
  })
})

describe('red principal', () => {
  it('no engancha el origen a un camino aislado', () => {
    const g: Graph = { xy: [[0, 0], [100, 0], [200, 0], [50, 5], [52, 5]], adj: [[], [], [], [], []] }
    const link = (a: number, b: number) => {
      const len = Math.hypot(g.xy[a][0] - g.xy[b][0], g.xy[a][1] - g.xy[b][1])
      g.adj[a].push({ to: b, len, shade: 0, pts: [g.xy[a], g.xy[b]] })
      g.adj[b].push({ to: a, len, shade: 0, pts: [g.xy[b], g.xy[a]] })
    }
    link(0, 1); link(1, 2); link(3, 4)
    expect(nearestNode(g, [51, 5])).toBe(3)
    expect(nearestNode(g, [51, 5], mainNetwork(g))).not.toBe(3)
  })
})

describe('capa de sombra', () => {
  it('el borde de la zona se difumina y el centro queda con toda la opacidad', async () => {
    const { overlayPixels } = await import('./engine')
    const g = new ShadeGrid(0, 0, 200, 200, 2) // 100 × 100 celdas, todo a la sombra
    g.data.fill(1)
    const px = overlayPixels(g, [8, 12, 18, 120], 25)
    const alpha = (i: number, j: number) => px[(j * g.w + i) * 4 + 3]
    expect(alpha(50, 50)).toBe(120)
    expect(alpha(0, 50)).toBe(0)
    expect(alpha(50, 99)).toBe(0)
    expect(alpha(10, 50)).toBeGreaterThan(0)
    expect(alpha(10, 50)).toBeLessThan(120)
    expect(px[(50 * g.w + 50) * 4]).toBe(8)
  })

  it('lo que está al sol queda transparente', async () => {
    const { overlayPixels } = await import('./engine')
    const g = new ShadeGrid(0, 0, 200, 200, 2)
    expect(overlayPixels(g, [8, 12, 18, 120]).every((v) => v === 0)).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import { CELL, PER_TILE, TileSet, UNIT, buildingHeight, crownRadius, parseFloors, parseNum, parsePosList, ringArea, toGlobal, walkKind } from './datos-lib.mjs'
import { crownRadius as appCrownRadius } from '../src/lib/shade'

describe('calles: qué vías se pueden andar', () => {
  it('acepta aceras, calles y avenidas con su tipo', () => {
    expect(walkKind({ highway: 'footway' })).toBe(0)
    expect(walkKind({ highway: 'residential' })).toBe(1)
    expect(walkKind({ highway: 'tertiary' })).toBe(2)
    expect(walkKind({ highway: 'primary' })).toBe(3)
  })
  it('descarta autovías, vías sin tipo y prohibidas a pie', () => {
    expect(walkKind({ highway: 'motorway' })).toBeNull()
    expect(walkKind({ highway: 'trunk' })).toBeNull()
    expect(walkKind({ building: 'yes' })).toBeNull()
    expect(walkKind(undefined)).toBeNull()
    expect(walkKind({ highway: 'footway', foot: 'no' })).toBeNull()
    expect(walkKind({ highway: 'service', access: 'private' })).toBeNull()
    expect(walkKind({ highway: 'toString' })).toBeNull()
  })
  it('una calle privada con paso de peatones permitido sí vale', () => {
    expect(walkKind({ highway: 'service', access: 'private', foot: 'yes' })).toBe(1)
  })
})

describe('edificios y árboles', () => {
  it('área de un cuadrado de 10 m, en cualquier sentido', () => {
    expect(ringArea([0, 0, 10, 0, 10, 10, 0, 10])).toBe(100)
    expect(ringArea([0, 0, 0, 10, 10, 10, 10, 0])).toBe(100)
  })
  it('altura: 3 m por planta más la cubierta', () => {
    expect(buildingHeight(1)).toBe(4)
    expect(buildingHeight(6)).toBe(19)
  })
  it('la copa sale igual en el script y en la app', () => {
    for (const [h, p] of [[2, 0], [5, 40], [12, 150], [30, 400], [1, 10]]) expect(crownRadius(h, p)).toBeCloseTo(appCrownRadius(h, p))
  })
  it('la copa está entre 1 y 9 m', () => {
    expect(crownRadius(2, 0)).toBe(1)
    expect(crownRadius(40, 900)).toBe(9)
  })
  it('lee números con coma decimal del CSV del Ayuntamiento', () => {
    expect(parseNum('0,5')).toBe(0.5)
    expect(parseNum('446828.300')).toBeCloseTo(446828.3)
    expect(parseNum('')).toBeNaN()
    expect(parseNum(undefined)).toBeNaN()
  })
})

describe('GML del Catastro', () => {
  it('lee la lista de coordenadas', () => {
    const line = '<gml:posList srsDimension="2" count="3"> 1.5 2 3 4 1.5 2</gml:posList>'
    expect(parsePosList(line)).toEqual([1.5, 2, 3, 4, 1.5, 2])
    expect(parsePosList('<gml:LinearRing>')).toBeNull()
  })
  it('lee las plantas sobre rasante', () => {
    expect(parseFloors('      <bu-ext2d:numberOfFloorsAboveGround>7</bu-ext2d:numberOfFloorsAboveGround>')).toBe(7)
    expect(parseFloors('<bu-ext2d:numberOfFloorsAboveGround></bu-ext2d:numberOfFloorsAboveGround>')).toBe(0)
    expect(parseFloors('<bu-ext2d:numberOfFloorsBelowGround>2</bu-ext2d:numberOfFloorsBelowGround>')).toBeNull()
  })
})

describe('teselas', () => {
  it('guarda un edificio en la tesela de su centro, en coordenadas relativas', () => {
    const ts = new TileSet()
    ts.addBuilding([-3.7035, 40.4165, -3.7034, 40.4165, -3.7034, 40.4166], 5)
    const [key, t] = [...ts.tiles][0]
    expect(key).toBe(`${Math.floor(-3.7035 / CELL)}_${Math.floor(40.4165 / CELL)}`)
    expect(t.b[0][0]).toBe(160) // 16 m en decímetros
    const lon = t.i * CELL + t.b[0][1] * UNIT
    expect(lon).toBeCloseTo(-3.7035, 6)
  })

  it('una calle que cruza dos teselas se trocea y los extremos coinciden en coordenadas globales', () => {
    const ts = new TileSet()
    const x0 = 10 * PER_TILE - 100 // 100 unidades antes del borde
    ts.addWay([[x0, 50], [x0 + 80, 50], [x0 + 200, 50]], 1)
    const tiles = [...ts.tiles.values()]
    expect(tiles).toHaveLength(2)
    const glob = (t) => t.w.flatMap((r) => { const p = []; for (let k = 1; k < r.length; k += 2) p.push(`${t.i * PER_TILE + r[k]},${t.j * PER_TILE + r[k + 1]}`); return p })
    const [a, b] = tiles.map(glob)
    expect(a.at(-1)).toBe(b[0]) // el nodo compartido es el mismo
    expect(tiles.every((t) => t.w[0][0] === 1)).toBe(true)
  })

  it('una calle con nodos fuera del municipio se corta en trozos', () => {
    const ts = new TileSet()
    ts.addWay([[0, 0], [10, 0], null, [20, 0], [30, 0]], 0)
    const w = [...ts.tiles.values()][0].w
    expect(w).toHaveLength(2)
    expect(w[0]).toEqual([0, 0, 0, 10, 0])
  })

  it('guarda las fuentes en su tesela y solo escribe «f» si hay alguna', () => {
    const ts = new TileSet()
    ts.addFountain(-3.7032, 40.4161)
    ts.addTree(-3.60, 40.41, 8, 60)
    const files = ts.files('2026-12-09')
    const tiles = Object.entries(files).filter(([k]) => k !== 'index.json').map(([, v]) => JSON.parse(v))
    const withF = tiles.filter((t) => t.f)
    expect(withF).toHaveLength(1)
    expect(withF[0].f).toHaveLength(1)
  })

  it('toGlobal redondea a la millonésima de grado', () => {
    expect(toGlobal(-3.7000004, 40.4000006)).toEqual([-3700000, 40400001])
  })

  it('genera el índice con las teselas ordenadas y la fecha', () => {
    const ts = new TileSet()
    ts.addTree(-3.70, 40.41, 8, 60)
    ts.addTree(-3.60, 40.41, 50, 60)
    const files = ts.files('2026-12-09')
    const idx = JSON.parse(files['index.json'])
    expect(idx).toMatchObject({ cell: CELL, unit: UNIT, updated: '2026-12-09' })
    expect(idx.tiles).toEqual([...idx.tiles].sort())
    const tall = JSON.parse(files[`${idx.tiles.find((k) => k.startsWith(String(Math.floor(-3.6 / CELL))))}.json`])
    expect(tall.t[0][2]).toBe(400) // altura limitada a 40 m
  })
})

describe('tipos de calle', () => {
  it('las calles peatonales cuentan como calle normal (se va por los dos lados), igual que fuera de Madrid', () => {
    expect(walkKind({ highway: 'pedestrian' })).toBe(1)
    expect(walkKind({ highway: 'living_street' })).toBe(1)
    expect(walkKind({ highway: 'footway' })).toBe(0)
  })
})

describe('comprobaciones de las descargas', () => {
  it('lee las columnas del CSV y falla con un mensaje claro si falta alguna', async () => {
    const { csvColumns } = await import('./datos-lib.mjs')
    expect(csvColumns('\uFEFFX;Y;ALTURA_TOTAL', ['X', 'Y'])).toEqual({ X: 0, Y: 1, ALTURA_TOTAL: 2 })
    expect(() => csvColumns('X;Y', ['X', 'Y', 'PERIMETRO'])).toThrow('Faltan columnas en el CSV: PERIMETRO')
  })

  it('si una fuente llega casi vacía, no se publica', async () => {
    const { checkMinimums, MINIMUMS } = await import('./datos-lib.mjs')
    const ok = { ...MINIMUMS }
    expect(() => checkMinimums(ok)).not.toThrow()
    expect(() => checkMinimums({ ...ok, árboles: 12 })).toThrow(/árboles 12/)
  })
})

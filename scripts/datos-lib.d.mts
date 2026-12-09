// Tipos de datos-lib.mjs, para usarlo desde los tests en TypeScript.
export const CELL: number
export const UNIT: number
export const PER_TILE: number
export const KIND: Record<string, number>
export function walkKind(tags: Record<string, string> | undefined): number | null
export function ringArea(pts: number[]): number
export function buildingHeight(floors: number): number
export function crownRadius(h: number, perimeterCm: number): number
export function parseNum(s: string | undefined): number
export function toGlobal(lon: number, lat: number): [number, number]
export function parsePosList(line: string): number[] | null
export function parseFloors(line: string): number | null

export interface Tile { i: number; j: number; b: number[][]; t: number[][]; w: number[][]; f: number[][] }
export class TileSet {
  tiles: Map<string, Tile>
  tile(i: number, j: number): Tile
  addBuilding(ring: number[], floors: number): void
  addTree(lon: number, lat: number, h: number, perimeterCm: number): void
  addFountain(lon: number, lat: number): void
  addWay(points: ([number, number] | null)[], kind: number): void
  files(updated: string): Record<string, string>
}

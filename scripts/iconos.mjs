// Genera los iconos PNG de la PWA (sin dependencias): fondo pizarra, sol con su mitad a la sombra.
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc = (b) => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0 }
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]) }
function png(size, file) {
  const raw = Buffer.alloc(size * (size * 4 + 1))
  const slate = [52, 73, 90], sun = [233, 199, 123], dark = [143, 125, 89]
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size * 512, v = (y + 0.5) / size * 512
      const d = Math.hypot(u - 256, v - 256)
      const c = d <= 150 ? (u >= 256 ? dark : sun) : slate
      const o = y * (size * 4 + 1) + 1 + x * 4
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; raw[o + 3] = 255
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))
}
png(192, new URL('../public/icon-192.png', import.meta.url))
png(512, new URL('../public/icon-512.png', import.meta.url))

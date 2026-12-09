// Segunda tanda de opciones de Sombra: el mapa es el diseño (G Cianotipia, H Ciudad al sol, I Persiana).
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), 'canvas', 'project')
mkdirSync(root, { recursive: true })

const blocks = [
  [16, 20, 110, 90], [142, 20, 120, 90],
  [16, 128, 110, 120], [142, 128, 60, 120], [218, 128, 160, 120],
  [16, 266, 110, 110], [142, 266, 120, 110], [278, 266, 100, 110],
  [16, 394, 110, 110], [142, 394, 120, 110], [278, 394, 100, 110],
]
const streetTrees = [150, 172, 194, 226, 248]
const parkTrees = [[300, 45], [330, 70], [355, 40], [305, 88], [350, 92]]
const rect = (x, y, w, h, f, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${extra}></rect>`
// Hoja (fotograma de cianotipia)
const leaf = (x, y, s, rot, f) => `<path transform="translate(${x} ${y}) rotate(${rot}) scale(${s})" d="M0 -10 C6 -6 6 6 0 10 C-6 6 -6 -6 0 -10 Z M0 -10 L0 10" fill="${f}" stroke="${f}" stroke-width=".6"></path>`

function map(c) {
  let s = `<svg viewBox="0 0 390 520" preserveAspectRatio="xMidYMid slice" style="position:absolute;inset:0;width:100%;height:100%;display:block" aria-hidden="true">`
  if (c.slats) s += `<defs><pattern id="slats" width="8" height="6" patternUnits="userSpaceOnUse"><rect width="8" height="6" fill="${c.slatGap}"></rect><rect width="8" height="3.2" fill="${c.slat}"></rect></pattern></defs>`
  s += rect(0, 0, 390, 520, c.ground)
  if (c.texture) for (let i = 0; i < 26; i++) s += rect(0, i * 20 + 9, 390, 1, c.texture)
  const shadeFill = c.slats ? 'url(#slats)' : c.shade
  for (const [x, y, w, h] of blocks) s += rect(x + w, y, 15, h, shadeFill, `opacity="${c.shadeOp ?? 1}"`)
  for (const [x, y, w, h] of blocks) s += rect(x, y, w, h, c.block, `rx="${c.blockR ?? 2}" ${c.blockStroke ? `stroke="${c.blockStroke}" stroke-width="1"` : ''}`)
  s += rect(278, 20, 100, 90, c.park, `rx="${c.blockR ?? 2}"`)
  if (c.leaves) {
    parkTrees.forEach(([x, y], i) => { s += leaf(x, y, 1.1, i * 37, c.tree) + leaf(x + 6, y + 4, .8, i * 53 + 90, c.tree) })
    for (const x of streetTrees) s += `<circle cx="${x + 5}" cy="122" r="12" fill="${c.shade}"></circle>` + leaf(x + 5, 121, .9, x * 7, c.ground) + leaf(x + 1, 124, .7, x * 3 + 70, c.ground)
  } else {
    for (const [x, y] of parkTrees) s += `<circle cx="${x}" cy="${y}" r="9" fill="${c.tree}"></circle>`
    for (const x of streetTrees) s += `<circle cx="${x + 6}" cy="123" r="12" fill="${shadeFill}" opacity="${c.shadeOp ?? 1}"></circle><circle cx="${x}" cy="119" r="6" fill="${c.tree}"></circle>`
  }
  s += `<path d="M134 510 L134 385 L270 385 L270 62" fill="none" stroke="${c.short}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 9"></path>`
  s += `<path d="M134 510 L134 119 L270 119 L270 62" fill="none" stroke="${c.casing}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"></path>`
  s += `<path d="M134 510 L134 119 L270 119 L270 62" fill="none" stroke="${c.route}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" ${c.routeDash ? `stroke-dasharray="${c.routeDash}"` : ''}></path>`
  s += `<circle cx="134" cy="510" r="9" fill="${c.pin}" stroke="${c.casing}" stroke-width="3"></circle>`
  s += `<circle cx="270" cy="62" r="11" fill="${c.sun}" stroke="${c.casing}" stroke-width="3"></circle>`
  s += '</svg>'
  s += `<p style="position:absolute;right:8px;bottom:${c.attribBottom}px;margin:0;font-size:10px;line-height:1.3;color:${c.attrib};background:${c.attribBg};padding:2px 5px;border-radius:3px">© OpenStreetMap · Catastro · Ayto. Madrid</p>`
  return s
}

const dot = (col) => `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="${col}"></circle></svg>`

function page({ title, fontLink, font, body }) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="${fontLink}">
<style>
body{margin:0}
button,input{font:inherit}
a{color:inherit}
</style>
</helmet>
<div style="width:390px;height:844px;position:relative;overflow:hidden;font-family:${font}">
${body}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":390,"height":844}}'>
class Component extends DCLogic {
renderVals() {
return {};
}
}
</script>
</body>
</html>
`
}

// Bloques comunes de la interfaz, con estilo por opción
function ui(t) {
  const c = t.c
  const search = `<div style="position:absolute;top:16px;left:16px;right:16px;background:${t.card};color:${t.cardInk};border-radius:${t.r}px;padding:6px 14px;${t.cardExtra}">
<label style="display:flex;align-items:center;gap:10px;height:40px;border-bottom:1px solid ${t.cardRule}">${dot(t.cardInk)}<span style="position:absolute;left:-9999px">Origen</span><input value="Mi ubicación" style="border:0;background:transparent;color:${t.cardInk};font-size:16px;width:100%"></label>
<label style="display:flex;align-items:center;gap:10px;height:40px">${dot(c.sun)}<span style="position:absolute;left:-9999px">Destino</span><input value="Parque del Retiro" style="border:0;background:transparent;color:${t.cardInk};font-size:16px;font-weight:600;width:100%"></label>
</div>`
  const chips = ['Ahora', 'En 1 h', 'En 2 h', 'Hoy, 17:30'].map((x, i) => {
    const on = i === 3
    return `<button style="height:36px;padding:0 12px;border-radius:${t.chipR}px;border:1.5px solid ${on ? t.accent : t.rule};background:${on ? t.accent : 'transparent'};color:${on ? t.onAccent : t.ink};font-size:14px;font-weight:${on ? 700 : 500};white-space:nowrap">${x}</button>`
  }).join('')
  const modes = ['Más corta', 'Equilibrada', 'Máxima sombra'].map((x, i) => {
    const on = i === 1
    return `<button aria-pressed="${on}" style="flex:1;height:40px;border:0;border-radius:${Math.max(t.chipR - 4, 2)}px;background:${on ? t.segOn : 'transparent'};color:${on ? t.segOnInk : t.mute};font-size:13px;font-weight:${on ? 700 : 500}">${x}</button>`
  }).join('')
  const sheet = `<section style="position:absolute;left:0;right:0;bottom:0;height:402px;background:${t.sheet};color:${t.ink};border-radius:${t.sheetR}px ${t.sheetR}px 0 0;box-sizing:border-box;padding:${t.motif ? 30 : 14}px 20px 18px;display:flex;flex-direction:column;gap:12px;${t.sheetExtra ?? ''}">
${t.motif ?? `<div style="width:40px;height:4px;border-radius:2px;background:${t.rule};align-self:center"></div>`}
<div style="display:flex;gap:8px">${chips}</div>
<div role="group" aria-label="Preferencia de ruta" style="display:flex;padding:4px;background:${t.segBg};border-radius:${t.chipR}px">${modes}</div>
<div style="display:flex;align-items:flex-end;justify-content:space-between;gap:12px">
<div><p style="margin:0;font-size:${t.numSize ?? 40}px;line-height:1;${t.numStyle}">72 %</p><p style="margin:4px 0 0;font-size:14px;color:${t.mute}">del camino a la sombra</p></div>
<div style="text-align:right"><p style="margin:0;font-size:22px;font-weight:600;line-height:1.1">24 min</p><p style="margin:4px 0 0;font-size:14px;color:${t.mute}">1,9 km</p></div>
</div>
${t.compare}
<button style="height:52px;border:0;border-radius:${t.btnR}px;background:${t.accent};color:${t.onAccent};font-size:17px;font-weight:700">Empezar ruta</button>
<div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;color:${t.mute}"><span style="display:flex;align-items:center;gap:6px">${dot(t.ok)}Datos completos en esta zona</span><a href="#como-funciona" style="color:${t.ink};font-weight:600">Cómo funciona</a></div>
</section>`
  return `${map(c)}\n${search}\n${sheet}`
}

const out = []

// ---------- J · Piedra y pizarra ----------
{
  const slate = '#34495A', stone = '#CBC2B4'
  out.push(['J-Piedra.dc.html', 'J · Piedra y pizarra', page({
    title: 'J · Piedra y pizarra', font: "'Figtree',system-ui,sans-serif",
    fontLink: 'https://fonts.googleapis.com/css2?family=Figtree:wght@400..800&display=swap',
    body: ui({
      c: { ground: stone, block: '#E2DCD2', shade: slate, shadeOp: .88, park: '#A9B79C', tree: '#5F7457', short: '#6E6455', casing: slate, route: '#F4F1EC', sun: '#E9C77B', pin: '#F4F1EC', attrib: '#2B2620', attribBg: 'rgba(240,236,229,.85)', attribBottom: 410, blockR: 3 },
      card: '#F4F1EC', cardInk: '#22303B', cardRule: '#DDD6CB', r: 12, cardExtra: 'box-shadow:0 6px 18px rgba(52,73,90,.18);',
      sheet: slate, ink: '#F4F1EC', mute: '#C3CDD5', rule: '#556B7C', sheetR: 22,
      chipR: 10, btnR: 12, accent: '#E9C77B', onAccent: '#22303B', segBg: '#2A3C4A', segOn: '#4A6274', segOnInk: '#F4F1EC', ok: '#E9C77B',
      numStyle: 'font-weight:700;letter-spacing:-.02em;',
      compare: `<div style="display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px 10px;align-items:center;font-size:13px"><span>Esta ruta</span><span style="height:6px;border-radius:3px;background:#2A3C4A;overflow:hidden"><span style="display:block;width:72%;height:100%;background:#E9C77B"></span></span><span>72 %</span><span style="color:#C3CDD5">Más corta</span><span style="height:6px;border-radius:3px;background:#2A3C4A;overflow:hidden"><span style="display:block;width:31%;height:100%;background:#8A9BA8"></span></span><span style="color:#C3CDD5">31 %</span></div>`,
    }),
  })])
}

// ---------- K · Hora dorada ----------
{
  const teal = '#2E4A4D', sand = '#E2CBA6'
  out.push(['K-HoraDorada.dc.html', 'K · Hora dorada', page({
    title: 'K · Hora dorada', font: "'Plus Jakarta Sans',system-ui,sans-serif",
    fontLink: 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400..800&family=Gloock&display=swap',
    body: ui({
      c: { ground: sand, block: '#D4B68A', shade: teal, shadeOp: .82, park: '#9DB08B', tree: '#55704C', short: '#7D5A2C', casing: teal, route: '#F6EEE2', sun: '#F3DDB0', pin: '#F6EEE2', attrib: '#2E2416', attribBg: 'rgba(246,238,226,.85)', attribBottom: 410, blockR: 4 },
      card: '#F6EEE2', cardInk: '#23302F', cardRule: '#E4D6C0', r: 14, cardExtra: 'box-shadow:0 8px 20px rgba(46,74,77,.2);',
      sheet: '#F6EEE2', ink: '#23302F', mute: '#59625F', rule: '#DDCDB4', sheetR: 26, sheetExtra: 'box-shadow:0 -10px 28px rgba(46,74,77,.18);',
      chipR: 18, btnR: 26, accent: teal, onAccent: '#F6EEE2', segBg: '#ECE0CC', segOn: '#FFFFFF', segOnInk: teal, ok: '#55704C',
      numSize: 46, numStyle: "font-family:'Gloock',serif;font-weight:400;",
      compare: `<p style="margin:0;font-size:14px;line-height:1.45;color:#59625F">3 minutos más que la ruta más corta, y <b style="color:#23302F">15 minutos menos al sol</b>.</p>`,
    }),
  })])
}

// ---------- L · Cianotipia desvaída ----------
{
  const denim = '#5C7898', ink = '#1F3550'
  out.push(['L-CianoSuave.dc.html', 'L · Cianotipia desvaída', page({
    title: 'L · Cianotipia desvaída', font: "'Work Sans',system-ui,sans-serif",
    fontLink: 'https://fonts.googleapis.com/css2?family=Work+Sans:wght@400..700&family=Young+Serif&display=swap',
    body: ui({
      c: { ground: denim, texture: 'rgba(255,255,255,.04)', block: '#6D88A6', blockStroke: 'rgba(232,237,240,.3)', shade: '#E4EAEE', park: '#7895AE', tree: '#E4EAEE', leaves: true, short: '#C2D1DF', casing: ink, route: '#E4EAEE', sun: '#E8D28E', pin: '#E4EAEE', attrib: '#E4EAEE', attribBg: 'rgba(31,53,80,.7)', attribBottom: 410 },
      card: '#E9EDF0', cardInk: ink, cardRule: '#CBD5DE', r: 4, cardExtra: 'box-shadow:0 6px 18px rgba(31,53,80,.25);',
      sheet: '#E9EDF0', ink, mute: '#4C5F74', rule: '#C3CEDA', sheetR: 4,
      chipR: 4, btnR: 4, accent: ink, onAccent: '#E9EDF0', segBg: '#D7DFE7', segOn: '#3D5A7C', segOnInk: '#FFFFFF', ok: denim,
      numSize: 44, numStyle: "font-family:'Young Serif',serif;font-weight:400;",
      compare: `<p style="margin:0;font-size:14px;line-height:1.45;color:#4C5F74;padding:10px 12px;background:#D7DFE7">La ruta más corta va un <b style="color:${ink}">69 % al sol</b>. Esta te cuesta 3 minutos más.</p>`,
    }),
  })])
}

for (const [f, , html] of out) writeFileSync(join(root, f), html)

const live = JSON.parse(readFileSync(join(root, 'canvas.json'), 'utf8'))
out.forEach(([f, title], i) => {
  live.boards[f] = { x: i * 470, y: 3600, w: 390, h: 844, title }
  if (!live.order.includes(f)) live.order.push(f)
})
live.notes.t4 = { x: 0, y: 3300, text: 'Colores más suaves', kind: 'title1', maxW: 1330 }
if (!live.noteOrder.includes('t4')) live.noteOrder.push('t4')
writeFileSync(join(root, 'canvas.json'), JSON.stringify(live, null, 2))
console.log('ok')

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

// ---------- G · Cianotipia ----------
{
  const prussian = '#123E7E', deep = '#0B2B5E', paper = '#EEF3F5'
  out.push(['G-Cianotipia.dc.html', 'G · Cianotipia', page({
    title: 'G · Cianotipia', font: "'Work Sans',system-ui,sans-serif",
    fontLink: 'https://fonts.googleapis.com/css2?family=Work+Sans:wght@400..700&family=Young+Serif&display=swap',
    body: ui({
      c: { ground: prussian, texture: 'rgba(255,255,255,.035)', block: '#1B4E93', blockStroke: 'rgba(238,243,245,.35)', shade: paper, park: '#2A5FA3', tree: paper, leaves: true, short: '#8FB3E3', casing: deep, route: paper, sun: '#F7D35B', pin: paper, attrib: paper, attribBg: 'rgba(11,43,94,.75)', attribBottom: 410 },
      card: paper, cardInk: deep, cardRule: '#C9D6E2', r: 2, cardExtra: `box-shadow:6px 6px 0 ${deep};`,
      sheet: paper, ink: deep, mute: '#3E5679', rule: '#BFCEDD', sheetR: 0, sheetExtra: `border-top:3px solid ${deep};`,
      motif: `<div aria-hidden="true" style="position:absolute;top:10px;left:20px;right:20px;height:8px;border-top:1px solid ${deep};border-bottom:1px solid ${deep}"></div>`,
      chipR: 2, btnR: 2, accent: deep, onAccent: paper, segBg: '#DCE6EF', segOn: prussian, segOnInk: paper, ok: prussian,
      numSize: 44, numStyle: "font-family:'Young Serif',serif;font-weight:400;",
      compare: `<p style="margin:0;font-size:14px;line-height:1.45;color:#3E5679;border-left:0;padding:10px 12px;background:#DCE6EF">La ruta más corta va un <b style="color:${deep}">69 % al sol</b>. Esta te cuesta 3 minutos más.</p>`,
    }),
  })])
}

// ---------- H · Ciudad al sol ----------
{
  const indigo = '#26297A', sunlit = '#FFBE62'
  out.push(['H-CiudadSol.dc.html', 'H · Ciudad al sol', page({
    title: 'H · Ciudad al sol', font: "'Rethink Sans',system-ui,sans-serif",
    fontLink: 'https://fonts.googleapis.com/css2?family=Rethink+Sans:wght@400..800&display=swap',
    body: ui({
      c: { ground: sunlit, block: '#F29A3A', shade: indigo, park: '#9CCB7A', tree: '#3F7D3A', short: '#7A2E00', casing: indigo, route: '#FFFFFF', sun: '#FFF3C4', pin: '#FFFFFF', attrib: '#3A1C00', attribBg: 'rgba(255,233,190,.85)', attribBottom: 410 },
      card: '#FFF3DF', cardInk: '#2A1A06', cardRule: '#F1D7AE', r: 16, cardExtra: 'box-shadow:0 8px 22px rgba(122,46,0,.25);',
      sheet: indigo, ink: '#FFFFFF', mute: '#C8CAF2', rule: '#4A4EA8', sheetR: 26,
      chipR: 18, btnR: 26, accent: sunlit, onAccent: '#2A1A06', segBg: '#1C1F5E', segOn: '#3A3E9E', segOnInk: '#FFFFFF', ok: sunlit,
      numStyle: 'font-weight:800;letter-spacing:-.03em;',
      compare: `<div style="display:flex;height:10px;border-radius:5px;overflow:hidden"><span style="width:72%;background:#6F74E0"></span><span style="width:28%;background:${sunlit}"></span></div><p style="margin:-4px 0 0;font-size:13px;color:#C8CAF2">Sombra 72 % · Sol 28 %. La más corta: 31 % de sombra.</p>`,
    }),
  })])
}

// ---------- I · Persiana ----------
{
  const cobalt = '#1C47B8', yellow = '#FFD23F'
  out.push(['I-Persiana.dc.html', 'I · Persiana', page({
    title: 'I · Persiana', font: "'Karla',system-ui,sans-serif",
    fontLink: 'https://fonts.googleapis.com/css2?family=Karla:wght@400..800&family=Bebas+Neue&display=swap',
    body: ui({
      c: { ground: yellow, block: cobalt, slats: true, slat: cobalt, slatGap: yellow, shadeOp: 1, park: '#2E8B57', tree: '#195C36', short: '#8A5A00', casing: cobalt, route: '#FFFFFF', sun: '#FFFFFF', pin: '#FFFFFF', attrib: '#0D1F55', attribBg: 'rgba(255,240,190,.9)', attribBottom: 410, blockR: 0 },
      card: '#FFFFFF', cardInk: '#0D1F55', cardRule: '#DCE3F5', r: 0, cardExtra: `border:3px solid ${cobalt};`,
      sheet: cobalt, ink: '#FFFFFF', mute: '#DCE4FA', rule: '#4D72D1', sheetR: 0,
      motif: `<div aria-hidden="true" style="position:absolute;top:0;left:0;right:0;height:18px;background:repeating-linear-gradient(180deg,${yellow} 0 3px,${cobalt} 3px 6px)"></div>`,
      chipR: 0, btnR: 0, accent: yellow, onAccent: '#0D1F55', segBg: '#163A97', segOn: '#FFFFFF', segOnInk: cobalt, ok: yellow,
      numSize: 56, numStyle: "font-family:'Bebas Neue',sans-serif;letter-spacing:.01em;",
      compare: `<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;font-size:13px"><div style="border:1.5px solid #4D72D1;padding:8px 10px"><b style="display:block;font-size:15px">+3 min</b>que la más corta</div><div style="border:1.5px solid #4D72D1;padding:8px 10px"><b style="display:block;font-size:15px">−15 min</b>caminando al sol</div></div>`,
    }),
  })])
}

for (const [f, , html] of out) writeFileSync(join(root, f), html)

// Añade los nuevos frames al índice leído del lienzo (respetando lo que movió el usuario)
const live = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'canvas-live.json'), 'utf8'))
out.forEach(([f, title], i) => {
  live.boards[f] = { x: i * 470, y: 2400, w: 390, h: 844, title }
  if (!live.order.includes(f)) live.order.push(f)
})
live.notes.t3 = { x: 0, y: 2100, text: 'Nuevas: el mapa es el diseño', kind: 'title1', maxW: 1330 }
if (!live.noteOrder.includes('t3')) live.noteOrder.push('t3')
writeFileSync(join(root, 'canvas.json'), JSON.stringify(live, null, 2))
console.log('ok')

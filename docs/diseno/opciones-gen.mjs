// Genera las 6 opciones de diseño de Sombra como artboards .dc.html del lienzo.
import { writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), 'canvas', 'project')
mkdirSync(root, { recursive: true })

// ---------- Mapa (SVG 390 x 520) ----------
const blocks = [
  [16, 20, 110, 90], [142, 20, 120, 90],
  [16, 128, 110, 120], [142, 128, 60, 120], [218, 128, 160, 120],
  [16, 266, 110, 110], [142, 266, 120, 110], [278, 266, 100, 110],
  [16, 394, 110, 110], [142, 394, 120, 110], [278, 394, 100, 110],
]
const trees = [150, 172, 194, 226, 248]
function map(c, { routes = 'both', label = true } = {}) {
  const r = (x, y, w, h, f, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${extra}></rect>`
  let s = `<svg viewBox="0 0 390 520" preserveAspectRatio="xMidYMid slice" style="position:absolute;inset:0;width:100%;height:100%;display:block" aria-hidden="true">`
  s += r(0, 0, 390, 520, c.ground)
  // sombra de los edificios hacia el este (sol al oeste, 17:30)
  for (const [x, y, w, h] of blocks) s += r(x + w, y, 15, h, c.shade, `opacity="${c.shadeOp}"`)
  for (const [x, y, w, h] of blocks) s += r(x, y, w, h, c.block, 'rx="3"')
  // parque de destino
  s += r(278, 20, 100, 90, c.park, 'rx="3"')
  for (const [x, y] of [[300, 45], [330, 70], [355, 40], [305, 88], [350, 92]]) s += `<circle cx="${x}" cy="${y}" r="9" fill="${c.tree}"></circle>`
  // arbolado de la calle horizontal (y = 119)
  for (const x of trees) s += `<circle cx="${x + 6}" cy="${123}" r="11" fill="${c.shade}" opacity="${c.shadeOp}"></circle><circle cx="${x}" cy="119" r="6.5" fill="${c.tree}"></circle>`
  if (routes === 'both' || routes === 'short')
    s += `<path d="M134 510 L134 385 L270 385 L270 62" fill="none" stroke="${c.short}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${c.dash ?? '2 9'}"></path>`
  if (routes === 'both' || routes === 'shade') {
    if (c.heat) {
      const segs = [['M134 510 L134 385', c.heat[0]], ['M134 385 L134 119', c.heat[0]], ['M134 119 L270 119', c.heat[1]], ['M270 119 L270 62', c.heat[2]]]
      for (const [d, col] of segs) s += `<path d="${d}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round"></path>`
    } else {
      s += `<path d="M134 510 L134 119 L270 119 L270 62" fill="none" stroke="${c.casing ?? '#ffffff'}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"></path>`
      s += `<path d="M134 510 L134 119 L270 119 L270 62" fill="none" stroke="${c.route}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"></path>`
    }
  }
  s += `<circle cx="134" cy="510" r="9" fill="${c.ink}" stroke="#ffffff" stroke-width="3"></circle>`
  s += `<circle cx="270" cy="62" r="11" fill="${c.sun}" stroke="${c.ink}" stroke-width="3"></circle>`
  s += '</svg>'
  if (label) s += `<p style="position:absolute;right:8px;margin:0;font-size:10px;line-height:1.3;color:${c.attrib};background:${c.attribBg};padding:2px 5px;border-radius:3px;bottom:${c.attribBottom ?? 8}px">© OpenStreetMap · Catastro · Ayto. Madrid</p>`
  return s
}

const sunIcon = (col) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path></svg>`
const dotIcon = (col) => `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="${col}"></circle></svg>`

function page({ title, font, fontLink, body, w = 390, h = 844 }) {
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
<div style="width:${w}px;height:${h}px;position:relative;overflow:hidden;font-family:${font}">
${body}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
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

// ---------- Plantilla estándar: mapa a pantalla completa + panel inferior ----------
function standard(t) {
  const c = t.c
  const search = `<div style="position:absolute;top:16px;left:16px;right:16px;background:${c.card};border-radius:${t.radius}px;box-shadow:${t.shadow};padding:6px 14px;${t.searchExtra ?? ''}">
<label style="display:flex;align-items:center;gap:10px;height:40px;border-bottom:1px solid ${c.rule}">${dotIcon(c.ink)}<span style="position:absolute;left:-9999px">Origen</span><input value="Mi ubicación" style="border:0;background:transparent;color:${c.ink};font-size:16px;width:100%;outline-offset:2px"></label>
<label style="display:flex;align-items:center;gap:10px;height:40px">${dotIcon(c.sun)}<span style="position:absolute;left:-9999px">Destino</span><input value="Parque del Retiro" style="border:0;background:transparent;color:${c.ink};font-size:16px;font-weight:600;width:100%"></label>
</div>`
  const chips = ['Ahora', 'En 1 h', 'En 2 h', 'Hoy, 17:30'].map((x, i) => {
    const on = i === 3
    return `<button style="height:36px;padding:0 12px;border-radius:${t.chipRadius}px;border:1.5px solid ${on ? c.primary : c.rule};background:${on ? c.primary : 'transparent'};color:${on ? c.onPrimary : c.ink};font-size:14px;font-weight:${on ? 600 : 500};white-space:nowrap">${x}</button>`
  }).join('')
  const modes = ['Más corta', 'Equilibrada', 'Máxima sombra'].map((x, i) => {
    const on = i === 1
    return `<button aria-pressed="${on}" style="flex:1;height:40px;border:0;border-radius:${Math.max(t.chipRadius - 4, 2)}px;background:${on ? c.segOn : 'transparent'};color:${on ? c.segOnInk : c.mute};font-size:13px;font-weight:${on ? 700 : 500}">${x}</button>`
  }).join('')
  const sheet = `<section style="position:absolute;left:0;right:0;bottom:0;height:396px;background:${c.sheet};color:${c.ink};border-radius:${t.sheetRadius}px ${t.sheetRadius}px 0 0;box-shadow:0 -8px 24px rgba(0,0,0,.14);box-sizing:border-box;padding:${t.motif ? 26 : 14}px 20px 18px;display:flex;flex-direction:column;gap:12px">
${t.motif ?? ''}
${t.motif ? '' : `<div style="width:40px;height:4px;border-radius:2px;background:${c.rule};align-self:center"></div>`}
<div style="display:flex;gap:8px">${chips}</div>
<div role="group" aria-label="Preferencia de ruta" style="display:flex;padding:4px;background:${c.segBg};border-radius:${t.chipRadius}px">${modes}</div>
<div style="display:flex;align-items:flex-end;justify-content:space-between;gap:12px">
<div><p style="margin:0;font-size:38px;line-height:1;font-weight:${t.numWeight ?? 700};letter-spacing:-.02em;${t.numStyle ?? ''}">72 %</p><p style="margin:4px 0 0;font-size:14px;color:${c.mute}">del camino a la sombra</p></div>
<div style="text-align:right"><p style="margin:0;font-size:22px;font-weight:600;line-height:1.1">24 min</p><p style="margin:4px 0 0;font-size:14px;color:${c.mute}">1,9 km</p></div>
</div>
${t.compare(c)}
<button style="height:52px;border:0;border-radius:${t.btnRadius}px;background:${c.primary};color:${c.onPrimary};font-size:17px;font-weight:700">Empezar ruta</button>
<div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;color:${c.mute}"><span style="display:flex;align-items:center;gap:6px">${dotIcon(c.ok)}Datos completos en esta zona</span><a href="#como-funciona" style="color:${c.ink};font-weight:600">Cómo funciona</a></div>
</section>`
  return page({ title: t.title, font: t.font, fontLink: t.fontLink, body: `${map(c, { routes: 'both' }).replace('bottom:8px', 'bottom:404px')}\n${search}\n${sheet}` })
}

const barCompare = (c, label = 'Ruta más corta') => `<div style="display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px 10px;align-items:center;font-size:13px">
<span style="font-weight:600">Esta ruta</span><span style="height:8px;border-radius:4px;background:${c.segBg};overflow:hidden"><span style="display:block;width:72%;height:100%;background:${c.route}"></span></span><span>+3 min</span>
<span style="color:${c.mute}">${label}</span><span style="height:8px;border-radius:4px;background:${c.segBg};overflow:hidden"><span style="display:block;width:31%;height:100%;background:${c.mute}"></span></span><span style="color:${c.mute}">31 %</span>
</div>`

const opts = [
  {
    file: 'Main.dc.html', title: 'A · Toldo',
    font: "'Archivo',system-ui,sans-serif",
    fontLink: 'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,400..800&display=swap',
    radius: 6, chipRadius: 6, sheetRadius: 4, btnRadius: 6, shadow: '0 2px 0 #24306B',
    numStyle: "font-stretch:125%;", numWeight: 800,
    motif: `<div aria-hidden="true" style="position:absolute;top:0;left:0;right:0;height:14px;background:repeating-linear-gradient(90deg,#24306B 0 22px,#FFFFFF 22px 44px);border-radius:4px 4px 0 0"></div>`,
    c: { ground: '#E9E6DF', block: '#D3CEC4', shade: '#24306B', shadeOp: .32, park: '#BFD8B0', tree: '#3E7A4E', route: '#24306B', short: '#8A8578', sun: '#F2B630', ink: '#1A1F3A', mute: '#5A5F75', card: '#FFFFFF', rule: '#D9D7E3', sheet: '#FFFFFF', primary: '#24306B', onPrimary: '#FFFFFF', segBg: '#EEF0F7', segOn: '#F2B630', segOnInk: '#1A1F3A', ok: '#3E7A4E', attrib: '#3A3A3A', attribBg: 'rgba(255,255,255,.8)' },
    compare: (c) => barCompare(c),
  },
  {
    file: 'B-Cal.dc.html', title: 'B · Cal y azul',
    font: "'Manrope',system-ui,sans-serif",
    fontLink: 'https://fonts.googleapis.com/css2?family=Manrope:wght@400..800&display=swap',
    radius: 18, chipRadius: 18, sheetRadius: 28, btnRadius: 26, shadow: '0 6px 20px rgba(15,27,51,.12)',
    c: { ground: '#F4F6F9', block: '#FFFFFF', shade: '#1E4FA8', shadeOp: .22, park: '#D6EBD0', tree: '#4E9A5C', route: '#1E4FA8', short: '#9AA6BC', sun: '#F4D23C', ink: '#0F1B33', mute: '#56627A', card: '#FFFFFF', rule: '#DCE2EC', sheet: '#FFFFFF', primary: '#1E4FA8', onPrimary: '#FFFFFF', segBg: '#EEF2F8', segOn: '#FFFFFF', segOnInk: '#1E4FA8', ok: '#4E9A5C', attrib: '#3A4660', attribBg: 'rgba(255,255,255,.85)' },
    compare: (c) => `<div style="display:flex;gap:10px"><div style="flex:1;background:#EEF2F8;border-radius:16px;padding:10px 12px"><p style="margin:0;font-size:13px;color:${c.mute}">Ruta más corta</p><p style="margin:2px 0 0;font-size:15px;font-weight:700">21 min · 31 % sombra</p></div><div style="flex:1;background:#FFF6CC;border-radius:16px;padding:10px 12px"><p style="margin:0;font-size:13px;color:#5C4D00">Te ahorras</p><p style="margin:2px 0 0;font-size:15px;font-weight:700">15 min al sol</p></div></div>`,
  },
  {
    file: 'C-Noche.dc.html', title: 'C · Noche de verano',
    font: "'Sora',system-ui,sans-serif",
    fontLink: 'https://fonts.googleapis.com/css2?family=Sora:wght@400..700&display=swap',
    radius: 14, chipRadius: 12, sheetRadius: 22, btnRadius: 14, shadow: '0 8px 24px rgba(0,0,0,.4)', numWeight: 600,
    c: { ground: '#0F2429', block: '#1D3B42', shade: '#000000', shadeOp: .5, park: '#1F4A3A', tree: '#3FA27C', route: '#7FD1C3', casing: '#0F2429', short: '#6B7F84', sun: '#FF8A5B', ink: '#EAF4F2', mute: '#A2B8B5', card: '#16323A', rule: '#2C4C54', sheet: '#14303A', primary: '#7FD1C3', onPrimary: '#0B1F23', segBg: '#0F2429', segOn: '#244852', segOnInk: '#EAF4F2', ok: '#7FD1C3', attrib: '#A2B8B5', attribBg: 'rgba(15,36,41,.85)' },
    compare: (c) => barCompare(c),
  },
  {
    file: 'D-Termometro.dc.html', title: 'D · Termómetro',
    font: "'IBM Plex Sans',system-ui,sans-serif",
    fontLink: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Condensed:wght@500;700&family=IBM+Plex+Sans:wght@400;600&display=swap',
    radius: 2, chipRadius: 2, sheetRadius: 0, btnRadius: 2, shadow: '0 0 0 1.5px #111111',
    numStyle: "font-family:'IBM Plex Sans Condensed',sans-serif;",
    c: { ground: '#FFFFFF', block: '#E6E6E3', shade: '#2D6CDF', shadeOp: .18, park: '#DDEBD5', tree: '#5A8F5E', route: '#2D6CDF', heat: ['#2D6CDF', '#5FA0E8', '#F0A23A'], short: '#F0532D', dash: '1 0', sun: '#F0532D', ink: '#111111', mute: '#55565A', card: '#FFFFFF', rule: '#CFCFCB', sheet: '#FFFFFF', primary: '#111111', onPrimary: '#FFFFFF', segBg: '#F1F1EE', segOn: '#111111', segOnInk: '#FFFFFF', ok: '#2D6CDF', attrib: '#333333', attribBg: 'rgba(255,255,255,.85)' },
    compare: (c) => `<div><div style="display:flex;justify-content:space-between;font-size:13px;color:${c.mute};margin-bottom:6px"><span>Sombra</span><span>Sol</span></div><div style="position:relative;height:12px;background:linear-gradient(90deg,#2D6CDF,#9CC3F0 45%,#F6C35A 70%,#F0532D)"><span style="position:absolute;left:28%;top:-5px;width:3px;height:22px;background:#111111"></span><span style="position:absolute;left:69%;top:-5px;width:3px;height:22px;background:#F0532D"></span></div><div style="display:flex;justify-content:space-between;font-size:13px;margin-top:8px"><span style="font-weight:600">Esta ruta</span><span style="color:#B8371A">Ruta más corta: 69 % al sol</span></div></div>`,
  },
]

for (const o of opts) writeFileSync(join(root, o.file), standard(o))

// ---------- E · Reloj de sol (estructura distinta: panel arriba con el arco del día) ----------
{
  const c = { ground: '#EEF0E9', block: '#D9DDD2', shade: '#1F5A44', shadeOp: .3, park: '#C7DDB9', tree: '#2F6B4F', route: '#1F5A44', short: '#9A9F93', sun: '#FF7A1A', ink: '#1B1B1B', mute: '#5B5F57', attrib: '#333333', attribBg: 'rgba(255,255,255,.85)', attribBottom: 150 }
  const ticks = ['8', '11', '14', '17', '20'].map((x, i) => `<span style="position:absolute;left:${8 + i * 21}%;top:92px;font-size:12px;color:${c.mute}">${x} h</span>`).join('')
  const body = `<div style="position:absolute;top:0;left:0;right:0;height:300px;background:#FFFFFF;color:${c.ink};padding:16px 20px;box-sizing:border-box;border-bottom:1px solid #DADDD4">
<div style="display:flex;gap:10px;align-items:center;font-size:16px"><span style="font-weight:700">Mi ubicación</span><svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true"><path d="M1 6h19M15 1l5 5-5 5" fill="none" stroke="${c.ink}" stroke-width="2"></path></svg><span style="font-weight:700">Parque del Retiro</span></div>
<p style="margin:14px 0 0;font-size:14px;color:${c.mute}">Arrastra el sol para elegir la hora</p>
<div style="position:relative;height:120px;margin-top:6px">
<svg viewBox="0 0 350 110" style="position:absolute;inset:0;width:100%;height:100px" aria-hidden="true"><path d="M10 100 Q175 -40 340 100" fill="none" stroke="#E2E4DC" stroke-width="3"></path><path d="M10 100 Q120 -6 236 42" fill="none" stroke="${c.sun}" stroke-width="3"></path><circle cx="236" cy="42" r="14" fill="${c.sun}"></circle></svg>
<span style="position:absolute;left:60%;top:6px;background:${c.ink};color:#FFFFFF;font-size:13px;font-weight:600;padding:3px 8px;border-radius:12px">17:30</span>
${ticks}
</div>
<div role="group" aria-label="Preferencia de ruta" style="display:flex;gap:8px;margin-top:8px">${['Más corta', 'Equilibrada', 'Máxima sombra'].map((x, i) => `<button aria-pressed="${i === 1}" style="flex:1;height:40px;border-radius:20px;border:1.5px solid ${i === 1 ? c.route : '#D3D6CC'};background:${i === 1 ? c.route : '#FFFFFF'};color:${i === 1 ? '#FFFFFF' : c.ink};font-size:14px;font-weight:600">${x}</button>`).join('')}</div>
</div>
<div style="position:absolute;top:300px;left:0;right:0;bottom:0">${map(c)}</div>
<section style="position:absolute;left:16px;right:16px;bottom:16px;background:#FFFFFF;border-radius:20px;box-shadow:0 10px 30px rgba(0,0,0,.16);padding:16px;display:flex;align-items:center;gap:14px;color:${c.ink}">
<div style="flex:1"><p style="margin:0;font-size:26px;font-weight:800;line-height:1">72 % sombra</p><p style="margin:6px 0 0;font-size:14px;color:${c.mute}">24 min · 3 min más que la más corta</p></div>
<button style="height:52px;padding:0 20px;border:0;border-radius:26px;background:${c.ink};color:#FFFFFF;font-size:16px;font-weight:700">Empezar</button>
</section>`
  writeFileSync(join(root, 'E-Reloj.dc.html'), page({ title: 'E · Reloj de sol', font: "'Hanken Grotesk',system-ui,sans-serif", fontLink: 'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400..800&display=swap', body }))
}

// ---------- F · Comparar (estructura distinta: dos mapas apilados) ----------
{
  const c = { ground: '#F2F3F5', block: '#DCDFE4', shade: '#3A57E8', shadeOp: .25, park: '#CFE3CC', tree: '#4C8A58', route: '#3A57E8', short: '#E39A00', dash: '1 0', sun: '#FFC20E', ink: '#101828', mute: '#4A5466', attrib: '#333333', attribBg: 'rgba(255,255,255,.85)' }
  const half = (top, routes, name, stat, sub, on) => `<div style="position:absolute;left:0;right:0;top:${top}px;height:300px;overflow:hidden;${on ? `outline:4px solid ${c.route};outline-offset:-4px` : ''}">${map(c, { routes, label: top > 200 })}
<div style="position:absolute;left:14px;top:14px;background:#FFFFFF;border-radius:12px;padding:10px 12px;box-shadow:0 4px 14px rgba(16,24,40,.12);color:${c.ink}"><p style="margin:0;font-size:13px;font-weight:700;color:${on ? c.route : '#9A6A00'}">${name}</p><p style="margin:2px 0 0;font-size:20px;font-weight:800">${stat}</p><p style="margin:0;font-size:13px;color:${c.mute}">${sub}</p></div></div>`
  const body = `<header style="position:absolute;top:0;left:0;right:0;height:104px;background:#FFFFFF;padding:14px 16px;box-sizing:border-box;color:${c.ink};border-bottom:1px solid #E3E5EA">
<p style="margin:0;font-size:17px;font-weight:700">Mi ubicación → Parque del Retiro</p>
<div style="display:flex;gap:8px;margin-top:10px">${['Ahora', 'En 1 h', 'En 2 h', 'Hoy, 17:30'].map((x, i) => `<button style="height:34px;padding:0 12px;border-radius:8px;border:1px solid ${i === 3 ? c.ink : '#D5D9E0'};background:${i === 3 ? c.ink : '#FFFFFF'};color:${i === 3 ? '#FFFFFF' : c.ink};font-size:14px;font-weight:600">${x}</button>`).join('')}</div>
</header>
${half(104, 'shade', 'Más sombra', '72 % a la sombra', '24 min · 1,9 km', true)}
${half(408, 'short', 'Más corta', '31 % a la sombra', '21 min · 1,7 km', false)}
<div style="position:absolute;left:0;right:0;top:400px;height:8px;background:#FFFFFF"></div>
<section style="position:absolute;left:0;right:0;bottom:0;height:136px;background:#FFFFFF;padding:14px 16px;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;color:${c.ink};box-shadow:0 -6px 18px rgba(16,24,40,.1)">
<p style="margin:0;font-size:14px;color:${c.mute}">Toca un mapa para elegir. Con la de más sombra caminas 3 min más y 15 min menos al sol.</p>
<button style="height:52px;border:0;border-radius:12px;background:${c.route};color:#FFFFFF;font-size:17px;font-weight:700">Empezar ruta con más sombra</button>
</section>`
  writeFileSync(join(root, 'F-Comparar.dc.html'), page({ title: 'F · Comparar', font: "'Inter Tight',system-ui,sans-serif", fontLink: 'https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400..800&display=swap', body }))
}

// ---------- Índice del lienzo ----------
const order = ['Main.dc.html', 'B-Cal.dc.html', 'C-Noche.dc.html', 'D-Termometro.dc.html', 'E-Reloj.dc.html', 'F-Comparar.dc.html']
const titles = ['A · Toldo', 'B · Cal y azul', 'C · Noche de verano', 'D · Termómetro', 'E · Reloj de sol (otra estructura)', 'F · Comparar (otra estructura)']
const boards = {}
order.forEach((f, i) => {
  const row = i < 4 ? 0 : 1
  const col = i < 4 ? i : i - 4
  boards[f] = { x: col * 470, y: row * 1200, w: 390, h: 844, title: titles[i] }
})
const canvas = {
  v: 3, createdOnFiles: { v: 1, at: new Date().toISOString().slice(0, 19) + 'Z' }, title: 'Sombra · opciones de diseño',
  launch: { view: 'canvas' }, pages: [], boards, order,
  notes: {
    t1: { x: 0, y: -300, text: 'Estilos con la estructura estándar', kind: 'title1', maxW: 1800 },
    t2: { x: 0, y: 900, text: 'Otras estructuras', kind: 'title1', maxW: 900 },
    n1: { x: 960, y: 1200, w: 380, text: 'Misma ruta en todas: de tu ubicación al Retiro, hoy a las 17:30. La línea continua es la ruta con sombra; la discontinua (o naranja), la más corta. Las franjas oscuras junto a los edificios son su sombra.', fill: 'teal' },
  },
  designSystems: [],
}
writeFileSync(join(root, 'canvas.json'), JSON.stringify(canvas, null, 2))
console.log('ok', order.length)

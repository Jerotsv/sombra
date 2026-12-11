import { describe, expect, it } from 'vitest'
import { CANARY_ZONE, DEFAULT_ZONE, deviceZone, fromZoneInput, isWinter, nextJuly, offsetAt, routeZone, toZoneInput, zoneAt, zoneDiffers } from './zone'
import { t } from '../i18n'
import { deviceIn } from '../test/deviceZone'

const MADRID = DEFAULT_ZONE
const CANARY = CANARY_ZONE

describe('zoneAt: la zona horaria del sitio', () => {
  it('península, Baleares, Ceuta y Melilla: Madrid', () => {
    expect(zoneAt(-3.7038, 40.4168)).toBe(MADRID) // Madrid
    expect(zoneAt(2.1734, 41.3851)).toBe(MADRID) // Barcelona
    expect(zoneAt(2.6502, 39.5696)).toBe(MADRID) // Palma
    expect(zoneAt(-8.5446, 42.8782)).toBe(MADRID) // Santiago
    expect(zoneAt(-5.3213, 35.8894)).toBe(MADRID) // Ceuta
    expect(zoneAt(-2.9381, 35.2923)).toBe(MADRID) // Melilla
  })

  it('Canarias: Atlantic/Canary', () => {
    expect(zoneAt(-15.4134, 28.1235)).toBe(CANARY) // Las Palmas
    expect(zoneAt(-16.2546, 28.4636)).toBe(CANARY) // Santa Cruz de Tenerife
    expect(zoneAt(-13.5476, 29.0469)).toBe(CANARY) // Arrecife
    expect(zoneAt(-17.9156, 27.8063)).toBe(CANARY) // El Hierro
  })

  it('decide el origen; si no, el destino; si no, tu posición; si no, Madrid', () => {
    const lp: [number, number] = [-15.4134, 28.1235]
    const mad: [number, number] = [-3.7, 40.4]
    expect(routeZone(lp, mad, mad)).toBe(CANARY)
    expect(routeZone(null, lp, mad)).toBe(CANARY)
    expect(routeZone(null, mad, lp)).toBe(MADRID)
    expect(routeZone(null, null, lp)).toBe(CANARY)
    expect(routeZone(null, undefined, null)).toBe(MADRID)
    expect(routeZone()).toBe(MADRID)
  })
})

// La hora del móvil no debe importar: se prueba igual con el móvil en Nueva York, en Tokio y en Madrid.
describe.each(['America/New_York', 'Asia/Tokyo', 'Europe/Madrid'])('con el móvil en %s', (device) => {
  deviceIn(device)

  it('el móvil está de verdad en esa zona', () => {
    expect(deviceZone()).toBe(device)
  })

  it('las 18:30 elegidas son las 18:30 de Madrid, y vuelven a enseñarse como 18:30', () => {
    const ms = fromZoneInput('2027-07-15T18:30', MADRID)
    expect(ms).toBe(Date.parse('2027-07-15T18:30:00+02:00'))
    expect(toZoneInput(ms, MADRID)).toBe('2027-07-15T18:30')
    // En invierno, Madrid va una hora por delante de UTC.
    expect(fromZoneInput('2027-01-10T18:30', MADRID)).toBe(Date.parse('2027-01-10T18:30:00+01:00'))
  })

  it('en Canarias es una hora menos', () => {
    const madrid = fromZoneInput('2027-07-15T18:30', MADRID)
    expect(toZoneInput(madrid, CANARY)).toBe('2027-07-15T17:30')
    expect(fromZoneInput('2027-07-15T18:30', CANARY) - madrid).toBe(60 * 60000)
    expect(t.es.clock(madrid, CANARY)).toBe('17:30')
    expect(t.es.clock(madrid)).toBe('18:30')
    expect(t.en.clock(madrid, MADRID)).toBe('18:30')
  })

  it('un valor que no es fecha da NaN', () => {
    expect(fromZoneInput('', MADRID)).toBeNaN()
    expect(fromZoneInput('mañana', MADRID)).toBeNaN()
  })

  describe('días de cambio de hora', () => {
    it('primavera (28 mar. 2027): las 02:30 no existen y pasan a las 03:30', () => {
      const ms = fromZoneInput('2027-03-28T02:30', MADRID)
      expect(ms).toBe(Date.parse('2027-03-28T03:30:00+02:00'))
      expect(toZoneInput(ms, MADRID)).toBe('2027-03-28T03:30')
      // Antes y después del salto, normal.
      expect(fromZoneInput('2027-03-28T01:30', MADRID)).toBe(Date.parse('2027-03-28T01:30:00+01:00'))
      expect(fromZoneInput('2027-03-28T18:30', MADRID)).toBe(Date.parse('2027-03-28T18:30:00+02:00'))
      // En Canarias el salto es de 01:00 a 02:00.
      expect(fromZoneInput('2027-03-28T01:30', CANARY)).toBe(Date.parse('2027-03-28T02:30:00+01:00'))
    })

    it('otoño (31 oct. 2027): las 02:30 se repiten y se toma la primera', () => {
      expect(fromZoneInput('2027-10-31T02:30', MADRID)).toBe(Date.parse('2027-10-31T02:30:00+02:00'))
      expect(fromZoneInput('2027-10-31T03:30', MADRID)).toBe(Date.parse('2027-10-31T03:30:00+01:00'))
      expect(fromZoneInput('2027-10-31T18:30', MADRID)).toBe(Date.parse('2027-10-31T18:30:00+01:00'))
      expect(toZoneInput(Date.parse('2027-10-31T02:30:00+01:00'), MADRID)).toBe('2027-10-31T02:30')
    })

    it('el desfase sigue el cambio de hora', () => {
      expect(offsetAt(Date.parse('2027-03-28T00:59:00Z'), MADRID)).toBe(60)
      expect(offsetAt(Date.parse('2027-03-28T01:00:00Z'), MADRID)).toBe(120)
      expect(offsetAt(Date.parse('2027-07-15T12:00:00Z'), CANARY)).toBe(60)
    })
  })

  it('el invierno se mira en Madrid, no en el móvil', () => {
    // 1 de marzo a las 00:30 en Madrid (en Nueva York aún es 28 de febrero): ya no es invierno.
    expect(isWinter(Date.parse('2027-03-01T00:30:00+01:00'), MADRID)).toBe(false)
    // 28 de febrero a las 23:30 en Madrid (en Tokio ya es 1 de marzo): aún es invierno.
    expect(isWinter(Date.parse('2027-02-28T23:30:00+01:00'), MADRID)).toBe(true)
    // 1 de noviembre a las 00:30 en Madrid: invierno; 31 de octubre a las 23:30, no.
    expect(isWinter(Date.parse('2027-11-01T00:30:00+01:00'), MADRID)).toBe(true)
    expect(isWinter(Date.parse('2027-10-31T23:30:00+01:00'), MADRID)).toBe(false)
    expect(isWinter(Date.parse('2027-07-15T12:00:00+02:00'), MADRID)).toBe(false)
  })

  describe('«Probar en julio»', () => {
    const now = Date.parse('2027-01-01T12:00:00+01:00')
    it('el 15 de julio a la misma hora de Madrid', () => {
      expect(nextJuly(Date.parse('2027-01-10T18:30:00+01:00'), MADRID, now)).toBe(Date.parse('2027-07-15T18:30:00+02:00'))
      // Pasada la medianoche en Madrid (en Nueva York aún es el día anterior).
      expect(nextJuly(Date.parse('2027-01-10T00:30:00+01:00'), MADRID, now)).toBe(Date.parse('2027-07-15T00:30:00+02:00'))
    })
    it('si julio ya ha pasado, el del año que viene', () => {
      const dec = Date.parse('2027-12-11T18:30:00+01:00')
      expect(nextJuly(dec, MADRID, dec)).toBe(Date.parse('2028-07-15T18:30:00+02:00'))
    })
    it('en Canarias, el 15 de julio a la misma hora de Canarias', () => {
      expect(nextJuly(Date.parse('2027-01-10T18:30:00Z'), CANARY, now)).toBe(Date.parse('2027-07-15T18:30:00+01:00'))
    })
  })

  it('el aviso de zona solo sale si el móvil marca otra hora', () => {
    const summer = Date.parse('2027-07-15T18:30:00+02:00')
    expect(zoneDiffers(summer, MADRID)).toBe(device !== MADRID)
    expect(zoneDiffers(summer, MADRID, 'Europe/Paris')).toBe(false)
    expect(zoneDiffers(summer, CANARY, 'Europe/Lisbon')).toBe(false)
    expect(zoneDiffers(summer, CANARY, MADRID)).toBe(true)
  })
})

describe('el aviso junto a la hora', () => {
  it('en español y en inglés', () => {
    expect(t.es.zoneTime(MADRID)).toBe('Hora de Madrid')
    expect(t.es.zoneTime(CANARY)).toBe('Hora de Canarias')
    expect(t.en.zoneTime(MADRID)).toBe('Madrid time')
    expect(t.en.zoneTime(CANARY)).toBe('Canary Islands time')
    // Una zona futura usa el nombre de su ciudad.
    expect(t.en.zoneTime('America/New_York')).toBe('New York time')
  })
})

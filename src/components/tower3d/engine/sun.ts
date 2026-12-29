import { SITE } from './site'

const R = Math.PI / 180
const OBL = 23.4397 * R
const days = (ms: number) => ms / 86400000 - 10957.5 // days since J2000.0

/** Civil date / time at the site ⇄ UTC milliseconds */
export const siteMs = (y: number, m: number, d: number, hour: number) => Date.UTC(y, m, d) + (hour - SITE.tz) * 3600000
export function siteNow(ms = Date.now()) {
  const t = new Date(ms + SITE.tz * 3600000)
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), hour: t.getUTCHours() + t.getUTCMinutes() / 60 + t.getUTCSeconds() / 3600 }
}

export interface Pos { el: number; az: number }
function horizontal(ra: number, dec: number, d: number): Pos {
  const lst = (280.16 + 360.9856235 * d + SITE.lon) * R, H = lst - ra, phi = SITE.lat * R
  const el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H))
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) + Math.PI // clockwise from north
  return { el, az }
}
const eclLon = (d: number) => {
  const M = (357.5291 + 0.98560028 * d) * R
  return M + (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * R + 102.9372 * R + Math.PI
}
/** Solar position (elevation / azimuth in radians), accurate to a few hundredths of a degree */
export function sunPos(ms: number): Pos {
  const d = days(ms), L = eclLon(d)
  return horizontal(Math.atan2(Math.sin(L) * Math.cos(OBL), Math.cos(L)), Math.asin(Math.sin(OBL) * Math.sin(L)), d)
}
/** Moon position and illuminated fraction */
export function moonPos(ms: number): Pos & { lit: number } {
  const d = days(ms), L = (218.316 + 13.176396 * d) * R, M = (134.963 + 13.064993 * d) * R, F = (93.272 + 13.22935 * d) * R
  const l = L + 6.289 * R * Math.sin(M), b = 5.128 * R * Math.sin(F)
  const ra = Math.atan2(Math.sin(l) * Math.cos(OBL) - Math.tan(b) * Math.sin(OBL), Math.cos(l)), dec = Math.asin(Math.sin(b) * Math.cos(OBL) + Math.cos(b) * Math.sin(OBL) * Math.sin(l))
  return { ...horizontal(ra, dec, d), lit: (1 - Math.cos(l - eclLon(d))) / 2 }
}
/** Sunrise / sunset for a civil date at the site, in local hours (null = no event that day) */
export function sunTimes(y: number, m: number, d: number) {
  const f = (h: number) => sunPos(siteMs(y, m, d, h)).el + 0.833 * R
  const cross = (a: number, b: number) => { if (f(a) * f(b) > 0) return null; for (let i = 0; i < 24; i++) { const c = (a + b) / 2; if (f(a) * f(c) <= 0) b = c; else a = c } return (a + b) / 2 }
  return { rise: cross(0, 12.2), set: cross(12.2, 24) }
}
/** World axes: −z = north, +x = east, so the main facade (+z) faces south. */
export const toVec = (p: Pos): [number, number, number] => [Math.sin(p.az) * Math.cos(p.el), Math.sin(p.el), -Math.cos(p.az) * Math.cos(p.el)]

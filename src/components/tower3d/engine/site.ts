/** Where the project stands. Change these values for another site: sun, moon, seasons and weather all follow from here. */
export type Climate = 'north-india' | 'tropical-coast' | 'temperate'
export const SITE = {
  name: 'Sector 62, Noida',
  lat: 28.6273,
  lon: 77.3725,
  /** hours ahead of UTC */
  tz: 5.5,
  climate: 'north-india' as Climate,
}

export type Season = 'summer' | 'monsoon' | 'autumn' | 'winter'
export type Weather = 'clear' | 'partly' | 'overcast' | 'light-rain' | 'heavy-rain' | 'fog' | 'mist'
export type Quality = 'low' | 'medium' | 'high'

export const SEASONS: [Season, string][] = [['summer', 'Summer'], ['monsoon', 'Monsoon'], ['autumn', 'Autumn'], ['winter', 'Winter']]
export const WEATHERS: [Weather, string][] = [['clear', 'Clear'], ['partly', 'Partly cloudy'], ['overcast', 'Overcast'], ['light-rain', 'Light rain'], ['heavy-rain', 'Heavy rain'], ['fog', 'Fog'], ['mist', 'Morning mist']]

/** Month (0–11) → season, per climate. No climate here ever produces snow. */
const CAL: Record<Climate, Season[]> = {
  'north-india': ['winter', 'winter', 'summer', 'summer', 'summer', 'summer', 'monsoon', 'monsoon', 'monsoon', 'autumn', 'autumn', 'winter'],
  'tropical-coast': ['summer', 'summer', 'summer', 'summer', 'summer', 'monsoon', 'monsoon', 'monsoon', 'monsoon', 'monsoon', 'monsoon', 'summer'],
  temperate: ['winter', 'winter', 'summer', 'summer', 'summer', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'],
}
export const seasonOf = (month: number, climate: Climate = SITE.climate): Season => CAL[climate][month]

/** Typical weather for a season and hour (used in Live mode; this is a climate rule, not a weather feed). */
export function typicalWeather(season: Season, day: number, hour: number): Weather {
  const r = Math.abs(Math.sin(day * 12.9898) * 43758.5453) % 1
  if (season === 'winter') return hour >= 4 && hour < 9.5 ? (r < 0.35 ? 'fog' : 'mist') : r < 0.3 ? 'partly' : 'clear'
  if (season === 'monsoon') { const q = (r + Math.floor(hour / 4) * 0.27) % 1; return q < 0.2 ? 'heavy-rain' : q < 0.45 ? 'light-rain' : q < 0.75 ? 'overcast' : 'partly' }
  if (season === 'autumn') return hour >= 5 && hour < 7.5 ? 'mist' : r < 0.4 ? 'partly' : 'clear'
  return r < 0.35 ? 'partly' : 'clear'
}

/** cover 0–1, rain 0–1, fog density (1/m), sun = share of direct sunlight that gets through */
export const WX: Record<Weather, { cover: number; rain: number; fog: number; sun: number }> = {
  clear: { cover: 0.12, rain: 0, fog: 0.0004, sun: 1 },
  partly: { cover: 0.46, rain: 0, fog: 0.00045, sun: 0.92 },
  overcast: { cover: 0.95, rain: 0, fog: 0.0008, sun: 0.12 },
  'light-rain': { cover: 0.92, rain: 0.4, fog: 0.0014, sun: 0.1 },
  'heavy-rain': { cover: 1, rain: 1, fog: 0.0026, sun: 0.03 },
  fog: { cover: 0.55, rain: 0, fog: 0.0075, sun: 0.3 },
  mist: { cover: 0.25, rain: 0, fog: 0.0024, sun: 0.7 },
}

export interface SeasonLook { leaf: [number, number, number]; leafB: [number, number, number]; density: number; grass: [number, number, number]; warmth: [number, number, number]; litter: number; flowers: number }
/** leaf = evergreen species, leafB = deciduous species */
export const LOOK: Record<Season, SeasonLook> = {
  summer: { leaf: [0.95, 1, 0.8], leafB: [1.05, 1.02, 0.75], density: 1, grass: [1.12, 1.02, 0.74], warmth: [1.04, 1, 0.94], litter: 0, flowers: 0.35 },
  monsoon: { leaf: [0.75, 1.08, 0.7], leafB: [0.72, 1.1, 0.66], density: 1, grass: [0.74, 1.12, 0.66], warmth: [0.98, 1, 1.01], litter: 0, flowers: 0.6 },
  autumn: { leaf: [1.05, 0.98, 0.62], leafB: [2.5, 1.35, 0.42], density: 0.86, grass: [1.12, 1, 0.66], warmth: [1.05, 0.99, 0.92], litter: 1, flowers: 0.5 },
  winter: { leaf: [0.85, 0.9, 0.78], leafB: [1.5, 1.15, 0.62], density: 0.6, grass: [0.98, 0.98, 0.74], warmth: [0.96, 0.99, 1.05], litter: 0.35, flowers: 1 },
}

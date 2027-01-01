// lib/usosFicha.ts
// Usos y dosis de las fichas técnicas (public/data/usos, generado cada martes desde
// kampo-fito-updater) y su equivalencia con los cultivos de KultAgro.

// [uso, agente, dosis inferior, dosis superior, unidad, nº aplicaciones, nota]
export type FilaUso = [string, string, string, string, string, string, string]
export interface ProductoUsos { estado: string; filas: FilaUso[] }

export const normalizarRegistro = (r: string) => (r || '').replace(/\s/g, '').toUpperCase()
export const fragmentoDe = (registro: string) => normalizarRegistro(registro).replace(/\D/g, '').slice(-2).padStart(2, '0')

const cache: Record<string, Promise<Record<string, ProductoUsos>>> = {}
export const cargarUsos = async (registro: string): Promise<ProductoUsos | null> => {
  const clave = fragmentoDe(registro)
  cache[clave] ||= fetch(`/data/usos/${clave}.json`, { cache: 'no-cache' }).then(r => {
    if (!r.ok) throw new Error(`No se pudieron cargar los usos (${r.status})`)
    return r.json()
  }).catch(e => { delete cache[clave]; throw e })
  return (await cache[clave])[normalizarRegistro(registro)] || null
}

// Los números vienen como texto con coma decimal ("0,217", "1.000")
export const numeroEs = (t: string): number | null => {
  const s = (t || '').trim()
  if (!s) return null
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^[1-9]\d{0,2}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s)
  return Number.isFinite(n) ? n : null
}

// "3", "Máx. 2", "1-4", "1 (ver cond.)". Cualquier otra cosa (p. ej. "-" o texto mezclado) → null
export const maxAplicaciones = (t: string): number | null => {
  const m = /^(?:m[aá]x(?:\.|imo)?\s*)?(\d+)(?:\s*[-–]\s*(\d+))?\*?(?:\s*\(.*\))?$/i.exec((t || '').trim())
  const n = m ? Number(m[2] || m[1]) : 0
  return n > 0 ? n : null
}

// Solo se igualan grafías de la misma unidad: nunca se convierte el valor
const UNIDADES: Record<string, string> = {
  'l/ha': 'L/ha', 'kg/ha': 'Kg/ha', 'g/ha': 'g/ha', 'ml/hl': 'mL/hL', 'l/hl': 'L/hL', 'g/hl': 'g/hL',
  'kg/hl': 'Kg/hL', 'g/m2': 'g/m²', 'ml/m2': 'mL/m²', 'l/m2': 'L/m²',
}
export const unidadApp = (u: string) => UNIDADES[(u || '').trim().toLowerCase()] || (u || '').trim()

// ── Equivalencias de cultivos ────────────────────────────────────────────────
const limpio = (t: string) => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim()

// Nombres distintos para lo mismo (cultivo en SIEX → nombre usado en las fichas)
const SINONIMOS: Record<string, string> = {
  vina: 'vid', vinedo: 'vid', 'uva de mesa': 'vid de mesa', 'uva de vinificacion': 'vid de vinificacion',
  algodon: 'algodonero', fresa: 'fresal', freson: 'fresal', melocoton: 'melocotonero', nectarina: 'melocotonero',
  nectarino: 'melocotonero', paraguayo: 'melocotonero', albaricoque: 'albaricoquero', ciruela: 'ciruelo',
  cereza: 'cerezo', guindo: 'cerezo', manzana: 'manzano', pera: 'peral', membrillo: 'membrillero',
  almendra: 'almendro', nuez: 'nogal', avellana: 'avellano', pistacho: 'pistachero', castana: 'castano',
  naranja: 'naranjo', limon: 'limonero', mandarina: 'mandarino', clementino: 'mandarino', toronja: 'pomelo',
  frambuesa: 'frambueso', platano: 'platanera', kaki: 'caqui', pina: 'pina tropical', oliva: 'olivo',
  olivar: 'olivo', brocoli: 'brecol', 'judias verdes': 'judia verde', 'guisantes': 'guisante',
}
const canon = (t: string) => SINONIMOS[t] || t

const GRUPOS: Record<string, string[]> = {
  'frutales de hueso': ['albaricoquero', 'cerezo', 'ciruelo', 'melocotonero', 'endrino'],
  'frutales de pepita': ['manzano', 'peral', 'membrillero', 'nispero', 'acerolo'],
  citricos: ['naranjo', 'limonero', 'mandarino', 'pomelo', 'lima'],
  'frutos citricos': ['naranjo', 'limonero', 'mandarino', 'pomelo', 'lima'],
  'frutales de cascara': ['almendro', 'nogal', 'avellano', 'pistachero', 'castano', 'pacano'],
  'cereales de invierno / primavera': ['trigo', 'cebada', 'avena', 'centeno', 'triticale'],
  'cereales de verano': ['maiz', 'sorgo', 'arroz', 'mijo'],
  'cucurbitaceas de piel comestible': ['pepino', 'pepinillo', 'calabacin'],
  'cucurbitaceas de piel no comestible': ['melon', 'sandia', 'calabaza'],
  cucurbitaceas: ['pepino', 'pepinillo', 'calabacin', 'melon', 'sandia', 'calabaza'],
  'solanaceas': ['tomate', 'pimiento', 'berenjena'],
  'leguminosas de grano': ['garbanzo', 'lenteja', 'haba', 'guisante', 'judia', 'altramuz', 'veza', 'yeros'],
  'leguminosas forrajeras': ['alfalfa', 'veza', 'trebol', 'esparceta'],
  'hortalizas del genero brassica': ['brecol', 'coliflor', 'repollo', 'col', 'berza', 'col de bruselas'],
}

export interface UsosCultivo { sugeridos: string[]; otros: string[] }

// Usos de la ficha que corresponden al cultivo, del más concreto al más general:
// mismo nombre → variantes (Olivo de almazara) → nombre genérico (Trigo) → grupo (Cítricos)
export const usosParaCultivo = (usos: string[], cultivo: string): UsosCultivo => {
  const todos = Array.from(new Set(usos.filter(Boolean)))
  const nombres = limpio(cultivo).split(/\s+-\s+|,/).map(x => canon(x.trim())).filter(Boolean)
  const nivel = (uso: string) => {
    const partes = limpio(uso).split(',').map(x => canon(x.trim())).filter(Boolean)
    for (const c of nombres) {
      if (partes.includes(c)) return 0
      if (partes.some(u => u.startsWith(c + ' '))) return 1
      if (partes.some(u => c.startsWith(u + ' '))) return 2
    }
    const grupo = GRUPOS[limpio(uso)]
    return grupo && nombres.some(c => grupo.some(g => c === g || c.startsWith(g + ' '))) ? 3 : 9
  }
  const sugeridos = todos.filter(u => nivel(u) < 9).sort((a, b) => nivel(a) - nivel(b) || a.localeCompare(b))
  return { sugeridos, otros: todos.filter(u => !sugeridos.includes(u)).sort((a, b) => a.localeCompare(b)) }
}

// Se elige solo si no hay duda: un único uso con el mismo nombre, o una única sugerencia
export const usoPorDefecto = (s: UsosCultivo, cultivo: string) => {
  const exacto = s.sugeridos.filter(u => canon(limpio(u)) === canon(limpio(cultivo)))
  return exacto.length === 1 ? exacto[0] : s.sugeridos.length === 1 ? s.sugeridos[0] : ''
}

// Opciones distintas de un uso (sin mezclar rangos). La etiqueta distingue por agente y valores.
export const opcionesDe = (filas: FilaUso[], uso: string) => {
  const unicas = new Map<string, FilaUso>()
  filas.filter(f => f[0] === uso).forEach(f => unicas.set(f.slice(1).join('|'), f))
  return Array.from(unicas.values())
}

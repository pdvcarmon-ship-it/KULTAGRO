// lib/nivelCapacitacion.ts
//
// "Nivel de capacitación" del personal. Los cuatro carnés son los de la lista desplegable
// "Tipo de carné" de la plantilla SIEX; "Asesor" no es un carné: marca la casilla "Asesor".

export const NIVELES_CAPACITACION = ['Básico', 'Cualificado', 'Fumigador', 'Piloto', 'Asesor'] as const
export type NivelCapacitacion = typeof NIVELES_CAPACITACION[number]

export const FUNCIONES_RECOMENDADOR = ['Asesor en gestión integrada de plagas', 'Asesor fitosanitario', 'Ingeniero agrónomo / Ingeniero técnico agrícola', 'Gestor']

const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()

// Reconoce el nivel en textos antiguos o del registro ROPO ("cualificado (31/12/2030)", "Basico"…)
export const normalizarNivel = (texto?: string): NivelCapacitacion | '' => {
  const t = sinTildes(texto || '')
  return NIVELES_CAPACITACION.find(n => t.startsWith(sinTildes(n))) || ''
}

export const esAsesor = (p: { funciones?: string[]; nivelCapacitacion?: string }) =>
  normalizarNivel(p.nivelCapacitacion) === 'Asesor' || (p.funciones || []).some(f => FUNCIONES_RECOMENDADOR.includes(f))

// Valor exacto de la lista de la plantilla (la opción "Piloto " lleva un espacio al final)
export const tipoCarneSiex = (nivel?: string): string => {
  const n = normalizarNivel(nivel)
  return n === 'Asesor' ? '' : n === 'Piloto' ? 'Piloto ' : n
}

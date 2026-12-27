import { describe, it, expect } from 'vitest'
import { construirCuadernoSiex, type DatosSiex } from './cuadernoSiex'

const persona = (id: string, nivelCapacitacion: string, funciones: string[] = []) => ({ id, nombre: id, nivelCapacitacion, funciones })

const datos = (personal: any[]): DatosSiex => ({
  tratamientos: [{ id: 't', tipo: 'Herbicida', fecha: '2026-12-01', parcelaIds: ['p'], aplicadoPor: 'aplicador', producto: 'X' }],
  tareas: [], parcelas: [{ id: 'p', nombre: 'P', supHa: 1, cultivo: 'ALMENDRO' }], historicoCultivos: [],
  personal, equipos: [], explotacion: {}, nombreExplotacion: 'E', fincaIds: [], dosisPorHectarea: () => null,
})

const info = (personal: any[]) =>
  construirCuadernoSiex(datos(personal), { modo: 'intervalo', desde: '2026-10-01', hasta: '2026-12-31' })!
    .hojas['xl/worksheets/sheet4.xml']

describe('Excel SIEX, apartado 1.2', () => {
  it('añade a los asesores aunque no hayan aplicado y marca su casilla', () => {
    const c = info([
      persona('aplicador', 'Piloto', ['Aplicador de fitosanitarios']),
      persona('porNivel', 'Asesor'),
      persona('porFuncion', 'Básico', ['Asesor fitosanitario']),
      persona('peonSinUso', 'Básico', ['Peón']),
    ])
    expect([c.C18, c.J18, c.L18]).toEqual(['aplicador', 'Piloto ', ''])
    expect([c.C19, c.J19, c.L19]).toEqual(['porNivel', '', 'X'])
    expect([c.C20, c.J20, c.L20]).toEqual(['porFuncion', 'Básico', 'X'])
    expect(c.C21).toBeUndefined()
  })

  it('reconoce textos antiguos y deja vacío el carné que no está en la lista', () => {
    expect(info([persona('aplicador', 'cualificado (31/12/2030)')]).J18).toBe('Cualificado')
    expect(info([persona('aplicador', 'Aplicador')]).J18).toBe('')
  })
})

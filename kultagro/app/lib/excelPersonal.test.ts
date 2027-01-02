import { describe, it, expect } from 'vitest'
import { construirExcelPersonal } from './excelPersonal'

const TIPOS = ['Tratamiento fitosanitario', 'Alternativa no química', 'Abonado', 'Poda', 'Laboreo', 'Siembra', 'Recolección', 'Riego', 'Mantenimiento', 'Otros']

describe('Excel de personal', () => {
  it('crea PARCELAS, resumen y solo los meses trabajados', () => {
    const t = (fecha: string, minutos: number) => ({ fecha, tipo: 'Poda', parcelaIds: ['b', 'a'], observaciones: '', minutos })
    const h = construirExcelPersonal(2026, [t('2026-03-02', 60), t('2026-03-02', 30), t('2026-05-01', 120), t('2025-01-01', 60)], [{ id: 'a', supHa: 1 }, { id: 'b', supHa: 2 }], TIPOS)
    expect(h.map(x => x.nombre)).toEqual(['PARCELAS', 'Resumen mensual', 'Marzo', 'Mayo'])
    expect(h[2].filas[1].slice(1)).toEqual(['1, 2', 'Poda', '', 1.5])
    expect([h[1].filas[0].length, h[1].filas[3][4], h[1].filas[3][11], h[1].filas[13][11]]).toEqual([12, 1.5, 1.5, 3.5])
  })
})

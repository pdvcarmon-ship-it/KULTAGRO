import { describe, it, expect } from 'vitest'
import { numeroEs, maxAplicaciones, usosParaCultivo, usoPorDefecto, unidadApp } from './usosFicha'

describe('usos de ficha', () => {
  it('lee números con coma y aplicaciones', () => {
    expect([numeroEs('0,217'), numeroEs('1.000'), numeroEs('')]).toEqual([0.217, 1000, null])
    expect(['3', 'Máx. 2', '1-4', '-', '- Tipo de Usuario: Pro 1'].map(maxAplicaciones)).toEqual([3, 2, 4, null, null])
    expect([unidadApp('ml/Hl'), unidadApp('%')]).toEqual(['mL/hL', '%'])
  })
  it('relaciona cultivos con usos y grupos', () => {
    const usos = ['Vid', 'Vid de mesa', 'Cítricos', 'Frutales de hueso', 'Trigo', 'Olivo']
    expect(usosParaCultivo(usos, 'VIÑA').sugeridos).toEqual(['Vid', 'Vid de mesa'])
    expect(usoPorDefecto(usosParaCultivo(usos, 'VIÑA'), 'VIÑA')).toBe('Vid')
    expect(usosParaCultivo(usos, 'NARANJO').sugeridos).toEqual(['Cítricos'])
    expect(usosParaCultivo(usos, 'MELOCOTONERO').sugeridos).toEqual(['Frutales de hueso'])
    expect(usosParaCultivo(usos, 'TRIGO BLANDO').sugeridos).toEqual(['Trigo'])
  })
})

// lib/excelPersonal.ts
// Excel de horas de un trabajador: PARCELAS, resumen mensual y una pestaña por mes trabajado.

import { fechaExcel } from './plantillaXlsx'

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

export interface Trabajo { fecha: string; tipo: string; detalleTipo?: string; parcelaIds: string[]; observaciones: string; minutos: number }

export interface Hoja {
  nombre: string
  filas: (string | number | null)[][]
  anchos: number[]
  formulas: Record<string, string>   // celda → fórmula (el valor ya va en `filas`)
  fechas: string[]                   // celdas con formato de fecha
}

const horas = (minutos: number) => Math.round((minutos / 60) * 100) / 100
const letra = (i: number) => String.fromCharCode(65 + i)
const redondo = (n: number) => Math.round(n * 100) / 100
const SECANO: Record<string, string> = { SEC: 'Secano', ASP: 'Aspersión', LOC: 'Localizado', GRA: 'Gravedad' }
const AMBIENTE: Record<string, string> = { AL: 'Aire libre', M: 'Malla', BP: 'Cubierta bajo plástico', INV: 'Invernadero' }

export const construirExcelPersonal = (anio: number, trabajos: Trabajo[], parcelas: any[], tipos: readonly string[]): Hoja[] => {
  const delAnio = trabajos.filter(t => t.minutos > 0 && t.fecha.startsWith(`${anio}-`))
  const orden: Record<string, number> = {}
  parcelas.forEach((p, i) => { orden[p.id] = i + 1 })

  // 1) PARCELAS: como el parcelario del cuaderno (una fila por recinto, mismo nº por parcela)
  const filasParcelas: Hoja['filas'] = [['Nº orden', 'Parcela', 'Cod. Provincia', 'Término municipal', 'Cod. Agregado', 'Zona', 'Nº Polígono', 'Nº Parcela', 'Nº Recinto', 'Uso SIGPAC', 'Sup. SIGPAC (ha)', 'Sup. Cultivada (ha)', 'Especie', 'Variedad', 'Secano/Regadío', 'Aire libre/protegido', 'Sist. asesoramiento GIP']]
  parcelas.forEach(p => {
    const recintos: any[] = p.parcelaInfo?.recintos?.length ? p.parcelaInfo.recintos : [{ supHa: p.supHa }]
    const suma = recintos.reduce((a, r) => a + (Number(r.supHa) || 0), 0) || p.supHa || 0
    recintos.forEach(r => {
      const sigpac = Number(r.supHa) || 0
      const cultivada = suma > 0 && sigpac > 0 ? Math.min(sigpac, (sigpac / suma) * p.supHa) : Number(p.supHa) || 0
      filasParcelas.push([
        orden[p.id], p.nombre || '', r.provincia || '', r.municipio || '', r.agregado || '', r.zona || '', r.poligono || '', r.parcela || '', r.recinto || '', r.usoSigpac || '',
        sigpac ? +sigpac.toFixed(4) : null, cultivada ? +cultivada.toFixed(4) : null, p.cultivo || '', p.variedad || '',
        SECANO[p.secanoRegadio] || '', AMBIENTE[p.tipoCultivoAmbiente] || '', p.sistAsesoramientoGip || '',
      ])
    })
  })

  // 2) Resumen mensual: A = mes, B…K = tipos de tarea, L = total
  const ultima = letra(tipos.length), colTotal = letra(tipos.length + 1)
  const resumen: Hoja = { nombre: 'Resumen mensual', filas: [['Mes', ...tipos, 'Total horas']], anchos: [14, ...tipos.map(() => 18), 13], formulas: {}, fechas: [] }
  const columnaDe = (t: Trabajo) => tipos.includes(t.tipo) ? t.tipo : 'Otros'
  MESES.forEach((mes, m) => {
    const valores = tipos.map(tipo => horas(delAnio.filter(t => Number(t.fecha.slice(5, 7)) === m + 1 && columnaDe(t) === tipo).reduce((a, t) => a + t.minutos, 0)))
    resumen.filas.push([mes, ...valores.map(v => v || null), redondo(valores.reduce((a, v) => a + v, 0))])
    resumen.formulas[`${colTotal}${m + 2}`] = `SUM(B${m + 2}:${ultima}${m + 2})`
  })
  const totales = [...tipos, 'total'].map((_, i) => redondo(resumen.filas.slice(1).reduce((a, f) => a + (Number(f[i + 1]) || 0), 0)))
  resumen.filas.push(['TOTAL AÑO', ...totales])
  totales.forEach((_, i) => { resumen.formulas[`${letra(i + 1)}14`] = `SUM(${letra(i + 1)}2:${letra(i + 1)}13)` })

  // 3) Una pestaña por cada mes con horas
  const mensuales: Hoja[] = []
  MESES.forEach((mes, m) => {
    // Mismo día, tarea, parcelas y observaciones → una sola fila con las horas sumadas
    const grupos = new Map<string, { t: Trabajo; numeros: string; minutos: number }>()
    delAnio.filter(t => Number(t.fecha.slice(5, 7)) === m + 1).sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(t => {
      const numeros = Array.from(new Set(t.parcelaIds.map(id => orden[id]).filter(Boolean))).sort((a, b) => a - b).join(', ')
      const tipo = columnaDe(t) === 'Otros' && t.detalleTipo ? `Otros: ${t.detalleTipo}` : t.tipo
      const clave = [t.fecha, tipo, numeros, t.observaciones].join('|')
      const g = grupos.get(clave)
      if (g) g.minutos += t.minutos
      else grupos.set(clave, { t: { ...t, tipo }, numeros, minutos: t.minutos })
    })
    if (grupos.size === 0) return
    const hoja: Hoja = { nombre: mes, filas: [['Fecha', 'Parcelas', 'Tipo de tarea', 'Observaciones', 'Nº horas']], anchos: [12, 18, 26, 60, 10], formulas: {}, fechas: [] }
    Array.from(grupos.values()).forEach(({ t, numeros, minutos }) => {
      hoja.filas.push([fechaExcel(t.fecha), numeros, t.tipo, t.observaciones, horas(minutos)])
      hoja.fechas.push(`A${hoja.filas.length}`)
    })
    const fin = hoja.filas.length
    hoja.filas.push([null, null, null, 'TOTAL', redondo(hoja.filas.slice(1).reduce((a, f) => a + Number(f[4]), 0))])
    hoja.formulas[`E${fin + 1}`] = `SUM(E2:E${fin})`
    mensuales.push(hoja)
  })

  return [
    { nombre: 'PARCELAS', filas: filasParcelas, anchos: [9, 22, 13, 17, 13, 7, 11, 10, 10, 11, 15, 17, 18, 18, 15, 20, 22], formulas: {}, fechas: [] },
    resumen, ...mensuales,
  ]
}

// lib/cuadernoSiex.ts
//
// Cuaderno de explotación en el Excel modelo oficial (para subir a SIEX). Módulo sin React ni
// Supabase: recibe los datos de la app y devuelve las celdas a escribir en la plantilla.

import { esTipoEnviableSiex, SIEX_DIAS_ENVIO } from './siex'
import { fechaExcel, type Celdas } from './plantillaXlsx'
import type { Insercion } from './insertarFilas'
import { esAsesor, tipoCarneSiex } from './nivelCapacitacion'

const HOJA_INFO = 'xl/worksheets/sheet4.xml'
const HOJA_PARCELAS = 'xl/worksheets/sheet5.xml'
const HOJA_TRATAMIENTOS = 'xl/worksheets/sheet6.xml'
const HOJA_SEMILLA = 'xl/worksheets/sheet7.xml'
const HOJA_COSECHA = 'xl/worksheets/sheet9.xml'

// Última fila de cada tabla en la plantilla. Si hay más datos, se insertan filas detrás.
const PARCELAS = { primera: 9, ultima: 108 }
const ACTUACIONES = { primera: 9, ultima: 107 }
const SEMILLA = { primera: 11, ultima: 14 }
const VENTAS = { primera: 7, ultima: 18 }
const PERSONAS = { primera: 18, ultima: 22 }
const EQUIPOS = { primera: 26, ultima: 35 }

export interface CuadernoSiex { hojas: Record<string, Celdas>; inserciones: Insercion[] }

export type Seleccion =
  | { modo: 'intervalo'; desde: string; hasta: string }
  | { modo: 'campana'; campanaId: string }

export interface DatosSiex {
  tratamientos: any[]
  tareas: any[]
  parcelas: any[]
  historicoCultivos: any[]
  personal: any[]
  equipos: any[]
  cosechas?: any[]
  comercializaciones?: any[]
  eppo?: Record<string, string>   // código SIEX de cultivo → código EPPO
  explotacion: Record<string, string>
  nombreExplotacion: string
  fincaIds: string[]          // vacío = todas
  bbch?: Record<string, number>   // código SIEX de estado fenológico → estadio BBCH (0, 10 … 90)
  dosisPorHectarea: (t: any) => { valor: number; unidad: 'Kg/ha' | 'L/ha' } | null
}

const conFormatoFecha = (iso?: string) => { const n = fechaExcel(iso); return n === null ? null : { fecha: n } }
const esSemilla = (t: any) => t.unidadDosis === 'g/kg semilla' || t.unidadDosis === 'mL/kg semilla'

export const diasDeAntiguedad = (fechaISO: string, hoy = new Date()): number => {
  const [a, m, d] = fechaISO.slice(0, 10).split('-').map(Number)
  return Math.round((Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - Date.UTC(a, m - 1, d)) / 86400000)
}
export const superaPlazo = (fechaISO: string, hoy = new Date()) => diasDeAntiguedad(fechaISO, hoy) > SIEX_DIAS_ENVIO

const enFincas = (x: any, parcelas: any[], fincaIds: string[]) => {
  if (fincaIds.length === 0) return true
  if (x.fincaId) return fincaIds.includes(x.fincaId)
  return (x.parcelaIds || []).some((id: string) => fincaIds.includes(parcelas.find(p => p.id === id)?.fincaId))
}

const enSeleccion = (fecha: string, campanaId: string | undefined, s: Seleccion) =>
  s.modo === 'campana' ? campanaId === s.campanaId : fecha >= s.desde && fecha <= s.hasta

// Tratamientos que van al Excel: fitosanitarios (incluida la semilla tratada). Abonos,
// bioestimulantes y "Otro" no forman parte de este registro.
export const tratamientosParaSiex = (d: Pick<DatosSiex, 'tratamientos' | 'parcelas' | 'fincaIds'>, s: Seleccion): any[] =>
  d.tratamientos
    .filter(t => (esTipoEnviableSiex(t.tipo) || esSemilla(t)) && enSeleccion(t.fecha, t.campanaId, s) && enFincas(t, d.parcelas, d.fincaIds))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))

// Ventas de cosecha de la selección, agrupadas como en el Word (una venta repartida entre
// varias cosechas es una sola línea). Por intervalo cuenta la fecha de la venta.
export const ventasParaSiex = (d: Pick<DatosSiex, 'cosechas' | 'comercializaciones' | 'parcelas' | 'fincaIds'>, s: Seleccion) => {
  const grupos = new Map<string, { venta: any; cosecha: any }[]>()
  for (const venta of d.comercializaciones || []) {
    const cosecha = (d.cosechas || []).find(c => c.id === venta.cosechaId)
    const parcela = cosecha && d.parcelas.find(p => p.id === cosecha.parcelaId)
    if (!parcela || (d.fincaIds.length > 0 && !d.fincaIds.includes(parcela.fincaId))) continue
    if (!enSeleccion(venta.fecha, cosecha.campanaId, s)) continue
    const clave = venta.ventaId || venta.id
    if (!grupos.has(clave)) grupos.set(clave, [])
    grupos.get(clave)!.push({ venta, cosecha })
  }
  return Array.from(grupos.values()).sort((a, b) => a[0].venta.fecha.localeCompare(b[0].venta.fecha))
}

// La columna pide kg: se convierten las toneladas; otras unidades se escriben con su nombre
const cantidadKg = (lineas: { venta: any }[]): number | string => {
  const totales: Record<string, number> = {}
  lineas.forEach(({ venta }) => {
    const u = venta.unidad || 'kg'
    const [unidad, factor] = u === 't' ? ['kg', 1000] : [u, 1]
    totales[unidad] = (totales[unidad] || 0) + Number(venta.cantidad || 0) * (factor as number)
  })
  const unidades = Object.keys(totales)
  if (unidades.length === 1 && unidades[0] === 'kg') return +totales.kg.toFixed(2)
  return unidades.map(u => `${+totales[u].toFixed(2)} ${u}`).join(' + ')
}

const cultivoEn = (d: DatosSiex, p: any, campanaId?: string) => {
  if (!campanaId || !p.campanaId || p.campanaId === campanaId) return p
  return d.historicoCultivos.find(h => h.parcelaId === p.id && h.campanaId === campanaId) || null
}

const USO = (u: string) => !u ? '' : /^FO/i.test(u) ? 'Forestal' : /^(PS|PA|PR)/i.test(u) ? 'Pastos' : 'Cultivo'
const SECANO: Record<string, string> = { SEC: 'Secano', ASP: 'Aspersión', LOC: 'Goteo o localizado', GRA: 'Por gravedad' }
const AMBIENTE: Record<string, string> = { AL: 'Aire libre', M: 'Malla', BP: 'Cubierta bajo plástico', INV: 'Invernadero' }
const MEDIDAS = ['Rotación de cultivos', 'Siembra de variedades resistentes', 'Monitoreo y muestreo', 'Elminación de restos infectados y malas hierbas', 'Trampas y feromonas', 'Control biológico', 'Otra']

interface FilaParcela { orden: number; cultivo: string; variedad: string; sup: number; celdas: Celdas }

// Una fila del parcelario por cada recinto SIGPAC y cultivo (cada una con su Nº de orden)
const filasDeParcela = (d: DatosSiex, p: any, campanaId?: string): { clave: string; fila: Omit<FilaParcela, 'orden'> }[] => {
  const c = cultivoEn(d, p, campanaId)
  if (!c) return []
  const recintos: any[] = p.parcelaInfo?.recintos?.length ? p.parcelaInfo.recintos : [{ supHa: p.supHa }]
  // Última cosecha registrada de la parcela en la campaña
  const recoleccion = (d.cosechas || [])
    .filter(x => x.parcelaId === p.id && x.campanaId === (campanaId || p.campanaId))
    .map(x => x.fechaCosecha as string).sort().pop()
  const suma = recintos.reduce((a, r) => a + (Number(r.supHa) || 0), 0) || p.supHa || 0
  return recintos.map((r, i) => {
    const supSigpac = Number(r.supHa) || 0
    const sup = suma > 0 && supSigpac > 0 ? Math.min(supSigpac, (supSigpac / suma) * p.supHa) : p.supHa / recintos.length
    const cultivo = c.cultivo || '', variedad = c.variedad || ''
    return {
      clave: `${p.id}|${i}|${cultivo}|${variedad}`,
      fila: {
        cultivo, variedad, sup: +sup.toFixed(4),
        celdas: {
          C: p.nombre || c.nombre || '', D: r.provincia || '', E: r.municipio || '', F: r.agregado || '', G: r.zona || '',
          H: r.poligono || '', I: r.parcela || '', J: r.recinto || '', K: USO(r.usoSigpac || ''),
          L: supSigpac ? +supSigpac.toFixed(4) : null, M: +sup.toFixed(4), N: cultivo, O: variedad,
          P: d.eppo?.[c.cultivoCodigo] || '', Q: fechaExcel(c.fechaPlantacion), R: fechaExcel(recoleccion), S: SECANO[p.secanoRegadio] || '', T: AMBIENTE[p.tipoCultivoAmbiente] || '',
          U: p.sistAsesoramientoGip === 'AE' ? 'SI' : '', V: ['PI', 'ATRIAS'].includes(p.sistAsesoramientoGip) ? 'SI' : '',
          W: p.sistAsesoramientoGip === 'AS' ? 'SI' : '',
        },
      },
    }
  })
}

interface Parte {
  parcelas: Map<string, FilaParcela>
  actuaciones: Record<string, any>[]
  semilla: Record<string, any>[]
  ventas: Record<string, any>[]
  personas: string[]
  equipos: string[]
}
const parteVacia = (): Parte => ({ parcelas: new Map(), actuaciones: [], semilla: [], ventas: [], personas: [], equipos: [] })

// Devuelve las celdas de un único fichero y las filas que hay que añadir a la plantilla
export const construirCuadernoSiex = (d: DatosSiex, s: Seleccion): CuadernoSiex | null => {
  const tratamientos = tratamientosParaSiex(d, s)
  const alternativas = d.tareas.filter(x => x.tipo === 'Alternativa no química' && x.estado === 'realizada' &&
    enSeleccion(x.fechaPrevista, x.campanaId, s) && enFincas(x, d.parcelas, d.fincaIds))
  const items = [
    ...tratamientos.map(t => ({ fecha: t.fecha as string, t, alt: false })),
    ...alternativas.map(t => ({ fecha: t.fechaPrevista as string, t, alt: true })),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha))

  const visibles = d.parcelas.filter(p => d.fincaIds.length === 0 || d.fincaIds.includes(p.fincaId))
  const parte = parteVacia()

  for (const { t, alt, fecha } of items) {
    const filas = (t.parcelaIds || []).flatMap((id: string) => {
      const p = d.parcelas.find(x => x.id === id)
      if (!p || (d.fincaIds.length > 0 && !d.fincaIds.includes(p.fincaId))) return []
      return filasDeParcela(d, p, t.campanaId).map(f => ({ ...f, parcela: p }))
    })
    if (filas.length === 0) continue
    const semilla = !alt && esSemilla(t)

    const aplicadorId: string | undefined = alt ? undefined : t.aplicadoPor
    const equiposIds: string[] = alt ? [] : (t.equipoIds || [])
    const extra: string[] = []
    let T: number | null = null, V: number | null = null
    if (aplicadorId && d.personal.some(x => x.id === aplicadorId)) {
      if (!parte.personas.includes(aplicadorId)) parte.personas.push(aplicadorId)
      T = parte.personas.indexOf(aplicadorId) + 1
    }
    equiposIds.forEach(id => {
      const e = d.equipos.find(x => x.id === id)
      if (!e) return
      if (!parte.equipos.includes(id)) parte.equipos.push(id)
      if (V === null) V = parte.equipos.indexOf(id) + 1
      else extra.push(`Equipo: ${e.nombre}${e.nroRoma ? ` (ROMA ${e.nroRoma})` : ''}`)
    })

    const dosis = alt ? null : d.dosisPorHectarea(t)
    if (!alt && !semilla && !dosis && t.dosis) extra.push(`Dosis: ${t.dosis} ${t.unidadDosis}`)
    const categorias = [
      t.problematica?.plagas?.length && 'Plaga', t.problematica?.enfermedades?.length && 'Enfermedad',
      t.problematica?.malasHierbas?.length && 'Mala hierba', t.problematica?.reguladores?.length && 'Otros (especificar)',
    ].filter(Boolean) as string[]
    const pct = Number(t.porcentajeAplicado || 100) / 100

    for (const { clave, fila, parcela } of filas as any[]) {
      if (!parte.parcelas.has(clave)) parte.parcelas.set(clave, { ...fila, orden: parte.parcelas.size + 1 })
      const reg = parte.parcelas.get(clave)!
      // Superficie tratada de la parcela, repartida entre sus recintos
      const totalParcela = !alt && t.superficieTratadaHa?.[parcela.id] != null ? Number(t.superficieTratadaHa[parcela.id]) : parcela.supHa * (alt ? 1 : pct)
      const tratada = parcela.supHa ? +((totalParcela * fila.sup) / parcela.supHa).toFixed(4) : fila.sup

      if (semilla) {
        const kg = Number(t.kgSemillaHa || 0) * tratada
        parte.semilla.push({
          B: conFormatoFecha(fecha), C: reg.orden, D: reg.cultivo, E: reg.variedad, F: tratada, G: kg ? +kg.toFixed(2) : null,
          H: [t.materiaActiva, t.producto].filter(Boolean).join(' / '), M: t.numRegistro || '',
        })
        continue
      }
      parte.actuaciones.push({
        B: reg.orden, C: parcela.nombre || '', D: reg.cultivo, E: reg.variedad,
        F: alt ? null : d.bbch?.[t.estadoFenologicoCodigo] ?? null, G: reg.sup, H: tratada,
        I: fechaExcel(fecha), J: fechaExcel((!alt && t.fechaFin) || fecha),
        K: alt ? (t.plaga ? 'Otros (especificar)' : '') : (categorias[0] || (t.problemaFitosanitario ? 'Otros (especificar)' : '')),
        L: (alt ? t.plaga : t.problemaFitosanitario) || '',
        M: alt ? (MEDIDAS.includes(t.tipoMedida) ? t.tipoMedida : t.tipoMedida ? 'Otra' : '') : '',
        N: alt ? t.intensidadMedida || '' : '',
        O: alt && t.tipoMedida && !MEDIDAS.includes(t.tipoMedida) ? t.tipoMedida : '',
        P: alt ? '' : t.producto || '', Q: alt ? '' : t.numRegistro || '',
        R: dosis ? +dosis.valor.toFixed(3) : null,
        S: dosis ? (dosis.unidad === 'Kg/ha' ? 'Kg / ha' : 'L / ha') : (!alt && t.dosis ? 'Otros (indicar en Observaciones)' : ''),
        T, U: T ? d.personal.find(x => x.id === aplicadorId)?.nombre || '' : '',
        V, W: V ? d.equipos.find(x => x.id === parte.equipos[V! - 1])?.nombre || '' : '',
        X: t.eficacia || '',
        Y: [alt ? t.comentarios : t.observaciones, t.horaTratamiento && `Hora: ${t.horaTratamiento}`, ...extra].filter(Boolean).join(' — '),
      })
    }
  }

  // --- Cosecha comercializada ---
  for (const lineas of ventasParaSiex(d, s)) {
    const filas = lineas.flatMap(({ cosecha }) => {
      const p = d.parcelas.find(x => x.id === cosecha.parcelaId)
      return filasDeParcela(d, p, cosecha.campanaId)
    })
    const ordenes = filas.map(({ clave, fila }) => {
      if (!parte.parcelas.has(clave)) parte.parcelas.set(clave, { ...fila, orden: parte.parcelas.size + 1 })
      return parte.parcelas.get(clave)!.orden
    })
    const { venta, cosecha } = lineas[0]
    parte.ventas.push({
      B: conFormatoFecha(venta.fecha),
      C: cosecha.variedad ? `${cosecha.cultivo} (${cosecha.variedad})` : cosecha.cultivo,
      D: cantidadKg(lineas),
      E: Array.from(new Set(ordenes)).sort((a, b) => a - b).join(', '),
      F: venta.numAlbaranFactura || '', G: venta.numLote || '', H: venta.comprador || '',
      I: venta.compradorDniNif || '', J: venta.compradorDireccion || '', K: venta.compradorRgseaa || '',
    })
  }

  if (!parte.actuaciones.length && !parte.semilla.length && !parte.ventas.length) return null
  // 1.2: además de los aplicadores de los tratamientos, figuran todos los asesores
  d.personal.filter(esAsesor).forEach(p => { if (!parte.personas.includes(p.id)) parte.personas.push(p.id) })
  // Al descargar una campaña entera se incluyen también sus parcelas sin tratamientos
  if (s.modo === 'campana') {
    visibles.forEach(p => filasDeParcela(d, p, s.campanaId).forEach(({ clave, fila }) => {
      if (!parte.parcelas.has(clave)) parte.parcelas.set(clave, { ...fila, orden: parte.parcelas.size + 1 })
    }))
  }
  return celdasDeParte(d, parte)
}

const celdasDeParte = (d: DatosSiex, parte: Parte): CuadernoSiex => {
  const extra = (total: number, t: { primera: number; ultima: number }) => Math.max(0, total - (t.ultima - t.primera + 1))
  const masPersonas = extra(parte.personas.length, PERSONAS)
  const masEquipos = extra(parte.equipos.length, EQUIPOS)
  // El orden importa: lo insertado arriba desplaza las tablas de debajo
  const inserciones: Insercion[] = [
    { hoja: HOJA_INFO, ultimaFila: PERSONAS.ultima, n: masPersonas },
    { hoja: HOJA_INFO, ultimaFila: EQUIPOS.ultima + masPersonas, n: masEquipos },
    { hoja: HOJA_PARCELAS, ultimaFila: PARCELAS.ultima, n: extra(parte.parcelas.size, PARCELAS) },
    { hoja: HOJA_TRATAMIENTOS, ultimaFila: ACTUACIONES.ultima, n: extra(parte.actuaciones.length, ACTUACIONES) },
    { hoja: HOJA_SEMILLA, ultimaFila: SEMILLA.ultima, n: extra(parte.semilla.length, SEMILLA) },
    { hoja: HOJA_COSECHA, ultimaFila: VENTAS.ultima, n: extra(parte.ventas.length, VENTAS) },
  ].filter(i => i.n > 0)
  const e = d.explotacion
  const fechas = [...parte.actuaciones.map(a => a.I), ...parte.semilla.map(a => a.B?.fecha), ...(parte.actuaciones.length || parte.semilla.length ? [] : parte.ventas.map(a => a.B?.fecha))].filter(Boolean) as number[]
  const apertura = fechas.length ? Math.min(...fechas) : null
  const anio = apertura ? new Date(Date.UTC(1899, 11, 30) + apertura * 86400000).getUTCFullYear() : null
  const nombre = d.nombreExplotacion
  const cabecera = (colNombre: string, colAnio: string): Celdas => ({ [`${colNombre}3`]: nombre, [`${colAnio}3`]: anio })

  const info: Celdas = {
    E3: nombre, N3: anio, E5: apertura,
    E8: e.nombreRazonSocial, N8: e.nif, F9: e.nroRegExplotNacional, L9: e.nroRegExplotAutonomico,
    C10: e.direccion, I10: e.localidad, L10: e.cPostal, N10: e.provincia,
    D11: [e.telefonoFijo, e.telefonoMovil].filter(Boolean).join(' / '), G11: e.email,
    C13: e.titularNombre, F13: e.titularApellido1, J13: e.titularApellido2, N13: e.titularNif, C14: e.titularDireccion, I14: e.titularLocalidad, L14: e.titularCPostal, N14: e.titularProvincia,
    D15: e.titularTipoRepresentacion, I15: e.titularTelefono, L15: e.titularEmail,
  }
  // Las celdas sin dato conservan el texto de ayuda de la plantilla
  Object.keys(info).forEach(k => { if (!info[k]) delete info[k] })
  if ((e.agrupacionNombre || e.agrupacionNif)) {
    const fila = 39 + masPersonas + masEquipos
    info[`B${fila}`] = [e.agrupacionNombre, e.agrupacionNif].filter(Boolean).join(' — ')
    info[`K${fila}`] = e.agrupacionNroIdentificacion
    info[`M${fila}`] = e.agrupacionTipoExplotacion
  }
  parte.personas.forEach((id, i) => {
    const p = d.personal.find(x => x.id === id)
    Object.assign(info, {
      [`B${18 + i}`]: i + 1, [`C${18 + i}`]: p.nombre, [`G${18 + i}`]: p.dni || '',
      [`H${18 + i}`]: p.nroRopo || '', [`J${18 + i}`]: tipoCarneSiex(p.nivelCapacitacion),
      [`L${18 + i}`]: esAsesor(p) ? 'X' : '',
    })
  })
  parte.equipos.forEach((id, i) => {
    const q = d.equipos.find(x => x.id === id)
    Object.assign(info, {
      [`B${EQUIPOS.primera + masPersonas + i}`]: i + 1, [`C${EQUIPOS.primera + masPersonas + i}`]: `${q.tipo}${q.subtipo ? ' ' + q.subtipo : ''} — ${q.nombre}`,
      [`I${EQUIPOS.primera + masPersonas + i}`]: q.nroRoma || '', [`L${EQUIPOS.primera + masPersonas + i}`]: fechaExcel(q.fechaAdquisicion), [`N${EQUIPOS.primera + masPersonas + i}`]: fechaExcel(q.fechaUltimaInspeccion),
    })
  })

  const parcelas: Celdas = { ...cabecera('E', 'AG'), B5: parte.parcelas.size }
  Array.from(parte.parcelas.values()).forEach((f, i) => {
    parcelas[`B${9 + i}`] = f.orden
    Object.entries(f.celdas).forEach(([col, v]) => { parcelas[`${col}${9 + i}`] = v })
  })
  const tratamientos: Celdas = { ...cabecera('F', 'Y'), B4: parte.parcelas.size }
  parte.actuaciones.forEach((a, i) => Object.entries(a).forEach(([col, v]) => { tratamientos[`${col}${9 + i}`] = v as any }))
  const semilla: Celdas = cabecera('E', 'N')
  // Casillas de la hoja: H7 si se ha tratado semilla, K7 si no (la otra queda vacía)
  semilla[parte.semilla.length ? 'H7' : 'K7'] = 'X'
  parte.semilla.forEach((a, i) => Object.entries(a).forEach(([col, v]) => { semilla[`${col}${11 + i}`] = v as any }))

  const cosecha: Celdas = cabecera('E', 'K')
  parte.ventas.forEach((a, i) => Object.entries(a).forEach(([col, v]) => { cosecha[`${col}${7 + i}`] = v as any }))

  return {
    hojas: { [HOJA_COSECHA]: cosecha, [HOJA_INFO]: info, [HOJA_PARCELAS]: parcelas, [HOJA_TRATAMIENTOS]: tratamientos, [HOJA_SEMILLA]: semilla },
    inserciones,
  }
}

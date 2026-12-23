// lib/plantillaXlsx.ts
//
// Escribe valores en la plantilla oficial (.xlsm) editando directamente su XML. Se hace así
// porque las librerías de Excel en JavaScript pierden macros, imágenes, listas desplegables
// y protecciones al volver a guardar.

// { fecha } = número de serie que además necesita formato de fecha (la plantilla no lo trae en esa celda)
import { insertarFilas, separarCompartidas, type HojaXml, type Insercion } from './insertarFilas'

export type Valor = string | number | { fecha: number } | null | undefined
export type Celdas = Record<string, Valor>   // { 'B9': 1, 'C9': 'texto' }

const escapar = (s: string) => s
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const numColumna = (col: string) => col.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)

// Fecha 'YYYY-MM-DD' → número de serie de Excel
export const fechaExcel = (iso?: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '')
  return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000) : null
}

// Convierte la fórmula compartida de una columna en fórmulas individuales, para poder
// sobrescribir cualquier celda sin romper las demás.
// Copia el estilo de la celda (bordes, fuente...) cambiando solo el formato a fecha
const aplicarFormatoFecha = (xml: string, estilos: string, refs: string[], cache: Map<string, number>) => {
  for (const ref of refs) {
    const celda = new RegExp(`<c r="${ref}"[^>]*? s="(\\d+)"`).exec(xml)
    const original = celda?.[1] || '0'
    let nuevo = cache.get(original)
    if (nuevo === undefined) {
      const bloque = /<cellXfs count="\d+">([\s\S]*?)<\/cellXfs>/.exec(estilos)!
      const xfs = bloque[1].match(/<xf [^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)!
      const xf = xfs[Number(original)]
        .replace(/ numFmtId="\d+"/, ' numFmtId="14"').replace(/ applyNumberFormat="\d"/, '')
        .replace('<xf ', '<xf applyNumberFormat="1" ')
      nuevo = xfs.length
      estilos = estilos.replace(bloque[0], () => `<cellXfs count="${xfs.length + 1}">${bloque[1]}${xf}</cellXfs>`)
      cache.set(original, nuevo)
    }
    xml = xml.replace(new RegExp(`(<c r="${ref}"[^>]*? s=")\\d+"`), `$1${nuevo}"`)
  }
  return { xml, estilos }
}

const escribirCelda = (xml: string, ref: string, valor: Valor, compartidas: string[]): string => {
  const [, col, fila] = /^([A-Z]+)(\d+)$/.exec(ref)!
  const reFila = new RegExp(`<row r="${fila}"(?: [^>]*)?(?:/>|>[\\s\\S]*?</row>)`)
  const mFila = reFila.exec(xml)
  if (!mFila) throw new Error(`La plantilla no tiene la fila ${fila}`)
  let filaXml = mFila[0].replace(/^(<row [^>]*?) hidden="1"/, '$1')   // muestra la fila usada
  if (filaXml.endsWith('/>')) filaXml = filaXml.slice(0, -2) + '></row>'

  const reCelda = new RegExp(`<c r="${ref}"(?: [^>]*?)?(?:/>|>[\\s\\S]*?</c>)`)
  const actual = reCelda.exec(filaXml)?.[0]
  const estilo = actual ? /\ss="\d+"/.exec(actual)?.[0] || '' : ''
  const formula = actual ? /<f[^>]*?(?:\/>|>[\s\S]*?<\/f>)/.exec(actual)?.[0] : undefined
  const vacio = valor === null || valor === undefined || valor === ''

  let celda: string
  // En las celdas con fórmula se conserva la fórmula y solo se rellena su resultado.
  // La columna J (fecha fin) sí se sobrescribe cuando hay valor.
  if (formula && col !== 'J') {
    if (vacio) celda = actual!
    else if (typeof valor === 'number') celda = `<c r="${ref}"${estilo}>${formula}<v>${valor}</v></c>`
    else celda = `<c r="${ref}"${estilo} t="str">${formula}<v>${escapar(String(valor))}</v></c>`
  } else if (vacio) {
    celda = formula ? actual! : `<c r="${ref}"${estilo}/>`
  } else if (typeof valor === 'number') {
    celda = `<c r="${ref}"${estilo}><v>${valor}</v></c>`
  } else {
    compartidas.push(String(valor))
    celda = `<c r="${ref}"${estilo} t="s"><v>#${compartidas.length - 1}#</v></c>`
  }

  if (actual) filaXml = filaXml.replace(actual, () => celda)
  else {
    const siguiente = Array.from(filaXml.matchAll(/<c r="([A-Z]+)\d+"/g)).find(m => numColumna(m[1]) > numColumna(col))
    const pos = siguiente ? siguiente.index! : filaXml.lastIndexOf('</row>')
    filaXml = filaXml.slice(0, pos) + celda + filaXml.slice(pos)
  }
  return xml.slice(0, mFila.index) + filaXml + xml.slice(mFila.index + mFila[0].length)
}

// hojas: { 'xl/worksheets/sheet4.xml': { E3: '...' } }
// `inserciones` amplía las tablas antes de escribir; las celdas van ya con su posición final
export const rellenarPlantilla = async (plantilla: ArrayBuffer | Uint8Array, hojas: Record<string, Celdas>, inserciones: Insercion[] = []): Promise<Uint8Array> => {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(plantilla)
  const leer = async (ruta: string) => {
    const f = zip.file(ruta)
    if (!f) throw new Error(`La plantilla no contiene ${ruta}`)
    return f.async('string')
  }

  let sst = await leer('xl/sharedStrings.xml')
  const base = (sst.match(/<si>|<si\/>/g) || []).length
  const compartidas: string[] = []
  let estilos = await leer('xl/styles.xml')
  const estilosFecha = new Map<string, number>()

  // Se cargan todas las hojas porque unas referencian filas de otras
  let libro = await leer('xl/workbook.xml')
  const rels = await leer('xl/_rels/workbook.xml.rels')
  const todas: Record<string, HojaXml> = {}
  for (const [, nombre, rid] of Array.from(libro.matchAll(/<sheet name="([^"]*)"[^>]*?r:id="([^"]*)"/g))) {
    const rel = (rels.match(/<Relationship [^>]*>/g) || []).find(r => r.includes(`Id="${rid}"`))!
    const ruta = 'xl/' + /Target="(?:\/xl\/)?([^"]*)"/.exec(rel)![1]
    todas[ruta] = { nombre: nombre.replace(/&amp;/g, '&'), xml: separarCompartidas(await leer(ruta)) }
  }
  for (const i of inserciones) libro = insertarFilas(todas, libro, i)

  for (const [ruta, { xml: original }] of Object.entries(todas)) {
    const celdas = hojas[ruta] || {}
    let xml = original
    const fechas: string[] = []
    for (const [ref, valor] of Object.entries(celdas)) {
      if (valor && typeof valor === 'object') fechas.push(ref)
      xml = escribirCelda(xml, ref, valor && typeof valor === 'object' ? valor.fecha : valor, compartidas)
    }
    ;({ xml, estilos } = aplicarFormatoFecha(xml, estilos, fechas, estilosFecha))
    xml = xml.replace(/<v>#(\d+)#<\/v>/g, (_m, i) => `<v>${base + Number(i)}</v>`)
    zip.file(ruta, xml)
  }

  zip.file('xl/styles.xml', estilos)
  sst = sst.replace('</sst>', () => compartidas.map(t => `<si><t xml:space="preserve">${escapar(t)}</t></si>`).join('') + '</sst>')
    .replace(/uniqueCount="\d+"/, `uniqueCount="${base + compartidas.length}"`)
  zip.file('xl/sharedStrings.xml', sst)

  // La cadena de cálculo queda obsoleta: se elimina y Excel recalcula al abrir.
  zip.remove('xl/calcChain.xml')
  zip.file('[Content_Types].xml', (await leer('[Content_Types].xml')).replace(/<Override[^>]*calcChain[^>]*\/>/, ''))
  zip.file('xl/_rels/workbook.xml.rels', (await leer('xl/_rels/workbook.xml.rels')).replace(/<Relationship [^>]*calcChain[^>]*\/>/, ''))
  zip.file('xl/workbook.xml', libro.replace(/<calcPr(?![^>]*fullCalcOnLoad)/, '<calcPr fullCalcOnLoad="1"'))

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

// lib/insertarFilas.ts
//
// Amplía una tabla de la plantilla copiando su última fila (formato y fórmulas) y desplaza lo
// que haya debajo, actualizando fórmulas, listas desplegables, celdas combinadas y rangos de
// todo el libro, igual que "Insertar filas" en Excel.

export interface Insercion { hoja: string; ultimaFila: number; n: number }   // hoja = ruta del XML
export interface HojaXml { nombre: string; xml: string }

const numColumna = (c: string) => c.split('').reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0)
const letraColumna = (n: number): string => n <= 0 ? '' : letraColumna(Math.floor((n - 1) / 26)) + String.fromCharCode(65 + ((n - 1) % 26))

// Referencia o rango, con hoja opcional: 'Hoja'!$B$9:$O$108
const REF = /(?<![A-Za-z0-9_.])((?:'(?:[^']|'')+'|[A-Za-z_][\w.]*)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)(?::(\$?)([A-Z]{1,3})(\$?)(\d+))?(?![A-Za-z0-9_(!])/g

// Aplica fn a las referencias de una fórmula, sin tocar los textos entre comillas
const enReferencias = (formula: string, fn: (...m: string[]) => string) =>
  formula.split(/("[^"]*"|&quot;[\s\S]*?&quot;)/).map((t, i) => i % 2 ? t : t.replace(REF, fn as any)).join('')

// Copiar una fórmula a otra celda: se mueven las referencias relativas (sin $)
const trasladar = (formula: string, filas: number, columnas: number) =>
  enReferencias(formula, (_m, hoja = '', d1, c1, f1, n1, d2, c2, f2, n2) => {
    const celda = (dc: string, c: string, df: string, n: string) =>
      `${dc}${dc ? c : letraColumna(numColumna(c) + columnas)}${df}${df ? n : Number(n) + filas}`
    return hoja + celda(d1, c1, f1, n1) + (c2 ? ':' + celda(d2, c2, f2, n2) : '')
  })

// Ajustar referencias tras insertar n filas detrás de `ultima`
const ajustarFormula = (formula: string, ultima: number, n: number, propia: boolean, objetivo: string) =>
  enReferencias(formula, (m, hoja, d1, c1, f1, n1, d2, c2, f2, n2) => {
    const nombre = hoja ? hoja.slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : null
    if (nombre === null ? !propia : nombre !== objetivo) return m
    const inicio = Number(n1) > ultima ? Number(n1) + n : Number(n1)
    let s = `${hoja || ''}${d1}${c1}${f1}${inicio}`
    if (c2) s += `:${d2}${c2}${f2}${Number(n2) >= ultima ? Number(n2) + n : Number(n2)}`
    return s
  })

const ajustarSqref = (sqref: string, ultima: number, n: number) => sqref.trim().split(/\s+/).map(r => {
  const [a, b = a] = r.split(':')
  const [, ca, fa] = /^([A-Z]+)(\d+)$/.exec(a) || []
  const [, cb, fb] = /^([A-Z]+)(\d+)$/.exec(b) || []
  if (!ca || !cb) return r
  const i = Number(fa) > ultima ? Number(fa) + n : Number(fa)
  const j = Number(fb) >= ultima ? Number(fb) + n : Number(fb)
  return ca === cb && i === j ? `${ca}${i}` : `${ca}${i}:${cb}${j}`
}).join(' ')

// Convierte las fórmulas compartidas en individuales
export const separarCompartidas = (xml: string) => {
  const maestras: Record<string, { f: string; fila: number; col: number }> = {}
  return xml.replace(/<c r="([A-Z]+)(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g, (celda, col, fila) =>
    celda.replace(/<f([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/, (f, attrs: string, texto?: string) => {
      const si = /\bsi="(\d+)"/.exec(attrs)?.[1]
      if (!/t="shared"/.test(attrs) || si === undefined) return f
      if (texto) {
        maestras[si] = { f: texto, fila: Number(fila), col: numColumna(col) }
        return `<f>${texto}</f>`
      }
      const m = maestras[si]
      return m ? `<f>${trasladar(m.f, Number(fila) - m.fila, numColumna(col) - m.col)}</f>` : f
    }))
}

const ajustarXml = (xml: string, ultima: number, n: number, propia: boolean, objetivo: string) => {
  let s = xml.replace(/(<(f|formula|formula1|formula2|xm:f)(?: [^>]*)?(?<!\/)>)([\s\S]*?)(<\/\2>)/g,
    (_m, abre, _t, f, cierra) => abre + ajustarFormula(f, ultima, n, propia, objetivo) + cierra)
  if (!propia) return s

  // 1) Desplaza las filas de debajo y copia la última de la tabla
  s = s.replace(/<row r="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g, (fila, num) => {
    const r = Number(num)
    const renumerar = (destino: number) => fila
      .replace(/^<row r="\d+"/, `<row r="${destino}"`)
      .replace(/<c r="([A-Z]+)\d+"/g, `<c r="$1${destino}"`)
    if (r > ultima) return renumerar(r + n)
    if (r < ultima) return fila
    let copias = fila
    for (let k = 1; k <= n; k++) {
      copias += renumerar(ultima + k).replace(/<f>([\s\S]*?)<\/f>/g, (_m, f) => `<f>${trasladar(f, k, 0)}</f>`)
    }
    return copias
  })

  // 2) Celdas combinadas: se desplazan las de debajo y se repiten las de la fila copiada
  s = s.replace(/<mergeCells count="\d+">([\s\S]*?)<\/mergeCells>/, (_m, dentro: string) => {
    const refs = Array.from(dentro.matchAll(/ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g)).flatMap(([, c1, f1, c2, f2]) => {
      const a = Number(f1), b = Number(f2)
      if (a > ultima) return [`${c1}${a + n}:${c2}${b + n}`]
      const igual = [`${c1}${a}:${c2}${b}`]
      if (a === ultima && b === ultima) for (let k = 1; k <= n; k++) igual.push(`${c1}${a + k}:${c2}${b + k}`)
      return igual
    })
    return `<mergeCells count="${refs.length}">${refs.map(r => `<mergeCell ref="${r}"/>`).join('')}</mergeCells>`
  })

  // 3) Listas, formatos condicionales, enlaces y tamaño de la hoja
  return s
    .replace(/sqref="([^"]*)"/g, (_m, r) => `sqref="${ajustarSqref(r, ultima, n)}"`)
    .replace(/<xm:sqref>([^<]*)<\/xm:sqref>/g, (_m, r) => `<xm:sqref>${ajustarSqref(r, ultima, n)}</xm:sqref>`)
    .replace(/(<(?:hyperlink|dimension) ref=")([^"]*)"/g, (_m, abre, r) => `${abre}${ajustarSqref(r, ultima, n)}"`)
}

// Modifica en el sitio las hojas (indexadas por ruta) y devuelve workbook.xml actualizado
export const insertarFilas = (hojas: Record<string, HojaXml>, libro: string, { hoja, ultimaFila, n }: Insercion): string => {
  if (n <= 0) return libro
  const objetivo = hojas[hoja].nombre
  for (const [ruta, h] of Object.entries(hojas)) h.xml = ajustarXml(h.xml, ultimaFila, n, ruta === hoja, objetivo)
  return libro.replace(/(<definedName [^>]*>)([^<]*)/g, (_m, abre, f) => abre + ajustarFormula(f, ultimaFila, n, false, objetivo))
}

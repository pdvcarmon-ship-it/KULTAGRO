// Convierte Fichas_tecnicas_-_usos_y_dosis.xlsx en ficheros pequeños que la app carga bajo demanda.
// Uso: node scripts/sync-usos.mjs <ruta-al-excel>
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import XLSX from 'xlsx'

const origen = process.argv[2]
if (!origen) throw new Error('Indica la ruta del Excel')
const libro = XLSX.read(readFileSync(origen), { type: 'buffer' })
const filas = XLSX.utils.sheet_to_json(libro.Sheets[libro.SheetNames[0]], { defval: null, raw: false })

const COLUMNAS = ['Producto', 'Uso', 'Agente', 'Dosis máxima inferior', 'Dosis máxima superior', 'Unidad de dosis', 'N aplicaciones', 'Condición específica', 'Número de registro', 'Estado']
const faltan = COLUMNAS.filter(c => !(c in (filas[0] || {})))
// Ante un Excel roto o a medias no se toca lo que ya funciona
if (faltan.length) throw new Error(`Faltan columnas: ${faltan.join(', ')}`)
if (filas.length < 10000) throw new Error(`Solo ${filas.length} filas: parece incompleto`)

const fragmentos = {}
for (const f of filas) {
  const registro = String(f['Número de registro'] || '').replace(/\s/g, '').toUpperCase()
  if (!registro) continue
  const clave = registro.replace(/\D/g, '').slice(-2).padStart(2, '0')
  const producto = ((fragmentos[clave] ||= {})[registro] ||= { estado: f['Estado'] || '', filas: [] })
  const inf = f['Dosis máxima inferior'], sup = f['Dosis máxima superior']
  const condicion = String(f['Condición específica'] || '')
  // La condición solo se guarda cuando explica por qué no hay dosis
  let nota = !inf && !sup && condicion.startsWith('Dosis:') ? condicion.slice(6).trim().slice(0, 300) : ''
  if (/de Aplicaci|Usuario|^bito /i.test(nota)) nota = ''   // restos de la cabecera del PDF mal leídos
  producto.filas.push([f['Uso'] || '', f['Agente'] || '', inf || '', sup || '', f['Unidad de dosis'] || '', f['N aplicaciones'] || '', nota])
}

const destino = new URL('../public/data/usos/', import.meta.url)
rmSync(destino, { recursive: true, force: true })
mkdirSync(destino, { recursive: true })
for (const [clave, datos] of Object.entries(fragmentos)) {
  const ordenado = Object.fromEntries(Object.entries(datos).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(new URL(`${clave}.json`, destino), JSON.stringify(ordenado))
}
console.log(`${filas.length} filas en ${Object.keys(fragmentos).length} ficheros`)

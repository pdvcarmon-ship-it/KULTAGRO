'use client'
// Apartado 5.3: dosis máxima y nº de aplicaciones según la ficha técnica del producto.

import { useEffect, useState, type ReactNode } from 'react'
import { cargarUsos, usosParaCultivo, usoPorDefecto, opcionesDe, numeroEs, maxAplicaciones, unidadApp, type ProductoUsos, type FilaUso } from '../lib/usosFicha'

interface Props {
  registro: string
  cultivo: string
  conservar: boolean            // al editar: no pisar lo guardado
  dosis: string
  unidad: string
  aplicaciones: string
  onDosis: (valor: string, unidad?: string) => void
  onAplicaciones: (valor: string) => void
  manual: ReactNode             // campos a mano, si no se pueden cargar las fichas
}

const etiqueta: React.CSSProperties = { display: 'block', fontSize: 10, fontFamily: 'var(--mono)', color: 'var(--muted)', marginBottom: 5 }
const campo: React.CSSProperties = { width: '100%', boxSizing: 'border-box', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '8px 10px', color: 'var(--text)', fontSize: 12, fontFamily: 'var(--sans)', outline: 'none' }
const aviso: React.CSSProperties = { padding: '7px 10px', borderRadius: 6, background: 'rgba(110,36,23,0.1)', border: '1px solid rgba(110,36,23,0.3)', fontSize: 10, color: '#6E2417', fontFamily: 'var(--mono)', lineHeight: 1.5 }
const es = (n: number) => String(n).replace('.', ',')
const decimales = (n: number) => (String(n).split('.')[1] || '').length

function Barra({ titulo, min, max, paso, valor, sufijo, onChange }: { titulo: string; min: number; max: number; paso: number; valor: string; sufijo: string; onChange: (v: string) => void }) {
  const actual = valor === '' ? max : Number(valor)
  return (
    <div>
      <span style={etiqueta}>{titulo}: <strong style={{ color: 'var(--text)', fontSize: 13 }}>{es(actual)} {sufijo}</strong></span>
      <input type="range" aria-label={titulo} min={min} max={max} step={paso} value={actual} onChange={e => onChange(e.target.value)} style={{ width: '100%', accentColor: 'var(--green)', cursor: 'pointer' }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: 'var(--muted)', fontFamily: 'var(--mono)' }}><span>{es(min)}</span><span>{es(max)}</span></div>
    </div>
  )
}

export default function FichaDosisMaxima({ registro, cultivo, conservar, dosis, unidad, aplicaciones, onDosis, onAplicaciones, manual }: Props) {
  const [ficha, setFicha] = useState<ProductoUsos | null | undefined>(undefined)   // undefined = cargando
  const [error, setError] = useState(false)
  const [uso, setUso] = useState('')
  const [indice, setIndice] = useState(-1)
  const [tocado, setTocado] = useState(false)

  useEffect(() => {
    let vigente = true
    cargarUsos(registro).then(f => {
      if (!vigente) return
      setFicha(f)
      if (f) setUso(usoPorDefecto(usosParaCultivo(f.filas.map(x => x[0]), cultivo), cultivo))
    }).catch(e => { console.error(e); if (vigente) setError(true) })
    return () => { vigente = false }
  }, [registro, cultivo])

  const opciones: FilaUso[] = ficha && uso ? opcionesDe(ficha.filas, uso) : []
  const fila = opciones.length === 1 ? opciones[0] : opciones[indice]
  const limites = fila ? [numeroEs(fila[2]), numeroEs(fila[3])].filter((n): n is number => n !== null) : []
  const min = limites.length ? Math.min(...limites) : null
  const max = limites.length ? Math.max(...limites) : null
  const nMax = fila ? maxAplicaciones(fila[5]) : null

  // Valores por defecto (los máximos) al resolverse la fila de la ficha
  useEffect(() => {
    if (ficha === undefined || (conservar && !tocado && (dosis || aplicaciones))) return
    onDosis(max === null ? '' : String(max), max === null ? undefined : unidadApp(fila![4]))
    onAplicaciones(nMax === null ? '' : String(nMax))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ficha, uso, indice])

  if (error) return <><div style={{ ...aviso, marginBottom: 8 }}>No se han podido cargar las fichas técnicas. Indica los máximos a mano.</div>{manual}</>
  if (ficha === undefined) return <div style={etiqueta}>Cargando la ficha técnica…</div>
  if (ficha === null) return null

  const s = usosParaCultivo(ficha.filas.map(x => x[0]), cultivo)
  const estado = ficha.estado.trim()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {['revisar', 'cancelado', 'eliminado'].includes(estado.toLowerCase()) && <div style={aviso}>⚠ Este producto figura como «{estado}». Compruébalo en el Registro del MAPA antes de aplicarlo.</div>}
      {s.sugeridos.length + s.otros.length > 0 && (
        <div>
          <label style={etiqueta}>Uso en la ficha{cultivo ? ` (cultivo: ${cultivo})` : ''}</label>
          <select value={uso} onChange={e => { setTocado(true); setIndice(-1); setUso(e.target.value) }} style={campo}>
            <option value="">Selecciona el uso…</option>
            {s.sugeridos.map(u => <option key={u} value={u}>{u}</option>)}
            {s.otros.length > 0 && <optgroup label="Otros usos autorizados">{s.otros.map(u => <option key={u} value={u}>{u}</option>)}</optgroup>}
          </select>
          {s.sugeridos.length === 0 && <div style={{ ...aviso, marginTop: 6 }}>La ficha no recoge un uso que corresponda a este cultivo.</div>}
        </div>
      )}
      {opciones.length > 1 && (
        <div>
          <label style={etiqueta}>Agente</label>
          <select value={indice} onChange={e => { setTocado(true); setIndice(Number(e.target.value)) }} style={campo}>
            <option value={-1}>Selecciona el agente…</option>
            {opciones.map((f, i) => <option key={i} value={i}>{f[1]}{f[3] ? ` — ${f[2] === f[3] ? f[3] : `${f[2]}–${f[3]}`} ${f[4]}` : ''}{f[5] ? ` · ${f[5]} aplic.` : ''}</option>)}
          </select>
        </div>
      )}
      {fila && min !== null && max !== null && (min === max
        ? <div>
            <label style={etiqueta}>Dosis máxima ({unidadApp(fila[4])})</label>
            <input type="number" min="0" step="any" value={dosis} onChange={e => onDosis(e.target.value, unidadApp(fila[4]))} style={campo} />
          </div>
        : <Barra titulo="Dosis máxima" min={min} max={max} paso={10 ** -Math.min(4, Math.max(decimales(min), decimales(max), max - min < 10 ? 2 : 0))}
            valor={dosis} sufijo={unidad || unidadApp(fila[4])} onChange={v => onDosis(v, unidadApp(fila[4]))} />)}
      {fila && min === null && fila[6] && <div style={{ fontSize: 10, color: 'var(--muted)', fontFamily: 'var(--mono)', lineHeight: 1.5 }}>Dosis: {fila[6]}</div>}
      {nMax !== null && (nMax === 1
        ? <div>
            <label style={etiqueta}>Nº máximo de aplicaciones</label>
            <input type="number" min="1" step="1" value={aplicaciones} onChange={e => onAplicaciones(e.target.value)} style={campo} />
          </div>
        : <Barra titulo="Nº máximo de aplicaciones" min={1} max={nMax} paso={1} valor={aplicaciones} sufijo="" onChange={onAplicaciones} />)}
    </div>
  )
}

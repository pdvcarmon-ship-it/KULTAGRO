'use client'
// Descarga del cuaderno en el Excel modelo oficial (SIEX): por intervalo de fechas o por
// campaña, con aviso de tratamientos de más de 30 días e histórico de descargas.

import { useEffect, useState } from 'react'
import { cargarCatalogo, CAT } from '../lib/catalogos'
import { rellenarPlantilla } from '../lib/plantillaXlsx'
import { construirCuadernosSiex, tratamientosParaSiex, ventasParaSiex, superaPlazo, type DatosSiex, type Seleccion } from '../lib/cuadernoSiex'

export interface DescargaSiex {
  id: string
  creado_en: string
  modo: 'intervalo' | 'campana'
  fecha_desde: string
  fecha_hasta: string
  campana_nombre: string | null
  finca_ids: string[]
  num_tratamientos: number
}

interface Props {
  supabase: any
  userId?: string
  datos: DatosSiex
  campanas: { id: string; nombre: string; fechaInicio: string; fechaFin: string }[]
  faltanFincas: boolean
  onCancelar: () => void
}

const hoyISO = () => { const h = new Date(); return new Date(h.getTime() - h.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
const es = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')
const CLAVE_LOCAL = 'kampo_descargas_siex'

const etiqueta: React.CSSProperties = { display: 'block', fontSize: 10, fontFamily: 'var(--mono)', color: 'var(--muted)', marginBottom: 5, textTransform: 'uppercase' }
const campo: React.CSSProperties = { width: '100%', background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 6, padding: '9px 12px', color: 'var(--text)', fontSize: 13, fontFamily: 'var(--sans)', outline: 'none' }
const boton: React.CSSProperties = { padding: 11, borderRadius: 8, background: 'var(--surface2)', border: '1px solid var(--border)', color: 'var(--text)', fontFamily: 'var(--mono)', fontSize: 12, cursor: 'pointer' }
const aviso: React.CSSProperties = { padding: '8px 12px', borderRadius: 6, background: 'rgba(110,36,23,0.08)', border: '1px solid rgba(110,36,23,0.25)', color: '#6E2417', fontSize: 11, fontFamily: 'var(--mono)', lineHeight: 1.5 }

export default function PanelExcelSiex({ supabase, userId, datos, campanas, faltanFincas, onCancelar }: Props) {
  const [modo, setModo] = useState<'intervalo' | 'campana'>('intervalo')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState(hoyISO())
  const [campanaId, setCampanaId] = useState('')
  const [historico, setHistorico] = useState<DescargaSiex[]>([])
  const [soloEnEsteEquipo, setSoloEnEsteEquipo] = useState(false)
  const [generando, setGenerando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from('descargas_siex').select('*').order('creado_en', { ascending: false }).limit(20)
      let lista: DescargaSiex[] = data || []
      if (error) {
        setSoloEnEsteEquipo(true)
        try { lista = JSON.parse(localStorage.getItem(`${CLAVE_LOCAL}_${userId}`) || '[]') } catch { lista = [] }
      }
      setHistorico(lista)
      // Propone continuar desde donde acabó la última descarga (se incluye ese día por si se
      // registró algo después de descargar)
      if (lista[0]) setDesde(d => d || lista[0].fecha_hasta)
    })()
  }, [supabase, userId])

  useEffect(() => { setConfirmando(false) }, [modo, desde, hasta, campanaId, datos.fincaIds.join()])

  const seleccion: Seleccion | null = modo === 'campana'
    ? (campanaId ? { modo, campanaId } : null)
    : (desde && hasta && desde <= hasta ? { modo, desde, hasta } : null)
  const incluidos = seleccion ? tratamientosParaSiex(datos, seleccion) : []
  const antiguos = incluidos.filter(t => superaPlazo(t.fecha))
  const ventas = seleccion ? ventasParaSiex(datos, seleccion) : []
  const ultima = historico[0]
  // Registrados después de la última descarga pero con fecha anterior a su final: fáciles de olvidar
  const rezagados = ultima ? datos.tratamientos.filter(t =>
    t.creadoEn && new Date(t.creadoEn) > new Date(ultima.creado_en) && t.fecha >= ultima.fecha_desde && t.fecha < (desde || ultima.fecha_hasta)) : []

  const guardarEnHistorico = async (fila: DescargaSiex) => {
    const lista = [fila, ...historico].slice(0, 20)
    setHistorico(lista)
    const { error } = soloEnEsteEquipo ? { error: true } : await supabase.from('descargas_siex').insert({ ...fila, user_id: userId })
    if (error) {
      setSoloEnEsteEquipo(true)
      try { localStorage.setItem(`${CLAVE_LOCAL}_${userId}`, JSON.stringify(lista)) } catch {}
    }
  }

  const descargar = async (soloRecientes: boolean) => {
    if (!seleccion) return
    setGenerando(true)
    try {
      const d = soloRecientes ? { ...datos, tratamientos: datos.tratamientos.filter(t => !superaPlazo(t.fecha)), tareas: datos.tareas.filter(t => !superaPlazo(t.fechaPrevista)) } : datos
      // El catálogo SIEX indica a qué estadio BBCH principal (0-9) equivale cada código;
      // la plantilla usa 0, 10 … 90
      const bbch: Record<string, number> = {}
      try {
        for (const i of await cargarCatalogo(CAT.ESTADO_FENOLOGICO)) {
          const estadio = Number(i.extra?.estadio_bibliografia ?? NaN)
          if (Number.isFinite(estadio)) bbch[i.codigo] = estadio * 10
        }
      } catch (e) {
        console.error(e)
        alert('No se pudo cargar el catálogo de estados fenológicos: la columna BBCH irá vacía.')
      }
      const eppo: Record<string, string> = {}
      try {
        for (const i of await cargarCatalogo(CAT.CULTIVO)) if (i.extra?.eppo) eppo[i.codigo] = i.extra.eppo
      } catch (e) {
        console.error(e)
        alert('No se pudo cargar el catálogo de cultivos: el código EPPO irá vacío.')
      }
      const libros = construirCuadernosSiex({ ...d, bbch, eppo }, seleccion)
      if (libros.length === 0) { alert('No hay tratamientos ni ventas que descargar con esta selección.'); return }
      const res = await fetch('/plantillas/cuaderno_siex.xlsm')
      if (!res.ok) throw new Error('No se encuentra la plantilla en public/plantillas/cuaderno_siex.xlsm')
      const plantilla = await res.arrayBuffer()
      const enviados = tratamientosParaSiex(d, seleccion)
      const campana = seleccion.modo === 'campana' ? campanas.find(c => c.id === seleccion.campanaId) : undefined
      const fechas = enviados.map(t => t.fecha as string)
      const inicio = seleccion.modo === 'intervalo' ? seleccion.desde : campana?.fechaInicio || fechas[0]
      // Si se excluyen los antiguos, el histórico debe reflejar solo lo que realmente se descargó
      const desdeReal = soloRecientes && fechas[0] > inicio ? fechas[0] : inicio
      // En una campaña en curso no se da por descargado lo que aún no ha ocurrido
      const finReal = seleccion.modo === 'intervalo' ? seleccion.hasta : campana?.fechaFin || fechas[fechas.length - 1]
      const hastaReal = finReal > hoyISO() ? hoyISO() : finReal

      for (let i = 0; i < libros.length; i++) {
        const bytes = await rellenarPlantilla(plantilla, libros[i])
        const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: 'application/vnd.ms-excel.sheet.macroEnabled.12' }))
        const a = document.createElement('a')
        a.href = url
        a.download = `cuaderno_SIEX_${desdeReal}_a_${hastaReal}${libros.length > 1 ? `_parte${i + 1}` : ''}.xlsm`
        document.body.appendChild(a); a.click(); a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 5000)
      }
      await guardarEnHistorico({
        id: crypto.randomUUID(), creado_en: new Date().toISOString(), modo: seleccion.modo,
        fecha_desde: desdeReal, fecha_hasta: hastaReal, campana_nombre: campana?.nombre || null,
        finca_ids: datos.fincaIds, num_tratamientos: enviados.length,
      })
      setConfirmando(false)
    } catch (e: any) {
      console.error('Error generando el Excel SIEX:', e)
      alert('No se pudo generar el Excel: ' + (e?.message || e))
    } finally {
      setGenerando(false)
    }
  }

  const bloqueado = generando || faltanFincas || !seleccion || (incluidos.length === 0 && ventas.length === 0)
  const nombresFincas = (h: DescargaSiex) => h.finca_ids?.length ? `${h.finca_ids.length} finca(s)` : 'todas las fincas'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        {(['intervalo', 'campana'] as const).map(m => (
          <button key={m} onClick={() => setModo(m)} style={{ ...boton, flex: 1, borderColor: modo === m ? 'var(--green)' : 'var(--border)' }}>
            {m === 'intervalo' ? 'Entre fechas' : 'Campaña entera'}
          </button>
        ))}
      </div>

      {modo === 'intervalo' ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ flex: 1 }}><label style={etiqueta}>Desde *</label><input type="date" value={desde} max={hasta} onChange={e => setDesde(e.target.value)} style={campo} /></div>
          <div style={{ flex: 1 }}><label style={etiqueta}>Hasta *</label><input type="date" value={hasta} min={desde} onChange={e => setHasta(e.target.value)} style={campo} /></div>
        </div>
      ) : (
        <div>
          <label style={etiqueta}>Campaña *</label>
          <select value={campanaId} onChange={e => setCampanaId(e.target.value)} style={campo}>
            <option value="">— Selecciona una campaña —</option>
            {campanas.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </div>
      )}

      {seleccion && <div style={{ fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--muted)' }}>{incluidos.length} tratamiento(s) fitosanitario(s) y {ventas.length} venta(s) de cosecha en la selección.</div>}
      {antiguos.length > 0 && <div style={aviso}>⚠ {antiguos.length} tratamiento(s) tienen más de 30 días (el más antiguo, del {es(antiguos[0].fecha)}). SIEX no admite la actualización con ellos.</div>}
      {!(datos.explotacion.titularApellido1 || '').trim() && <div style={aviso}>⚠ El titular no tiene el nombre y los apellidos separados. Complétalo en «Datos de la explotación» antes de descargar.</div>}
      {rezagados.length > 0 && <div style={aviso}>⚠ {rezagados.length} tratamiento(s) se han registrado después de tu última descarga con fecha anterior al inicio elegido. Adelanta el «Desde» si quieres incluirlos.</div>}

      <div style={{ fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--muted)', lineHeight: 1.6 }}>
        {ultima
          ? <>Última descarga: <strong>{new Date(ultima.creado_en).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}</strong> · del {es(ultima.fecha_desde)} al {es(ultima.fecha_hasta)}</>
          : 'Todavía no has descargado ningún Excel.'}
        {historico.length > 0 && (
          <details>
            <summary style={{ cursor: 'pointer' }}>Ver histórico ({historico.length})</summary>
            {historico.map(h => (
              <div key={h.id} style={{ marginTop: 4 }}>
                {new Date(h.creado_en).toLocaleDateString('es-ES')} — {es(h.fecha_desde)} a {es(h.fecha_hasta)}
                {h.campana_nombre ? ` (${h.campana_nombre})` : ''} · {h.num_tratamientos} trat. · {nombresFincas(h)}
              </div>
            ))}
          </details>
        )}
        {soloEnEsteEquipo && <div>El histórico solo se está guardando en este dispositivo.</div>}
      </div>

      {confirmando ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={aviso}><strong>Atención:</strong> vas a descargar tratamientos con más de 30 días de antigüedad. La plataforma SIEX puede rechazar el archivo.</div>
          {antiguos.length < incluidos.length && <button onClick={() => descargar(true)} disabled={generando} style={{ ...boton, borderColor: 'var(--green)' }}>Descargar solo los de 30 días o menos ({incluidos.length - antiguos.length})</button>}
          <button onClick={() => descargar(false)} disabled={generando} style={boton}>Descargar todos igualmente ({incluidos.length})</button>
          <button onClick={() => setConfirmando(false)} style={boton}>Volver</button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => antiguos.length > 0 ? setConfirmando(true) : descargar(false)} disabled={bloqueado}
            style={{ ...boton, flex: 1, background: 'var(--green)', border: 'none', color: 'var(--bg)', fontWeight: 700, opacity: bloqueado ? 0.6 : 1, cursor: bloqueado ? 'default' : 'pointer' }}>
            {generando ? 'GENERANDO...' : '⬇ DESCARGAR EXCEL'}
          </button>
          <button onClick={onCancelar} style={{ ...boton, flex: 1 }}>Cancelar</button>
        </div>
      )}
    </div>
  )
}

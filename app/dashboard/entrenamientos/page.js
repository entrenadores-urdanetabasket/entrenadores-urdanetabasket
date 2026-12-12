'use client'

import { toast, toastError, dbOk } from '@/lib/toast'
import { useState, useEffect, useRef, Suspense } from 'react'
import { useAuth } from '@/components/AuthProvider'
import ModalPortal from '@/components/ModalPortal'
import dynamic from 'next/dynamic'
import TeamGroupPicker from '@/components/TeamGroupPicker'

const CourtEditor = dynamic(() => import('@/components/CourtEditor'), { ssr: false })
const PlayThumbnail = dynamic(() => import('@/components/CourtEditor').then(m => m.PlayThumbnail), { ssr: false })

const CATEGORIES = {
  calentamiento: { label: 'Calentamiento', emoji: '🔥', color: '#f97316' },
  tecnica:       { label: 'Técnica',       emoji: '🧠', color: '#2563eb' },
  tactica:       { label: 'Táctica',       emoji: '🏀', color: '#7c3aed' },
  fisico:        { label: 'Físico',        emoji: '💪', color: '#dc2626' },
  tiro:          { label: 'Tiro',          emoji: '🏹', color: '#16a34a' },
  calma:         { label: 'Vuelta a la calma', emoji: '🧘', color: '#0891b2' },
}

function CategoryBadge({ category }) {
  const c = CATEGORIES[category]
  if (!c) return null
  return (
    <span style={{ fontSize: 11, fontWeight: 700, color: c.color, backgroundColor: c.color + '1a', padding: '2px 8px', borderRadius: 6, whiteSpace: 'nowrap' }}>
      {c.emoji} {c.label}
    </span>
  )
}

// Edades para filtrar la biblioteca del Manual
const AGE_GROUPS = {
  premini:       { label: 'Premini (6-9)' },
  mini:          { label: 'Mini (10-12)' },
  infantil:      { label: 'Infantil (13-14)' },
  cadete_junior: { label: 'Cadete / Junior (15-18)' },
  todas:         { label: 'Todas las edades' },
}

const INTENSITIES = {
  baja:  { label: 'Baja',  color: '#16a34a' },
  media: { label: 'Media', color: '#f59e0b' },
  alta:  { label: 'Alta',  color: '#dc2626' },
}

function IntensityBadge({ intensity }) {
  const i = INTENSITIES[intensity]
  if (!i) return null
  return (
    <span style={{ fontSize: 11, fontWeight: 700, color: i.color, backgroundColor: i.color + '1a', padding: '2px 8px', borderRadius: 6, whiteSpace: 'nowrap' }}>
      ⚡ {i.label}
    </span>
  )
}

// Bloque de texto con etiqueta, usado para objetivo/desarrollo/puntos clave/variantes
function DetailBlock({ label, text }) {
  if (!text) return null
  return (
    <div style={{ marginTop: 6 }}>
      <span style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: 0.4 }}>{label}</span>
      <p style={{ fontSize: 13, color: '#374151', margin: '2px 0 0', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{text}</p>
    </div>
  )
}

function StarRating({ value, onChange, size = 22, readOnly = false }) {
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      {[1, 2, 3, 4, 5].map(n => (
        <span key={n} onClick={() => !readOnly && onChange?.(n)} style={{
          fontSize: size, lineHeight: 1, cursor: readOnly ? 'default' : 'pointer',
          color: n <= value ? '#f59e0b' : '#e2e8f0',
        }}>★</span>
      ))}
    </div>
  )
}

const emptyExForm = {
  title: '', duration_minutes: 10, description: '', category: '',
  intensity: '', organization: '', materials: '', objective: '', key_points: '', variants: '',
}

// Campos de texto de un ejercicio que se copian tal cual entre sesión / biblioteca / plantilla
const EX_TEXT_FIELDS = ['title', 'description', 'category', 'intensity', 'organization', 'materials', 'objective', 'key_points', 'variants']

// Del formulario a la BD: las cadenas vacías (campos que el entrenador no rellenó) se guardan como null
function pickExFields(form) {
  const out = { duration_minutes: form.duration_minutes }
  for (const k of EX_TEXT_FIELDS) out[k] = form[k] || null
  return out
}

// De una fila de la BD al formulario: null se muestra como cadena vacía
function exToForm(row) {
  const out = { duration_minutes: row.duration_minutes || 10 }
  for (const k of EX_TEXT_FIELDS) out[k] = row[k] || ''
  return out
}

// Destino al guardar en la biblioteca: 'equipo' (solo el equipo), 'club'
// (solo el club, sin equipo asociado) o 'ambas' (por defecto, como antes).
function libDestinationFromItem(item) {
  if (!item.team_id) return 'club'
  return item.shared_club === false ? 'equipo' : 'ambas'
}
function libDestinationToFields(destination, teamId) {
  if (destination === 'equipo') return { team_id: teamId, shared_club: false }
  if (destination === 'club') return { team_id: null, shared_club: true }
  return { team_id: teamId, shared_club: true }
}
function LibDestinationPicker({ value, onChange }) {
  const OPTIONS = [{ key: 'equipo', label: '🏀 Mi equipo' }, { key: 'club', label: '🌐 Solo club' }, { key: 'ambas', label: '✅ Ambas' }]
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      {OPTIONS.map(o => (
        <button key={o.key} type='button' onClick={() => onChange(o.key)} style={{
          flex: 1, padding: '8px 0', borderRadius: 9, cursor: 'pointer', fontWeight: 700, fontSize: 12,
          border: `1.5px solid ${value === o.key ? '#2563eb' : '#e2e8f0'}`,
          background: value === o.key ? '#eff6ff' : '#fff',
          color: value === o.key ? '#2563eb' : '#64748b',
        }}>{o.label}</button>
      ))}
    </div>
  )
}

const inputStyle = { width: '100%', padding: '11px 14px', borderRadius: 10, fontSize: 14, border: '1.5px solid #e2e8f0', color: '#0f172a', outline: 'none', boxSizing: 'border-box', backgroundColor: '#fff', transition: 'border-color 0.15s, box-shadow 0.15s' }
const labelStyle = { display: 'block', fontSize: 13, fontWeight: 700, color: '#334155', marginBottom: 7 }
const inputFocus = e => { e.target.style.borderColor = '#52B043'; e.target.style.boxShadow = '0 0 0 3px rgba(82,176,67,0.12)' }
const inputBlur  = e => { e.target.style.borderColor = '#e2e8f0'; e.target.style.boxShadow = 'none' }

// Campos del formulario de ejercicio, compartidos entre "Añadir/editar ejercicio"
// (dentro de una sesión) y "Nuevo ejercicio de biblioteca" — todos opcionales
// salvo el nombre, cada entrenador rellena lo que le sirve para explicarlo.
function ExerciseFormFields({ form, setForm }) {
  const set = (key) => (e) => setForm(f => ({ ...f, [key]: e.target.value }))
  return (
    <>
      <div>
        <label style={labelStyle}>Nombre del ejercicio *</label>
        <input type='text' value={form.title} onChange={set('title')}
          placeholder='Ej: Tiro libre, Defensa 1x1...' required style={inputStyle}
          onFocus={inputFocus} onBlur={inputBlur} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div>
          <label style={labelStyle}>Duración (minutos)</label>
          <input type='number' value={form.duration_minutes} onChange={e => setForm(f => ({ ...f, duration_minutes: parseInt(e.target.value) || 0 }))}
            min={1} max={120} style={inputStyle}
            onFocus={inputFocus} onBlur={inputBlur} />
        </div>
        <div>
          <label style={labelStyle}>Categoría</label>
          <select value={form.category} onChange={set('category')} style={inputStyle}>
            <option value=''>Sin categoría</option>
            {Object.entries(CATEGORIES).map(([key, c]) => (
              <option key={key} value={key}>{c.emoji} {c.label}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label style={labelStyle}>Intensidad</label>
        <div style={{ display: 'flex', gap: 6 }}>
          {Object.entries(INTENSITIES).map(([key, i]) => (
            <button key={key} type='button' onClick={() => setForm(f => ({ ...f, intensity: f.intensity === key ? '' : key }))} style={{
              flex: 1, padding: '9px 0', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: 12.5,
              border: `1.5px solid ${form.intensity === key ? i.color : '#e2e8f0'}`,
              background: form.intensity === key ? i.color + '1a' : '#fff',
              color: form.intensity === key ? i.color : '#64748b',
            }}>{i.label}</button>
          ))}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div>
          <label style={labelStyle}>Organización</label>
          <input type='text' value={form.organization} onChange={set('organization')}
            placeholder='Ej: Grupos de 3' style={inputStyle}
            onFocus={inputFocus} onBlur={inputBlur} />
        </div>
        <div>
          <label style={labelStyle}>Material necesario</label>
          <input type='text' value={form.materials} onChange={set('materials')}
            placeholder='Ej: 4 conos, 2 balones' style={inputStyle}
            onFocus={inputFocus} onBlur={inputBlur} />
        </div>
      </div>
      <div>
        <label style={labelStyle}>🎯 Objetivo</label>
        <textarea value={form.objective} onChange={set('objective')}
          placeholder='¿Qué se busca trabajar con este ejercicio?' rows={2}
          style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
          onFocus={inputFocus} onBlur={inputBlur} />
      </div>
      <div>
        <label style={labelStyle}>📋 Desarrollo / Cómo se hace</label>
        <textarea value={form.description} onChange={set('description')}
          placeholder='Explica cómo se realiza el ejercicio...' rows={3}
          style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
          onFocus={inputFocus} onBlur={inputBlur} />
      </div>
      <div>
        <label style={labelStyle}>💡 Puntos clave</label>
        <textarea value={form.key_points} onChange={set('key_points')}
          placeholder='¿Qué corregir o vigilar mientras se hace?' rows={2}
          style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
          onFocus={inputFocus} onBlur={inputBlur} />
      </div>
      <div>
        <label style={labelStyle}>🔄 Variantes</label>
        <textarea value={form.variants} onChange={set('variants')}
          placeholder='Formas de complicar o simplificar el ejercicio...' rows={2}
          style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
          onFocus={inputFocus} onBlur={inputBlur} />
      </div>
    </>
  )
}

export default function EntrenamientosPage() {
  return (
    <Suspense fallback={<div style={{ color: '#94a3b8', fontSize: 14 }}>Cargando...</div>}>
      <EntrenamientosInner />
    </Suspense>
  )
}

function EntrenamientosInner() {
  const { user, profile, supabase, myTeams, activeTeam } = useAuth()
  const isDirector = profile?.role === 'director'
  const pathname = '/dashboard/entrenamientos'

  const [teams, setTeams] = useState([])
  const [selectedTeam, setSelectedTeam] = useState(null)
  const [sessions, setSessions] = useState([])
  const [tab, setTab] = useState('proximos')
  const [loading, setLoading] = useState(true)

  // Modal sesión
  const [showForm, setShowForm] = useState(false)
  const [editingSession, setEditingSession] = useState(null)
  const [form, setForm] = useState({ title: '', date: new Date().toISOString().split('T')[0], start_time: '18:00', duration_minutes: 90, objectives: '', notes: '' })
  const [saving, setSaving] = useState(false)

  // Vista detalle sesión
  const [detailSession, setDetailSession] = useState(null)
  const [exercises, setExercises] = useState([])
  const [showExForm, setShowExForm] = useState(false)
  const [editingExercise, setEditingExercise] = useState(null)
  const [exForm, setExForm] = useState(emptyExForm)
  const [savingEx, setSavingEx] = useState(false)

  // CourtEditor para ejercicio
  const [editorExercise, setEditorExercise] = useState(null)

  // Entrenamientos compartidos
  const [sharedSessions, setSharedSessions] = useState([])
  const [sharedLoading, setSharedLoading] = useState(false)
  const [sharingId, setSharingId] = useState(null) // sesión que se está compartiendo/descompartiendo

  // Duplicar entrenamiento compartido
  const [duplicating, setDuplicating] = useState(false)
  const [showTeamPicker, setShowTeamPicker] = useState(false)

  // Biblioteca de ejercicios: un ejercicio guardado queda etiquetado con el
  // equipo que lo subió (team_id), y "Club" es simplemente todos los
  // ejercicios sin filtrar — así aparece en las dos vistas sin duplicar filas.
  const [libItems, setLibItems] = useState([])
  const [libLoading, setLibLoading] = useState(false)
  const [libFilter, setLibFilter] = useState('')
  const [libScope, setLibScope] = useState('equipo') // 'equipo' | 'club' | 'manual' (colección aparte del club)
  const [libSearch, setLibSearch] = useState('')
  const [libAge, setLibAge] = useState('')
  const [libFormDestination, setLibFormDestination] = useState('ambas')
  const [savingLibFor, setSavingLibFor] = useState(null) // ejercicio de una sesión pendiente de guardar en biblioteca
  const [quickLibDestination, setQuickLibDestination] = useState('ambas')
  const [showLibForm, setShowLibForm] = useState(false)
  const [editingLibItem, setEditingLibItem] = useState(null)
  const [libForm, setLibForm] = useState(emptyExForm)
  const [savingLib, setSavingLib] = useState(false)
  const [editorLibItem, setEditorLibItem] = useState(null)
  const [showLibPicker, setShowLibPicker] = useState(false)

  // Plantillas de sesión
  const [templates, setTemplates] = useState([])
  const [useTemplateId, setUseTemplateId] = useState('')
  const [showSaveTemplate, setShowSaveTemplate] = useState(false)
  const [templateTitle, setTemplateTitle] = useState('')
  const [savingTemplate, setSavingTemplate] = useState(false)

  // Modo entrenamiento en vivo
  const [liveMode, setLiveMode] = useState(false)
  const [liveIdx, setLiveIdx] = useState(0)
  const [liveSeconds, setLiveSeconds] = useState(0)
  const [liveRunning, setLiveRunning] = useState(false)
  const [liveHasStarted, setLiveHasStarted] = useState(false) // para el texto "Empezar" vs "Reanudar"
  const [liveShowDiagram, setLiveShowDiagram] = useState(false) // ver la pizarra del ejercicio actual

  // Valoración del entrenamiento al completarlo (privada: solo quien la
  // creó o el director la ven)
  const [ratingModal, setRatingModal] = useState(null) // { markCompleteAfter: bool } | null
  const [ratingLoading, setRatingLoading] = useState(false)
  const [savingRating, setSavingRating] = useState(false)
  const [sessionRating, setSessionRating] = useState(0)
  const [sessionRatingNotes, setSessionRatingNotes] = useState('')
  const [ratingPlayers, setRatingPlayers] = useState([]) // [{ id, full_name, number, rating, notes }]

  // Historial de valoraciones
  const [historySessions, setHistorySessions] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)

  // ── Navegación real por URL ──────────────────────────────────────
  // Se gestiona directamente con la History API del navegador en vez de
  // con el router de Next: en producción, router.push()/replace() se
  // quedaban sin efecto cuando solo cambiaban los parámetros de búsqueda
  // en esta página (la URL calculada era correcta pero nunca llegaba a
  // aplicarse), dejando botones como "Ver/editar entrenamiento" sin
  // reacción. history.pushState/replaceState no depende de eso.
  const hasNavigatedRef = useRef(false) // ¿hemos empujado algo nosotros esta carga de página?
  const [urlParams, setUrlParams] = useState(() => new URLSearchParams(typeof window !== 'undefined' ? window.location.search : ''))

  // Botón atrás/adelante real del navegador
  useEffect(() => {
    function onPopState() { setUrlParams(new URLSearchParams(window.location.search)) }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function pushParams(updates) {
    hasNavigatedRef.current = true
    const params = new URLSearchParams(urlParams.toString())
    for (const [k, v] of Object.entries(updates)) {
      if (v == null) params.delete(k); else params.set(k, v)
    }
    const qs = params.toString()
    window.history.pushState(null, '', qs ? `${pathname}?${qs}` : pathname)
    setUrlParams(params)
  }

  // Igual que pushParams pero sin crear una entrada nueva en el historial —
  // para moverse DENTRO del Modo en vivo (siguiente/anterior ejercicio) sin
  // que el botón atrás tenga que deshacer cada paso uno a uno
  function replaceParams(updates) {
    const params = new URLSearchParams(urlParams.toString())
    for (const [k, v] of Object.entries(updates)) {
      if (v == null) params.delete(k); else params.set(k, v)
    }
    const qs = params.toString()
    window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname)
    setUrlParams(params)
  }

  // "Cerrar"/"Volver": si hemos llegado aquí navegando dentro de la app,
  // deshace ese paso con normalidad. Pero si se ha llegado directamente a
  // esta URL (recarga de página, enlace directo, pestaña reabierta), no
  // hay ningún paso que deshacer — en ese caso navegamos explícitamente
  // al nivel anterior para no quedarnos bloqueados.
  function safeBack(fallbackUpdates) {
    if (hasNavigatedRef.current) { window.history.back(); return }
    const params = new URLSearchParams(urlParams.toString())
    for (const [k, v] of Object.entries(fallbackUpdates)) {
      if (v == null) params.delete(k); else params.set(k, v)
    }
    const qs = params.toString()
    window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname)
    setUrlParams(params)
  }

  function clearParams() {
    window.history.replaceState(null, '', pathname)
    setUrlParams(new URLSearchParams())
  }

  // Refleja los parámetros de la URL en el estado (al navegar, al pulsar
  // atrás, o al recargar la página con una URL ya con parámetros)
  useEffect(() => {
    const sId = urlParams.get('session')
    const exId = urlParams.get('ex')
    const libId = urlParams.get('lib')

    if (!sId) {
      if (detailSession) setDetailSession(null)
    } else if (detailSession?.id !== sId) {
      const found = sessions.find(s => s.id === sId) || sharedSessions.find(s => s.id === sId)
      if (found) {
        setDetailSession(found)
        loadExercises(found.id)
      } else {
        supabase.from('training_sessions').select('*, teams(name)').eq('id', sId).single()
          .then(({ data }) => {
            if (data) { setDetailSession(data); loadExercises(data.id) }
            else clearParams()
          })
      }
    }

    if (!exId && !libId) {
      if (editorExercise) setEditorExercise(null)
      if (editorLibItem) setEditorLibItem(null)
    } else if (exId) {
      if (editorExercise?.id !== exId) {
        const found = exercises.find(e => e.id === exId)
        if (found) setEditorExercise(found)
        // Si no está cargado (recarga en frío), no se puede restaurar el
        // dibujo sin guardar — simplemente se limpia el parámetro
        else if (exercises.length > 0) pushParams({ ex: null })
      }
    } else if (libId) {
      if (editorLibItem?.id !== libId) {
        const found = libItems.find(i => i.id === libId)
        if (found) setEditorLibItem(found)
        else if (libItems.length > 0) pushParams({ lib: null })
      }
    }

    // Modo en vivo: ?live=1&idx=N (dentro de una sesión)
    if (urlParams.get('live') === '1' && sId) {
      const idx = parseInt(urlParams.get('idx') || '0', 10)
      if (!liveMode || liveIdx !== idx) {
        setLiveMode(true)
        setLiveIdx(idx)
        setLiveSeconds((exercises[idx]?.duration_minutes || 10) * 60)
        setLiveRunning(false)
        setLiveHasStarted(false)
      }
    } else if (liveMode) {
      setLiveMode(false)
    }
    if (urlParams.get('diagram') === '1') {
      if (!liveShowDiagram) setLiveShowDiagram(true)
    } else if (liveShowDiagram) {
      setLiveShowDiagram(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlParams, sessions, sharedSessions, exercises, libItems])

  // Al cambiar de equipo activo desde el selector de la barra lateral (un
  // entrenador con varios equipos), si había una sesión/ejercicio abierto se
  // queda "pegado" en pantalla — nada lo cerraba, porque este efecto solo
  // recarga la lista, y el otro efecto (arriba) solo reacciona si el
  // parámetro ?session= de la URL cambia de valor, cosa que no pasa aquí.
  // Por eso se limpian los parámetros de detalle al detectar un cambio real
  // de equipo (no en la carga inicial de la página).
  const prevActiveTeamIdRef = useRef(undefined)
  useEffect(() => {
    if (!user || !profile) return
    loadLibrary()
    if (!isDirector && !activeTeam) return
    const activeId = activeTeam?.id ?? null
    if (prevActiveTeamIdRef.current !== undefined && prevActiveTeamIdRef.current !== activeId) {
      clearParams()
    }
    prevActiveTeamIdRef.current = activeId
    loadTeams()
  }, [user, profile, activeTeam])

  useEffect(() => {
    if (!liveMode || !liveRunning) return
    const t = setInterval(() => setLiveSeconds(s => Math.max(0, s - 1)), 1000)
    return () => clearInterval(t)
  }, [liveMode, liveRunning])

  async function loadTeams() {
    setLoading(true)
    if (isDirector) {
      const { data } = await supabase.from('teams').select('*').eq('active', true).order('name')
      setTeams(data || [])
      if (data?.length > 0) await loadSessions(data[0])
      else setLoading(false)
    } else {
      if (!activeTeam) { setLoading(false); return }
      setTeams(myTeams)
      await loadSessions(activeTeam)
    }
  }

  async function loadSessions(team) {
    setSelectedTeam(team)
    const { data } = await supabase.from('training_sessions').select('*').eq('team_id', team.id).order('date', { ascending: false })
    setSessions(data || [])
    setLoading(false)
    await loadTemplates(team.id)
  }

  async function loadTemplates(teamId) {
    const { data } = await supabase.from('session_templates').select('*').eq('team_id', teamId).order('created_at', { ascending: false })
    setTemplates(data || [])
  }

  async function loadSharedSessions() {
    setSharedLoading(true)
    // Cargamos todos los equipos del club para buscar sesiones compartidas de cualquier equipo
    const { data: allTeams } = await supabase.from('teams').select('id').eq('active', true)
    const teamIds = (allTeams || []).map(t => t.id)
    if (teamIds.length === 0) { setSharedLoading(false); return }

    const { data } = await supabase
      .from('training_sessions')
      .select('*, teams(name)')
      .eq('shared', true)
      .in('team_id', teamIds)
      .order('date', { ascending: false })

    setSharedSessions(data || [])
    setSharedLoading(false)
  }

  async function loadExercises(sessionId) {
    const { data } = await supabase.from('training_exercises').select('*').eq('session_id', sessionId).order('order_index')
    setExercises(data || [])
  }

  function openDetail(session) {
    pushParams({ session: session.id })
  }

  function openNewSession() {
    setEditingSession(null)
    setUseTemplateId('')
    setForm({ title: '', date: new Date().toISOString().split('T')[0], start_time: '18:00', duration_minutes: 90, objectives: '', notes: '' })
    setShowForm(true)
  }

  function openEditSession(session) {
    setEditingSession(session.id)
    setUseTemplateId('')
    setForm({ title: session.title, date: session.date, start_time: session.start_time || '18:00', duration_minutes: session.duration_minutes || 90, objectives: session.objectives || '', notes: session.notes || '' })
    setShowForm(true)
  }

  function applyTemplate(id) {
    setUseTemplateId(id)
    if (!id) return
    const t = templates.find(x => x.id === id)
    if (!t) return
    setForm(f => ({ ...f, title: t.title, objectives: t.objectives || '', notes: t.notes || '', duration_minutes: t.duration_minutes || 90 }))
  }

  async function handleSaveSession(e) {
    e.preventDefault()
    setSaving(true)
    const payload = { ...form, team_id: selectedTeam.id, created_by: user.id }
    if (editingSession) {
      const res = await supabase.from('training_sessions').update(payload).eq('id', editingSession)
      if (!dbOk(res, 'No se pudo guardar el entrenamiento')) { setSaving(false); return }
    } else {
      const { data: newSession, error: sessErr } = await supabase.from('training_sessions').insert(payload).select().single()
      if (sessErr || !newSession) { dbOk({ error: sessErr || { message: 'sin respuesta' } }, 'No se pudo crear el entrenamiento'); setSaving(false); return }
      if (useTemplateId) {
        const { data: tExs } = await supabase.from('session_template_exercises').select('*').eq('template_id', useTemplateId).order('order_index')
        if (tExs?.length > 0) {
          dbOk(await supabase.from('training_exercises').insert(tExs.map(te => ({
            ...pickExFields(te), session_id: newSession.id, play_data: te.play_data, order_index: te.order_index,
          }))), 'El entrenamiento se creó pero no se pudieron copiar los ejercicios de la plantilla')
        }
      }
    }
    setSaving(false)
    setShowForm(false)
    setUseTemplateId('')
    await loadSessions(selectedTeam)
    if (detailSession?.id === editingSession) setDetailSession(s => ({ ...s, ...form }))
  }

  async function handleDeleteSession(id) {
    if (!confirm('¿Eliminar este entrenamiento?')) return
    if (!dbOk(await supabase.from('training_sessions').delete().eq('id', id), 'No se pudo eliminar el entrenamiento')) return
    if (detailSession?.id === id) clearParams()
    await loadSessions(selectedTeam)
  }

  async function handleToggleCompleted(session) {
    if (!dbOk(await supabase.from('training_sessions').update({ completed: !session.completed }).eq('id', session.id), 'No se pudo actualizar el entrenamiento')) return
    setSessions(prev => prev.map(s => s.id === session.id ? { ...s, completed: !s.completed } : s))
    if (detailSession?.id === session.id) setDetailSession(s => ({ ...s, completed: !s.completed }))
  }

  async function markSessionCompleted(session) {
    if (!dbOk(await supabase.from('training_sessions').update({ completed: true }).eq('id', session.id), 'No se pudo marcar como completado')) return
    setSessions(prev => prev.map(s => s.id === session.id ? { ...s, completed: true } : s))
    if (detailSession?.id === session.id) setDetailSession(s => ({ ...s, completed: true }))
  }

  async function hasAttendanceForSession(session) {
    const { count } = await supabase.from('attendance').select('id', { count: 'exact', head: true })
      .eq('team_id', session.team_id).eq('date', session.date).eq('type', 'training')
    return (count || 0) > 0
  }

  // Pulsar "Marcar completado": exige asistencia pasada ese día y abre la
  // valoración obligatoria del entrenamiento antes de completarlo de verdad
  async function handleCompleteClick(session) {
    if (session.completed) { handleToggleCompleted(session); return }
    const ok = await hasAttendanceForSession(session)
    if (!ok) {
      if (confirm('Antes de marcar este entrenamiento como completado, tienes que pasar la asistencia de ese día.\n\n¿Quieres ir a Asistencia ahora?')) {
        window.location.href = '/dashboard/asistencia'
      }
      return
    }
    await openRatingModal(session, { markCompleteAfter: true })
  }

  // Carga jugadores presentes (según asistencia) y cualquier valoración ya
  // guardada, para el modal de valoración (privado: solo lo ve quien creó
  // la sesión o el director — RLS lo garantiza)
  async function openRatingModal(session, { markCompleteAfter }) {
    setRatingModal({ markCompleteAfter })
    setRatingLoading(true)
    setSessionRating(0)
    setSessionRatingNotes('')
    setRatingPlayers([])

    const [{ data: attRows }, { data: existingRating }, { data: existingPlayerRatings }] = await Promise.all([
      supabase.from('attendance').select('player_id, status').eq('team_id', session.team_id).eq('date', session.date).eq('type', 'training'),
      supabase.from('training_session_ratings').select('*').eq('session_id', session.id).maybeSingle(),
      supabase.from('training_player_ratings').select('*').eq('session_id', session.id),
    ])

    const presentIds = (attRows || []).filter(r => r.status === 'present' || r.status === 'late').map(r => r.player_id)
    let players = []
    if (presentIds.length > 0) {
      const { data: playerRows } = await supabase.from('players').select('id, full_name, number').in('id', presentIds).order('number')
      const ratingsByPlayer = {}
      ;(existingPlayerRatings || []).forEach(r => { ratingsByPlayer[r.player_id] = r })
      players = (playerRows || []).map(p => ({
        id: p.id, full_name: p.full_name, number: p.number,
        rating: ratingsByPlayer[p.id]?.rating || 0,
        notes: ratingsByPlayer[p.id]?.notes || '',
      }))
    }

    if (existingRating) { setSessionRating(existingRating.rating); setSessionRatingNotes(existingRating.notes || '') }
    setRatingPlayers(players)
    setRatingLoading(false)
  }

  async function handleSaveRating() {
    if (!ratingModal || sessionRating < 1) return
    setSavingRating(true)
    const session = detailSession
    const { error } = await supabase.from('training_session_ratings').upsert({
      session_id: session.id, rating: sessionRating, notes: sessionRatingNotes || null,
      created_by: user.id, updated_at: new Date().toISOString(),
    }, { onConflict: 'session_id' })
    if (error) {
      console.error('Error guardando la valoración:', error)
      toastError(`No se pudo guardar la valoración: ${error.message}`)
      setSavingRating(false)
      return
    }
    const playerRows = ratingPlayers.filter(p => p.rating > 0 || p.notes).map(p => ({
      session_id: session.id, player_id: p.id, rating: p.rating || null, notes: p.notes || null,
      created_by: user.id, updated_at: new Date().toISOString(),
    }))
    if (playerRows.length > 0) {
      const { error: perr } = await supabase.from('training_player_ratings').upsert(playerRows, { onConflict: 'session_id,player_id' })
      if (perr) console.error('Error guardando valoraciones de jugadores:', perr)
    }
    if (ratingModal.markCompleteAfter) await markSessionCompleted(session)
    setSavingRating(false)
    setRatingModal(null)
  }

  function setPlayerRating(playerId, rating) {
    setRatingPlayers(prev => prev.map(p => p.id === playerId ? { ...p, rating } : p))
  }

  function setPlayerRatingNotes(playerId, notes) {
    setRatingPlayers(prev => prev.map(p => p.id === playerId ? { ...p, notes } : p))
  }

  async function loadRatingsHistory(team) {
    setHistoryLoading(true)
    const { data: sess } = await supabase.from('training_sessions').select('*').eq('team_id', team.id).eq('completed', true).order('date', { ascending: false })
    const ids = (sess || []).map(s => s.id)
    const ratingsBySession = {}
    if (ids.length > 0) {
      const { data: ratings } = await supabase.from('training_session_ratings').select('*').in('session_id', ids)
      ;(ratings || []).forEach(r => { ratingsBySession[r.session_id] = r })
    }
    setHistorySessions((sess || []).map(s => ({ ...s, _rating: ratingsBySession[s.id] || null })))
    setHistoryLoading(false)
  }

  async function handleToggleShared(session) {
    const newShared = !session.shared
    setSharingId(session.id)
    await supabase.from('training_sessions').update({ shared: newShared }).eq('id', session.id)
    setSessions(prev => prev.map(s => s.id === session.id ? { ...s, shared: newShared } : s))
    if (detailSession?.id === session.id) setDetailSession(s => ({ ...s, shared: newShared }))
    setSharingId(null)
    // Refrescar compartidos si estamos en esa pestaña
    if (tab === 'compartidos') await loadSharedSessions()
  }

  async function handleSaveExercise(e) {
    e.preventDefault()
    setSavingEx(true)
    const payload = pickExFields(exForm)
    const { error } = editingExercise
      ? await supabase.from('training_exercises').update(payload).eq('id', editingExercise.id)
      : await supabase.from('training_exercises').insert({ ...payload, session_id: detailSession.id, order_index: exercises.length })
    setSavingEx(false)
    if (error) {
      console.error('Error guardando ejercicio:', error)
      toastError(`No se pudo guardar el ejercicio: ${error.message}`)
      return
    }
    setShowExForm(false)
    setEditingExercise(null)
    setExForm(emptyExForm)
    await loadExercises(detailSession.id)
  }

  function openEditExercise(ex) {
    setEditingExercise(ex)
    setExForm(exToForm(ex))
    setShowExForm(true)
  }

  async function handleDeleteExercise(id) {
    if (!dbOk(await supabase.from('training_exercises').delete().eq('id', id), 'No se pudo eliminar el ejercicio')) return
    await loadExercises(detailSession.id)
  }

  async function moveExercise(idx, dir) {
    const otherIdx = idx + dir
    if (otherIdx < 0 || otherIdx >= exercises.length) return
    const a = exercises[idx], b = exercises[otherIdx]
    await supabase.from('training_exercises').update({ order_index: b.order_index }).eq('id', a.id)
    await supabase.from('training_exercises').update({ order_index: a.order_index }).eq('id', b.id)
    await loadExercises(detailSession.id)
  }

  async function confirmSaveExerciseToLibrary() {
    if (!savingLibFor) return
    const teamId = selectedTeam?.id || detailSession?.team_id || null
    const fields = libDestinationToFields(quickLibDestination, teamId)
    const { error } = await supabase.from('exercise_library').insert({ ...pickExFields(savingLibFor), play_data: savingLibFor.play_data ?? null, created_by: user.id, ...fields })
    if (error) {
      console.error('Error guardando en la biblioteca:', error)
      toastError(`No se pudo guardar en la biblioteca: ${error.message}`)
      return // el modal se queda abierto para poder reintentar
    }
    setSavingLibFor(null)
    toast(quickLibDestination === 'club' ? 'Guardado en la biblioteca del club' : quickLibDestination === 'equipo' ? 'Guardado en la biblioteca de tu equipo' : 'Guardado en la biblioteca del equipo y del club')
    await loadLibrary()
  }

  async function addExerciseFromLibrary(item) {
    const res = await supabase.from('training_exercises').insert({
      ...pickExFields(item), session_id: detailSession.id, play_data: item.play_data ?? null, order_index: exercises.length,
    })
    if (!dbOk(res, 'No se pudo añadir el ejercicio')) return
    setShowLibPicker(false)
    await loadExercises(detailSession.id)
  }

  // ── Biblioteca ─────────────────────────────────────────────────
  async function loadLibrary() {
    setLibLoading(true)
    const { data } = await supabase.from('exercise_library').select('*').order('created_at', { ascending: false })
    setLibItems(data || [])
    setLibLoading(false)
  }

  function openNewLibItem() {
    setEditingLibItem(null)
    setLibForm({ ...emptyExForm, age_group: '', source: '' })
    setLibFormDestination(libScope === 'manual' ? 'club' : 'ambas')
    setShowLibForm(true)
  }

  function openEditLibItem(item) {
    setEditingLibItem(item)
    setLibForm({ ...exToForm(item), age_group: item.age_group || '', source: item.source || '' })
    setLibFormDestination(libDestinationFromItem(item))
    setShowLibForm(true)
  }

  async function handleSaveLibItem(e) {
    e.preventDefault()
    setSavingLib(true)
    const isManual = editingLibItem ? editingLibItem.collection === 'manual' : libScope === 'manual'
    const payload = pickExFields(libForm)
    // Los ejercicios del Manual no son de ningún equipo: se ven en toda la app, solo en su colección
    const fields = isManual
      ? { team_id: null, shared_club: true, ...(editingLibItem ? {} : { collection: 'manual' }), age_group: libForm.age_group || null, source: libForm.source || null }
      : libDestinationToFields(libFormDestination, selectedTeam?.id || null)
    const { error } = editingLibItem
      ? await supabase.from('exercise_library').update({ ...payload, ...fields }).eq('id', editingLibItem.id)
      : await supabase.from('exercise_library').insert({ ...payload, ...fields, created_by: user.id })
    setSavingLib(false)
    if (error) {
      console.error('Error guardando ejercicio de biblioteca:', error)
      toastError(`No se pudo guardar el ejercicio: ${error.message}`)
      return // el formulario se queda abierto para no perder lo escrito
    }
    setShowLibForm(false)
    setEditingLibItem(null)
    setLibForm(emptyExForm)
    await loadLibrary()
  }

  async function handleAssignLibTeam(itemId, teamId) {
    await supabase.from('exercise_library').update({ team_id: teamId || null }).eq('id', itemId)
    setLibItems(prev => prev.map(i => i.id === itemId ? { ...i, team_id: teamId || null } : i))
  }

  async function handleDeleteLibItem(id) {
    if (!confirm('¿Eliminar este ejercicio de la biblioteca?')) return
    const { error, count } = await supabase.from('exercise_library').delete({ count: 'exact' }).eq('id', id)
    if (error) {
      console.error('Error eliminando de la biblioteca:', error)
      toastError(`No se pudo eliminar: ${error.message}`)
      return
    }
    if (!count) {
      toastError('No se ha eliminado ningún ejercicio — puede que no tengas permiso sobre este (solo el autor o el director pueden borrarlo).')
    }
    await loadLibrary()
  }

  async function handleSaveLibItemPlay({ title, description, steps, courtType, zoneShape }) {
    if (!editorLibItem) return false
    const { error } = await supabase.from('exercise_library').update({ play_data: { title, description, steps, courtType, zoneShape } }).eq('id', editorLibItem.id)
    if (error) {
      console.error('Error guardando la pizarra (biblioteca):', error)
      toastError(`No se pudo guardar el diseño: ${error.message}`)
      return false
    }
    await loadLibrary()
    safeBack({ lib: null })
  }

  // ── Plantillas ─────────────────────────────────────────────────
  async function handleSaveAsTemplate(e) {
    e.preventDefault()
    if (!detailSession) return
    setSavingTemplate(true)
    const { data: tmpl, error } = await supabase.from('session_templates').insert({
      team_id: detailSession.team_id,
      title: templateTitle || detailSession.title,
      objectives: detailSession.objectives,
      notes: detailSession.notes,
      duration_minutes: detailSession.duration_minutes,
      created_by: user.id,
    }).select().single()
    if (!error && tmpl && exercises.length > 0) {
      dbOk(await supabase.from('session_template_exercises').insert(exercises.map(ex => ({
        ...pickExFields(ex), template_id: tmpl.id, play_data: ex.play_data, order_index: ex.order_index,
      }))), 'La plantilla se creó pero no se pudieron copiar los ejercicios')
    }
    if (error) dbOk({ error }, 'No se pudo guardar la plantilla')
    setSavingTemplate(false)
    setShowSaveTemplate(false)
    setTemplateTitle('')
    await loadTemplates(detailSession.team_id)
  }

  // ── Modo en vivo ───────────────────────────────────────────────
  function startLive() {
    if (exercises.length === 0) return
    pushParams({ live: '1', idx: '0' })
  }
  function liveGoTo(idx) {
    if (idx < 0 || idx >= exercises.length) { safeBack({ live: null, idx: null }); return }
    replaceParams({ idx: String(idx) })
  }

  function handleDuplicateClick() {
    if (!detailSession) return
    if (teams.length === 1) duplicateSessionTo(teams[0].id)
    else setShowTeamPicker(true)
  }

  async function duplicateSessionTo(teamId) {
    if (!detailSession) return
    setDuplicating(true)
    const { data: newSession, error } = await supabase.from('training_sessions').insert({
      team_id: teamId,
      title: detailSession.title,
      date: new Date().toISOString().split('T')[0],
      start_time: detailSession.start_time,
      duration_minutes: detailSession.duration_minutes,
      objectives: detailSession.objectives,
      notes: detailSession.notes,
      created_by: user.id,
      completed: false,
      shared: false,
    }).select().single()

    if (!error && newSession && exercises.length > 0) {
      const exPayload = exercises.map(ex => ({
        ...pickExFields(ex), session_id: newSession.id, order_index: ex.order_index, play_data: ex.play_data,
      }))
      dbOk(await supabase.from('training_exercises').insert(exPayload), 'El entrenamiento se duplicó pero no se pudieron copiar los ejercicios')
    }
    if (error) dbOk({ error }, 'No se pudo duplicar el entrenamiento')

    setDuplicating(false)
    setShowTeamPicker(false)
    const targetTeam = teams.find(t => t.id === teamId)
    clearParams()
    setTab('proximos')
    if (targetTeam) await loadSessions(targetTeam)
  }

  async function handleSaveExercisePlay({ title, description, steps, courtType, zoneShape }) {
    if (!editorExercise) return false
    const { error } = await supabase.from('training_exercises').update({ play_data: { title, description, steps, courtType, zoneShape } }).eq('id', editorExercise.id)
    if (error) {
      console.error('Error guardando la pizarra:', error)
      toastError(`No se pudo guardar el diseño: ${error.message}`)
      return false
    }
    await loadExercises(detailSession.id)
    safeBack({ ex: null })
  }

  // ¿Puede editar esta sesión? Cualquier entrenador del equipo puede
  // gestionar sus entrenamientos, no solo quien lo creó — no hay entrenador
  // "jefe" con más permisos que otro dentro de un mismo equipo. Solo se
  // bloquea si es una sesión de OTRO equipo vista desde "Compartidos".
  const canEditDetail = detailSession && (isDirector || teams.some(t => t.id === detailSession.team_id))
  // ¿Es una sesión compartida de otro entrenador (solo lectura)?
  const isReadOnly = detailSession && !canEditDetail

  const today = new Date().toISOString().split('T')[0]
  const filtered = sessions.filter(s => tab === 'proximos' ? s.date >= today && !s.completed : s.date < today || s.completed)
  // La colección "manual" va aparte: no aparece en "Mi equipo" ni en "Club"
  const regularLib = libItems.filter(i => !i.collection)
  const scopedLib = libScope === 'manual'
    ? libItems.filter(i => i.collection === 'manual')
    : libScope === 'equipo' && selectedTeam
    ? regularLib.filter(i => i.team_id === selectedTeam.id)
    : regularLib.filter(i => i.shared_club !== false)
  const libQuery = libSearch.trim().toLowerCase()
  const filteredLib = scopedLib.filter(i =>
    (!libFilter || i.category === libFilter) &&
    (!libAge || i.age_group === libAge) &&
    (!libQuery || [i.title, i.description, i.objective, i.key_points, i.source].some(v => (v || '').toLowerCase().includes(libQuery))))
  const canEditManual = isDirector

  const tabStyle = (t) => ({
    padding: '9px 18px', borderRadius: 20, cursor: 'pointer',
    fontSize: 13, fontWeight: 700, transition: 'all 0.15s',
    background: tab === t ? 'linear-gradient(135deg,#52B043,#3a8a2e)' : '#fff',
    color: tab === t ? '#fff' : '#475569',
    border: tab === t ? 'none' : '1.5px solid #e2e8f0',
    boxShadow: tab === t ? '0 2px 8px rgba(82,176,67,0.30)' : 'none'
  })

  if (loading) return <div style={{ color: '#94a3b8', fontSize: 14 }}>Cargando...</div>

  // Full-screen court editor para ejercicio de una sesión
  if (editorExercise) {
    const initData = editorExercise.play_data
      ? { title: editorExercise.play_data.title || editorExercise.title, description: editorExercise.play_data.description || '', steps: editorExercise.play_data.steps || [], courtType: editorExercise.play_data.courtType, zoneShape: editorExercise.play_data.zoneShape }
      : { title: editorExercise.title, description: '', steps: [] }
    return (
      <ModalPortal>
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000 }}>
          <CourtEditor
            initialData={initData}
            onSave={handleSaveExercisePlay}
            onClose={() => safeBack({ ex: null })}
            visionCones
            maxPlayers={15}
            multiBall
            draftKey={`exercise-${editorExercise.id}`}
          />
        </div>
      </ModalPortal>
    )
  }

  // Full-screen court editor para ejercicio de biblioteca
  if (editorLibItem) {
    const canEditLib = editorLibItem.created_by === user.id || isDirector
    const initData = editorLibItem.play_data
      ? { title: editorLibItem.play_data.title || editorLibItem.title, description: editorLibItem.play_data.description || '', steps: editorLibItem.play_data.steps || [], courtType: editorLibItem.play_data.courtType, zoneShape: editorLibItem.play_data.zoneShape }
      : { title: editorLibItem.title, description: '', steps: [] }
    return (
      <ModalPortal>
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000 }}>
          <CourtEditor
            readOnly={!canEditLib}
            initialData={initData}
            onSave={canEditLib ? handleSaveLibItemPlay : undefined}
            onClose={() => safeBack({ lib: null })}
            visionCones
            maxPlayers={15}
            multiBall
            draftKey={canEditLib ? `lib-${editorLibItem.id}` : null}
          />
        </div>
      </ModalPortal>
    )
  }

  if (!selectedTeam && tab !== 'compartidos' && tab !== 'biblioteca') return (
    <div className="empty-state">
      <div className="empty-state-icon" style={{ fontSize: 56 }}>📝</div>
      <h2 className="empty-state-title" style={{ fontSize: 20, fontWeight: 800 }}>Sin equipo asignado</h2>
      <p className="empty-state-text" style={{ fontSize: 14 }}>El director deportivo te asignará un equipo en breve.</p>
    </div>
  )

  const totalMinutes = exercises.reduce((a, e) => a + (e.duration_minutes || 0), 0)
  const liveEx = exercises[liveIdx]

  return (
    <div className="fade-in">
      {/* Modo entrenamiento en vivo */}
      {liveMode && (
        <ModalPortal>
          <div style={{
            position: 'fixed', inset: 0, zIndex: 2000, display: 'flex', flexDirection: 'column', color: '#fff',
            background: 'linear-gradient(135deg,#0a1f0e,#122818 60%,#1a3820)',
            paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)',
            paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px' }}>
              <button onClick={() => safeBack({ live: null, idx: null })} style={{ background: 'rgba(255,255,255,0.12)', border: 'none', borderRadius: 10, color: '#fff', padding: '8px 14px', fontWeight: 700, cursor: 'pointer' }}>✕ Salir</button>
              <div style={{ fontSize: 13, fontWeight: 700, opacity: 0.7 }}>Ejercicio {liveIdx + 1} / {exercises.length}</div>
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', padding: '12px 24px', textAlign: 'center', minHeight: 0, overflowY: 'auto' }}>
              <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                <CategoryBadge category={liveEx?.category} />
                <IntensityBadge intensity={liveEx?.intensity} />
              </div>
              <div style={{ fontSize: 24, fontWeight: 900, marginBottom: 10, maxWidth: 480 }}>{liveEx?.title}</div>
              {liveEx?.play_data && (
                <button onClick={() => pushParams({ diagram: '1' })} style={{
                  marginBottom: 10, background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)',
                  borderRadius: 10, color: '#fff', padding: '8px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                }}>🏀 Ver pizarra</button>
              )}
              <div style={{ fontSize: 56, fontWeight: 900, fontVariantNumeric: 'tabular-nums', color: liveSeconds === 0 ? '#f59e0b' : '#fff', margin: '4px 0 10px' }}>
                {String(Math.floor(liveSeconds / 60)).padStart(2, '0')}:{String(liveSeconds % 60).padStart(2, '0')}
              </div>
              {liveSeconds === 0 && <div style={{ color: '#f59e0b', fontWeight: 700, marginBottom: 10 }}>⏰ ¡Tiempo!</div>}
              <div style={{ maxWidth: 440, textAlign: 'left', width: '100%' }}>
                {liveEx?.objective && <div style={{ marginBottom: 10 }}><span style={{ fontSize: 11, fontWeight: 700, opacity: 0.6, textTransform: 'uppercase' }}>🎯 Objetivo</span><p style={{ fontSize: 13.5, opacity: 0.85, margin: '2px 0 0', lineHeight: 1.5 }}>{liveEx.objective}</p></div>}
                {liveEx?.description && <div style={{ marginBottom: 10 }}><span style={{ fontSize: 11, fontWeight: 700, opacity: 0.6, textTransform: 'uppercase' }}>📋 Desarrollo</span><p style={{ fontSize: 13.5, opacity: 0.85, margin: '2px 0 0', lineHeight: 1.5 }}>{liveEx.description}</p></div>}
                {liveEx?.key_points && <div style={{ marginBottom: 10 }}><span style={{ fontSize: 11, fontWeight: 700, opacity: 0.6, textTransform: 'uppercase' }}>💡 Puntos clave</span><p style={{ fontSize: 13.5, opacity: 0.85, margin: '2px 0 0', lineHeight: 1.5 }}>{liveEx.key_points}</p></div>}
              </div>
              <button onClick={() => { setLiveRunning(r => !r); setLiveHasStarted(true) }} style={{
                marginTop: 26, background: liveRunning ? 'rgba(255,255,255,0.12)' : '#52B043', border: 'none', borderRadius: 12,
                color: '#fff', padding: '13px 30px', fontSize: 15, fontWeight: 700, cursor: 'pointer',
              }}>
                {liveRunning ? '⏸ Pausar' : liveHasStarted ? '▶ Reanudar' : '▶ Empezar'}
              </button>
            </div>
            <div style={{ display: 'flex', gap: 10, padding: 20, flexShrink: 0 }}>
              <button onClick={() => liveGoTo(liveIdx - 1)} disabled={liveIdx === 0} style={{
                flex: 1, padding: 14, borderRadius: 12, border: '1.5px solid rgba(255,255,255,0.2)', background: 'transparent',
                color: liveIdx === 0 ? 'rgba(255,255,255,0.3)' : '#fff', fontWeight: 700, cursor: liveIdx === 0 ? 'default' : 'pointer',
              }}>← Anterior</button>
              <button onClick={() => liveGoTo(liveIdx + 1)} style={{
                flex: 1, padding: 14, borderRadius: 12, border: 'none', cursor: 'pointer',
                background: 'linear-gradient(135deg,#52B043,#3a8a2e)', color: '#fff', fontWeight: 700,
              }}>
                {liveIdx === exercises.length - 1 ? 'Terminar ✓' : 'Siguiente →'}
              </button>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Pizarra del ejercicio actual, vista desde el Modo en vivo */}
      {liveMode && liveShowDiagram && liveEx?.play_data && (
        <ModalPortal>
          <div style={{ position: 'fixed', inset: 0, zIndex: 2100 }}>
            <CourtEditor
              readOnly
              initialData={{
                title: liveEx.play_data.title || liveEx.title,
                description: liveEx.play_data.description || '',
                steps: liveEx.play_data.steps || [],
                courtType: liveEx.play_data.courtType,
                zoneShape: liveEx.play_data.zoneShape,
              }}
              onClose={() => safeBack({ diagram: null })}
              visionCones
              maxPlayers={15}
              multiBall
            />
          </div>
        </ModalPortal>
      )}

      {/* Vista detalle sesión */}
      {detailSession ? (
        <div>
          <button onClick={() => safeBack({ session: null, ex: null, lib: null, live: null, idx: null, diagram: null })} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#64748b', fontSize: 13, fontWeight: 700, background: 'none', border: 'none', cursor: 'pointer', marginBottom: 20, padding: 0 }}>
            ← Volver a entrenamientos
          </button>

          {/* Cabecera sesión */}
          <div style={{ borderRadius: 18, marginBottom: 20, background: detailSession.completed ? 'linear-gradient(135deg,#475569,#64748b)' : 'linear-gradient(135deg, #1C5C2A 0%, #2d7a3a 50%, #52B043 100%)', boxShadow: detailSession.completed ? '0 4px 20px rgba(71,85,105,0.20)' : '0 4px 20px rgba(28,92,42,0.25)', padding: '22px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
              <div>
                {/* Si es de otro equipo, mostrar de cuál es */}
                {isReadOnly && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'rgba(255,255,255,0.18)', borderRadius: 6, padding: '3px 8px', marginBottom: 8 }}>
                    <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.9)', fontWeight: 600 }}>
                      📤 Compartido por el equipo {detailSession.teams?.name || '—'}
                    </span>
                  </div>
                )}
                {/* Si es propio y está compartido, mostrar badge */}
                {!isReadOnly && detailSession.shared && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'rgba(255,255,255,0.18)', borderRadius: 6, padding: '3px 8px', marginBottom: 8 }}>
                    <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.9)', fontWeight: 600 }}>📤 Compartido con el club</span>
                  </div>
                )}
                <div style={{ color: 'rgba(255,255,255,0.65)', fontSize: 11, fontWeight: 600, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 4 }}>
                  {new Date(detailSession.date + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}
                  {detailSession.start_time && ` · ${detailSession.start_time.slice(0,5)}h`}
                </div>
                <div style={{ color: '#fff', fontSize: 20, fontWeight: 900 }}>{detailSession.title}</div>
                <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, marginTop: 4 }}>
                  {detailSession.duration_minutes} min · {exercises.length} ejercicios
                  {totalMinutes > 0 && ` · ${totalMinutes} min planificados`}
                </div>
              </div>
              {detailSession.completed && <span style={{ fontSize: 11, fontWeight: 700, color: '#fff', backgroundColor: 'rgba(255,255,255,0.2)', padding: '4px 10px', borderRadius: 8 }}>✓ COMPLETADO</span>}
            </div>
          </div>

          {/* Objetivos */}
          {detailSession.objectives && (
            <div style={{ backgroundColor: '#fff', borderRadius: 14, padding: '16px 18px', border: '1px solid #f3f4f6', marginBottom: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#52B043', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>🎯 Objetivos</div>
              <p style={{ fontSize: 14, color: '#374151', margin: 0, lineHeight: 1.6 }}>{detailSession.objectives}</p>
            </div>
          )}

          {/* Notas */}
          {detailSession.notes && (
            <div style={{ backgroundColor: '#fff', borderRadius: 14, padding: '16px 18px', border: '1px solid #f3f4f6', marginBottom: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#6b7280', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>📋 Notas</div>
              <p style={{ fontSize: 14, color: '#374151', margin: 0, lineHeight: 1.6 }}>{detailSession.notes}</p>
            </div>
          )}

          {/* Modo en vivo — disponible para cualquiera que tenga ejercicios que seguir */}
          {exercises.length > 0 && (
            <button onClick={startLive} style={{
              width: '100%', marginBottom: 16, padding: '13px', borderRadius: 12, border: 'none', cursor: 'pointer',
              background: 'linear-gradient(135deg,#0a1f0e,#1C5C2A)', color: '#fff', fontSize: 14, fontWeight: 700,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, boxShadow: '0 4px 14px rgba(10,31,14,0.3)',
            }}>▶ Modo entrenamiento en vivo</button>
          )}

          {/* Acciones sesión — solo si puede editar */}
          {canEditDetail && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 24, flexWrap: 'wrap' }}>
              {/* Marcar completado */}
              <button onClick={() => handleCompleteClick(detailSession)} style={{
                padding: '8px 16px', borderRadius: 10, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 700,
                background: detailSession.completed ? '#f3f4f6' : 'linear-gradient(135deg,#52B043,#3a8a2e)',
                color: detailSession.completed ? '#374151' : '#fff'
              }}>{detailSession.completed ? '↩ Marcar pendiente' : '✓ Marcar completado'}</button>

              {/* Valoración — privada, solo visible para quien creó la sesión o el director */}
              {detailSession.completed && (
                <button onClick={() => openRatingModal(detailSession, { markCompleteAfter: false })} style={{
                  padding: '8px 16px', borderRadius: 10, border: '1.5px solid #fde68a', backgroundColor: '#fffbeb',
                  color: '#b45309', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                }}>⭐ Ver valoración</button>
              )}

              {/* Compartir entrenamiento */}
              <button
                onClick={() => handleToggleShared(detailSession)}
                disabled={sharingId === detailSession.id}
                style={{
                  padding: '8px 16px', borderRadius: 10, border: detailSession.shared ? 'none' : '1.5px solid #7c3aed', cursor: 'pointer', fontSize: 13, fontWeight: 700,
                  background: detailSession.shared
                    ? 'linear-gradient(135deg,#7c3aed,#5b21b6)'
                    : 'transparent',
                  color: detailSession.shared ? '#fff' : '#7c3aed',
                  display: 'flex', alignItems: 'center', gap: 6,
                  opacity: sharingId === detailSession.id ? 0.6 : 1,
                }}
              >
                {sharingId === detailSession.id
                  ? '⏳ Guardando...'
                  : detailSession.shared
                    ? '📤 Compartido con el club'
                    : '📤 Compartir con el club'}
              </button>

              <button onClick={() => openEditSession(detailSession)} style={{ padding: '8px 16px', borderRadius: 10, border: '1px solid #e5e7eb', backgroundColor: '#fff', color: '#374151', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>✏️ Editar</button>
              <button onClick={() => { setTemplateTitle(detailSession.title); setShowSaveTemplate(true) }} style={{ padding: '8px 16px', borderRadius: 10, border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', color: '#2563eb', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>💾 Guardar como plantilla</button>
              <button onClick={() => handleDeleteSession(detailSession.id)} style={{ padding: '8px 16px', borderRadius: 10, border: '1px solid #fecaca', backgroundColor: '#fef2f2', color: '#ef4444', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Eliminar</button>
            </div>
          )}

          {/* Aviso si es solo lectura */}
          {isReadOnly && (
            <div style={{ backgroundColor: '#f5f3ff', borderRadius: 12, padding: '12px 16px', border: '1px solid #ddd6fe', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 18 }}>👁️</span>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#5b21b6' }}>Entrenamiento de solo lectura</div>
                <div style={{ fontSize: 12, color: '#7c3aed', marginTop: 2 }}>Puedes ver los ejercicios diseñados por el equipo {detailSession.teams?.name || 'otro equipo'}, pero no editarlos.</div>
              </div>
              <button onClick={handleDuplicateClick} disabled={duplicating} style={{
                padding: '9px 16px', borderRadius: 10, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 700,
                background: 'linear-gradient(135deg,#7c3aed,#5b21b6)', color: '#fff', flexShrink: 0,
                opacity: duplicating ? 0.6 : 1,
              }}>
                {duplicating ? '⏳ Duplicando...' : '📋 Duplicar a mi equipo'}
              </button>
            </div>
          )}

          {/* Ejercicios */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: '#374151', margin: 0 }}>Ejercicios · {totalMinutes} min</h3>
            {canEditDetail && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setShowLibPicker(true)} style={{
                  padding: '7px 14px', borderRadius: 10, border: '1.5px solid #bfdbfe', cursor: 'pointer',
                  background: '#eff6ff', color: '#2563eb', fontSize: 13, fontWeight: 700
                }}>📚 Desde biblioteca</button>
                <button onClick={() => { setEditingExercise(null); setShowExForm(true); setExForm(emptyExForm) }} style={{
                  padding: '7px 14px', borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: 'linear-gradient(135deg,#52B043,#3a8a2e)', color: '#fff', fontSize: 13, fontWeight: 700
                }}>+ Añadir</button>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {exercises.length === 0 && (
              <div style={{ textAlign: 'center', padding: '32px 0', color: '#9ca3af', backgroundColor: '#fff', borderRadius: 12, border: '1px solid #f3f4f6' }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>🏋️</div>
                <div style={{ fontSize: 14 }}>{isReadOnly ? 'Este entrenamiento no tiene ejercicios' : 'Añade ejercicios a esta sesión'}</div>
              </div>
            )}
            {exercises.map((ex, idx) => (
              <div key={ex.id} style={{ backgroundColor: '#fff', borderRadius: 12, padding: '14px 16px', border: '1px solid #f3f4f6', boxShadow: '0 1px 4px rgba(0,0,0,0.04)', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                {canEditDetail && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 1, paddingTop: 4, flexShrink: 0 }}>
                    <button onClick={() => moveExercise(idx, -1)} disabled={idx === 0} style={{ background: 'none', border: 'none', cursor: idx === 0 ? 'default' : 'pointer', color: idx === 0 ? '#e5e7eb' : '#6b7280', fontSize: 11, padding: 0, lineHeight: 1 }}>▲</button>
                    <button onClick={() => moveExercise(idx, 1)} disabled={idx === exercises.length - 1} style={{ background: 'none', border: 'none', cursor: idx === exercises.length - 1 ? 'default' : 'pointer', color: idx === exercises.length - 1 ? '#e5e7eb' : '#6b7280', fontSize: 11, padding: 0, lineHeight: 1 }}>▼</button>
                  </div>
                )}
                <div style={{ width: 32, height: 32, borderRadius: 8, background: 'linear-gradient(135deg,#52B043,#1C5C2A)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 13, fontWeight: 900, flexShrink: 0 }}>
                  {idx + 1}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <div style={{ fontWeight: 700, fontSize: 14, color: '#111827' }}>{ex.title}</div>
                      <CategoryBadge category={ex.category} />
                      <IntensityBadge intensity={ex.intensity} />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, marginLeft: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: '#52B043', backgroundColor: '#f0fdf4', padding: '2px 8px', borderRadius: 6 }}>{ex.duration_minutes} min</span>
                      {canEditDetail && (
                        <>
                          <button onClick={() => { setSavingLibFor(ex); setQuickLibDestination('ambas') }} title="Guardar en la biblioteca" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#2563eb', fontSize: 13, padding: 0 }}>💾</button>
                          <button onClick={() => openEditExercise(ex)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#2563eb', fontSize: 13, padding: 0 }}>✏️</button>
                          <button onClick={() => handleDeleteExercise(ex.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444', fontSize: 14, padding: 0 }}>✕</button>
                        </>
                      )}
                    </div>
                  </div>
                  {(ex.organization || ex.materials) && (
                    <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 4 }}>
                      {ex.organization && <span>👥 {ex.organization}</span>}
                      {ex.organization && ex.materials && <span> · </span>}
                      {ex.materials && <span>🎒 {ex.materials}</span>}
                    </div>
                  )}
                  <DetailBlock label="🎯 Objetivo" text={ex.objective} />
                  <DetailBlock label="📋 Desarrollo" text={ex.description} />
                  <DetailBlock label="💡 Puntos clave" text={ex.key_points} />
                  <DetailBlock label="🔄 Variantes" text={ex.variants} />
                  <div style={{ marginTop: 8 }}>
                    <button
                      disabled={!ex.play_data && isReadOnly}
                      style={{
                        fontSize: 12, fontWeight: 600,
                        color: ex.play_data ? '#2563eb' : '#9ca3af',
                        background: ex.play_data ? '#eff6ff' : '#f9fafb',
                        border: 'none', borderRadius: 8, padding: '4px 10px',
                        cursor: (!ex.play_data && isReadOnly) ? 'default' : 'pointer',
                        display: 'inline-flex', alignItems: 'center', gap: 4
                      }}
                      onClick={() => {
                        console.log('[debug ex] click', { exId: ex.id, isReadOnly, hasPlayData: !!ex.play_data })
                        if (isReadOnly && ex.play_data) pushParams({ ex: ex.id })
                        else if (!isReadOnly) pushParams({ ex: ex.id })
                      }}
                    >
                      🏀 {ex.play_data ? (isReadOnly ? 'Ver diseño' : 'Ver/editar entrenamiento') : 'Diseñar entrenamiento'}
                    </button>
                    {ex.play_data && <span style={{ fontSize: 11, color: '#9ca3af', marginLeft: 8 }}>✓ Jugada guardada</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Modal añadir/editar ejercicio */}
          {showExForm && (
            <ModalPortal>
            <div className="fade-in" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(2px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
              <div className="scale-in" style={{ backgroundColor: '#fff', borderRadius: 20, padding: 28, width: '100%', maxWidth: 420, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 24px 70px rgba(0,0,0,0.22)' }}>
                <h2 style={{ fontSize: 19, fontWeight: 800, color: '#0f172a', margin: '0 0 20px', letterSpacing: -0.3 }}>{editingExercise ? 'Editar ejercicio' : 'Añadir ejercicio'}</h2>
                <form onSubmit={handleSaveExercise} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <ExerciseFormFields form={exForm} setForm={setExForm} />
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button type='button' onClick={() => { setShowExForm(false); setEditingExercise(null) }} style={{ flex: 1, padding: '12px', borderRadius: 10, border: '1.5px solid #e2e8f0', backgroundColor: '#fff', color: '#334155', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Cancelar</button>
                    <button type='submit' disabled={savingEx} className="btn-primary" style={{ flex: 1, padding: '12px' }}>
                      {savingEx ? 'Guardando...' : editingExercise ? 'Guardar cambios' : 'Añadir'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
            </ModalPortal>
          )}

          {/* Modal elegir destino al guardar un ejercicio en la biblioteca */}
          {savingLibFor && (
            <ModalPortal>
            <div className="fade-in" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(2px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
              onClick={e => { if (e.target === e.currentTarget) setSavingLibFor(null) }}>
              <div className="scale-in" style={{ backgroundColor: '#fff', borderRadius: 20, padding: 24, width: '100%', maxWidth: 380, boxShadow: '0 24px 70px rgba(0,0,0,0.22)' }}>
                <h2 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 4px' }}>💾 Guardar «{savingLibFor.title}»</h2>
                <p style={{ fontSize: 12.5, color: '#6b7280', margin: '0 0 16px' }}>¿Dónde quieres guardar este ejercicio?</p>
                <LibDestinationPicker value={quickLibDestination} onChange={setQuickLibDestination} />
                <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                  <button onClick={() => setSavingLibFor(null)} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1.5px solid #e2e8f0', backgroundColor: '#fff', color: '#334155', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Cancelar</button>
                  <button onClick={confirmSaveExerciseToLibrary} className="btn-primary" style={{ flex: 1, padding: '11px' }}>Guardar</button>
                </div>
              </div>
            </div>
            </ModalPortal>
          )}

          {/* Modal elegir ejercicio de la biblioteca */}
          {showLibPicker && (
            <ModalPortal>
            <div className="fade-in" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(2px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
              onClick={e => { if (e.target === e.currentTarget) setShowLibPicker(false) }}>
              <div className="scale-in" style={{ backgroundColor: '#fff', borderRadius: 20, padding: 24, width: '100%', maxWidth: 460, maxHeight: '80vh', overflowY: 'auto', boxShadow: '0 24px 70px rgba(0,0,0,0.22)' }}>
                <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', margin: '0 0 14px' }}>📚 Elegir de la biblioteca</h2>

                <div style={{ display: 'flex', gap: 4, marginBottom: 10, backgroundColor: '#f1f5f9', borderRadius: 20, padding: 3, width: 'fit-content' }}>
                  {[{ key: 'equipo', label: '🏀 Mi equipo' }, { key: 'club', label: '🌐 Club' }, { key: 'manual', label: '📖 Manual' }].map(s => (
                    <button key={s.key} type='button' onClick={() => setLibScope(s.key)} style={{
                      padding: '6px 13px', borderRadius: 16, cursor: 'pointer',
                      fontSize: 12, fontWeight: 700, transition: 'all 0.15s', border: 'none',
                      background: libScope === s.key ? '#1f2937' : 'transparent',
                      color: libScope === s.key ? '#fff' : '#64748b',
                    }}>{s.label}</button>
                  ))}
                </div>
                <input type='search' value={libSearch} onChange={e => setLibSearch(e.target.value)} placeholder='🔎 Buscar…' style={{ ...inputStyle, marginBottom: 10, padding: '8px 12px', fontSize: 13 }} onFocus={inputFocus} onBlur={inputBlur} />
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 14 }}>
                  <button type='button' onClick={() => setLibFilter('')} style={{
                    padding: '4px 11px', borderRadius: 16, border: 'none', cursor: 'pointer', fontSize: 11.5, fontWeight: 700,
                    background: libFilter === '' ? '#111827' : '#f3f4f6', color: libFilter === '' ? '#fff' : '#374151',
                  }}>Todos</button>
                  {Object.entries(CATEGORIES).map(([key, c]) => (
                    <button key={key} type='button' onClick={() => setLibFilter(key)} style={{
                      padding: '4px 11px', borderRadius: 16, border: 'none', cursor: 'pointer', fontSize: 11.5, fontWeight: 700,
                      background: libFilter === key ? c.color : c.color + '1a', color: libFilter === key ? '#fff' : c.color,
                    }}>{c.emoji} {c.label}</button>
                  ))}
                </div>

                {filteredLib.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '30px 0', color: '#9ca3af', fontSize: 13 }}>
                    {libScope === 'equipo' ? 'Tu equipo no tiene ejercicios guardados con este filtro.' : 'Sin ejercicios en la biblioteca con este filtro.'} Guarda ejercicios en ella desde el botón 💾 de cada ejercicio.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {filteredLib.map(item => {
                      const mine = item.created_by === user.id || isDirector
                      return (
                        <div key={item.id} style={{
                          display: 'flex', alignItems: 'center', gap: 8,
                          padding: '11px 14px', borderRadius: 10, border: '1.5px solid #e2e8f0', background: '#fff',
                        }}>
                          <button onClick={() => addExerciseFromLibrary(item)} style={{
                            flex: 1, minWidth: 0, textAlign: 'left', border: 'none', background: 'none', cursor: 'pointer', padding: 0,
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                          }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <span style={{ fontWeight: 700, fontSize: 13, color: '#111827' }}>{item.title}</span>
                                <CategoryBadge category={item.category} />
                              </div>
                              {item.description && <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.description}</div>}
                            </div>
                            <span style={{ fontSize: 12, fontWeight: 700, color: '#52B043', flexShrink: 0 }}>{item.duration_minutes} min</span>
                          </button>
                          {mine && (
                            <button onClick={() => handleDeleteLibItem(item.id)} title="Eliminar de la biblioteca" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444', fontSize: 14, padding: 0, flexShrink: 0 }}>✕</button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
                <button onClick={() => setShowLibPicker(false)} style={{ marginTop: 16, width: '100%', padding: 10, borderRadius: 10, border: '1.5px solid #e2e8f0', background: '#fff', color: '#334155', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Cerrar</button>
              </div>
            </div>
            </ModalPortal>
          )}

          {/* Modal guardar como plantilla */}
          {showSaveTemplate && (
            <ModalPortal>
            <div className="fade-in" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(2px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
              <div className="scale-in" style={{ backgroundColor: '#fff', borderRadius: 20, padding: 24, width: '100%', maxWidth: 380, boxShadow: '0 24px 70px rgba(0,0,0,0.22)' }}>
                <h2 style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', margin: '0 0 6px' }}>💾 Guardar como plantilla</h2>
                <p style={{ fontSize: 12.5, color: '#6b7280', margin: '0 0 16px' }}>Guarda los objetivos, notas y los {exercises.length} ejercicios de esta sesión como plantilla reutilizable para {selectedTeam?.name}.</p>
                <form onSubmit={handleSaveAsTemplate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <label style={labelStyle}>Nombre de la plantilla</label>
                    <input type='text' value={templateTitle} onChange={e => setTemplateTitle(e.target.value)} required style={inputStyle}
                      onFocus={inputFocus} onBlur={inputBlur} />
                  </div>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button type='button' onClick={() => setShowSaveTemplate(false)} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1.5px solid #e2e8f0', backgroundColor: '#fff', color: '#334155', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Cancelar</button>
                    <button type='submit' disabled={savingTemplate} className="btn-primary" style={{ flex: 1, padding: '11px' }}>
                      {savingTemplate ? 'Guardando...' : 'Guardar plantilla'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
            </ModalPortal>
          )}

          {/* Modal de valoración del entrenamiento — privado, solo lo ve
              quien creó la sesión o el director (lo garantiza la RLS) */}
          {ratingModal && (
            <ModalPortal>
              <div className="fade-in" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
                <div className="scale-in" style={{ backgroundColor: '#fff', borderRadius: 20, padding: 26, width: '100%', maxWidth: 480, maxHeight: '88vh', overflowY: 'auto', boxShadow: '0 24px 70px rgba(0,0,0,0.25)' }}>
                  <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', margin: '0 0 4px' }}>⭐ Valoración del entrenamiento</h2>
                  <p style={{ fontSize: 12.5, color: '#9ca3af', margin: '0 0 18px' }}>
                    Solo la ves tú y el director deportivo — nadie más tiene acceso a esta valoración.
                  </p>

                  {ratingLoading ? (
                    <div style={{ textAlign: 'center', padding: '32px 0', color: '#9ca3af', fontSize: 14 }}>⏳ Cargando...</div>
                  ) : (
                    <>
                      <div style={{ marginBottom: 18 }}>
                        <label style={labelStyle}>Valoración general *</label>
                        <StarRating value={sessionRating} onChange={setSessionRating} size={30} />
                      </div>
                      <div style={{ marginBottom: 20 }}>
                        <label style={labelStyle}>Notas (opcional)</label>
                        <textarea value={sessionRatingNotes} onChange={e => setSessionRatingNotes(e.target.value)}
                          placeholder='¿Qué tal ha ido el entrenamiento en general?' rows={3}
                          style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
                          onFocus={inputFocus} onBlur={inputBlur} />
                      </div>

                      <div style={{ fontSize: 13, fontWeight: 700, color: '#334155', marginBottom: 10 }}>
                        Valoración por jugador <span style={{ fontWeight: 500, color: '#9ca3af' }}>(opcional, según asistencia)</span>
                      </div>
                      {ratingPlayers.length === 0 ? (
                        <div style={{ fontSize: 13, color: '#9ca3af', backgroundColor: '#f9fafb', borderRadius: 10, padding: '12px 14px', marginBottom: 4 }}>
                          No hay jugadores marcados como presentes en la asistencia de este día.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 4 }}>
                          {ratingPlayers.map(p => (
                            <div key={p.id} style={{ border: '1px solid #f3f4f6', borderRadius: 12, padding: '10px 12px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 6 }}>
                                <div style={{ fontSize: 13, fontWeight: 700, color: '#111827' }}>
                                  {p.number != null ? `#${p.number} ` : ''}{p.full_name}
                                </div>
                                <StarRating value={p.rating} onChange={r => setPlayerRating(p.id, r)} size={16} />
                              </div>
                              <input type='text' value={p.notes} onChange={e => setPlayerRatingNotes(p.id, e.target.value)}
                                placeholder='Nota rápida (opcional)' style={{ ...inputStyle, padding: '7px 10px', fontSize: 12.5 }}
                                onFocus={inputFocus} onBlur={inputBlur} />
                            </div>
                          ))}
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
                        <button type='button' onClick={() => setRatingModal(null)} style={{ flex: 1, padding: '12px', borderRadius: 10, border: '1.5px solid #e2e8f0', backgroundColor: '#fff', color: '#334155', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                          Cancelar
                        </button>
                        <button type='button' onClick={handleSaveRating} disabled={savingRating || sessionRating < 1} className="btn-primary" style={{ flex: 1, padding: '12px', opacity: (savingRating || sessionRating < 1) ? 0.6 : 1 }}>
                          {savingRating ? 'Guardando...' : ratingModal.markCompleteAfter ? 'Guardar y marcar completado' : 'Guardar valoración'}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </ModalPortal>
          )}
        </div>

      ) : (
        /* Vista lista sesiones / biblioteca */
        <div>
          <div className="hero page-hero" style={{
            background: tab === 'biblioteca' ? 'linear-gradient(135deg, #0a1f2e 0%, #1C3C5C 50%, #2563eb 100%)' : 'var(--banner-bg)',
            borderRadius: 20, padding: '24px 28px', marginBottom: 28,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            boxShadow: '0 8px 32px rgba(10,31,14,0.35)',
          }}>
            <div>
              <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11, fontWeight: 700, letterSpacing: 1.2, textTransform: 'uppercase', margin: '0 0 6px' }}>
                {tab === 'compartidos' ? 'Compartidos en el club' : tab === 'biblioteca' ? (libScope === 'manual' ? 'Manual del entrenador' : libScope === 'equipo' ? (selectedTeam?.name || 'Tu equipo') : 'Común a todo el club') : tab === 'historial' ? 'Valoraciones guardadas' : (selectedTeam?.name || 'Planificar sesiones')}
              </p>
              <h1 style={{ color: '#fff', fontSize: 26, fontWeight: 900, margin: '0 0 4px', letterSpacing: -0.5 }}>{tab === 'biblioteca' ? 'Biblioteca de ejercicios' : tab === 'historial' ? 'Historial de valoraciones' : 'Entrenamientos'}</h1>
              <p style={{ color: 'rgba(255,255,255,0.65)', fontSize: 13, margin: 0, fontWeight: 500 }}>
                {tab === 'compartidos'
                  ? `Sesiones compartidas por todos los entrenadores`
                  : tab === 'biblioteca'
                  ? (libScope === 'manual' ? `${scopedLib.length} ${scopedLib.length === 1 ? 'ejercicio' : 'ejercicios'} · colección del club, no pertenece a ningún entrenador` : `${scopedLib.length} ${scopedLib.length === 1 ? 'ejercicio guardado' : 'ejercicios guardados'}`)
                  : tab === 'historial'
                  ? `Cómo avanza el equipo entrenamiento a entrenamiento`
                  : `${sessions.length} ${sessions.length === 1 ? 'sesión' : 'sesiones'}`}
              </p>
            </div>
            {tab === 'biblioteca'
              ? ((libScope !== 'manual' || canEditManual) ? <button onClick={openNewLibItem} className="btn-primary" style={{ flexShrink: 0 }}>+ Nuevo</button> : <div style={{ fontSize: 48, opacity: 0.35 }}>📖</div>)
              : tab !== 'compartidos' && tab !== 'historial'
              ? <button onClick={openNewSession} className="btn-primary" style={{ flexShrink: 0 }}>+ Nuevo</button>
              : <div style={{ fontSize: 48, opacity: 0.35 }}>{tab === 'historial' ? '⭐' : '📝'}</div>}
          </div>

          {/* Selector de equipo — solo en pestañas de sesiones propias */}
          {tab !== 'compartidos' && tab !== 'biblioteca' && isDirector && teams.length > 1 && (
            <TeamGroupPicker teams={teams} selectedTeamId={selectedTeam?.id} onSelect={t => { clearParams(); setLoading(true); loadSessions(t); if (tab === 'historial') loadRatingsHistory(t) }} />
          )}

          {/* Pestañas */}
          <div className="seg-tabs" style={{ marginBottom: 20, maxWidth: '100%', overflowX: 'auto' }}>
            <button onClick={() => setTab('proximos')} className={`seg-tab${tab === 'proximos' ? ' active' : ''}`}>Próximos</button>
            <button onClick={() => setTab('pasados')} className={`seg-tab${tab === 'pasados' ? ' active' : ''}`}>Pasados</button>
            <button onClick={() => { setTab('compartidos'); loadSharedSessions() }} className={`seg-tab${tab === 'compartidos' ? ' active' : ''}`}>Compartidos</button>
            <button onClick={() => setTab('biblioteca')} className={`seg-tab${tab === 'biblioteca' ? ' active' : ''}`}>Biblioteca</button>
            <button onClick={() => { setTab('historial'); if (selectedTeam) loadRatingsHistory(selectedTeam) }} className={`seg-tab${tab === 'historial' ? ' active' : ''}`}>Historial</button>
          </div>

          {/* PESTAÑA BIBLIOTECA */}
          {tab === 'biblioteca' && (
            <div>
              <div style={{ display: 'flex', gap: 4, marginBottom: 12, backgroundColor: '#f1f5f9', borderRadius: 20, padding: 3, width: 'fit-content' }}>
                {[{ key: 'equipo', label: `🏀 Mi equipo${selectedTeam ? ` (${selectedTeam.name})` : ''}` }, { key: 'club', label: '🌐 Club' }, { key: 'manual', label: '📖 Manual' }].map(s => (
                  <button key={s.key} onClick={() => setLibScope(s.key)} style={{
                    padding: '7px 14px', borderRadius: 16, cursor: 'pointer',
                    fontSize: 12, fontWeight: 700, transition: 'all 0.15s', border: 'none',
                    background: libScope === s.key ? '#1f2937' : 'transparent',
                    color: libScope === s.key ? '#fff' : '#64748b',
                  }}>{s.label}</button>
                ))}
              </div>

              <input type='search' value={libSearch} onChange={e => setLibSearch(e.target.value)} placeholder='🔎 Buscar por nombre, objetivo o contenido…'
                style={{ ...inputStyle, marginBottom: 12, maxWidth: 420 }} onFocus={inputFocus} onBlur={inputBlur} />
              {libScope === 'manual' && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                  {[['', 'Todas las edades'], ...Object.entries(AGE_GROUPS).filter(([k]) => k !== 'todas').map(([k, a]) => [k, a.label])].map(([k, label]) => (
                    <button key={k || 'all'} onClick={() => setLibAge(k)} style={{
                      padding: '5px 12px', borderRadius: 16, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700,
                      background: libAge === k ? '#1C3C5C' : '#e8eef5', color: libAge === k ? '#fff' : '#1C3C5C',
                    }}>{label}</button>
                  ))}
                </div>
              )}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
                <button onClick={() => setLibFilter('')} style={{
                  padding: '5px 12px', borderRadius: 16, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700,
                  background: libFilter === '' ? '#111827' : '#f3f4f6', color: libFilter === '' ? '#fff' : '#374151',
                }}>Todos</button>
                {Object.entries(CATEGORIES).map(([key, c]) => (
                  <button key={key} onClick={() => setLibFilter(key)} style={{
                    padding: '5px 12px', borderRadius: 16, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700,
                    background: libFilter === key ? c.color : c.color + '1a', color: libFilter === key ? '#fff' : c.color,
                  }}>{c.emoji} {c.label}</button>
                ))}
              </div>

              {libLoading ? (
                <div style={{ textAlign: 'center', padding: '48px 0', color: '#9ca3af' }}>
                  <div style={{ fontSize: 24, marginBottom: 8 }}>⏳</div>
                  <div style={{ fontSize: 14 }}>Cargando biblioteca...</div>
                </div>
              ) : filteredLib.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '56px 24px', color: '#94a3b8', backgroundColor: '#fff', borderRadius: 16, border: '1px solid #e8edf3' }}>
                  <div style={{ fontSize: 48, marginBottom: 14 }}>📚</div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#374151', marginBottom: 6 }}>
                    {libScope === 'manual' ? 'El Manual aún no tiene ejercicios' : libScope === 'equipo' ? 'Tu equipo no tiene ejercicios guardados todavía' : 'Sin ejercicios en la biblioteca'}
                  </div>
                  <div style={{ fontSize: 13 }}>
                    {libScope === 'manual' ? 'Aquí el director añade los ejercicios y guías del Manual para todo el club' : libScope === 'equipo' ? 'Prueba a buscar en "🌐 Club", o crea el primero de tu equipo' : 'Crea el primero, o guarda uno desde una sesión con el botón 💾'}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
                  {filteredLib.map(item => {
                    const mine = item.created_by === user.id || isDirector
                    return (
                      <div key={item.id} style={{ backgroundColor: '#fff', borderRadius: 14, border: '1px solid #f3f4f6', boxShadow: '0 1px 4px rgba(0,0,0,0.04)', padding: '14px 16px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                          <div style={{ fontWeight: 700, fontSize: 14, color: '#111827' }}>{item.title}</div>
                          <span style={{ fontSize: 11, fontWeight: 600, color: '#52B043', backgroundColor: '#f0fdf4', padding: '2px 7px', borderRadius: 6, flexShrink: 0 }}>{item.duration_minutes} min</span>
                        </div>
                        <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <CategoryBadge category={item.category} />
                          {item.age_group && AGE_GROUPS[item.age_group] && <span style={{ fontSize: 11, fontWeight: 700, color: '#1C3C5C', background: '#e8eef5', padding: '2px 7px', borderRadius: 6 }}>{AGE_GROUPS[item.age_group].label}</span>}
                          {item.collection === 'manual' ? null : mine ? (
                            <select value={item.team_id || ''} onChange={e => handleAssignLibTeam(item.id, e.target.value)} style={{
                              fontSize: 11, fontWeight: 600, color: '#64748b', border: '1px solid #e2e8f0', borderRadius: 6,
                              padding: '1px 4px', backgroundColor: '#fff', cursor: 'pointer', maxWidth: 130,
                            }}>
                              <option value=''>Sin equipo</option>
                              {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                          ) : item.team_id ? (
                            <span style={{ fontSize: 11, fontWeight: 600, color: '#64748b' }}>🏀 {teams.find(t => t.id === item.team_id)?.name || '—'}</span>
                          ) : null}
                        </div>
                        {item.objective && <p style={{ fontSize: 12.5, color: '#374151', margin: '6px 0 0', lineHeight: 1.5 }}>🎯 {item.objective}</p>}
                        {item.description && <p style={{ fontSize: 12.5, color: '#6b7280', margin: '6px 0 0', lineHeight: 1.5 }}>{item.description}</p>}
                        {(item.organization || item.materials || item.key_points || item.variants || item.intensity) && (
                          <details style={{ marginTop: 6 }}>
                            <summary style={{ fontSize: 12, fontWeight: 700, color: '#2563eb', cursor: 'pointer' }}>Ver ficha completa</summary>
                            <div style={{ fontSize: 12.5, color: '#4b5563', lineHeight: 1.55, marginTop: 6, display: 'flex', flexDirection: 'column', gap: 5 }}>
                              {item.intensity && INTENSITIES[item.intensity] && <div><b>Intensidad:</b> {INTENSITIES[item.intensity].label}</div>}
                              {item.organization && <div><b>Organización:</b> {item.organization}</div>}
                              {item.materials && <div><b>Material:</b> {item.materials}</div>}
                              {item.key_points && <div><b>💡 Puntos clave:</b> {item.key_points}</div>}
                              {item.variants && <div><b>🔁 Variantes:</b> {item.variants}</div>}
                            </div>
                          </details>
                        )}
                        {item.play_data?.steps?.[0]?.elements?.length > 0 && (
                          <PlayThumbnail playData={item.play_data} onClick={() => pushParams({ lib: item.id })} />
                        )}
                        {item.source && <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 6 }}>📖 {item.source}</div>}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
                          <button onClick={() => pushParams({ lib: item.id })} style={{
                            fontSize: 12, fontWeight: 600, color: item.play_data ? '#2563eb' : '#9ca3af',
                            background: item.play_data ? '#eff6ff' : '#f9fafb', border: 'none', borderRadius: 8, padding: '4px 10px', cursor: 'pointer',
                          }}>🏀 {item.play_data ? (mine ? 'Ver/editar' : 'Ver diseño') : 'Diseñar'}</button>
                          {mine && (
                            <div style={{ display: 'flex', gap: 8 }}>
                              <button onClick={() => openEditLibItem(item)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#2563eb', fontSize: 13, padding: 0 }}>✏️</button>
                              <button onClick={() => handleDeleteLibItem(item.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444', fontSize: 14, padding: 0 }}>✕</button>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Modal crear/editar ejercicio de biblioteca */}
              {showLibForm && (
                <ModalPortal>
                <div className="fade-in" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(2px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
                  <div className="scale-in" style={{ backgroundColor: '#fff', borderRadius: 20, padding: 28, width: '100%', maxWidth: 420, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 24px 70px rgba(0,0,0,0.22)' }}>
                    <h2 style={{ fontSize: 19, fontWeight: 800, color: '#0f172a', margin: '0 0 20px', letterSpacing: -0.3 }}>{editingLibItem ? 'Editar ejercicio' : 'Nuevo ejercicio de biblioteca'}</h2>
                    <form onSubmit={handleSaveLibItem} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <ExerciseFormFields form={libForm} setForm={setLibForm} />
                      {(editingLibItem ? editingLibItem.collection === 'manual' : libScope === 'manual') ? (
                        <>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                            <div>
                              <label style={labelStyle}>Edad</label>
                              <select value={libForm.age_group || ''} onChange={e => setLibForm(f => ({ ...f, age_group: e.target.value }))} style={inputStyle}>
                                <option value=''>Sin indicar</option>
                                {Object.entries(AGE_GROUPS).map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}
                              </select>
                            </div>
                            <div>
                              <label style={labelStyle}>Fuente</label>
                              <input type='text' value={libForm.source || ''} onChange={e => setLibForm(f => ({ ...f, source: e.target.value }))} placeholder='Ej: Manual, Tomo 6, pág. 40' style={inputStyle} onFocus={inputFocus} onBlur={inputBlur} />
                            </div>
                          </div>
                          <p style={{ fontSize: 12, color: '#64748b', margin: 0 }}>📖 Se guarda en la biblioteca del Manual: es del club, no de ningún equipo.</p>
                        </>
                      ) : (
                        <div>
                          <label style={labelStyle}>¿Dónde se guarda?</label>
                          <LibDestinationPicker value={libFormDestination} onChange={setLibFormDestination} />
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 10 }}>
                        <button type='button' onClick={() => { setShowLibForm(false); setEditingLibItem(null) }} style={{ flex: 1, padding: '12px', borderRadius: 10, border: '1.5px solid #e2e8f0', backgroundColor: '#fff', color: '#334155', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Cancelar</button>
                        <button type='submit' disabled={savingLib} className="btn-primary" style={{ flex: 1, padding: '12px' }}>
                          {savingLib ? 'Guardando...' : editingLibItem ? 'Guardar cambios' : 'Añadir'}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
                </ModalPortal>
              )}
            </div>
          )}

          {/* PESTAÑA COMPARTIDOS */}
          {tab === 'compartidos' && (
            <div>
              {sharedLoading ? (
                <div style={{ textAlign: 'center', padding: '48px 0', color: '#9ca3af' }}>
                  <div style={{ fontSize: 24, marginBottom: 8 }}>⏳</div>
                  <div style={{ fontSize: 14 }}>Cargando entrenamientos compartidos...</div>
                </div>
              ) : sharedSessions.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '56px 24px', color: '#94a3b8', backgroundColor: '#fff', borderRadius: 16, border: '1px solid #e8edf3', boxShadow: '0 1px 4px rgba(0,0,0,0.05), 0 4px 12px rgba(0,0,0,0.03)' }}>
                  <div style={{ fontSize: 52, marginBottom: 14, opacity: 0.55 }}>📤</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>Sin entrenamientos compartidos todavía</div>
                  <div style={{ fontSize: 13, maxWidth: 320, margin: '0 auto', lineHeight: 1.6 }}>
                    Cuando un entrenador finalice una sesión y pulse <strong>«Compartir con el club»</strong>, aparecerá aquí para que todos puedan verla.
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {sharedSessions.map(session => {
                    const teamName = session.teams?.name || 'Equipo'
                    return (
                      <div key={session.id} onClick={() => openDetail(session)} style={{
                        backgroundColor: '#fff', borderRadius: 14, padding: '16px 18px',
                        border: '1px solid #ede9fe',
                        boxShadow: '0 1px 4px rgba(124,58,237,0.06)', cursor: 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12
                      }}
                        onMouseEnter={e => e.currentTarget.style.boxShadow = '0 4px 16px rgba(124,58,237,0.12)'}
                        onMouseLeave={e => e.currentTarget.style.boxShadow = '0 1px 4px rgba(124,58,237,0.06)'}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                          {/* Icono fecha */}
                          <div style={{
                            width: 46, height: 46, borderRadius: 12, flexShrink: 0,
                            background: 'linear-gradient(135deg,#7c3aed,#5b21b6)',
                            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                            color: '#fff'
                          }}>
                            <div style={{ fontSize: 14, fontWeight: 900 }}>{new Date(session.date + 'T12:00:00').getDate()}</div>
                            <div style={{ fontSize: 9, fontWeight: 600, textTransform: 'uppercase', opacity: 0.8 }}>
                              {new Date(session.date + 'T12:00:00').toLocaleDateString('es-ES', { month: 'short' })}
                            </div>
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 14, color: '#111827' }}>{session.title}</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'wrap' }}>
                              {/* Badge equipo */}
                              <span style={{ fontSize: 11.5, fontWeight: 700, color: '#5b21b6', backgroundColor: '#f5f3ff', border: '1px solid #ddd6fe', padding: '2px 8px', borderRadius: 5 }}>
                                🏀 {teamName}
                              </span>
                              {/* Duración */}
                              <span style={{ fontSize: 11, color: '#9ca3af' }}>
                                {session.duration_minutes} min
                              </span>
                            </div>
                            {session.objectives && (
                              <div style={{ fontSize: 12, color: '#6b7280', marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 260 }}>
                                {session.objectives}
                              </div>
                            )}
                          </div>
                        </div>
                        <span style={{ color: '#7c3aed', fontSize: 18, flexShrink: 0 }}>→</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* PESTAÑA HISTORIAL */}
          {tab === 'historial' && (
            <div>
              {historyLoading ? (
                <div style={{ textAlign: 'center', padding: '48px 0', color: '#9ca3af' }}>
                  <div style={{ fontSize: 24, marginBottom: 8 }}>⏳</div>
                  <div style={{ fontSize: 14 }}>Cargando historial...</div>
                </div>
              ) : historySessions.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '56px 24px', color: '#94a3b8', backgroundColor: '#fff', borderRadius: 16, border: '1px solid #fde68a' }}>
                  <div style={{ fontSize: 52, marginBottom: 14, opacity: 0.55 }}>⭐</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>Todavía no hay valoraciones</div>
                  <div style={{ fontSize: 13, maxWidth: 320, margin: '0 auto', lineHeight: 1.6 }}>
                    Cuando marques un entrenamiento como completado y lo valores, aparecerá aquí para ver la evolución día a día.
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {historySessions.map(session => (
                    <div key={session.id} onClick={() => openDetail(session)} style={{
                      backgroundColor: '#fff', borderRadius: 14, padding: '14px 18px',
                      border: '1px solid #fde68a', boxShadow: '0 1px 4px rgba(0,0,0,0.04)', cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                        <div style={{
                          width: 44, height: 44, borderRadius: 12, flexShrink: 0,
                          background: 'linear-gradient(135deg,#f59e0b,#d97706)',
                          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#fff',
                        }}>
                          <div style={{ fontSize: 14, fontWeight: 900 }}>{new Date(session.date + 'T12:00:00').getDate()}</div>
                          <div style={{ fontSize: 9, fontWeight: 600, textTransform: 'uppercase', opacity: 0.85 }}>
                            {new Date(session.date + 'T12:00:00').toLocaleDateString('es-ES', { month: 'short' })}
                          </div>
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 14, color: '#111827' }}>{session.title}</div>
                          {session._rating?.notes && (
                            <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 240 }}>{session._rating.notes}</div>
                          )}
                        </div>
                      </div>
                      {session._rating ? (
                        <StarRating value={session._rating.rating} onChange={() => {}} size={16} readOnly />
                      ) : (
                        <span style={{ fontSize: 11, color: '#cbd5e1', fontWeight: 600, flexShrink: 0 }}>Sin valorar</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PESTAÑAS PRÓXIMOS / PASADOS */}
          {tab !== 'compartidos' && tab !== 'biblioteca' && tab !== 'historial' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filtered.length === 0 && (
                <div className="empty-state">
                  <div className="empty-state-icon">📝</div>
                  <div className="empty-state-title">{tab === 'proximos' ? 'No hay entrenamientos planificados' : 'No hay entrenamientos pasados'}</div>
                  {tab === 'proximos' && <div className="empty-state-text">Crea el primero con el botón de arriba</div>}
                </div>
              )}
              {filtered.map(session => (
                <div key={session.id} onClick={() => openDetail(session)} style={{
                  backgroundColor: '#fff', borderRadius: 16, padding: '15px 18px',
                  border: `1px solid ${session.completed ? '#e8edf3' : '#bbf7d0'}`,
                  boxShadow: '0 1px 4px rgba(0,0,0,0.05), 0 4px 12px rgba(0,0,0,0.03)', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                  transition: 'all 0.2s'
                }}
                  onMouseEnter={e => { e.currentTarget.style.boxShadow = '0 8px 24px rgba(0,0,0,0.10)'; e.currentTarget.style.transform = 'translateY(-2px)' }}
                  onMouseLeave={e => { e.currentTarget.style.boxShadow = '0 1px 4px rgba(0,0,0,0.05), 0 4px 12px rgba(0,0,0,0.03)'; e.currentTarget.style.transform = 'translateY(0)' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                    <div style={{
                      width: 50, height: 50, borderRadius: 13, flexShrink: 0,
                      background: session.completed ? 'linear-gradient(135deg,#94a3b8,#64748b)' : 'linear-gradient(135deg,#52B043,#1C5C2A)',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                      color: '#fff', boxShadow: session.completed ? 'none' : '0 2px 8px rgba(28,92,42,0.25)'
                    }}>
                      <div style={{ fontSize: 15, fontWeight: 900, lineHeight: 1 }}>{new Date(session.date + 'T12:00:00').getDate()}</div>
                      <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', opacity: 0.85, marginTop: 2 }}>
                        {new Date(session.date + 'T12:00:00').toLocaleDateString('es-ES', { month: 'short' })}
                      </div>
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <div style={{ fontWeight: 800, fontSize: 14, color: session.completed ? '#94a3b8' : '#0f172a', letterSpacing: -0.2 }}>{session.title}</div>
                        {session.shared && (
                          <span title="Compartido con el club" style={{ fontSize: 10, fontWeight: 700, color: '#7c3aed', backgroundColor: '#f5f3ff', border: '1px solid #ddd6fe', padding: '1px 7px', borderRadius: 5 }}>📤 Compartido</span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3, fontWeight: 600 }}>
                        {session.start_time ? session.start_time.slice(0,5) + 'h · ' : ''}{session.duration_minutes} min
                        {session.completed && ' · ✓ Completado'}
                      </div>
                      {session.objectives && <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }}>{session.objectives}</div>}
                    </div>
                  </div>
                  <span style={{ color: '#cbd5e1', fontSize: 18, flexShrink: 0 }}>→</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal nueva/editar sesión */}
      {showForm && (
        <ModalPortal>
        <div className="fade-in" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(2px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div className="scale-in" style={{ backgroundColor: '#fff', borderRadius: 20, padding: 28, width: '100%', maxWidth: 460, boxShadow: '0 24px 70px rgba(0,0,0,0.22)', maxHeight: '90vh', overflowY: 'auto' }}>
            <h2 style={{ fontSize: 19, fontWeight: 800, color: '#0f172a', margin: '0 0 20px', letterSpacing: -0.3 }}>
              {editingSession ? 'Editar entrenamiento' : 'Nuevo entrenamiento'}
            </h2>
            <form onSubmit={handleSaveSession} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {!editingSession && templates.length > 0 && (
                <div>
                  <label style={labelStyle}>Usar plantilla (opcional)</label>
                  <select value={useTemplateId} onChange={e => applyTemplate(e.target.value)} style={inputStyle}>
                    <option value=''>— Sin plantilla —</option>
                    {templates.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label style={labelStyle}>Título *</label>
                <input type='text' value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  placeholder='Ej: Entrenamiento técnico, Partido de preparación...' required style={inputStyle}
                  onFocus={inputFocus} onBlur={inputBlur} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={labelStyle}>Fecha</label>
                  <input type='date' value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} required style={inputStyle}
                    onFocus={inputFocus} onBlur={inputBlur} />
                </div>
                <div>
                  <label style={labelStyle}>Hora inicio</label>
                  <input type='time' value={form.start_time} onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))} style={inputStyle}
                    onFocus={inputFocus} onBlur={inputBlur} />
                </div>
              </div>
              <div>
                <label style={labelStyle}>Duración (minutos)</label>
                <input type='number' value={form.duration_minutes} onChange={e => setForm(f => ({ ...f, duration_minutes: parseInt(e.target.value) || 0 }))}
                  min={15} max={240} style={inputStyle}
                  onFocus={inputFocus} onBlur={inputBlur} />
              </div>
              <div>
                <label style={labelStyle}>Objetivos</label>
                <textarea value={form.objectives} onChange={e => setForm(f => ({ ...f, objectives: e.target.value }))}
                  placeholder='¿Qué queremos trabajar hoy?' rows={3}
                  style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
                  onFocus={inputFocus} onBlur={inputBlur} />
              </div>
              <div>
                <label style={labelStyle}>Notas adicionales</label>
                <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder='Convocatoria, material necesario...' rows={2}
                  style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
                  onFocus={inputFocus} onBlur={inputBlur} />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type='button' onClick={() => setShowForm(false)} style={{ flex: 1, padding: '12px', borderRadius: 10, border: '1.5px solid #e2e8f0', backgroundColor: '#fff', color: '#334155', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Cancelar</button>
                <button type='submit' disabled={saving} className="btn-primary" style={{ flex: 1, padding: '12px', ...(saving ? { background: '#e2e8f0', color: '#94a3b8', boxShadow: 'none', cursor: 'not-allowed' } : {}) }}>
                  {saving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Modal elegir equipo para duplicar */}
      {showTeamPicker && (
        <ModalPortal>
        <div className="fade-in" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
          onClick={e => { if (e.target === e.currentTarget) setShowTeamPicker(false) }}>
          <div className="scale-in" style={{ backgroundColor: '#fff', borderRadius: 18, padding: 24, width: '100%', maxWidth: 360, boxShadow: '0 24px 70px rgba(0,0,0,0.3)' }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, color: '#111827', margin: '0 0 4px' }}>¿A qué equipo lo duplico?</h3>
            <p style={{ fontSize: 12, color: '#6b7280', margin: '0 0 16px' }}>Se creará una copia propia (con sus ejercicios) que podrás editar sin afectar a la original.</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {teams.map(t => (
                <button key={t.id} onClick={() => duplicateSessionTo(t.id)} disabled={duplicating} style={{
                  padding: '11px 14px', borderRadius: 10, border: '1.5px solid #ede9fe', background: '#f5f3ff',
                  color: '#5b21b6', fontWeight: 700, fontSize: 13, cursor: 'pointer', textAlign: 'left',
                }}>{t.name}</button>
              ))}
            </div>
            <button onClick={() => setShowTeamPicker(false)} style={{ marginTop: 14, width: '100%', padding: 10, borderRadius: 10, border: '1.5px solid #e2e8f0', background: '#fff', color: '#334155', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Cancelar</button>
          </div>
        </div>
        </ModalPortal>
      )}

    </div>
  )
}

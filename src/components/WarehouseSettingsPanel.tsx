import { useEffect, useState, type FormEvent } from 'react'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  createWarehouse,
  deleteWarehouse,
  fetchWarehouses,
  settingsCodeFromName,
  updateWarehouse,
  type Warehouse,
  type WarehouseKind,
} from '@/lib/companySettings'
import { IconButton } from '@/components/IconButton'

const KIND_LABEL: Record<WarehouseKind, string> = {
  store: 'Tienda virtual',
  physical: 'Bodega física / presencial',
  transit: 'Tránsito',
  damaged: 'Dañado',
  reserved: 'Reservado',
}

const emptyForm = {
  name: '',
  code: '',
  kind: 'physical' as WarehouseKind,
  mapsToStore: false,
  isActive: true,
}

export function WarehouseSettingsPanel() {
  const [rows, setRows] = useState<Warehouse[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setRows(await fetchWarehouses())
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  function resetForm() {
    setEditingId(null)
    setForm(emptyForm)
  }

  function startEdit(row: Warehouse) {
    setEditingId(row.id)
    setForm({
      name: row.name,
      code: row.code,
      kind: (row.kind as WarehouseKind) || 'physical',
      mapsToStore: row.maps_to_store,
      isActive: row.is_active,
    })
    setError(null)
    setSuccess(null)
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) {
      setError('El nombre de la bodega es obligatorio.')
      return
    }
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      if (editingId) {
        await updateWarehouse(editingId, {
          name: form.name,
          code: form.code || settingsCodeFromName(form.name),
          kind: form.kind,
          mapsToStore: form.mapsToStore,
          isActive: form.isActive,
        })
        setSuccess('Bodega actualizada.')
      } else {
        await createWarehouse({
          name: form.name,
          code: form.code,
          kind: form.kind,
          mapsToStore: form.mapsToStore,
        })
        setSuccess('Bodega creada.')
      }
      resetForm()
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(row: Warehouse) {
    if (row.code === 'TIENDA_ONLINE') {
      setError('La tienda virtual no se elimina: es la vitrina online.')
      return
    }
    if (!window.confirm(`¿Eliminar la bodega “${row.name}”?`)) return
    setError(null)
    setSuccess(null)
    try {
      const result = await deleteWarehouse(row.id)
      setSuccess(
        result === 'deleted'
          ? 'Bodega eliminada.'
          : 'La bodega tiene historial: se desactivó en lugar de borrarla.'
      )
      if (editingId === row.id) resetForm()
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    }
  }

  if (loading) return <p>Cargando bodegas…</p>

  return (
    <div>
      {error && <p className="error-text admin-alert">{error}</p>}
      {success && <p className="success-text admin-alert">{success}</p>}

      <form className="admin-form admin-form-wide" onSubmit={handleSave}>
        <h2>{editingId ? 'Editar bodega' : 'Nueva bodega'}</h2>
        <p className="muted small">
          Una bodega física no aparece en la tienda online. Úsala para mercancía que solo se vende
          presencial. No se vende desde tránsito ni dañado.
        </p>
        <label>
          Nombre
          <input
            value={form.name}
            onChange={(e) => {
              const name = e.target.value
              setForm((f) => ({
                ...f,
                name,
                code: editingId ? f.code : settingsCodeFromName(name),
              }))
            }}
            required
            placeholder="Ej. Bodega local Facatativá"
          />
        </label>
        <label>
          Código
          <input
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            placeholder="Se arma solo con el nombre"
          />
        </label>
        <label>
          Tipo
          <select
            value={form.kind}
            onChange={(e) =>
              setForm({ ...form, kind: e.target.value as WarehouseKind, mapsToStore: false })
            }
          >
            {(Object.keys(KIND_LABEL) as WarehouseKind[]).map((kind) => (
              <option key={kind} value={kind}>
                {KIND_LABEL[kind]}
              </option>
            ))}
          </select>
        </label>
        {form.kind === 'store' && (
          <label className="admin-check">
            <input
              type="checkbox"
              checked={form.mapsToStore}
              onChange={(e) => setForm({ ...form, mapsToStore: e.target.checked })}
            />
            Es la vitrina de la tienda online
          </label>
        )}
        {editingId && (
          <label className="admin-check">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            />
            Activa
          </label>
        )}
        <div className="form-actions">
          <IconButton
            type="submit"
            icon={editingId ? 'save' : 'plus'}
            variant="primary"
            label={saving ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Crear bodega'}
            busy={saving}
            disabled={saving}
          />
          {editingId && (
            <IconButton icon="cancel" label="Cancelar" onClick={resetForm} />
          )}
        </div>
      </form>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Código</th>
              <th>Nombre</th>
              <th>Tipo</th>
              <th>Online</th>
              <th>Estado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((w) => (
              <tr key={w.id} className={w.is_active ? undefined : 'muted'}>
                <td>{w.code}</td>
                <td>{w.name}</td>
                <td>{KIND_LABEL[w.kind as WarehouseKind] ?? w.kind}</td>
                <td>{w.maps_to_store ? 'Sí' : 'No'}</td>
                <td>{w.is_active ? 'Activa' : 'Inactiva'}</td>
                <td className="admin-card-actions">
                  <IconButton icon="edit" label={`Editar ${w.name}`} onClick={() => startEdit(w)} />
                  <IconButton
                    icon="trash"
                    variant="danger"
                    label={`Eliminar ${w.name}`}
                    onClick={() => handleDelete(w)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

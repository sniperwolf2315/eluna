import { useEffect, useState, type FormEvent } from 'react'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  createWarehouse,
  deleteWarehouse,
  fetchWarehouses,
  settingsCodeFromName,
  updateWarehouse,
  warehouseAcceptsVendors,
  type Warehouse,
  type WarehouseKind,
} from '@/lib/companySettings'
import { fetchVendorsForAdmin, type VendorListItem } from '@/lib/vendorWallet'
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
  servesAsCatalog: false,
  isActive: true,
  vendorIds: [] as string[],
}

function vendorLabel(vendor: VendorListItem): string {
  return vendor.full_name?.trim() || vendor.email
}

export function WarehouseSettingsPanel() {
  const [rows, setRows] = useState<Warehouse[]>([])
  const [vendors, setVendors] = useState<VendorListItem[]>([])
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
      const [warehouses, vendorRows] = await Promise.all([fetchWarehouses(), fetchVendorsForAdmin()])
      setRows(warehouses)
      setVendors(vendorRows)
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
      servesAsCatalog: row.serves_as_catalog,
      isActive: row.is_active,
      vendorIds: row.vendor_ids,
    })
    setError(null)
    setSuccess(null)
  }

  function toggleVendor(vendorId: string, checked: boolean) {
    setForm((prev) => ({
      ...prev,
      vendorIds: checked
        ? [...new Set([...prev.vendorIds, vendorId])]
        : prev.vendorIds.filter((id) => id !== vendorId),
    }))
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) {
      setError('El nombre de la bodega es obligatorio.')
      return
    }
    if (warehouseAcceptsVendors({ is_active: true, maps_to_store: form.mapsToStore, kind: form.kind }) && form.servesAsCatalog && form.vendorIds.length === 0) {
      setError('Marca al menos un vendedor para que vea este catálogo, o desmarca «Es catálogo para vendedores».')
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
          servesAsCatalog: form.servesAsCatalog,
          isActive: form.isActive,
          vendorIds: form.vendorIds,
        })
        setSuccess('Bodega actualizada.')
      } else {
        await createWarehouse({
          name: form.name,
          code: form.code,
          kind: form.kind,
          mapsToStore: form.mapsToStore,
          servesAsCatalog: form.servesAsCatalog,
          vendorIds: form.vendorIds,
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

  const catalogForm = warehouseAcceptsVendors({
    is_active: true,
    maps_to_store: form.kind === 'store' ? form.mapsToStore : false,
    kind: form.kind,
  })
  const vendorNames = (ids: string[]) =>
    ids
      .map((id) => vendors.find((v) => v.vendor_id === id))
      .filter(Boolean)
      .map((v) => vendorLabel(v as VendorListItem))

  return (
    <div>
      {error && <p className="error-text admin-alert">{error}</p>}
      {success && <p className="success-text admin-alert">{success}</p>}

      <form className="admin-form admin-form-wide" onSubmit={handleSave}>
        <h2>{editingId ? 'Editar bodega' : 'Nueva bodega'}</h2>
        <p className="muted small">
          Una bodega concreta (por nombre) puede ser catálogo. Tilda los vendedores que la ven.
          La tienda online, tránsito y dañado no se asignan.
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
            onChange={(e) => {
              const kind = e.target.value as WarehouseKind
              const mapsToStore = kind === 'store' ? form.mapsToStore : false
              const accepts = warehouseAcceptsVendors({
                is_active: true,
                maps_to_store: mapsToStore,
                kind,
              })
              setForm({
                ...form,
                kind,
                mapsToStore: false,
                servesAsCatalog: accepts ? form.servesAsCatalog : false,
                vendorIds: accepts ? form.vendorIds : [],
              })
            }}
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
        {catalogForm && (
          <>
            <label className="admin-check">
              <input
                type="checkbox"
                checked={form.servesAsCatalog}
                onChange={(e) =>
                  setForm({
                    ...form,
                    servesAsCatalog: e.target.checked,
                    vendorIds: e.target.checked ? form.vendorIds : [],
                  })
                }
              />
              Es catálogo para vendedores
            </label>
            {form.servesAsCatalog && (
              <fieldset className="warehouse-vendor-fieldset">
                <legend>Vendedores que ven este catálogo</legend>
                {vendors.length === 0 ? (
                  <p className="muted small">
                    No hay vendedores. Créalos en Usuarios y marca «Vendedor».
                  </p>
                ) : (
                  <div className="warehouse-vendor-list">
                    {vendors.map((vendor) => (
                      <label key={vendor.vendor_id} className="admin-check">
                        <input
                          type="checkbox"
                          checked={form.vendorIds.includes(vendor.vendor_id)}
                          onChange={(e) => toggleVendor(vendor.vendor_id, e.target.checked)}
                        />
                        {vendorLabel(vendor)}
                        <span className="muted small">{vendor.email}</span>
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
            )}
          </>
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
              <th>Catálogo</th>
              <th>Vendedores</th>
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
                <td>{w.serves_as_catalog ? 'Sí' : 'No'}</td>
                <td>
                  {w.serves_as_catalog
                    ? vendorNames(w.vendor_ids).join(', ') || 'Ninguno'
                    : '—'}
                </td>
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

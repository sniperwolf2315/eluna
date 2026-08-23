import { useEffect, useState, type FormEvent } from 'react'
import { formatPrice, MIN_COP, parseOptionalCop } from '@/lib/format'
import { formatSupabaseError } from '@/lib/supabaseError'
import {
  createFinancialAccount,
  createPaymentMethod,
  deleteFinancialAccount,
  deletePaymentMethod,
  fetchFinancialAccounts,
  fetchPaymentMethods,
  fetchTreasuryBalances,
  settingsCodeFromName,
  updateFinancialAccount,
  updatePaymentMethod,
  type FinancialAccount,
  type FinancialAccountKind,
  type PaymentMethod,
  type TreasuryBalance,
} from '@/lib/companySettings'
import { IconButton } from '@/components/IconButton'

const KIND_LABEL: Record<FinancialAccountKind, string> = {
  cash: 'Caja / efectivo',
  bank: 'Cuenta bancaria',
  wallet: 'Billetera (Nequi, Daviplata…)',
  gateway: 'Pasarela (Wompi…)',
  other: 'Otra',
}

const emptyAccount = {
  name: '',
  code: '',
  kind: 'bank' as FinancialAccountKind,
  opening: '',
  isActive: true,
}

const emptyMethod = {
  name: '',
  code: '',
  accountId: '',
  isCredit: false,
  sortOrder: '10',
  isActive: true,
}

export function TreasurySettingsPanel() {
  const [accounts, setAccounts] = useState<FinancialAccount[]>([])
  const [methods, setMethods] = useState<PaymentMethod[]>([])
  const [treasury, setTreasury] = useState<TreasuryBalance[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null)
  const [editingMethodId, setEditingMethodId] = useState<string | null>(null)
  const [accountForm, setAccountForm] = useState(emptyAccount)
  const [methodForm, setMethodForm] = useState(emptyMethod)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const [acc, pm, tre] = await Promise.all([
        fetchFinancialAccounts(),
        fetchPaymentMethods(),
        fetchTreasuryBalances().catch(() => [] as TreasuryBalance[]),
      ])
      setAccounts(acc)
      setMethods(pm)
      setTreasury(tre)
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  function resetAccount() {
    setEditingAccountId(null)
    setAccountForm(emptyAccount)
  }

  function resetMethod() {
    setEditingMethodId(null)
    setMethodForm(emptyMethod)
  }

  function startEditAccount(row: FinancialAccount) {
    setEditingAccountId(row.id)
    setAccountForm({
      name: row.name,
      code: row.code,
      kind: row.kind,
      opening: row.opening_balance ? String(row.opening_balance) : '',
      isActive: row.is_active,
    })
    setError(null)
    setSuccess(null)
  }

  function startEditMethod(row: PaymentMethod) {
    setEditingMethodId(row.id)
    setMethodForm({
      name: row.name,
      code: row.code,
      accountId: row.financial_account_id ?? '',
      isCredit: row.is_credit,
      sortOrder: String(row.sort_order),
      isActive: row.is_active,
    })
    setError(null)
    setSuccess(null)
  }

  function parseOpening(): number {
    const raw = accountForm.opening.trim()
    if (!raw) return 0
    const amount = parseOptionalCop(raw)
    if (amount == null) return Number.NaN
    if (amount < MIN_COP && amount !== 0) return Number.NaN
    return amount
  }

  async function handleSaveAccount(e: FormEvent) {
    e.preventDefault()
    const opening = parseOpening()
    if (!accountForm.name.trim()) {
      setError('El nombre de la cuenta es obligatorio.')
      return
    }
    if (!Number.isFinite(opening)) {
      setError(`El saldo inicial mínimo es ${formatPrice(MIN_COP)} (o cero).`)
      return
    }
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      if (editingAccountId) {
        await updateFinancialAccount(editingAccountId, {
          name: accountForm.name,
          code: accountForm.code || settingsCodeFromName(accountForm.name),
          kind: accountForm.kind,
          openingBalance: opening,
          isActive: accountForm.isActive,
        })
        setSuccess('Cuenta actualizada.')
      } else {
        await createFinancialAccount({
          name: accountForm.name,
          code: accountForm.code,
          kind: accountForm.kind,
          openingBalance: opening,
        })
        setSuccess('Cuenta creada.')
      }
      resetAccount()
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteAccount(row: FinancialAccount) {
    if (!window.confirm(`¿Eliminar la cuenta “${row.name}”?`)) return
    setError(null)
    setSuccess(null)
    try {
      const result = await deleteFinancialAccount(row.id)
      setSuccess(
        result === 'deleted'
          ? 'Cuenta eliminada.'
          : 'La cuenta tiene movimientos: se desactivó para no perder el historial.'
      )
      if (editingAccountId === row.id) resetAccount()
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    }
  }

  async function handleSaveMethod(e: FormEvent) {
    e.preventDefault()
    if (!methodForm.name.trim()) {
      setError('El nombre del medio de pago es obligatorio.')
      return
    }
    if (!methodForm.isCredit && !methodForm.accountId) {
      setError('Elige la cuenta donde cae este medio, o márcalo como crédito.')
      return
    }
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const sortOrder = Number.parseInt(methodForm.sortOrder, 10)
      if (editingMethodId) {
        await updatePaymentMethod(editingMethodId, {
          name: methodForm.name,
          code: methodForm.code || settingsCodeFromName(methodForm.name).toLowerCase(),
          financialAccountId: methodForm.accountId || null,
          isCredit: methodForm.isCredit,
          isActive: methodForm.isActive,
          sortOrder: Number.isFinite(sortOrder) ? sortOrder : 10,
        })
        setSuccess('Medio de pago actualizado.')
      } else {
        await createPaymentMethod({
          name: methodForm.name,
          code: methodForm.code,
          financialAccountId: methodForm.accountId || null,
          isCredit: methodForm.isCredit,
          sortOrder: Number.isFinite(sortOrder) ? sortOrder : methods.length + 1,
        })
        setSuccess('Medio de pago creado.')
      }
      resetMethod()
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteMethod(row: PaymentMethod) {
    if (!window.confirm(`¿Eliminar el medio “${row.name}”?`)) return
    setError(null)
    setSuccess(null)
    try {
      const result = await deletePaymentMethod(row.id)
      setSuccess(
        result === 'deleted'
          ? 'Medio de pago eliminado.'
          : 'El medio tiene historial: se desactivó en lugar de borrarlo.'
      )
      if (editingMethodId === row.id) resetMethod()
      await load()
    } catch (err) {
      setError(formatSupabaseError(err))
    }
  }

  if (loading) return <p>Cargando tesorería…</p>

  return (
    <div>
      {error && <p className="error-text admin-alert">{error}</p>}
      {success && <p className="success-text admin-alert">{success}</p>}

      <form className="admin-form admin-form-wide" onSubmit={handleSaveAccount}>
        <h2>{editingAccountId ? 'Editar cuenta' : 'Nueva cuenta (caja, banco, billetera)'}</h2>
        <label>
          Nombre
          <input
            value={accountForm.name}
            onChange={(e) => {
              const name = e.target.value
              setAccountForm((f) => ({
                ...f,
                name,
                code: editingAccountId ? f.code : settingsCodeFromName(name),
              }))
            }}
            required
            placeholder="Ej. Bancolombia ahorros"
          />
        </label>
        <div className="admin-form-row">
          <label>
            Código
            <input
              value={accountForm.code}
              onChange={(e) => setAccountForm({ ...accountForm, code: e.target.value.toUpperCase() })}
            />
          </label>
          <label>
            Tipo
            <select
              value={accountForm.kind}
              onChange={(e) =>
                setAccountForm({ ...accountForm, kind: e.target.value as FinancialAccountKind })
              }
            >
              {(Object.keys(KIND_LABEL) as FinancialAccountKind[]).map((kind) => (
                <option key={kind} value={kind}>
                  {KIND_LABEL[kind]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Saldo inicial
          <input
            inputMode="numeric"
            value={accountForm.opening}
            onChange={(e) => setAccountForm({ ...accountForm, opening: e.target.value })}
            placeholder="0"
          />
        </label>
        {editingAccountId && (
          <label className="admin-check">
            <input
              type="checkbox"
              checked={accountForm.isActive}
              onChange={(e) => setAccountForm({ ...accountForm, isActive: e.target.checked })}
            />
            Activa
          </label>
        )}
        <div className="form-actions">
          <IconButton
            type="submit"
            icon={editingAccountId ? 'save' : 'plus'}
            variant="primary"
            label={saving ? 'Guardando…' : editingAccountId ? 'Guardar cuenta' : 'Crear cuenta'}
            busy={saving}
            disabled={saving}
          />
          {editingAccountId && (
            <IconButton icon="cancel" label="Cancelar" onClick={resetAccount} />
          )}
        </div>
      </form>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Cuenta</th>
              <th>Tipo</th>
              <th>Saldo inicial</th>
              <th>Saldo actual</th>
              <th>Estado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id} className={a.is_active ? undefined : 'muted'}>
                <td>
                  {a.name}
                  <div className="muted small">{a.code}</div>
                </td>
                <td>{KIND_LABEL[a.kind] ?? a.kind}</td>
                <td>{formatPrice(a.opening_balance)}</td>
                <td>
                  {formatPrice(treasury.find((t) => t.id === a.id)?.balance ?? a.opening_balance)}
                </td>
                <td>{a.is_active ? 'Activa' : 'Inactiva'}</td>
                <td className="admin-card-actions">
                  <IconButton
                    icon="edit"
                    label={`Editar ${a.name}`}
                    onClick={() => startEditAccount(a)}
                  />
                  <IconButton
                    icon="trash"
                    variant="danger"
                    label={`Eliminar ${a.name}`}
                    onClick={() => handleDeleteAccount(a)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form className="admin-form admin-form-wide" onSubmit={handleSaveMethod}>
        <h2>{editingMethodId ? 'Editar medio de pago' : 'Nuevo medio de pago'}</h2>
        <p className="muted small">
          Cada medio cae en una cuenta (efectivo → caja, transferencia → banco). El crédito no mueve
          caja hasta el abono.
        </p>
        <label>
          Nombre
          <input
            value={methodForm.name}
            onChange={(e) => {
              const name = e.target.value
              setMethodForm((f) => ({
                ...f,
                name,
                code: editingMethodId ? f.code : settingsCodeFromName(name).toLowerCase(),
              }))
            }}
            required
            placeholder="Ej. Transferencia Bancolombia"
          />
        </label>
        <div className="admin-form-row">
          <label>
            Código
            <input
              value={methodForm.code}
              onChange={(e) => setMethodForm({ ...methodForm, code: e.target.value.toLowerCase() })}
            />
          </label>
          <label>
            Orden
            <input
              inputMode="numeric"
              value={methodForm.sortOrder}
              onChange={(e) => setMethodForm({ ...methodForm, sortOrder: e.target.value })}
            />
          </label>
        </div>
        <label className="admin-check">
          <input
            type="checkbox"
            checked={methodForm.isCredit}
            onChange={(e) => setMethodForm({ ...methodForm, isCredit: e.target.checked })}
          />
          Es crédito / cartera (no entra a caja)
        </label>
        {!methodForm.isCredit && (
          <label>
            Cuenta destino
            <select
              value={methodForm.accountId}
              onChange={(e) => setMethodForm({ ...methodForm, accountId: e.target.value })}
              required
            >
              <option value="">Selecciona una cuenta</option>
              {accounts
                .filter((a) => a.is_active)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        {editingMethodId && (
          <label className="admin-check">
            <input
              type="checkbox"
              checked={methodForm.isActive}
              onChange={(e) => setMethodForm({ ...methodForm, isActive: e.target.checked })}
            />
            Activo
          </label>
        )}
        <div className="form-actions">
          <IconButton
            type="submit"
            icon={editingMethodId ? 'save' : 'plus'}
            variant="primary"
            label={
              saving ? 'Guardando…' : editingMethodId ? 'Guardar medio' : 'Crear medio de pago'
            }
            busy={saving}
            disabled={saving}
          />
          {editingMethodId && (
            <IconButton icon="cancel" label="Cancelar" onClick={resetMethod} />
          )}
        </div>
      </form>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Medio</th>
              <th>Cuenta</th>
              <th>Crédito</th>
              <th>Estado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {methods.map((m) => (
              <tr key={m.id} className={m.is_active ? undefined : 'muted'}>
                <td>
                  {m.name}
                  <div className="muted small">{m.code}</div>
                </td>
                <td>
                  {accounts.find((a) => a.id === m.financial_account_id)?.name ??
                    (m.is_credit ? 'Cartera' : '—')}
                </td>
                <td>{m.is_credit ? 'Sí' : 'No'}</td>
                <td>{m.is_active ? 'Activo' : 'Inactivo'}</td>
                <td className="admin-card-actions">
                  <IconButton
                    icon="edit"
                    label={`Editar ${m.name}`}
                    onClick={() => startEditMethod(m)}
                  />
                  <IconButton
                    icon="trash"
                    variant="danger"
                    label={`Eliminar ${m.name}`}
                    onClick={() => handleDeleteMethod(m)}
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

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatPrice } from '@/lib/format'
import { formatSupabaseError } from '@/lib/supabaseError'
import { fetchVendorSales } from '@/lib/vendorSales'
import {
  fetchVendorWallet,
  ledgerTypeLabel,
  walletStatusLabel,
  type VendorLedgerEntry,
  type VendorWalletAccount,
} from '@/lib/vendorWallet'
import { useAuth } from '@/context/AuthContext'

export function VendorWalletPage() {
  const { isAdmin } = useAuth()
  const [account, setAccount] = useState<VendorWalletAccount | null>(null)
  const [ledger, setLedger] = useState<VendorLedgerEntry[]>([])
  const [salesSummary, setSalesSummary] = useState({ apartados: 0, confirmados: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const [wallet, sales] = await Promise.all([
        fetchVendorWallet(),
        fetchVendorSales(),
      ])
      setAccount(wallet.account)
      setLedger(wallet.ledger)
      setSalesSummary({
        apartados: sales.filter((s) => s.status === 'apartado').length,
        confirmados: sales.filter((s) => s.status === 'confirmado').length,
      })
    } catch (err) {
      setError(formatSupabaseError(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const statusClass =
    account && account.balance_owed <= 0
      ? 'tag-ok'
      : account?.credit_limit != null &&
          account.balance_owed > account.credit_limit
        ? 'tag-warn'
        : 'tag-info'

  return (
    <div>
      <div className="section-header">
        <h1>{isAdmin ? 'Cartera vendedor' : 'Mi cartera'}</h1>
        {!isAdmin && (
          <Link to="/admin/inventario" className="btn btn-ghost">
            Mi inventario
          </Link>
        )}
      </div>

      <p className="muted">
        Historial de asignaciones, cargos fuera de catálogo, abonos y saldo pendiente con Eluna.
        Cada movimiento muestra el monto y el motivo registrado por administración.
      </p>

      {error && <p className="error-text admin-alert">{error}</p>}
      {loading && <p className="muted">Cargando…</p>}

      {account && (
        <>
          <div className="admin-card admin-wallet-summary">
            <div>
              <p className="muted small">Saldo pendiente</p>
              <p className="admin-wallet-balance">{formatPrice(account.balance_owed)}</p>
            </div>
            <div>
              <p className="muted small">Estado</p>
              <span className={`tag ${statusClass}`}>{walletStatusLabel(account)}</span>
            </div>
            {account.credit_limit != null && (
              <div>
                <p className="muted small">Límite de crédito</p>
                <strong>{formatPrice(account.credit_limit)}</strong>
              </div>
            )}
            <div>
              <p className="muted small">Ventas</p>
              <strong>
                {salesSummary.confirmados} confirmadas · {salesSummary.apartados} apartados
              </strong>
            </div>
          </div>

          <h2>Movimientos</h2>
          {ledger.length === 0 ? (
            <p className="muted">Sin movimientos registrados.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Tipo</th>
                    <th>Descripción</th>
                    <th>Monto</th>
                    <th>Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((entry) => (
                    <tr key={entry.id}>
                      <td>{new Date(entry.created_at).toLocaleString('es-CO')}</td>
                      <td>{ledgerTypeLabel(entry.entry_type)}</td>
                      <td>{entry.description ?? '—'}</td>
                      <td className={entry.amount < 0 ? 'text-ok' : ''}>
                        {entry.amount < 0 ? '−' : '+'}
                        {formatPrice(Math.abs(entry.amount))}
                      </td>
                      <td>{formatPrice(entry.balance_after)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="muted small" style={{ marginTop: '1rem' }}>
            <Link to="/admin/apartados">Ver mis apartados y ventas →</Link>
          </p>
        </>
      )}
    </div>
  )
}

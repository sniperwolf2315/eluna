import { supabase } from '@/lib/supabase'

export type VendorLedgerType = 'asignacion' | 'venta' | 'abono' | 'ajuste'

export interface VendorListItem {
  vendor_id: string
  email: string
  full_name: string | null
  phone: string | null
  balance_owed: number
  credit_limit: number | null
}

export interface VendorStockLine {
  id: string
  vendor_id: string
  product_id: string
  variant_id: string | null
  quantity: number
  unit_cost: number
  product_name: string
  product_slug: string
  size_label: string
  color_label: string
  image_url: string | null
}

export interface VendorLedgerEntry {
  id: string
  entry_type: VendorLedgerType
  amount: number
  balance_after: number
  description: string | null
  reference_id: string | null
  created_at: string
}

export interface VendorWalletAccount {
  vendor_id: string
  balance_owed: number
  credit_limit: number | null
  notes: string | null
  is_current: boolean
  vendor_name: string | null
  vendor_email: string
}

export interface VendorWallet {
  account: VendorWalletAccount
  ledger: VendorLedgerEntry[]
}

function walletErrorMessage(err: unknown): string | null {
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: string }).message)
      : String(err)
  if (msg.includes('credit_limit_exceeded')) {
    return 'El vendedor superaría su límite de crédito.'
  }
  if (msg.includes('payment_exceeds_balance')) {
    return 'El abono supera la deuda actual.'
  }
  if (msg.includes('insufficient_vendor_stock')) {
    return 'No tienes unidades asignadas suficientes de ese producto.'
  }
  if (msg.includes('not_a_vendor')) {
    return 'El usuario seleccionado no es vendedor.'
  }
  if (msg.includes('vendor_required')) {
    return 'Selecciona un vendedor.'
  }
  if (msg.includes('description_required')) {
    return 'Indica el motivo del cargo.'
  }
  if (msg.includes('ledger_entry_not_found')) {
    return 'Movimiento no encontrado.'
  }
  return null
}

export function ledgerTypeLabel(type: VendorLedgerType): string {
  switch (type) {
    case 'asignacion':
      return 'Asignación'
    case 'venta':
      return 'Venta'
    case 'abono':
      return 'Abono'
    case 'ajuste':
      return 'Ajuste'
  }
}

export function walletStatusLabel(account: VendorWalletAccount): string {
  if (account.balance_owed <= 0) return 'Al día'
  if (
    account.credit_limit != null &&
    account.balance_owed > account.credit_limit
  ) {
    return 'Sobre límite de crédito'
  }
  return 'Saldo pendiente'
}

export async function fetchVendorsForAdmin(): Promise<VendorListItem[]> {
  const { data, error } = await supabase.rpc('get_vendors_for_admin')
  if (error) throw error
  return (data ?? []) as VendorListItem[]
}

export async function fetchVendorStock(vendorId?: string): Promise<VendorStockLine[]> {
  const { data, error } = await supabase.rpc('get_vendor_stock_for_staff', {
    p_vendor_id: vendorId ?? null,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
  return (data ?? []) as VendorStockLine[]
}

export async function fetchVendorWallet(
  vendorId?: string,
  limit = 100
): Promise<VendorWallet> {
  const { data, error } = await supabase.rpc('get_vendor_wallet_for_staff', {
    p_vendor_id: vendorId ?? null,
    p_limit: limit,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
  return data as VendorWallet
}

export async function assignVendorStock(input: {
  vendorId: string
  productId: string
  variantId: string | null
  quantity: number
  notes?: string
}): Promise<void> {
  const { error } = await supabase.rpc('assign_vendor_stock', {
    p_vendor_id: input.vendorId,
    p_product_id: input.productId,
    p_variant_id: input.variantId,
    p_quantity: input.quantity,
    p_notes: input.notes ?? null,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
}

export async function recordVendorPayment(input: {
  vendorId: string
  amount: number
  notes?: string
}): Promise<void> {
  const { error } = await supabase.rpc('record_vendor_payment', {
    p_vendor_id: input.vendorId,
    p_amount: input.amount,
    p_notes: input.notes ?? null,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
}

export async function updateVendorCreditLimit(input: {
  vendorId: string
  creditLimit: number | null
  notes?: string
}): Promise<void> {
  const { error } = await supabase.rpc('update_vendor_credit_limit', {
    p_vendor_id: input.vendorId,
    p_credit_limit: input.creditLimit,
    p_notes: input.notes ?? null,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
}

export async function assignVendorCustomCharge(input: {
  vendorId: string
  amount: number
  description: string
}): Promise<void> {
  const { error } = await supabase.rpc('assign_vendor_custom_charge', {
    p_vendor_id: input.vendorId,
    p_amount: input.amount,
    p_description: input.description,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
}

export async function updateVendorLedgerEntry(input: {
  ledgerId: string
  description?: string
  amount?: number
}): Promise<void> {
  const { error } = await supabase.rpc('update_vendor_ledger_entry', {
    p_ledger_id: input.ledgerId,
    p_description: input.description ?? null,
    p_amount: input.amount ?? null,
  })
  if (error) throw new Error(walletErrorMessage(error) ?? error.message)
}

export interface VendorAccountingLedgerEntry {
  id: string
  vendor_id: string
  vendor_name: string
  vendor_email: string
  entry_type: VendorLedgerType
  amount: number
  balance_after: number
  description: string | null
  created_at: string
}

export async function fetchVendorLedgerForAccounting(input: {
  from?: string
  to?: string
  vendorId?: string | null
}): Promise<VendorAccountingLedgerEntry[]> {
  const { data, error } = await supabase.rpc('get_vendor_ledger_for_accounting', {
    p_from: input.from ?? null,
    p_to: input.to ?? null,
    p_vendor_id: input.vendorId ?? null,
  })
  if (error) throw error
  return (data ?? []) as VendorAccountingLedgerEntry[]
}

/** Filtra movimientos de cartera por día local (YYYY-MM-DD). */
export function filterLedgerByDay(
  ledger: VendorLedgerEntry[],
  dayIso: string
): VendorLedgerEntry[] {
  return ledger.filter((entry) => {
    const local = new Date(entry.created_at)
    const y = local.getFullYear()
    const m = String(local.getMonth() + 1).padStart(2, '0')
    const d = String(local.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}` === dayIso
  })
}

export function printVendorBalanceInvoice(input: {
  vendorName: string
  vendorEmail: string
  account: VendorWalletAccount
  stock: VendorStockLine[]
  ledger: VendorLedgerEntry[]
}): void {
  const { vendorName, vendorEmail, account, stock, ledger } = input
  const issuedAt = new Date().toLocaleString('es-CO')
  const stockRows =
    stock.length === 0
      ? '<tr><td colspan="4">Sin inventario asignado</td></tr>'
      : stock
          .map(
            (line) =>
              `<tr>
                <td>${escapeHtml(line.product_name)}</td>
                <td>${escapeHtml([line.size_label, line.color_label].filter(Boolean).join(' / ') || 'Único')}</td>
                <td>${line.quantity}</td>
                <td>${formatCop(line.unit_cost)}</td>
              </tr>`
          )
          .join('')

  const ledgerRows =
    ledger.length === 0
      ? '<tr><td colspan="4">Sin movimientos</td></tr>'
      : ledger
          .slice(0, 40)
          .map(
            (entry) =>
              `<tr>
                <td>${escapeHtml(new Date(entry.created_at).toLocaleString('es-CO'))}</td>
                <td>${escapeHtml(ledgerTypeLabel(entry.entry_type))}</td>
                <td>${escapeHtml(entry.description ?? '—')}</td>
                <td>${entry.amount < 0 ? '−' : '+'}${formatCop(Math.abs(entry.amount))}</td>
              </tr>`
          )
          .join('')

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Estado de cuenta — ${escapeHtml(vendorName)}</title>
  <style>
    body { font-family: Georgia, 'Times New Roman', serif; color: #2d2620; margin: 2rem; }
    h1 { font-size: 1.5rem; margin: 0 0 0.25rem; }
    h2 { font-size: 1.1rem; margin: 1.5rem 0 0.5rem; border-bottom: 1px solid #cfc4b8; padding-bottom: 0.25rem; }
    .muted { color: #6b5e52; font-size: 0.9rem; }
    .summary { display: flex; gap: 2rem; margin: 1rem 0 1.5rem; }
    .summary strong { display: block; font-size: 1.25rem; }
    table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
    th, td { text-align: left; padding: 0.4rem 0.5rem; border-bottom: 1px solid #e6ddd3; }
    th { background: #f4efe8; }
    @media print { body { margin: 0.75rem; } }
  </style>
</head>
<body>
  <h1>Eluna — Estado de cuenta</h1>
  <p class="muted">Emitido: ${escapeHtml(issuedAt)}</p>
  <p><strong>Vendedor:</strong> ${escapeHtml(vendorName)}<br/>
     <span class="muted">${escapeHtml(vendorEmail)}</span></p>
  <div class="summary">
    <div>
      <span class="muted">Saldo pendiente</span>
      <strong>${formatCop(account.balance_owed)}</strong>
    </div>
    <div>
      <span class="muted">Estado</span>
      <strong>${escapeHtml(walletStatusLabel(account))}</strong>
    </div>
    ${
      account.credit_limit != null
        ? `<div><span class="muted">Límite crédito</span><strong>${formatCop(account.credit_limit)}</strong></div>`
        : ''
    }
  </div>
  <h2>Inventario asignado</h2>
  <table>
    <thead><tr><th>Producto</th><th>Variante</th><th>Cant.</th><th>Costo unit.</th></tr></thead>
    <tbody>${stockRows}</tbody>
  </table>
  <h2>Historial de cartera</h2>
  <table>
    <thead><tr><th>Fecha</th><th>Tipo</th><th>Descripción</th><th>Monto</th></tr></thead>
    <tbody>${ledgerRows}</tbody>
  </table>
  <script>window.onload = () => { window.print(); }</script>
</body>
</html>`

  const win = window.open('', '_blank', 'noopener,noreferrer,width=900,height=700')
  if (!win) {
    throw new Error('El navegador bloqueó la ventana de impresión. Permite pop-ups para Eluna.')
  }
  win.document.open()
  win.document.write(html)
  win.document.close()
}

function formatCop(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value)
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}


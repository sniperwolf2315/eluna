import { supabase } from '@/lib/supabase'

export type ExpenseType =
  | 'proveedor'
  | 'envio_entrada'
  | 'envio_pedido'
  | 'inversion_mercancia'
  | 'otro'
export type AccountingGroupBy = 'day' | 'week' | 'month'

export interface AccountingSummary {
  online_sales: number
  retail_cash: number
  retail_credit?: number
  vendor_sales_confirmed?: number
  sales_total?: number
  customer_payments: number
  vendor_payments: number
  collections_total?: number
  supplier_payments?: number
  operating_expenses?: number
  merchandise_investment?: number
  expenses_total: number
  customer_debt: number
  vendor_debt: number
  owed_to_me?: number
  profit_after_costs?: number
}

export interface AccountingSeriesPoint {
  period: string
  total: number
}

export interface BusinessExpense {
  id: string
  expense_type: ExpenseType
  amount: number
  description: string
  expense_date: string
  supplier_id: string | null
  supplier_name: string | null
  order_id: string | null
  created_at: string
}

export interface AccountingReport {
  from: string
  to: string
  summary: AccountingSummary
  expenses_by_type: { expense_type: ExpenseType; total: number }[]
  income_series: AccountingSeriesPoint[]
  expense_series: AccountingSeriesPoint[]
  recent_expenses: BusinessExpense[]
}

export function expenseTypeLabel(type: ExpenseType): string {
  switch (type) {
    case 'proveedor':
      return 'Pago proveedor'
    case 'envio_entrada':
      return 'Envío (recibir productos)'
    case 'envio_pedido':
      return 'Envío (pedidos clientes)'
    case 'inversion_mercancia':
      return 'Inversión en mercancía'
    case 'otro':
      return 'Otro gasto'
  }
}

export async function fetchAccountingReport(input: {
  from?: string
  to?: string
  groupBy?: AccountingGroupBy
}): Promise<AccountingReport> {
  const { data, error } = await supabase.rpc('get_accounting_report', {
    p_from: input.from ?? null,
    p_to: input.to ?? null,
    p_group_by: input.groupBy ?? 'day',
  })
  if (error) throw error
  return data as AccountingReport
}

export async function createBusinessExpense(input: {
  expenseType: ExpenseType
  amount: number
  description: string
  expenseDate: string
  supplierId?: string | null
  orderId?: string | null
}): Promise<void> {
  const { error } = await supabase.rpc('create_business_expense', {
    p_expense_type: input.expenseType,
    p_amount: input.amount,
    p_description: input.description,
    p_expense_date: input.expenseDate,
    p_supplier_id: input.supplierId ?? null,
    p_order_id: input.orderId ?? null,
  })
  if (error) throw error
}

export function totalSales(summary: AccountingSummary): number {
  if (summary.sales_total != null) return summary.sales_total
  return summary.online_sales + summary.retail_cash + (summary.retail_credit ?? 0) + (summary.vendor_sales_confirmed ?? 0)
}

/** Recaudos (abonos). No es lo mismo que ventas. */
export function totalIncome(summary: AccountingSummary): number {
  return (
    summary.online_sales +
    summary.retail_cash +
    summary.customer_payments +
    summary.vendor_payments
  )
}

type ExpenseTypeTotal = { expense_type: ExpenseType; total: number }

function sumExpenseTypes(
  byType: ExpenseTypeTotal[] | undefined,
  types: ExpenseType[]
): number | null {
  if (!byType) return null
  const wanted = new Set(types)
  return byType
    .filter((row) => wanted.has(row.expense_type))
    .reduce((sum, row) => sum + Number(row.total), 0)
}

export function supplierPayments(
  summary: AccountingSummary,
  byType?: ExpenseTypeTotal[]
): number {
  if (summary.supplier_payments != null) return summary.supplier_payments
  const fromTypes = sumExpenseTypes(byType, ['proveedor', 'inversion_mercancia'])
  if (fromTypes != null) return fromTypes
  return summary.merchandise_investment ?? 0
}

export function operatingExpenses(
  summary: AccountingSummary,
  byType?: ExpenseTypeTotal[]
): number {
  if (summary.operating_expenses != null) return summary.operating_expenses
  const fromTypes = sumExpenseTypes(byType, ['envio_entrada', 'envio_pedido', 'otro'])
  if (fromTypes != null) return fromTypes
  return Math.max(0, summary.expenses_total - supplierPayments(summary, byType))
}

export function owedToMe(summary: AccountingSummary): number {
  if (summary.owed_to_me != null) return summary.owed_to_me
  return Number(summary.customer_debt ?? 0) + Number(summary.vendor_debt ?? 0)
}

/** Ventas − pagos a proveedores − gastos del negocio. */
export function netProfit(
  summary: AccountingSummary,
  byType?: ExpenseTypeTotal[]
): number {
  if (summary.profit_after_costs != null) return summary.profit_after_costs
  return (
    totalSales(summary) -
    supplierPayments(summary, byType) -
    operatingExpenses(summary, byType)
  )
}

export type ClosureType = 'weekly' | 'monthly'

export interface ClosurePeriod {
  type: ClosureType
  start: string
  end: string
  label: string
}

export interface ClosurePeriodActivity {
  online_sales: number
  retail_cash: number
  customer_payments: number
  vendor_payments: number
  expenses_total: number
  new_customer_credit: number
  income_total: number
  net_result: number
}

export interface ClosureCarryover {
  has_previous_closure: boolean
  previous_closure_id: string | null
  customer_debt_opening: number
  vendor_debt_opening: number
  note: string
}

export interface VendorPerformanceRow {
  vendor_id: string
  vendor_name: string
  sales_confirmed: number
  sales_apartado: number
  total_confirmed: number
  total_apartado: number
}

export interface ClosureSnapshot {
  period: ClosurePeriod
  carryover: ClosureCarryover
  period_activity: ClosurePeriodActivity
  closing_balances: { customer_debt: number; vendor_debt: number }
  vendor_performance: VendorPerformanceRow[]
  pending_at_period_end: {
    customer_credits: { customer_name: string; pending: number; sale_date: string }[]
    vendor_apartados: { vendor_name: string; total: number; sale_date: string }[]
    carryover_customer_debt: number
    carryover_vendor_debt: number
    note: string
  }
  expenses_by_type: { expense_type: string; total: number }[]
}

export interface ClosureListItem {
  id: string
  closure_type: ClosureType
  period_start: string
  period_end: string
  period_label: string
  created_at: string
  income_total: number
  expenses_total: number
  net_result: number
  customer_debt: number
  vendor_debt: number
}

export interface ClosurePreview {
  period_start: string
  period_end: string
  period_label: string
  already_closed: boolean
  snapshot: ClosureSnapshot
}

/** Último domingo (o hoy si es domingo) — fin de semana para cierre semanal */
export function lastSundayDate(): string {
  const d = new Date()
  const offset = d.getDay()
  d.setDate(d.getDate() - offset)
  return d.toISOString().slice(0, 10)
}

/** Último día del mes indicado (por defecto mes actual) */
export function lastDayOfMonth(ref?: string): string {
  const d = ref ? new Date(ref + 'T12:00:00') : new Date()
  d.setMonth(d.getMonth() + 1, 0)
  return d.toISOString().slice(0, 10)
}

function closureErrorMessage(err: unknown): string | null {
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: string }).message)
      : String(err)
  if (msg.includes('weekly_closure_requires_sunday')) {
    return 'El cierre semanal debe usar un domingo como fecha de fin de semana.'
  }
  if (msg.includes('closure_already_exists')) {
    return 'Ya existe un cierre guardado para ese período.'
  }
  return null
}

export async function previewPeriodClosure(
  type: ClosureType,
  periodEnd?: string
): Promise<ClosurePreview> {
  const { data, error } = await supabase.rpc('preview_period_closure', {
    p_type: type,
    p_period_end: periodEnd ?? null,
  })
  if (error) throw new Error(closureErrorMessage(error) ?? error.message)
  return data as ClosurePreview
}

export async function createPeriodClosure(
  type: ClosureType,
  periodEnd?: string
): Promise<{ id: string; snapshot: ClosureSnapshot; period_label: string }> {
  const { data, error } = await supabase.rpc('create_period_closure', {
    p_type: type,
    p_period_end: periodEnd ?? null,
  })
  if (error) throw new Error(closureErrorMessage(error) ?? error.message)
  return data as {
    id: string
    snapshot: ClosureSnapshot
    period_label: string
  }
}

export async function listPeriodClosures(
  type?: ClosureType,
  limit = 24
): Promise<ClosureListItem[]> {
  const { data, error } = await supabase.rpc('list_period_closures', {
    p_type: type ?? null,
    p_limit: limit,
  })
  if (error) throw error
  return (data ?? []) as ClosureListItem[]
}

export async function getPeriodClosure(id: string): Promise<{
  id: string
  closure_type: ClosureType
  period_label: string
  snapshot: ClosureSnapshot
  created_at: string
}> {
  const { data, error } = await supabase.rpc('get_period_closure', {
    p_closure_id: id,
  })
  if (error) throw error
  return data as {
    id: string
    closure_type: ClosureType
    period_label: string
    snapshot: ClosureSnapshot
    created_at: string
  }
}

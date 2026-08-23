import { supabase } from '@/lib/supabase'

export interface DashboardPeriod {
  from: string
  to: string
  sales: number
  online_sales: number
  retail_cash: number
  retail_credit: number
  vendor_sales: number
  collections: number
  income: number
  supplier_payments: number
  operating_expenses: number
  expenses: number
  cogs: number
  gross_profit: number
  net_profit: number
  profit: number
  cash_overspent: boolean
  tickets: number
}

export interface DashboardProductMargin {
  product_name: string
  quantity: number
  total: number
  cogs: number
  gross: number
  margin_pct: number
}

export interface DashboardPayload {
  as_of: string
  timezone: string
  today: DashboardPeriod
  yesterday: DashboardPeriod
  week: DashboardPeriod
  prev_week: DashboardPeriod
  month: DashboardPeriod
  prev_month: DashboardPeriod
  last_7: DashboardPeriod
  prev_7: DashboardPeriod
  debts: { customer: number; vendor: number }
  stock: { zero_variants: number; low_variants: number }
  daily: DashboardPeriod[]
  weekly: DashboardPeriod[]
  cash_weeks: DashboardPeriod[]
  top_products: DashboardProductMargin[]
}

function num(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function emptyPeriod(): DashboardPeriod {
  return {
    from: '',
    to: '',
    sales: 0,
    online_sales: 0,
    retail_cash: 0,
    retail_credit: 0,
    vendor_sales: 0,
    collections: 0,
    income: 0,
    supplier_payments: 0,
    operating_expenses: 0,
    expenses: 0,
    cogs: 0,
    gross_profit: 0,
    net_profit: 0,
    profit: 0,
    cash_overspent: false,
    tickets: 0,
  }
}

function coercePeriod(period?: DashboardPeriod | null): DashboardPeriod {
  if (!period) return emptyPeriod()
  const sales = num(period.sales)
  const expenses = num(period.expenses)
  const collections = num(period.collections)
  const income = period.income != null ? num(period.income) : sales + collections
  const cogs = num(period.cogs)
  const gross = period.gross_profit != null ? num(period.gross_profit) : sales - cogs
  const net = period.net_profit != null ? num(period.net_profit) : num(period.profit)
  return {
    ...period,
    sales,
    online_sales: num(period.online_sales),
    retail_cash: num(period.retail_cash),
    retail_credit: num(period.retail_credit),
    vendor_sales: num(period.vendor_sales),
    collections,
    income,
    supplier_payments: num(period.supplier_payments),
    operating_expenses: num(period.operating_expenses),
    expenses,
    cogs,
    gross_profit: gross,
    net_profit: net,
    profit: net,
    cash_overspent: Boolean(period.cash_overspent) || expenses > income,
    tickets: num(period.tickets),
  }
}

export async function fetchAdminDashboard(): Promise<DashboardPayload> {
  const { data, error } = await supabase.rpc('get_admin_dashboard')
  if (error) throw error
  const raw = typeof data === 'string' ? JSON.parse(data) : data
  const payload = raw as DashboardPayload
  if (!payload || !payload.today) {
    throw new Error('El servidor no devolvió el dashboard. Aplica la migración admin_dashboard.')
  }
  return {
    ...payload,
    today: coercePeriod(payload.today),
    yesterday: coercePeriod(payload.yesterday),
    week: coercePeriod(payload.week),
    prev_week: coercePeriod(payload.prev_week),
    month: coercePeriod(payload.month),
    prev_month: coercePeriod(payload.prev_month),
    last_7: coercePeriod(payload.last_7),
    prev_7: coercePeriod(payload.prev_7),
    debts: {
      customer: num(payload.debts?.customer),
      vendor: num(payload.debts?.vendor),
    },
    stock: {
      zero_variants: num(payload.stock?.zero_variants),
      low_variants: num(payload.stock?.low_variants),
    },
    daily: (payload.daily ?? []).map(coercePeriod),
    weekly: (payload.weekly ?? []).map(coercePeriod),
    cash_weeks: (payload.cash_weeks ?? []).map(coercePeriod),
    top_products: (payload.top_products ?? []).map((row) => ({
      product_name: row.product_name,
      quantity: num(row.quantity),
      total: num(row.total),
      cogs: num(row.cogs),
      gross: num(row.gross),
      margin_pct: num(row.margin_pct),
    })),
  }
}

export function percentDelta(current: number, previous: number): number | null {
  if (previous === 0 && current === 0) return 0
  if (previous === 0) return current > 0 ? 100 : current < 0 ? -100 : 0
  return ((current - previous) / Math.abs(previous)) * 100
}

export function deltaLabel(current: number, previous: number): string {
  const pct = percentDelta(current, previous)
  if (pct == null) return 'Sin base'
  const abs = Math.abs(pct).toFixed(0)
  if (pct > 0.5) return `+${abs}% vs período anterior`
  if (pct < -0.5) return `−${abs}% vs período anterior`
  return 'Igual al período anterior'
}

export function isCashOverspent(period: DashboardPeriod): boolean {
  return period.cash_overspent || period.expenses > period.income
}

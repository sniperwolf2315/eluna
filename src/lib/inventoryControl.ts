import { supabase } from '@/lib/supabase'

export type InventoryLocation = 'store' | 'vendor' | 'external'

export type InventoryMovementKind =
  | 'traslado'
  | 'compra'
  | 'entrada_inicial'
  | 'venta'
  | 'entrega_vendedor'
  | 'devolucion_vendedor'
  | 'devolucion_cliente'
  | 'devolucion_proveedor'
  | 'ajuste_positivo'
  | 'ajuste_negativo'
  | 'perdida'
  | 'dano'
  | 'obsequio'
  | 'consumo_interno'
  | 'reserva'
  | 'liberacion_reserva'

export interface InventoryVendorStock {
  vendor_id: string
  vendor_name: string
  quantity: number
}

export interface InventoryWarehouse {
  id: string
  code: string
  name: string
  maps_to_store: boolean
  is_active: boolean
}

export interface InventoryWarehouseStock {
  warehouse_id: string
  code: string
  name: string
  maps_to_store: boolean
  quantity: number
}

export interface InventoryOverviewLine {
  product_id: string
  variant_id: string | null
  product_name: string
  size_label: string
  color_label: string
  cost_price?: number | null
  store_quantity: number
  physical_quantity?: number
  vendor_stocks: InventoryVendorStock[]
  warehouse_stocks?: InventoryWarehouseStock[]
  total_quantity: number
}

export interface InventoryOverview {
  vendors: { vendor_id: string; vendor_name: string }[]
  warehouses?: InventoryWarehouse[]
  lines: InventoryOverviewLine[]
}

export interface InventoryValuationWarehouse {
  warehouse_id: string
  code: string
  name: string
  maps_to_store: boolean
  quantity: number
  value: number
}

export interface InventoryValuation {
  warehouses: InventoryValuationWarehouse[]
  vendors: { quantity: number; value: number }
  total_quantity: number
  total_value: number
}

export interface InventoryMovement {
  id: string
  product_id: string
  variant_id: string | null
  quantity: number
  from_location: InventoryLocation
  from_vendor_id: string | null
  to_location: InventoryLocation
  to_vendor_id: string | null
  product_name: string
  size_label: string
  color_label: string
  notes: string | null
  created_at: string
  created_by_name: string | null
  from_vendor_name: string | null
  to_vendor_name: string | null
  movement_kind?: InventoryMovementKind
  unit_cost?: number | null
}

function transferErrorMessage(err: unknown): string | null {
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: string }).message)
      : String(err)
  if (msg.includes('insufficient_stock') || msg.includes('insufficient_vendor_stock')) {
    return 'No hay suficiente stock en el origen seleccionado.'
  }
  if (msg.includes('same_location')) {
    return 'El origen y el destino deben ser diferentes.'
  }
  if (msg.includes('from_vendor_required') || msg.includes('to_vendor_required')) {
    return 'Selecciona el vendedor de origen o destino.'
  }
  if (msg.includes('not_a_vendor')) {
    return 'El usuario seleccionado no es vendedor.'
  }
  return null
}

export function locationLabel(
  location: InventoryLocation,
  vendorName?: string | null
): string {
  if (location === 'store') return 'Tienda virtual'
  if (location === 'external') return 'Fuera (compra, ajuste o baja)'
  return vendorName ? `Vendedor: ${vendorName}` : 'Vendedor'
}

export function movementKindLabel(kind?: InventoryMovementKind | null): string {
  switch (kind) {
    case 'compra':
      return 'Compra'
    case 'entrada_inicial':
      return 'Entrada inicial'
    case 'ajuste_positivo':
      return 'Ajuste (+)'
    case 'ajuste_negativo':
      return 'Ajuste (−)'
    case 'perdida':
      return 'Pérdida'
    case 'dano':
      return 'Daño'
    case 'obsequio':
      return 'Obsequio'
    case 'consumo_interno':
      return 'Consumo interno'
    case 'traslado':
      return 'Traslado'
    default:
      return kind ? kind.replace(/_/g, ' ') : 'Movimiento'
  }
}

export function movementSummary(m: InventoryMovement): string {
  const from = locationLabel(m.from_location, m.from_vendor_name)
  const to = locationLabel(m.to_location, m.to_vendor_name)
  return `${from} → ${to}`
}

export function overviewWarehouses(overview: InventoryOverview): InventoryWarehouse[] {
  if (overview.warehouses && overview.warehouses.length > 0) {
    return overview.warehouses.filter((w) => w.is_active !== false)
  }
  return [
    {
      id: 'store',
      code: 'TIENDA_ONLINE',
      name: 'Tienda virtual',
      maps_to_store: true,
      is_active: true,
    },
  ]
}

export function warehouseQuantityForLine(
  line: InventoryOverviewLine,
  warehouse: Pick<InventoryWarehouse, 'id' | 'maps_to_store'>
): number {
  if (warehouse.maps_to_store) return line.store_quantity
  return line.warehouse_stocks?.find((s) => s.warehouse_id === warehouse.id)?.quantity ?? 0
}

export function vendorQuantityForLine(line: InventoryOverviewLine): number {
  return line.vendor_stocks.reduce((sum, v) => sum + v.quantity, 0)
}

export function lineCostPrice(
  line: InventoryOverviewLine,
  costByProduct?: Map<string, number>
): number {
  const fromLine = Number(line.cost_price)
  if (Number.isFinite(fromLine) && fromLine > 0) return fromLine
  const fromMap = costByProduct?.get(line.product_id)
  return fromMap != null && Number.isFinite(fromMap) && fromMap > 0 ? fromMap : 0
}

export function lineMerchandiseValue(
  line: InventoryOverviewLine,
  costByProduct?: Map<string, number>
): number {
  const cost = lineCostPrice(line, costByProduct)
  return cost > 0 ? cost * line.total_quantity : 0
}

export function summarizeInventoryValuation(
  overview: InventoryOverview,
  costByProduct?: Map<string, number>
): InventoryValuation {
  const warehouses = overviewWarehouses(overview).map((w) => {
    let quantity = 0
    let value = 0
    for (const line of overview.lines) {
      const qty = warehouseQuantityForLine(line, w)
      quantity += qty
      value += qty * lineCostPrice(line, costByProduct)
    }
    return {
      warehouse_id: w.id,
      code: w.code,
      name: w.name,
      maps_to_store: w.maps_to_store,
      quantity,
      value,
    }
  })

  let vendorQty = 0
  let vendorValue = 0
  for (const line of overview.lines) {
    const qty = vendorQuantityForLine(line)
    vendorQty += qty
    vendorValue += qty * lineCostPrice(line, costByProduct)
  }

  return {
    warehouses,
    vendors: { quantity: vendorQty, value: vendorValue },
    total_quantity: warehouses.reduce((sum, w) => sum + w.quantity, 0) + vendorQty,
    total_value: warehouses.reduce((sum, w) => sum + w.value, 0) + vendorValue,
  }
}

export async function fetchInventoryOverview(): Promise<InventoryOverview> {
  const { data, error } = await supabase.rpc('get_inventory_overview')
  if (error) throw error
  return data as InventoryOverview
}

export async function fetchInventoryValuation(): Promise<InventoryValuation> {
  const { data, error } = await supabase.rpc('get_inventory_valuation')
  if (!error && data) return data as InventoryValuation

  const overview = await fetchInventoryOverview()
  const costByProduct = new Map<string, number>()
  const needsCost = overview.lines.some((line) => !(Number(line.cost_price) > 0))
  if (needsCost) {
    const { data: products } = await supabase.from('products').select('id, cost_price').eq('is_active', true)
    for (const product of products ?? []) {
      const cost = Number((product as { cost_price?: number | null }).cost_price)
      if (Number.isFinite(cost) && cost > 0) {
        costByProduct.set((product as { id: string }).id, cost)
      }
    }
  }
  return summarizeInventoryValuation(overview, costByProduct)
}

export async function transferInventory(input: {
  productId: string
  variantId: string | null
  quantity: number
  fromLocation: InventoryLocation
  fromVendorId: string | null
  toLocation: InventoryLocation
  toVendorId: string | null
  notes?: string
}): Promise<string> {
  const { data, error } = await supabase.rpc('transfer_inventory', {
    p_product_id: input.productId,
    p_variant_id: input.variantId,
    p_quantity: input.quantity,
    p_from_location: input.fromLocation,
    p_from_vendor_id: input.fromVendorId,
    p_to_location: input.toLocation,
    p_to_vendor_id: input.toVendorId,
    p_notes: input.notes ?? null,
  })
  if (error) throw new Error(transferErrorMessage(error) ?? error.message)
  return data as string
}

export async function fetchInventoryMovements(
  limit = 50,
  vendorId?: string
): Promise<InventoryMovement[]> {
  const { data, error } = await supabase.rpc('list_inventory_movements', {
    p_limit: limit,
    p_vendor_id: vendorId ?? null,
  })
  if (error) throw error
  return (data ?? []) as InventoryMovement[]
}

export async function applyInventoryEntry(input: {
  kind: InventoryMovementKind
  productId: string
  variantId: string | null
  quantity: number
  location?: 'store' | 'vendor'
  vendorId?: string | null
  unitCost?: number | null
  notes?: string
}): Promise<string> {
  const { data, error } = await supabase.rpc('apply_inventory_entry', {
    p_kind: input.kind,
    p_product_id: input.productId,
    p_variant_id: input.variantId,
    p_quantity: input.quantity,
    p_location: input.location ?? 'store',
    p_vendor_id: input.vendorId ?? null,
    p_unit_cost: input.unitCost ?? null,
    p_notes: input.notes ?? null,
  })
  if (error) throw new Error(transferErrorMessage(error) ?? error.message)
  return data as string
}

export interface KardexRow {
  id: string
  created_at: string
  movement_kind: InventoryMovementKind
  quantity: number
  from_location: InventoryLocation
  to_location: InventoryLocation
  product_name: string
  size_label: string
  color_label: string
  unit_cost: number | null
  notes: string | null
  created_by_name: string | null
  store_delta: number
}

export async function fetchInventoryKardex(
  productId: string,
  variantId: string | null,
  limit = 200
): Promise<KardexRow[]> {
  const { data, error } = await supabase.rpc('get_inventory_kardex', {
    p_product_id: productId,
    p_variant_id: variantId,
    p_limit: limit,
  })
  if (error) throw error
  return (data ?? []) as KardexRow[]
}

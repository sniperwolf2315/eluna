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

export interface InventoryOverviewLine {
  product_id: string
  variant_id: string | null
  product_name: string
  size_label: string
  color_label: string
  store_quantity: number
  vendor_stocks: InventoryVendorStock[]
  total_quantity: number
}

export interface InventoryOverview {
  vendors: { vendor_id: string; vendor_name: string }[]
  lines: InventoryOverviewLine[]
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

export async function fetchInventoryOverview(): Promise<InventoryOverview> {
  const { data, error } = await supabase.rpc('get_inventory_overview')
  if (error) throw error
  return data as InventoryOverview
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

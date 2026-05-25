import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { DEFAULT_STORE_ORIGIN_CITY } from '@/lib/dispatch'
import type { ShippingCartLine } from '@/types/database'

export type ShippingCarrier = 'inter_rapidisimo' | 'otro' | 'recogida'

export interface ShippingEstimate {
  cost: number
  carrier: ShippingCarrier
  label: string
  etaDays: string
  source: 'api' | 'local'
  /** Solo uso interno; no mostrar al cliente */
  originCity?: string
}

function normalizeCity(city: string): string {
  return city
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

const LOCAL_CITIES = new Set(['facatativa'])

const SABANA_BOGOTA = new Set([
  'bogota',
  'soacha',
  'chia',
  'mosquera',
  'funza',
  'madrid',
  'zipacon',
  'cajica',
  'zipaquira',
  'la calera',
  'sopo',
  'cota',
  'sibate',
])

const CUNDINAMARCA_NEAR = new Set([
  'fusagasuga',
  'silvania',
  'pacho',
  'girardot',
  'la mesa',
])

const MAJOR_CITIES = new Set([
  'medellin',
  'cali',
  'barranquilla',
  'bucaramanga',
  'cartagena',
  'pereira',
  'manizales',
])

const RATES = {
  local: 7500,
  sabana: 9500,
  cundinamarca: 11000,
  major: 14000,
  national: 18500,
  remote: 28000,
  extraPerItem: 2500,
  freeFromSubtotal: 250000,
}

type Zone = 'local' | 'sabana' | 'cundinamarca' | 'major' | 'national' | 'remote'

function resolveZone(city: string): Zone {
  const n = normalizeCity(city)
  if (!n) return 'national'
  if (LOCAL_CITIES.has(n) || n.includes('facatativa')) return 'local'
  if (SABANA_BOGOTA.has(n)) return 'sabana'
  if (CUNDINAMARCA_NEAR.has(n)) return 'cundinamarca'
  if (MAJOR_CITIES.has(n)) return 'major'
  if (
    n.includes('san andres') ||
    n.includes('leticia') ||
    n.includes('inirida')
  ) {
    return 'remote'
  }
  return 'national'
}

function zoneEta(zone: Zone): string {
  switch (zone) {
    case 'local':
      return '1-2 días hábiles'
    case 'sabana':
      return '1-3 días hábiles'
    case 'cundinamarca':
      return '2-4 días hábiles'
    case 'major':
      return '2-5 días hábiles'
    case 'remote':
      return '5-10 días hábiles'
    default:
      return '3-6 días hábiles'
  }
}

function zoneLabel(zone: Zone): string {
  const labels: Record<Zone, string> = {
    local: 'Envío local',
    sabana: 'Envío Sabana Centro',
    cundinamarca: 'Envío regional',
    major: 'Envío ciudad principal',
    national: 'Envío nacional',
    remote: 'Envío zona especial',
  }
  return labels[zone]
}

/** Cotización interna desde ciudad origen de tienda (por defecto Facatativá) */
function estimateFromStoreOrigin(
  destinationCity: string,
  storeSubtotal: number,
  storeItemCount: number,
  originCity: string = DEFAULT_STORE_ORIGIN_CITY
): ShippingEstimate {
  if (storeSubtotal >= RATES.freeFromSubtotal) {
    return {
      cost: 0,
      carrier: 'inter_rapidisimo',
      label: 'Envío gratis',
      etaDays: zoneEta('sabana'),
      source: 'local',
      originCity,
    }
  }

  const zone = resolveZone(destinationCity)
  const base = RATES[zone]
  const extra = Math.max(0, storeItemCount - 1) * RATES.extraPerItem

  return {
    cost: base + extra,
    carrier: 'inter_rapidisimo',
    label: zoneLabel(zone),
    etaDays: zoneEta(zone),
    source: 'local',
    originCity,
  }
}

function supplierOnlyEstimate(): ShippingEstimate {
  return {
    cost: 0,
    carrier: 'otro',
    label: 'Envío por proveedor',
    etaDays: 'El proveedor coordinará la entrega',
    source: 'local',
  }
}

function mixedCartEstimate(
  destinationCity: string,
  storeSubtotal: number,
  storeItemCount: number
): ShippingEstimate {
  const storePart = estimateFromStoreOrigin(destinationCity, storeSubtotal, storeItemCount)
  return {
    ...storePart,
    label:
      storePart.cost === 0
        ? 'Envío gratis (productos tienda) · otros por proveedor'
        : `${storePart.label} · otros productos por proveedor`,
  }
}

export async function quoteShipping(
  destinationCity: string,
  cartLines: ShippingCartLine[],
  destinationDepartment?: string
): Promise<ShippingEstimate> {
  const storeLines = cartLines.filter((l) => l.dispatchMode === 'store')
  const supplierLines = cartLines.filter((l) => l.dispatchMode === 'supplier')

  if (storeLines.length === 0) {
    return supplierOnlyEstimate()
  }

  const storeSubtotal = storeLines.reduce((s, l) => s + l.price * l.quantity, 0)
  const storeItemCount = storeLines.reduce((s, l) => s + l.quantity, 0)

  if (supplierLines.length > 0) {
    return mixedCartEstimate(destinationCity, storeSubtotal, storeItemCount)
  }

  const city = destinationCity.trim()
  if (city.length < 2) {
    return {
      cost: 0,
      carrier: 'inter_rapidisimo',
      label: 'Ingresa tu ciudad para calcular envío',
      etaDays: '',
      source: 'local',
      originCity: DEFAULT_STORE_ORIGIN_CITY,
    }
  }

  const useApi = import.meta.env.VITE_USE_SHIPPING_API === 'true'

  if (useApi && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase.functions.invoke('interrapidisimo-quote', {
        body: {
          city,
          department: destinationDepartment?.trim() || undefined,
          subtotal: storeSubtotal,
          itemCount: storeItemCount,
          weightKg: Math.max(1, Math.min(storeItemCount, 10)),
        },
      })

      if (!error && data && typeof data.cost === 'number') {
        return {
          cost: data.cost,
          carrier: 'inter_rapidisimo',
          label: data.label?.replace(/Inter Rapidísimo/gi, '').trim() || 'Envío estimado',
          etaDays: data.etaDays ?? '3-6 días hábiles',
          source: 'api',
          originCity: DEFAULT_STORE_ORIGIN_CITY,
        }
      }
    } catch {
      /* fallback */
    }
  }

  return estimateFromStoreOrigin(city, storeSubtotal, storeItemCount)
}

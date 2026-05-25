/**
 * Estimación de envío (referencia Inter Rapidísimo / zonas Colombia).
 * Sustituir por API oficial cuando tengas credenciales de negocio:
 * https://www.interrapidisimo.com/soluciones-empresariales/
 */

export type ShippingCarrier = 'inter_rapidisimo' | 'otro' | 'recogida'

export interface ShippingEstimate {
  cost: number
  carrier: ShippingCarrier
  label: string
  etaDays: string
}

/** Ciudades principales — tarifa base más baja (simulada) */
const MAJOR_CITIES = new Set(
  [
    'bogota',
    'bogotá',
    'medellin',
    'medellín',
    'cali',
    'barranquilla',
    'bucaramanga',
    'cartagena',
    'pereira',
    'manizales',
  ].map((c) => normalizeCity(c))
)

function normalizeCity(city: string): string {
  return city
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/** Tarifas referencia COP (ajusta en admin o variables de entorno después) */
const RATES = {
  major: 12000,
  national: 18000,
  remote: 25000,
  freeFromSubtotal: 250000,
}

export function estimateShipping(
  city: string,
  subtotal: number,
  itemCount: number
): ShippingEstimate {
  if (subtotal >= RATES.freeFromSubtotal) {
    return {
      cost: 0,
      carrier: 'inter_rapidisimo',
      label: 'Envío gratis (pedido mayor a $250.000)',
      etaDays: '2-5 días hábiles',
    }
  }

  const normalized = normalizeCity(city)
  const extraKg = Math.max(0, itemCount - 1) * 3000
  let base = RATES.national

  if (!normalized) {
    base = RATES.national
  } else if (MAJOR_CITIES.has(normalized)) {
    base = RATES.major
  } else if (
    normalized.includes('san andres') ||
    normalized.includes('leticia') ||
    normalized.includes('inirida')
  ) {
    base = RATES.remote
  }

  return {
    cost: base + extraKg,
    carrier: 'inter_rapidisimo',
    label: 'Envío estimado Inter Rapidísimo',
    etaDays: MAJOR_CITIES.has(normalized) ? '1-3 días hábiles' : '3-6 días hábiles',
  }
}

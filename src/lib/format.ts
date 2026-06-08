/** Monto mínimo en pesos colombianos (sin centavos). */
export const MIN_COP = 50

const copFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

/** Redondea hacia arriba al peso entero más cercano. */
export function roundCopUp(amount: number): number {
  if (!Number.isFinite(amount)) return 0
  return Math.ceil(amount)
}

/**
 * Normaliza un monto COP: redondeo superior y mínimo $50 si el valor es positivo.
 * Cero o negativo devuelve 0.
 */
export function normalizeCop(amount: number): number {
  const rounded = roundCopUp(amount)
  if (rounded <= 0) return 0
  return Math.max(MIN_COP, rounded)
}

export function parseOptionalCop(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const n = Number(trimmed)
  if (!Number.isFinite(n) || n <= 0) return null
  return normalizeCop(n)
}

export function parseRequiredCop(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const n = Number(trimmed)
  if (!Number.isFinite(n) || n <= 0) return null
  const normalized = normalizeCop(n)
  return normalized >= MIN_COP ? normalized : null
}

export function lineTotalCop(unitPrice: number, quantity: number): number {
  return normalizeCop(unitPrice * quantity)
}

export function formatPrice(amount: number): string {
  return copFormatter.format(roundCopUp(amount))
}

export function copAmountHint(): string {
  return `Pesos enteros, mínimo ${formatPrice(MIN_COP)}. Los decimales se redondean hacia arriba.`
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

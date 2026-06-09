import { MIN_COP, normalizeCop, roundCopUp } from '@/lib/format'

/** Margen mayorista sobre precio de compra (+30 %). */
export const WHOLESALE_MARKUP = 0.3

/** Margen venta al público sobre precio de compra (+50 %), antes de comisión Wompi. */
export const RETAIL_MARKUP = 0.5

/** Comisión Wompi: ~2,65 % del monto + $700 COP fijos + IVA 19 % sobre la comisión. */
export const WOMPI_VARIABLE_RATE = 0.0265
export const WOMPI_FIXED_COP = 700
export const WOMPI_IVA_RATE = 0.19

export interface CalculatedPrices {
  costPrice: number
  vendorPrice: number
  publicPrice: number
  retailBase: number
  wompiCommission: number
}

/** Comisión Wompi estimada para un precio de venta (redondeo superior). */
export function wompiCommissionCOP(salePrice: number): number {
  if (!Number.isFinite(salePrice) || salePrice <= 0) return 0
  const feeBeforeIva = salePrice * WOMPI_VARIABLE_RATE + WOMPI_FIXED_COP
  return roundCopUp(feeBeforeIva * (1 + WOMPI_IVA_RATE))
}

/**
 * Precio público: compra + 50 % + comisión Wompi sobre el precio final.
 * Se resuelve el precio final para que la comisión quede incluida (gross-up).
 */
export function calculatePublicPriceFromCost(costPrice: number): number {
  if (!Number.isFinite(costPrice) || costPrice <= 0) return 0
  const retailBase = costPrice * (1 + RETAIL_MARKUP)
  const variableWithIva = WOMPI_VARIABLE_RATE * (1 + WOMPI_IVA_RATE)
  const fixedWithIva = WOMPI_FIXED_COP * (1 + WOMPI_IVA_RATE)
  const grossedUp = (retailBase + fixedWithIva) / (1 - variableWithIva)
  return normalizeCop(grossedUp)
}

/** Precio mayorista: compra + 30 %, redondeo superior. */
export function calculateVendorPriceFromCost(costPrice: number): number {
  if (!Number.isFinite(costPrice) || costPrice <= 0) return 0
  return normalizeCop(costPrice * (1 + WHOLESALE_MARKUP))
}

export function calculatePricesFromCost(costPrice: number): CalculatedPrices {
  const normalizedCost = normalizeCop(costPrice)
  const vendorPrice = calculateVendorPriceFromCost(normalizedCost)
  const publicPrice = calculatePublicPriceFromCost(normalizedCost)
  const retailBase = roundCopUp(normalizedCost * (1 + RETAIL_MARKUP))
  const wompiCommission = wompiCommissionCOP(publicPrice)

  return {
    costPrice: normalizedCost,
    vendorPrice,
    publicPrice,
    retailBase,
    wompiCommission,
  }
}

export function pricingFormulaHint(): string {
  return (
    'Mayorista = compra + 30 %. Público = compra + 50 % + comisión Wompi ' +
    `(~${(WOMPI_VARIABLE_RATE * 100).toFixed(2).replace('.', ',')} % + ${WOMPI_FIXED_COP} COP + IVA). ` +
    `Montos en pesos enteros, mínimo ${MIN_COP}, redondeo superior.`
  )
}

import { MIN_COP, normalizeCop, roundCopUp } from '@/lib/format'
import type { Product } from '@/types/database'

/** Margen mayorista sobre precio de compra (+30 %). */
export const WHOLESALE_MARKUP = 0.3

/** Margen venta al público sobre precio de compra (+60 %), antes de comisión Wompi. */
export const RETAIL_MARKUP = 0.6

/** Descuento precio de oferta sobre el precio público. */
export const OFFER_DISCOUNT = 0.1

/** Comisión Wompi: ~2,65 % del monto + $700 COP fijos + IVA 19 % sobre la comisión. */
export const WOMPI_VARIABLE_RATE = 0.0265
export const WOMPI_FIXED_COP = 700
export const WOMPI_IVA_RATE = 0.19

export interface CalculatedPrices {
  costPrice: number
  vendorPrice: number
  publicPrice: number
  salePrice: number
  retailBase: number
  wompiCommission: number
}

/** Redondeo superior al millar más cercano (ej. 31.837 → 32.000). */
export function roundCopToThousandUp(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  const rounded = Math.ceil(amount / 1000) * 1000
  return Math.max(MIN_COP, rounded)
}

/** Comisión Wompi estimada para un precio de venta (redondeo superior al peso). */
export function wompiCommissionCOP(salePrice: number): number {
  if (!Number.isFinite(salePrice) || salePrice <= 0) return 0
  const feeBeforeIva = salePrice * WOMPI_VARIABLE_RATE + WOMPI_FIXED_COP
  return roundCopUp(feeBeforeIva * (1 + WOMPI_IVA_RATE))
}

/**
 * Precio público: compra + 60 % + comisión Wompi, redondeado al millar superior.
 */
export function calculatePublicPriceFromCost(costPrice: number): number {
  if (!Number.isFinite(costPrice) || costPrice <= 0) return 0
  const retailBase = costPrice * (1 + RETAIL_MARKUP)
  const variableWithIva = WOMPI_VARIABLE_RATE * (1 + WOMPI_IVA_RATE)
  const fixedWithIva = WOMPI_FIXED_COP * (1 + WOMPI_IVA_RATE)
  const grossedUp = (retailBase + fixedWithIva) / (1 - variableWithIva)
  return roundCopToThousandUp(grossedUp)
}

/** Precio de oferta: 10 % menos que el público, redondeado al millar superior. */
export function calculateSalePriceFromPublic(publicPrice: number): number {
  if (!Number.isFinite(publicPrice) || publicPrice <= 0) return 0
  return roundCopToThousandUp(publicPrice * (1 - OFFER_DISCOUNT))
}

/** Precio mayorista: compra + 30 %, redondeo superior al peso. */
export function calculateVendorPriceFromCost(costPrice: number): number {
  if (!Number.isFinite(costPrice) || costPrice <= 0) return 0
  return normalizeCop(costPrice * (1 + WHOLESALE_MARKUP))
}

export function calculatePricesFromCost(costPrice: number): CalculatedPrices {
  const normalizedCost = normalizeCop(costPrice)
  const vendorPrice = calculateVendorPriceFromCost(normalizedCost)
  const publicPrice = calculatePublicPriceFromCost(normalizedCost)
  const salePrice = calculateSalePriceFromPublic(publicPrice)
  const retailBase = roundCopUp(normalizedCost * (1 + RETAIL_MARKUP))
  const wompiCommission = wompiCommissionCOP(publicPrice)

  return {
    costPrice: normalizedCost,
    vendorPrice,
    publicPrice,
    salePrice,
    retailBase,
    wompiCommission,
  }
}

export function getProductDisplayPrice(product: Pick<Product, 'price' | 'sale_price'>): number {
  if (product.sale_price != null && product.sale_price > 0) {
    return product.sale_price
  }
  return product.price
}

export function isProductOnSale(product: Pick<Product, 'price' | 'sale_price'>): boolean {
  return (
    product.sale_price != null &&
    product.sale_price > 0 &&
    product.sale_price < product.price
  )
}

export function pricingFormulaHint(): string {
  return (
    'Mayorista = compra + 30 %. Público = compra + 60 % + comisión Wompi ' +
    `(~${(WOMPI_VARIABLE_RATE * 100).toFixed(2).replace('.', ',')} % + ${WOMPI_FIXED_COP} COP + IVA), ` +
    `redondeado al millar superior (ej. 31.837 → 32.000). Oferta = público − 10 %.`
  )
}

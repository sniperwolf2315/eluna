import { MIN_COP, normalizeCop, roundCopUp } from '@/lib/format'
import type { Product } from '@/types/database'

/** Margen de ELUNA al venderle al vendedor (mayorista) sobre el precio de compra. */
export const WHOLESALE_MARKUP = 0.3

/** Margen del vendedor sobre el precio de compra, para el precio sugerido al público. */
export const VENDOR_SUGGESTED_MARKUP = 0.2

/** Precio tienda / cliente final = compra + 30 % + 20 %. */
export const RETAIL_MARKUP = WHOLESALE_MARKUP + VENDOR_SUGGESTED_MARKUP

/** Descuento precio de oferta sobre el precio público. */
export const OFFER_DISCOUNT = 0.1

/** Comisión Wompi (solo informativa; no se mete en el precio de vitrina). */
export const WOMPI_VARIABLE_RATE = 0.0265
export const WOMPI_FIXED_COP = 700
export const WOMPI_IVA_RATE = 0.19

export interface CalculatedPrices {
  costPrice: number
  vendorPrice: number
  publicPrice: number
  salePrice: number
  ownerMargin: number
  vendorMargin: number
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

/** Precio público / sugerido: compra + 50 % (30 % tuyo + 20 % del vendedor). */
export function calculatePublicPriceFromCost(costPrice: number): number {
  if (!Number.isFinite(costPrice) || costPrice <= 0) return 0
  return normalizeCop(costPrice * (1 + RETAIL_MARKUP))
}

/** Precio de oferta: 10 % menos que el público. */
export function calculateSalePriceFromPublic(publicPrice: number): number {
  if (!Number.isFinite(publicPrice) || publicPrice <= 0) return 0
  return normalizeCop(publicPrice * (1 - OFFER_DISCOUNT))
}

/** Precio mayorista: compra + 30 %. */
export function calculateVendorPriceFromCost(costPrice: number): number {
  if (!Number.isFinite(costPrice) || costPrice <= 0) return 0
  return normalizeCop(costPrice * (1 + WHOLESALE_MARKUP))
}

export function calculatePricesFromCost(costPrice: number): CalculatedPrices {
  const normalizedCost = normalizeCop(costPrice)
  const vendorPrice = calculateVendorPriceFromCost(normalizedCost)
  const publicPrice = calculatePublicPriceFromCost(normalizedCost)
  const salePrice = calculateSalePriceFromPublic(publicPrice)
  const ownerMargin = roundCopUp(vendorPrice - normalizedCost)
  const vendorMargin = roundCopUp(publicPrice - vendorPrice)

  return {
    costPrice: normalizedCost,
    vendorPrice,
    publicPrice,
    salePrice,
    ownerMargin,
    vendorMargin,
    retailBase: publicPrice,
    wompiCommission: wompiCommissionCOP(publicPrice),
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
    'Escribes el precio de compra. Mayorista (vendedores) = compra + 30 %. ' +
    'Sugerido / tienda online = compra + 50 % (tu 30 % + 20 % del vendedor). ' +
    'Ejemplo: compra $100.000 → vendedor $130.000 → cliente $150.000.'
  )
}

export function marginPercent(sale: number, cost: number): number | null {
  if (!Number.isFinite(sale) || sale <= 0) return null
  return ((sale - cost) / sale) * 100
}

/** Reglas de envío de la factura física, sin depender de la página. */

export function invoicePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '')
}

/** Destino WhatsApp con prefijo de Colombia. */
export function invoiceWhatsappNumber(phone: string): string {
  const digits = invoicePhoneDigits(phone)
  return digits.startsWith('57') ? digits : `57${digits}`
}

export function invoiceSendBlock(input: {
  hasParty: boolean
  name: string
  phone: string
  email: string
}): string | null {
  if (!input.hasParty && !input.name.trim()) {
    return 'Indica el cliente o vendedor (existente o nombre nuevo).'
  }
  const phone = input.phone.trim()
  const email = input.email.trim()
  if (!phone && !email) {
    return 'Indica un correo o el WhatsApp (teléfono de la factura). Hace falta uno de los dos para enviarla.'
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'El correo de la factura no es válido.'
  }
  if (phone && invoicePhoneDigits(phone).length < 10) {
    return 'El WhatsApp debe ser el teléfono de la factura, con al menos 10 dígitos.'
  }
  return null
}

export function invoiceUnitPrice(
  product: { price: number; sale_price?: number | null; vendor_price?: number | null },
  wholesale: boolean
): number {
  if (wholesale) {
    if (product.vendor_price != null && product.vendor_price >= 0) return Number(product.vendor_price)
    return Number(product.price)
  }
  if (product.sale_price != null && product.sale_price > 0) return product.sale_price
  return product.price
}

export function physicalStockKey(productId: string, variantId: string | null | undefined): string {
  return `${productId}:${variantId ?? ''}`
}

export function filledSaleLines<T extends { productId: string }>(lines: T[]): T[] {
  return lines.filter((line) => line.productId.trim().length > 0)
}

export function retailSaleErrorMessage(message: string): string {
  if (message.includes('insufficient_stock')) {
    return 'No hay stock suficiente en la bodega física para los productos de la factura.'
  }
  if (message.includes('invoice_sequence_missing')) {
    return 'No se pudo asignar el consecutivo de la factura.'
  }
  if (message.includes('customer_required')) {
    return 'Indica el cliente o vendedor.'
  }
  if (message.includes('product_not_found')) {
    return 'Uno de los productos ya no está activo.'
  }
  if (message.includes('empty_sale')) {
    return 'Agrega al menos un producto.'
  }
  return message
}

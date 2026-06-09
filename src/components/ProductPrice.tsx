import { formatPrice } from '@/lib/format'
import { getProductDisplayPrice, isProductOnSale } from '@/lib/pricing'
import type { Product } from '@/types/database'

interface ProductPriceProps {
  product: Pick<Product, 'price' | 'sale_price'>
  className?: string
}

export function ProductPrice({ product, className = '' }: ProductPriceProps) {
  const onSale = isProductOnSale(product)
  const display = getProductDisplayPrice(product)

  if (!onSale) {
    return <p className={className}>{formatPrice(display)}</p>
  }

  return (
    <p className={`${className} product-price-on-sale`.trim()}>
      <span className="product-price-was">{formatPrice(product.price)}</span>
      <span className="product-price-now">{formatPrice(display)}</span>
      <span className="tag tag-warn product-price-badge">Oferta</span>
    </p>
  )
}

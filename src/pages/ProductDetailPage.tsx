import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useCart } from '@/context/CartContext'
import { ProductImageGallery } from '@/components/ProductImageGallery'
import { SizePicker } from '@/components/SizePicker'
import { ProductPrice } from '@/components/ProductPrice'
import { getProductDisplayPrice } from '@/lib/pricing'
import {
  fetchProductBySlug,
  getAvailableStock,
  getPrimaryImage,
  getProductImages,
  productHasSizes,
} from '@/lib/products'
import { fetchCatalogColors } from '@/lib/catalogColors'
import { getCustomerVariants } from '@/lib/variants'
import type { CatalogColor } from '@/types/catalogColor'
import type { Product, ProductVariant } from '@/types/database'

export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>()
  const { addItem } = useCart()
  const [product, setProduct] = useState<Product | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [added, setAdded] = useState(false)
  const [catalogColors, setCatalogColors] = useState<CatalogColor[]>([])

  const hasSizes = product ? productHasSizes(product) : false
  const galleryImages = useMemo(
    () => (product ? getProductImages(product) : []),
    [product]
  )
  const inStockVariants = useMemo(
    () => (product ? getCustomerVariants(product) : []),
    [product]
  )

  useEffect(() => {
    fetchCatalogColors().then(setCatalogColors).catch(() => {})
  }, [])

  useEffect(() => {
    if (!slug) return
    fetchProductBySlug(slug)
      .then((p) => {
        setProduct(p)
        setSelectedVariant(null)
        setQuantity(1)
      })
      .finally(() => setLoading(false))
  }, [slug])

  useEffect(() => {
    if (!product || !hasSizes) return
    if (inStockVariants.length === 1 && !selectedVariant) {
      setSelectedVariant(inStockVariants[0])
    }
  }, [product, hasSizes, inStockVariants, selectedVariant])

  useEffect(() => {
    if (selectedVariant && selectedVariant.stock < quantity) {
      setQuantity(Math.max(1, selectedVariant.stock))
    }
  }, [selectedVariant, quantity])

  if (loading) return <div className="page"><p className="muted">Cargando…</p></div>
  if (!product) {
    return (
      <div className="page">
        <p>Producto no encontrado.</p>
        <Link to="/productos">← Volver al catálogo</Link>
      </div>
    )
  }

  const imageUrl = getPrimaryImage(product)
  const totalStock = getAvailableStock(product)
  const maxQty = hasSizes ? (selectedVariant?.stock ?? 0) : product.stock
  const canAdd = hasSizes
    ? selectedVariant !== null && selectedVariant.stock > 0
    : product.stock > 0

  function handleAdd() {
    if (!canAdd) return
    addItem(
      {
        productId: product!.id,
        variantId: selectedVariant?.id ?? null,
        sizeLabel: selectedVariant?.size_label || null,
        colorLabel: selectedVariant?.color_label || null,
        dispatchMode: product!.dispatch_mode ?? 'store',
        name: product!.name,
        slug: product!.slug,
        price: getProductDisplayPrice(product!),
        imageUrl,
        stock: hasSizes ? selectedVariant!.stock : product!.stock,
      },
      quantity
    )
    setAdded(true)
    setTimeout(() => setAdded(false), 2000)
  }

  return (
    <div className="page product-detail">
      <ProductImageGallery images={galleryImages} productName={product.name} />
      <div className="product-detail-info">
        <Link to="/productos" className="breadcrumb">← Catálogo</Link>
        <h1>{product.name}</h1>
        <ProductPrice product={product} className="product-detail-price" />
        {product.description && <p className="product-detail-desc">{product.description}</p>}
        <p className="muted">
          {hasSizes
            ? `Stock total: ${totalStock} · ${inStockVariants.length} talla(s) disponibles`
            : `Stock: ${product.stock}`}
        </p>

        {hasSizes && (
          <SizePicker
            product={product}
            catalogColors={catalogColors}
            selectedId={selectedVariant?.id ?? null}
            onSelect={setSelectedVariant}
          />
        )}

        {canAdd || (hasSizes && inStockVariants.length > 0) ? (
          <div className="product-detail-actions">
            <label>
              Cantidad
              <input
                type="number"
                min={1}
                max={maxQty || 1}
                value={quantity}
                disabled={!canAdd}
                onChange={(e) =>
                  setQuantity(Math.min(maxQty || 1, Math.max(1, Number(e.target.value))))
                }
              />
            </label>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleAdd}
              disabled={!canAdd}
            >
              {hasSizes && !selectedVariant
                ? 'Selecciona una talla'
                : 'Agregar al carrito'}
            </button>
            {added && <span className="tag tag-ok">¡Agregado!</span>}
          </div>
        ) : (
          <span className="tag tag-muted">Agotado</span>
        )}
      </div>
    </div>
  )
}

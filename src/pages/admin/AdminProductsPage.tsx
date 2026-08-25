import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ColorOptionsEditor } from '@/components/ColorOptionsEditor'
import { ProductVariantEditor } from '@/components/ProductVariantEditor'
import { IconButton } from '@/components/IconButton'
import { formatPrice, MIN_COP, parseOptionalCop } from '@/lib/format'
import {
  calculatePricesFromCost,
  pricingFormulaHint,
  wompiCommissionCOP,
} from '@/lib/pricing'
import {
  createProduct,
  deleteProduct,
  deleteProductImage,
  fetchAdminProducts,
  fetchCategories,
  MAX_PRODUCT_IMAGES,
  updateProduct,
  uploadProductImages,
  buildVariantGrid,
  variantsFromProduct,
  type VariantInput,
} from '@/lib/admin'
import { formatCategoriesForSelect } from '@/lib/categories'
import { fetchSuppliers } from '@/lib/suppliers'
import { DISPATCH_OPTIONS, dispatchModeLabel } from '@/lib/dispatch'
import { formatSizeScheme, SIZE_SCHEME_OPTIONS, type SizeScheme } from '@/lib/sizes'
import type { Category, DispatchMode, Supplier } from '@/types/database'
import { fetchCatalogColors, productColorOptionsToSlugs } from '@/lib/catalogColors'
import { formatProductInventory, getPrimaryImage, getProductImages } from '@/lib/products'
import type { CatalogColor } from '@/types/catalogColor'
import { formatSupabaseError } from '@/lib/supabaseError'
import type { Product } from '@/types/database'
import { clearFormDraft, loadFormDraft, saveFormDraft } from '@/lib/formDraft'
import {
  BULK_PRODUCTS_TEMPLATE,
  importBulkProducts,
  parseBulkProductsCsv,
} from '@/lib/bulkProducts'
import { defaultWarehouseId, fetchWarehouses, type Warehouse } from '@/lib/companySettings'

const PRODUCT_FORM_DRAFT_KEY = 'eluna:admin-product-form-draft'

const emptyProduct = {
  name: '',
  description: '',
  costPrice: '',
  price: '',
  salePrice: '',
  onSale: false,
  vendorPrice: '',
  stock: '0',
  categoryId: '',
  isActive: true,
  sizeScheme: 'none' as SizeScheme,
  dispatchMode: 'store' as DispatchMode,
  supplierId: '',
  warehouseId: '',
  listedInStore: true,
}

export function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyProduct)
  const [variantRows, setVariantRows] = useState<VariantInput[]>([])
  const [useColors, setUseColors] = useState(false)
  const [colorOptions, setColorOptions] = useState<string[]>([])
  const [catalogColors, setCatalogColors] = useState<CatalogColor[]>([])
  const [newImageFiles, setNewImageFiles] = useState<File[]>([])
  const [imageIdsToDelete, setImageIdsToDelete] = useState<string[]>([])
  const [newImagePreviews, setNewImagePreviews] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [filterCategory, setFilterCategory] = useState('')
  const [catalogColorsError, setCatalogColorsError] = useState<string | null>(null)
  const [bulkStatus, setBulkStatus] = useState<string | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [draftRestored, setDraftRestored] = useState(false)

  const usesSizes = form.sizeScheme !== 'none'
  const usesVariants = usesSizes || useColors
  const usesSupplier = form.dispatchMode === 'supplier'
  const activeSuppliers = suppliers.filter((s) => s.is_active)
  const selectedWarehouse =
    warehouses.find((w) => w.id === (form.warehouseId || defaultWarehouseId(warehouses))) ?? null
  const warehouseIsOnlineStore = warehouses.length === 0 || Boolean(selectedWarehouse?.maps_to_store)

  function defaultCategoryId(cats: Category[]) {
    return cats[0]?.id ?? ''
  }

  function resolvedCategoryId() {
    return form.categoryId || defaultCategoryId(categories)
  }

  async function load() {
    setLoading(true)
    setLoadError(null)

    try {
      const cats = await fetchCategories()
      setCategories(cats)
      setForm((f) => ({
        ...f,
        categoryId: f.categoryId || defaultCategoryId(cats),
      }))
    } catch {
      setCategories([])
      setLoadError('No se pudieron cargar las categorías.')
    }

    try {
      setSuppliers(await fetchSuppliers())
    } catch {
      setSuppliers([])
    }

    try {
      const rows = (await fetchWarehouses()).filter((w) => w.is_active)
      setWarehouses(rows)
      setForm((f) => {
        const valid = rows.some((w) => w.id === f.warehouseId)
        return { ...f, warehouseId: valid ? f.warehouseId : defaultWarehouseId(rows) }
      })
    } catch {
      setWarehouses([])
    }

    try {
      setProducts(await fetchAdminProducts())
    } catch {
      setLoadError((prev) => prev ?? 'No se pudieron cargar los productos.')
      setProducts([])
    }

    try {
      setCatalogColorsError(null)
      setCatalogColors(await fetchCatalogColors({ includeInactive: true }))
    } catch (err) {
      setCatalogColors([])
      setCatalogColorsError(
        `No se cargaron los colores del catálogo. ${formatSupabaseError(err)}`
      )
    }

    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [])

  useEffect(() => {
    const draft = loadFormDraft<{
      form: typeof emptyProduct
      variantRows: VariantInput[]
      useColors: boolean
      colorOptions: string[]
      showForm: boolean
      editingId: string | null
    }>(PRODUCT_FORM_DRAFT_KEY)
    if (!draft?.showForm) return
    setForm({ ...emptyProduct, ...draft.form })
    setVariantRows(draft.variantRows ?? [])
    setUseColors(Boolean(draft.useColors))
    setColorOptions(draft.colorOptions ?? [])
    setEditingId(draft.editingId)
    setShowForm(true)
    setDraftRestored(true)
  }, [])

  useEffect(() => {
    if (!showForm) return
    saveFormDraft(PRODUCT_FORM_DRAFT_KEY, {
      form,
      variantRows,
      useColors,
      colorOptions,
      showForm,
      editingId,
    })
  }, [form, variantRows, useColors, colorOptions, showForm, editingId])

  useEffect(() => {
    if (showForm && categories.length > 0 && !form.categoryId) {
      setForm((f) => ({ ...f, categoryId: defaultCategoryId(categories) }))
    }
  }, [showForm, categories, form.categoryId])

  function resetForm() {
    setEditingId(null)
    setForm({
      ...emptyProduct,
      categoryId: defaultCategoryId(categories),
      supplierId: activeSuppliers[0]?.id ?? '',
      warehouseId: defaultWarehouseId(warehouses),
    })
    setVariantRows([])
    setUseColors(false)
    setColorOptions([])
    setNewImageFiles([])
    setImageIdsToDelete([])
    setNewImagePreviews((urls) => {
      urls.forEach((u) => URL.revokeObjectURL(u))
      return []
    })
    setShowForm(false)
    setFormError(null)
    setDraftRestored(false)
    clearFormDraft(PRODUCT_FORM_DRAFT_KEY)
  }

  function startEdit(p: Product) {
    setEditingId(p.id)
    const scheme = (p.size_scheme ?? 'none') as SizeScheme
    const costStr = p.cost_price != null ? String(p.cost_price) : ''
    const calculated =
      p.cost_price != null && p.cost_price > 0
        ? calculatePricesFromCost(p.cost_price)
        : null
    setForm({
      name: p.name,
      description: p.description ?? '',
      costPrice: costStr,
      price: calculated ? String(calculated.publicPrice) : String(p.price),
      salePrice:
        p.sale_price != null
          ? String(p.sale_price)
          : calculated
            ? String(calculated.salePrice)
            : '',
      onSale: p.sale_price != null && p.sale_price > 0,
      vendorPrice: calculated
        ? String(calculated.vendorPrice)
        : p.vendor_price != null
          ? String(p.vendor_price)
          : '',
      stock: String(p.stock),
      categoryId: p.category_id ?? '',
      isActive: p.is_active,
      listedInStore: p.listed_in_store !== false,
      sizeScheme: scheme,
      dispatchMode: (p.dispatch_mode ?? 'store') as DispatchMode,
      supplierId: p.supplier_id ?? '',
      warehouseId: defaultWarehouseId(warehouses),
    })
    const colorsOn = Boolean(p.use_colors)
    setUseColors(colorsOn)
    setColorOptions(productColorOptionsToSlugs(p.color_options, catalogColors))
    setVariantRows(
      scheme === 'none' && !colorsOn ? [] : variantsFromProduct(p, catalogColors)
    )
    setNewImageFiles([])
    setImageIdsToDelete([])
    setNewImagePreviews((urls) => {
      urls.forEach((u) => URL.revokeObjectURL(u))
      return []
    })
    setShowForm(true)
    setFormError(null)
  }

  function handlePickImages(files: FileList | null) {
    if (!files?.length) return
    const editingProduct = editingId ? products.find((p) => p.id === editingId) : null
    const kept =
      editingProduct?.product_images?.filter((img) => !imageIdsToDelete.includes(img.id))
        .length ?? 0
    const slotsLeft = MAX_PRODUCT_IMAGES - kept - newImageFiles.length
    if (slotsLeft <= 0) {
      alert(`Máximo ${MAX_PRODUCT_IMAGES} imágenes por producto.`)
      return
    }
    const picked = Array.from(files).slice(0, slotsLeft)
    setNewImageFiles((prev) => [...prev, ...picked])
    setNewImagePreviews((prev) => [
      ...prev,
      ...picked.map((f) => URL.createObjectURL(f)),
    ])
  }

  function removeNewImage(index: number) {
    setNewImageFiles((prev) => prev.filter((_, i) => i !== index))
    setNewImagePreviews((prev) => {
      const removed = prev[index]
      if (removed) URL.revokeObjectURL(removed)
      return prev.filter((_, i) => i !== index)
    })
  }

  function markImageForDelete(imageId: string) {
    setImageIdsToDelete((prev) => [...prev, imageId])
  }

  function handleSchemeChange(scheme: SizeScheme) {
    setForm((f) => ({ ...f, sizeScheme: scheme }))
    setVariantRows(
      scheme === 'none' && !useColors
        ? []
        : buildVariantGrid(scheme, useColors, colorOptions)
    )
  }

  function handleUseColorsChange(checked: boolean) {
    setUseColors(checked)
    if (!checked) setColorOptions([])
    const scheme = form.sizeScheme
    setVariantRows(
      !checked && scheme === 'none'
        ? []
        : buildVariantGrid(scheme, checked, checked ? colorOptions : [])
    )
  }

  function handleColorOptionsChange(colors: string[]) {
    setColorOptions(colors)
    setVariantRows(buildVariantGrid(form.sizeScheme, useColors, colors))
  }

  function applyCalculatedPrices(costRaw: string, onSale = form.onSale) {
    const cost = parseOptionalCop(costRaw)
    if (cost == null) {
      setForm((f) => ({
        ...f,
        costPrice: costRaw,
        price: '',
        vendorPrice: '',
        salePrice: '',
      }))
      return
    }
    const calculated = calculatePricesFromCost(cost)
    setForm((f) => ({
      ...f,
      costPrice: costRaw,
      vendorPrice: String(calculated.vendorPrice),
      price: String(calculated.publicPrice),
      salePrice: onSale ? String(calculated.salePrice) : '',
      onSale,
    }))
  }

  const costPreview = form.costPrice.trim() ? parseOptionalCop(form.costPrice) : null
  const pricePreview =
    costPreview != null ? calculatePricesFromCost(costPreview) : null

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)

    const categoryId = resolvedCategoryId()
    if (!categoryId) {
      setFormError('Crea al menos una categoría antes de guardar el producto.')
      return
    }
    if (usesSupplier && !form.supplierId) {
      setFormError('Selecciona un proveedor o cambia el despacho a “Tienda Eluna”.')
      return
    }
    if (useColors && colorOptions.length === 0) {
      setFormError('Añade al menos un color o desactiva “Varía por color”.')
      return
    }
    if (usesVariants && !variantRows.some((v) => v.enabled)) {
      setFormError('Activa al menos una talla o color.')
      return
    }
    if (!form.name.trim()) {
      setFormError('El nombre del producto es obligatorio.')
      return
    }
    const costPrice = parseOptionalCop(form.costPrice)
    if (costPrice == null) {
      setFormError(
        `Indica el precio de compra (mínimo ${formatPrice(MIN_COP)}). Los demás precios se calculan automáticamente.`
      )
      return
    }
    const calculated = calculatePricesFromCost(costPrice)
    const price = calculated.publicPrice
    const vendorPrice = calculated.vendorPrice
    const salePrice = form.onSale ? calculated.salePrice : null

    const keptImages =
      editingId && editingProduct
        ? getProductImages(editingProduct).filter((img) => !imageIdsToDelete.includes(img.id))
            .length
        : 0
    const totalImages = keptImages + newImageFiles.length
    if (!editingId && totalImages === 0) {
      setFormError('Añade al menos una imagen del producto (campo obligatorio).')
      return
    }
    if (totalImages > MAX_PRODUCT_IMAGES) {
      setFormError(`Máximo ${MAX_PRODUCT_IMAGES} imágenes por producto.`)
      return
    }

    setSubmitting(true)
    try {
      const input = {
        name: form.name,
        description: form.description,
        costPrice,
        price,
        salePrice,
        vendorPrice,
        stock: usesVariants ? 0 : Number(form.stock),
        categoryId,
        isActive: form.isActive,
        listedInStore: editingId ? form.listedInStore : warehouseIsOnlineStore,
        sizeScheme: form.sizeScheme,
        useColors,
        colorOptions: useColors ? colorOptions : [],
        dispatchMode: form.dispatchMode,
        supplierId: usesSupplier ? form.supplierId : null,
        variants: usesVariants ? variantRows : undefined,
        warehouseId: editingId ? null : selectedWarehouse?.id || form.warehouseId || defaultWarehouseId(warehouses) || null,
        mapsToStore: editingId ? undefined : warehouseIsOnlineStore,
      }

      if (editingId) {
        await updateProduct(editingId, input)
        for (const imageId of imageIdsToDelete) {
          await deleteProductImage(imageId, editingId)
        }
        await uploadProductImages(editingId, newImageFiles)
      } else {
        const product = await createProduct(input)
        await uploadProductImages(product.id, newImageFiles)
      }
      resetForm()
      load()
    } catch (err) {
      setFormError(`Error al guardar. ${formatSupabaseError(err)}`)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar este producto?')) return
    try {
      await deleteProduct(id)
      setProducts((p) => p.filter((x) => x.id !== id))
    } catch {
      alert('No se pudo eliminar.')
    }
  }

  const filtered = filterCategory
    ? products.filter((p) => p.category_id === filterCategory)
    : products

  async function handleBulkFile(file: File | null) {
    if (!file) return
    setBulkStatus(null)
    setBulkBusy(true)
    try {
      const text = await file.text()
      const defaultCategoryId = categories[0]?.id
      if (!defaultCategoryId) {
        setBulkStatus('Crea al menos una categoría antes de importar.')
        return
      }
      const parsed = parseBulkProductsCsv(text, { categoryId: defaultCategoryId })
      if (parsed.rows.length === 0) {
        setBulkStatus(
          parsed.errors[0] ?? 'No se encontraron filas válidas en el CSV.'
        )
        return
      }
      const result = await importBulkProducts(parsed.rows)
      const parts = [
        `Creados: ${result.created}.`,
        parsed.errors.length ? `Avisos de parseo: ${parsed.errors.length}.` : null,
        result.failed.length
          ? `Fallidos: ${result.failed.length} (${result.failed
              .slice(0, 3)
              .map((f) => f.name)
              .join(', ')}${result.failed.length > 3 ? '…' : ''}).`
          : null,
      ].filter(Boolean)
      setBulkStatus(parts.join(' '))
      await load()
    } catch (err) {
      setBulkStatus(formatSupabaseError(err))
    } finally {
      setBulkBusy(false)
    }
  }

  function downloadBulkTemplate() {
    const blob = new Blob([BULK_PRODUCTS_TEMPLATE], {
      type: 'text/csv;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'eluna-productos-plantilla.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const editingProduct = editingId
    ? products.find((p) => p.id === editingId)
    : null
  const existingImages =
    editingProduct && editingId
      ? getProductImages(editingProduct).filter((img) => !imageIdsToDelete.includes(img.id))
      : []
  const imageSlotsLeft = MAX_PRODUCT_IMAGES - existingImages.length - newImageFiles.length

  return (
    <div>
      <div className="section-header">
        <h1>Productos</h1>
        <IconButton
          icon={showForm && !editingId ? 'cancel' : 'plus'}
          variant={showForm && !editingId ? 'ghost' : 'primary'}
          label={showForm && !editingId ? 'Cancelar' : 'Nuevo producto'}
          onClick={() => {
            if (showForm && !editingId) resetForm()
            else {
              resetForm()
              setShowForm(true)
              setFormError(null)
            }
          }}
          disabled={loading || categories.length === 0}
        />
      </div>

      {loadError && <p className="error-text">{loadError}</p>}
      {catalogColorsError && (
        <p className="admin-alert error-text" role="alert">
          {catalogColorsError}
          <span className="block small muted" style={{ marginTop: '0.35rem' }}>
            En Supabase SQL Editor ejecuta{' '}
            <code>supabase/migrations/20260527140000_catalog_colors.sql</code>
          </span>
        </p>
      )}

      {!loading && categories.length === 0 && !loadError && (
        <p className="error-text">
          Primero crea al menos una categoría en{' '}
          <Link to="/admin/categorias">Categorías</Link>.
        </p>
      )}

      {categories.length > 0 && (
        <div className="admin-toolbar">
          <label>
            Filtrar categoría
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
            >
              <option value="">Todas</option>
              {formatCategoriesForSelect(categories).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {categories.length > 0 && (
        <div className="admin-card admin-bulk-upload">
          <h2>Carga masiva (CSV)</h2>
          <p className="muted small">
            Importa varios productos a la vez. Si no indicas <code>category_id</code>, se usa la
            primera categoría. Descarga la plantilla para ver el formato.
          </p>
          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={downloadBulkTemplate}>
              Descargar plantilla
            </button>
            <label className="btn btn-primary">
              {bulkBusy ? 'Importando…' : 'Subir CSV'}
              <input
                type="file"
                accept=".csv,text/csv"
                hidden
                disabled={bulkBusy}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null
                  void handleBulkFile(file)
                  e.target.value = ''
                }}
              />
            </label>
          </div>
          {bulkStatus && <p className="muted small">{bulkStatus}</p>}
        </div>
      )}

      {showForm && categories.length > 0 && (
        <form className="form admin-form admin-form-wide" onSubmit={handleSubmit}>
          <h2>{editingId ? 'Editar producto' : 'Nuevo producto'}</h2>
          {draftRestored && (
            <p className="muted small">
              Se restauró un borrador de esta sesión (no se pierde al cambiar de página).
            </p>
          )}

          <label>
            Categoría *
            <select
              required
              value={form.categoryId || defaultCategoryId(categories)}
              onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}
            >
              {formatCategoriesForSelect(categories).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label>
            Nombre *
            <input
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </label>
          <label>
            Descripción
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </label>
          <fieldset className="pricing-fieldset">
            <legend>Precios (COP)</legend>
            <p className="muted small pricing-hint">{pricingFormulaHint()}</p>
            <div className="form-row">
              <label>
                Precio de compra *
                <input
                  type="number"
                  required
                  min={MIN_COP}
                  step={1}
                  placeholder="Ej. 100000"
                  value={form.costPrice}
                  onChange={(e) => applyCalculatedPrices(e.target.value)}
                />
                <span className="field-hint">Base. Ejemplo: 100.000</span>
              </label>
              <label>
                Precio mayorista (vendedor)
                <input
                  type="number"
                  readOnly
                  tabIndex={-1}
                  className="input-readonly"
                  value={form.vendorPrice}
                />
                <span className="field-hint">Compra + 30 % (tu margen)</span>
              </label>
              <label>
                Precio público (tienda online)
                <input
                  type="number"
                  readOnly
                  tabIndex={-1}
                  className="input-readonly"
                  value={form.price}
                />
                <span className="field-hint">Compra + 50 % (sugerido / cliente final)</span>
              </label>
            </div>
            <label className="checkbox-inline pricing-offer-toggle">
              <input
                type="checkbox"
                checked={form.onSale}
                onChange={(e) => {
                  const on = e.target.checked
                  if (form.costPrice.trim()) {
                    applyCalculatedPrices(form.costPrice, on)
                  } else {
                    setForm((f) => ({ ...f, onSale: on, salePrice: '' }))
                  }
                }}
              />
              Marcar precio de oferta (−10 % sobre el público)
            </label>
            {form.onSale && (
              <label>
                Precio de oferta
                <input
                  type="number"
                  readOnly
                  tabIndex={-1}
                  className="input-readonly"
                  value={form.salePrice}
                />
              </label>
            )}
            {pricePreview && (
              <ul className="pricing-breakdown muted small">
                <li>
                  Tu margen 30 % (mayorista):{' '}
                  <strong>{formatPrice(pricePreview.ownerMargin)}</strong> → vendedor paga{' '}
                  <strong>{formatPrice(pricePreview.vendorPrice)}</strong>
                </li>
                <li>
                  Margen vendedor 20 %:{' '}
                  <strong>{formatPrice(pricePreview.vendorMargin)}</strong> → precio sugerido{' '}
                  <strong>{formatPrice(pricePreview.publicPrice)}</strong>
                </li>
                <li>
                  Tienda online muestra:{' '}
                  <strong>{formatPrice(pricePreview.publicPrice)}</strong>
                </li>
                <li>
                  Si el cliente paga con Wompi, la pasarela se lleva aprox.{' '}
                  <strong>{formatPrice(wompiCommissionCOP(pricePreview.publicPrice))}</strong>{' '}
                  (no se suma al precio de vitrina).
                </li>
                {form.onSale && (
                  <li>
                    Precio oferta (−10 %): <strong>{formatPrice(pricePreview.salePrice)}</strong>
                  </li>
                )}
              </ul>
            )}
          </fieldset>
          {!editingId && warehouses.length > 0 && (
            <label>
              Bodega
              <select
                value={form.warehouseId || defaultWarehouseId(warehouses)}
                onChange={(e) => {
                  const warehouseId = e.target.value
                  const warehouse = warehouses.find((w) => w.id === warehouseId)
                  setForm((f) => ({
                    ...f,
                    warehouseId,
                    listedInStore: Boolean(warehouse?.maps_to_store),
                  }))
                }}
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                    {w.maps_to_store ? ' (tienda virtual)' : ''}
                  </option>
                ))}
              </select>
              <span className="muted small">
                {warehouseIsOnlineStore
                  ? 'El stock entra a la tienda virtual y el producto sale en la web de Eluna (catálogo y novedades).'
                  : 'El stock entra a esta bodega. El producto queda en el catálogo interno / vendedores y NO aparece en la tienda online de Eluna.'}
              </span>
            </label>
          )}
          <div className="form-row">
            {!usesVariants && (
              <label>
                Stock {editingId ? '(solo lectura)' : '*'}
                <input
                  type="number"
                  required={!editingId}
                  min={0}
                  readOnly={Boolean(editingId)}
                  value={form.stock}
                  onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
                />
                <span className="muted small">
                  {editingId
                    ? 'El saldo se cambia en Control de inventario (entrada, compra o ajuste).'
                    : 'Puedes dejarlo en 0 y cargar unidades después en Control de inventario.'}
                </span>
              </label>
            )}
          </div>

          <fieldset className="dispatch-fieldset">
            <legend>Despacho</legend>
            {DISPATCH_OPTIONS.map((opt) => (
              <label key={opt.value} className="radio-card">
                <input
                  type="radio"
                  name="dispatchMode"
                  value={opt.value}
                  checked={form.dispatchMode === opt.value}
                  onChange={() =>
                    setForm((f) => ({
                      ...f,
                      dispatchMode: opt.value,
                      supplierId:
                        opt.value === 'supplier'
                          ? f.supplierId || activeSuppliers[0]?.id || ''
                          : '',
                    }))
                  }
                />
                <span>
                  <strong>{opt.label}</strong>
                  <span className="muted small block">{opt.hint}</span>
                </span>
              </label>
            ))}

            {usesSupplier && (
              <label>
                Proveedor *
                {activeSuppliers.length === 0 ? (
                  <p className="error-text small">
                    No hay proveedores.{' '}
                    <Link to="/admin/proveedores">Crear proveedor</Link>
                  </p>
                ) : (
                  <select
                    required
                    value={form.supplierId}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, supplierId: e.target.value }))
                    }
                  >
                    <option value="" disabled>
                      Selecciona proveedor
                    </option>
                    {activeSuppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — {s.city}
                      </option>
                    ))}
                  </select>
                )}
              </label>
            )}
          </fieldset>

          <label>
            Tipo de tallas
            <select
              value={form.sizeScheme}
              onChange={(e) => handleSchemeChange(e.target.value as SizeScheme)}
            >
              {SIZE_SCHEME_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={useColors}
              onChange={(e) => handleUseColorsChange(e.target.checked)}
            />
            Varía por color (inventario por color o por talla + color)
          </label>
          {useColors && (
            <ColorOptionsEditor
              selectedSlugs={colorOptions}
              catalogColors={catalogColors}
              onChange={handleColorOptionsChange}
            />
          )}
          {usesVariants && (
            <ProductVariantEditor
              scheme={form.sizeScheme}
              useColors={useColors}
              colorOptions={colorOptions}
              catalogColors={catalogColors}
              variants={variantRows}
              onChange={setVariantRows}
              lockStock={Boolean(editingId)}
            />
          )}

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
            />
            Activo (catálogo interno y vendedores)
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={editingId ? form.listedInStore : warehouseIsOnlineStore}
              disabled={!editingId}
              onChange={(e) => setForm((f) => ({ ...f, listedInStore: e.target.checked }))}
            />
            Mostrar en la tienda virtual de Eluna
          </label>
          {!editingId && !warehouseIsOnlineStore && (
            <p className="muted small">
              Elegiste una bodega distinta a la tienda virtual: el producto no saldrá en la web
              ni en Novedades. Para publicarlo en Eluna, cárgalo en la bodega de tienda virtual
              o transfiere stock después.
            </p>
          )}
          <fieldset className="admin-images-fieldset">
            <legend>
              Imágenes ({existingImages.length + newImageFiles.length}/{MAX_PRODUCT_IMAGES})
            </legend>
            <p className="muted small">
              La primera imagen es la principal en el catálogo. En la ficha del producto el
              cliente puede deslizar o elegir entre todas.
              {!editingId && newImageFiles.length === 0 && (
                <strong className="block"> Obligatorio al crear un producto nuevo.</strong>
              )}
            </p>

            {(existingImages.length > 0 || newImagePreviews.length > 0) && (
              <div className="admin-image-grid">
                {existingImages.map((img) => (
                  <div key={img.id} className="admin-image-slot">
                    <img src={img.url} alt="" />
                    {img.is_primary && <span className="admin-image-badge">Principal</span>}
                    <button
                      type="button"
                      className="admin-image-remove"
                      onClick={() => markImageForDelete(img.id)}
                      aria-label="Quitar imagen"
                    >
                      ×
                    </button>
                  </div>
                ))}
                {newImagePreviews.map((url, i) => (
                  <div key={url} className="admin-image-slot admin-image-slot--new">
                    <img src={url} alt="" />
                    <span className="admin-image-badge">Nueva</span>
                    <button
                      type="button"
                      className="admin-image-remove"
                      onClick={() => removeNewImage(i)}
                      aria-label="Quitar imagen nueva"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <label className="admin-image-upload">
              Añadir imágenes
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={imageSlotsLeft <= 0}
                onChange={(e) => {
                  handlePickImages(e.target.files)
                  e.target.value = ''
                }}
              />
            </label>
            {imageSlotsLeft <= 0 ? (
              <p className="muted small">Límite de {MAX_PRODUCT_IMAGES} imágenes alcanzado.</p>
            ) : (
              <p className="muted small">Puedes añadir {imageSlotsLeft} imagen(es) más.</p>
            )}
          </fieldset>
          {formError && <p className="error-text admin-alert">{formError}</p>}

          <div className="form-actions">
            <IconButton
              type="submit"
              icon={editingId ? 'save' : 'plus'}
              variant="primary"
              label={submitting ? 'Guardando…' : editingId ? 'Actualizar producto' : 'Crear producto'}
              busy={submitting}
              disabled={submitting}
            />
            <IconButton icon="cancel" label="Cancelar" onClick={resetForm} />
          </div>
        </form>
      )}

      {loading && <p className="muted">Cargando…</p>}

      <div className="admin-product-list">
        {filtered.map((p) => {
          const img = getPrimaryImage(p)
          return (
            <article key={p.id} className="admin-card admin-card-row">
              {img ? (
                <img src={img} alt="" className="admin-card-thumb" />
              ) : (
                <div className="admin-card-thumb placeholder" />
              )}
              <div className="admin-card-body">
                <h3>{p.name}</h3>
                <p className="muted small">
                  {p.categories?.name ?? '—'} · Público {formatPrice(p.price)}
                  {p.sale_price != null ? ` · Oferta ${formatPrice(p.sale_price)}` : ''}
                  {p.vendor_price != null ? ` · Mayorista ${formatPrice(p.vendor_price)}` : ''}
                  {p.cost_price != null ? ` · Compra ${formatPrice(p.cost_price)}` : ''} · Inventario:{' '}
                  {formatProductInventory(p)}
                  {p.size_scheme && p.size_scheme !== 'none'
                    ? ` · ${formatSizeScheme(p.size_scheme)}`
                    : ''}{' '}
                  · {dispatchModeLabel(p.dispatch_mode ?? 'store')}
                  {p.suppliers
                    ? ` · ${p.suppliers.name} (${p.suppliers.city})`
                    : p.origin_city
                      ? ` · ${p.origin_city}`
                      : ''}
                </p>
                {!p.is_active && <span className="tag tag-muted">Oculto</span>}
                {p.is_active && p.listed_in_store === false && (
                  <span className="tag tag-muted">Solo bodega</span>
                )}
              </div>
              <div className="admin-card-actions">
                <IconButton icon="edit" label={`Editar ${p.name}`} onClick={() => startEdit(p)} />
                <IconButton
                  icon="trash"
                  variant="danger"
                  label={`Eliminar ${p.name}`}
                  onClick={() => handleDelete(p.id)}
                />
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}

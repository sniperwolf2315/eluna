import { supabase } from '@/lib/supabase'
import { normalizeCop, slugify } from '@/lib/format'
import { DEFAULT_STORE_ORIGIN_CITY } from '@/lib/dispatch'
import { getSizesForScheme, type SizeScheme } from '@/lib/sizes'
import { MAX_PRODUCT_IMAGES } from '@/lib/products'
import {
  findCatalogColor,
  normalizeColorKey,
  productColorOptionsToSlugs,
} from '@/lib/catalogColors'
import type { CatalogColor } from '@/types/catalogColor'
import { variantKey } from '@/lib/variants'
import type { Category, DispatchMode, OrderStatus, Product } from '@/types/database'

export { MAX_PRODUCT_IMAGES }

const productSelectBase = `*, product_images ( * ), product_variants ( * ), categories ( * )`
const productSelectWithSuppliers = `${productSelectBase}, suppliers ( * )`

async function resolveOriginCity(
  dispatchMode: DispatchMode,
  supplierId: string | null
): Promise<string | null> {
  if (dispatchMode === 'store') return DEFAULT_STORE_ORIGIN_CITY
  if (!supplierId) return null
  const { data, error } = await supabase
    .from('suppliers')
    .select('city')
    .eq('id', supplierId)
    .single()
  if (error) throw error
  return data?.city ?? null
}

export interface VariantInput {
  sizeLabel: string
  colorLabel: string
  stock: number
  enabled: boolean
}

function isSchemaMismatchError(message: string): boolean {
  const m = message.toLowerCase()
  return (
    m.includes('color_label') ||
    m.includes('use_colors') ||
    m.includes('color_options') ||
    m.includes('catalog_colors') ||
    m.includes('inventory_applied') ||
    m.includes('listed_in_store')
  )
}

export async function fetchAdminProducts(): Promise<Product[]> {
  const { data, error } = await supabase
    .from('products')
    .select(productSelectWithSuppliers)
    .order('created_at', { ascending: false })

  if (!error) return (data ?? []) as Product[]

  const message = error.message ?? String(error)
  if (isSchemaMismatchError(message)) {
    throw new Error(
      'La base de datos no tiene las columnas de colores/inventario. Ejecuta las migraciones en Supabase (ver supabase/README.md).'
    )
  }

  const { data: fallback, error: fallbackError } = await supabase
    .from('products')
    .select(productSelectBase)
    .order('created_at', { ascending: false })

  if (fallbackError) throw fallbackError
  return (fallback ?? []) as Product[]
}

export interface ProductInput {
  name: string
  description: string
  price: number
  salePrice?: number | null
  costPrice?: number | null
  vendorPrice?: number | null
  stock: number
  categoryId: string
  isActive: boolean
  sizeScheme: SizeScheme
  dispatchMode: DispatchMode
  supplierId: string | null
  useColors?: boolean
  colorOptions?: string[]
  variants?: VariantInput[]
  warehouseId?: string | null
  /** Si se conoce de antemano (bodega elegida en el formulario). Evita asumir tienda virtual. */
  mapsToStore?: boolean | null
  listedInStore?: boolean
}

export async function createProduct(input: ProductInput): Promise<Product> {
  const slug = slugify(input.name)
  const originCity = await resolveOriginCity(input.dispatchMode, input.supplierId)
  const toStore = await resolveProductGoesToStore(input.warehouseId, input.mapsToStore)
  const warehouseId = input.warehouseId?.trim() || null
  if (!toStore && !warehouseId) {
    throw new Error('Selecciona la bodega donde entra el stock.')
  }
  const listedInStore = input.listedInStore ?? toStore
  const payload: Record<string, unknown> = {
      name: input.name,
      slug,
      description: input.description || null,
      price: normalizeCop(input.price),
      sale_price:
        input.salePrice != null && input.salePrice > 0
          ? normalizeCop(input.salePrice)
          : null,
      cost_price:
        input.costPrice != null && input.costPrice > 0
          ? normalizeCop(input.costPrice)
          : null,
      vendor_price:
        input.vendorPrice != null && input.vendorPrice > 0
          ? normalizeCop(input.vendorPrice)
          : null,
      stock:
        toStore && input.sizeScheme === 'none' && !input.useColors ? input.stock : 0,
      size_scheme: input.sizeScheme,
      dispatch_mode: input.dispatchMode,
      supplier_id: input.dispatchMode === 'supplier' ? input.supplierId : null,
      origin_city: originCity,
      category_id: input.categoryId,
      is_active: input.isActive,
      listed_in_store: listedInStore,
      use_colors: Boolean(input.useColors),
      color_options: input.useColors ? (input.colorOptions ?? []) : [],
    }

  let { data, error } = await supabase
    .from('products')
    .insert(payload)
    .select(productSelectWithSuppliers)
    .single()

  if (error && /listed_in_store/i.test(error.message)) {
    const { listed_in_store: _listed, ...withoutListed } = payload
    void _listed
    const retry = await supabase
      .from('products')
      .insert(withoutListed)
      .select(productSelectWithSuppliers)
      .single()
    data = retry.data
    error = retry.error
  }

  if (error) throw error
  const product = data as Product

  if (input.variants?.length) {
    await saveProductVariants(product.id, input.sizeScheme, input.variants, {
      useColors: input.useColors,
      colorOptions: input.colorOptions,
      preserveStock: !toStore,
    })
  }

  if (!toStore && warehouseId) {
    const lines: { variantId: string | null; quantity: number }[] = []
    if (input.variants?.length) {
      const { data: rows, error: variantError } = await supabase
        .from('product_variants')
        .select('id, size_label, color_label')
        .eq('product_id', product.id)
      if (variantError) throw variantError
      for (const variant of input.variants.filter((row) => row.enabled && row.stock > 0)) {
        const row = (rows ?? []).find(
          (item) =>
            variantKey(item.size_label ?? '', item.color_label ?? '') ===
            variantKey(variant.sizeLabel, variant.colorLabel)
        )
        if (row) lines.push({ variantId: row.id, quantity: variant.stock })
      }
    } else if (input.stock > 0) {
      lines.push({ variantId: null, quantity: input.stock })
    }
    await addWarehouseStockRows(warehouseId, product.id, lines)
  }

  return (await fetchProductById(product.id)) ?? product
}

export async function updateProduct(
  id: string,
  input: Partial<ProductInput>
): Promise<void> {
  const payload: Record<string, unknown> = {}
  if (input.name !== undefined) {
    payload.name = input.name
    payload.slug = slugify(input.name)
  }
  if (input.description !== undefined) payload.description = input.description
  if (input.price !== undefined) payload.price = normalizeCop(input.price)
  if (input.salePrice !== undefined) {
    payload.sale_price =
      input.salePrice != null && input.salePrice > 0
        ? normalizeCop(input.salePrice)
        : null
  }
  if (input.costPrice !== undefined) {
    payload.cost_price =
      input.costPrice != null && input.costPrice > 0
        ? normalizeCop(input.costPrice)
        : null
  }
  if (input.vendorPrice !== undefined) {
    payload.vendor_price =
      input.vendorPrice != null && input.vendorPrice > 0
        ? normalizeCop(input.vendorPrice)
        : null
  }
  if (input.stock !== undefined && input.sizeScheme !== undefined && input.sizeScheme !== 'none') {
    payload.stock = 0
  }
  if (input.categoryId !== undefined) payload.category_id = input.categoryId
  if (input.isActive !== undefined) payload.is_active = input.isActive
  if (input.listedInStore !== undefined) payload.listed_in_store = input.listedInStore
  if (input.useColors !== undefined) {
    payload.use_colors = input.useColors
    payload.color_options = input.useColors ? (input.colorOptions ?? []) : []
  } else if (input.colorOptions !== undefined) {
    payload.color_options = input.colorOptions
  }
  if (input.sizeScheme !== undefined) {
    payload.size_scheme = input.sizeScheme
    if (input.sizeScheme !== 'none') payload.stock = 0
  }
  if (input.dispatchMode !== undefined || input.supplierId !== undefined) {
    const { data: current } = await supabase
      .from('products')
      .select('dispatch_mode, supplier_id')
      .eq('id', id)
      .single()

    const dispatchMode = (input.dispatchMode ??
      current?.dispatch_mode ??
      'store') as DispatchMode
    const supplierId =
      input.supplierId !== undefined ? input.supplierId : current?.supplier_id ?? null

    payload.dispatch_mode = dispatchMode
    if (dispatchMode === 'store') {
      payload.supplier_id = null
      payload.origin_city = DEFAULT_STORE_ORIGIN_CITY
    } else {
      payload.supplier_id = supplierId
      payload.origin_city = await resolveOriginCity('supplier', supplierId)
    }
  }

  payload.novelty_at = new Date().toISOString()

  const { error } = await supabase.from('products').update(payload).eq('id', id)
  if (error) {
    if (input.listedInStore !== undefined && /listed_in_store/i.test(error.message)) {
      const { listed_in_store: _listed, ...withoutListed } = payload
      void _listed
      const { error: retryError } = await supabase.from('products').update(withoutListed).eq('id', id)
      if (retryError) throw retryError
    } else {
      throw error
    }
  }

  const variantOptions = {
    useColors: input.useColors,
    colorOptions: input.colorOptions,
    preserveStock: true,
  }

  if (input.sizeScheme !== undefined && input.sizeScheme !== 'none' && input.variants) {
    await saveProductVariants(id, input.sizeScheme, input.variants, variantOptions)
  } else if (input.sizeScheme === 'none' && input.useColors && input.variants) {
    await saveProductVariants(id, 'none', input.variants, variantOptions)
  } else if (input.sizeScheme === 'none' && !input.useColors) {
    await supabase.from('product_variants').delete().eq('product_id', id)
  } else if (input.variants && input.variants.length > 0) {
    const { data: p } = await supabase
      .from('products')
      .select('size_scheme, use_colors, color_options')
      .eq('id', id)
      .single()
    if (p && (p.size_scheme !== 'none' || p.use_colors)) {
      await saveProductVariants(id, (p.size_scheme as SizeScheme) ?? 'none', input.variants, {
        useColors: Boolean(p.use_colors),
        colorOptions: (p.color_options as string[] | null) ?? [],
        preserveStock: true,
      })
    }
  }
}

export async function fetchProductById(id: string): Promise<Product | null> {
  const { data, error } = await supabase
    .from('products')
    .select(productSelectWithSuppliers)
    .eq('id', id)
    .maybeSingle()

  if (!error) return data as Product | null

  const { data: fallback, error: fallbackError } = await supabase
    .from('products')
    .select(productSelectBase)
    .eq('id', id)
    .maybeSingle()

  if (fallbackError) throw fallbackError
  return fallback as Product | null
}

async function resolveProductGoesToStore(
  warehouseId?: string | null,
  mapsToStore?: boolean | null
): Promise<boolean> {
  if (typeof mapsToStore === 'boolean') return mapsToStore
  if (!warehouseId) return true
  const { data, error } = await supabase
    .from('warehouses')
    .select('maps_to_store')
    .eq('id', warehouseId)
    .maybeSingle()
  if (error) throw error
  if (!data) {
    throw new Error('No se encontró la bodega seleccionada.')
  }
  return Boolean(data.maps_to_store)
}

async function addWarehouseStockRows(
  warehouseId: string,
  productId: string,
  lines: { variantId: string | null; quantity: number }[]
): Promise<void> {
  for (const line of lines.filter((row) => row.quantity > 0)) {
    const { error: rpcError } = await supabase.rpc('apply_warehouse_stock_delta', {
      p_warehouse_id: warehouseId,
      p_product_id: productId,
      p_variant_id: line.variantId,
      p_delta: line.quantity,
    })
    if (!rpcError) continue
    const { error } = await supabase.from('warehouse_stock').insert({
      warehouse_id: warehouseId,
      product_id: productId,
      variant_id: line.variantId,
      quantity: line.quantity,
    })
    if (error) throw error
  }
}

export async function saveProductVariants(
  productId: string,
  scheme: SizeScheme,
  variants: VariantInput[],
  options?: { useColors?: boolean; colorOptions?: string[]; preserveStock?: boolean }
): Promise<void> {
  const { data: existing, error: fetchError } = await supabase
    .from('product_variants')
    .select('id, size_label, color_label')
    .eq('product_id', productId)

  if (fetchError) throw fetchError

  const existingByKey = new Map(
    (existing ?? []).map((row) => [
      variantKey(row.size_label ?? '', row.color_label ?? ''),
      row.id,
    ])
  )

  const useColors = Boolean(options?.useColors)
  const colorOptions = options?.colorOptions ?? []
  const sizeOrder = [...getSizesForScheme(scheme)]
  const enabled = variants.filter((v) => v.enabled)
  const desiredKeys = new Set<string>()

  for (const v of enabled) {
    const key = variantKey(v.sizeLabel, v.colorLabel)
    desiredKeys.add(key)
    const sizeIdx = sizeOrder.indexOf(v.sizeLabel)
    const colorIdx = colorOptions.indexOf(v.colorLabel)
    const sortOrder =
      useColors && scheme !== 'none'
        ? sizeIdx * 100 + Math.max(0, colorIdx)
        : useColors
          ? Math.max(0, colorIdx)
          : Math.max(0, sizeIdx)

    const existingId = existingByKey.get(key)
    if (existingId) {
      const patch: { stock?: number; sort_order: number } = { sort_order: sortOrder }
      if (!options?.preserveStock) patch.stock = v.stock
      const { error } = await supabase
        .from('product_variants')
        .update(patch)
        .eq('id', existingId)
      if (error) throw error
    } else {
      const { error } = await supabase.from('product_variants').insert({
        product_id: productId,
        size_label: v.sizeLabel,
        color_label: v.colorLabel,
        stock: options?.preserveStock ? 0 : v.stock,
        sort_order: sortOrder,
      })
      if (error) throw error
    }
  }

  const toRemove = (existing ?? []).filter(
    (row) => !desiredKeys.has(variantKey(row.size_label ?? '', row.color_label ?? ''))
  )

  for (const row of toRemove) {
    const { error } = await supabase.from('product_variants').delete().eq('id', row.id)
    if (error) throw error
  }
}

export function buildVariantGrid(
  scheme: SizeScheme,
  useColors: boolean,
  colorOptions: string[]
): VariantInput[] {
  const colors = useColors ? colorOptions.filter(Boolean) : ['']
  const sizes = scheme === 'none' ? [''] : [...getSizesForScheme(scheme)]

  return sizes.flatMap((sizeLabel) =>
    colors.map((colorLabel) => ({
      sizeLabel,
      colorLabel,
      stock: 0,
      enabled: false,
    }))
  )
}

function variantColorKey(
  colorLabel: string,
  catalogColors: CatalogColor[]
): string {
  if (!colorLabel) return ''
  return (
    findCatalogColor(catalogColors, colorLabel)?.slug ??
    normalizeColorKey(colorLabel)
  )
}

export function variantsFromProduct(
  product: Product,
  catalogColors: CatalogColor[] = []
): VariantInput[] {
  const scheme = product.size_scheme ?? 'none'
  const useColors = Boolean(product.use_colors)
  const colorOptions = useColors
    ? productColorOptionsToSlugs(product.color_options, catalogColors)
    : []

  if (scheme === 'none' && !useColors) return []

  const existing = new Map(
    (product.product_variants ?? []).map((v) => [
      variantKey(
        v.size_label ?? '',
        variantColorKey(v.color_label ?? '', catalogColors)
      ),
      v,
    ])
  )

  const grid = buildVariantGrid(scheme, useColors, useColors ? colorOptions : [])

  return grid.map((row) => {
    const v = existing.get(variantKey(row.sizeLabel, row.colorLabel))
    return {
      sizeLabel: row.sizeLabel,
      colorLabel: row.colorLabel,
      stock: v?.stock ?? 0,
      enabled: v !== undefined,
    }
  })
}

export async function deleteProduct(id: string): Promise<void> {
  const { error } = await supabase.from('products').delete().eq('id', id)
  if (error) throw error
}

async function countProductImages(productId: string): Promise<number> {
  const { count, error } = await supabase
    .from('product_images')
    .select('id', { count: 'exact', head: true })
    .eq('product_id', productId)

  if (error) throw error
  return count ?? 0
}

async function ensurePrimaryProductImage(productId: string): Promise<void> {
  const { data, error } = await supabase
    .from('product_images')
    .select('id, is_primary')
    .eq('product_id', productId)
    .order('sort_order', { ascending: true })

  if (error) throw error
  if (!data?.length) return
  if (data.some((row) => row.is_primary)) return

  const { error: updateError } = await supabase
    .from('product_images')
    .update({ is_primary: true })
    .eq('id', data[0].id)

  if (updateError) throw updateError
}

async function uploadOneProductImage(
  productId: string,
  file: File,
  options: { isPrimary: boolean; sortOrder: number }
): Promise<string> {
  const ext = file.name.split('.').pop() ?? 'jpg'
  const path = `${productId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`

  const { error: uploadError } = await supabase.storage
    .from('product-images')
    .upload(path, file, { upsert: false })

  if (uploadError) throw uploadError

  const { data: urlData } = supabase.storage.from('product-images').getPublicUrl(path)
  const url = urlData.publicUrl

  if (options.isPrimary) {
    const { error: clearPrimaryError } = await supabase
      .from('product_images')
      .update({ is_primary: false })
      .eq('product_id', productId)
    if (clearPrimaryError) throw clearPrimaryError
  }

  const { error: imgError } = await supabase.from('product_images').insert({
    product_id: productId,
    url,
    alt_text: file.name,
    is_primary: options.isPrimary,
    sort_order: options.sortOrder,
  })

  if (imgError) throw imgError
  return url
}

/** @deprecated Usa uploadProductImages */
export async function uploadProductImage(productId: string, file: File): Promise<string> {
  await uploadProductImages(productId, [file])
  return getPrimaryImageUrl(productId)
}

async function getPrimaryImageUrl(productId: string): Promise<string> {
  const { data, error } = await supabase
    .from('product_images')
    .select('url')
    .eq('product_id', productId)
    .eq('is_primary', true)
    .maybeSingle()

  if (error) throw error
  if (data?.url) return data.url

  const { data: first, error: firstError } = await supabase
    .from('product_images')
    .select('url')
    .eq('product_id', productId)
    .order('sort_order', { ascending: true })
    .limit(1)
    .maybeSingle()

  if (firstError) throw firstError
  return first?.url ?? ''
}

export async function uploadProductImages(
  productId: string,
  files: File[]
): Promise<void> {
  if (files.length === 0) return

  const current = await countProductImages(productId)
  const allowed = Math.max(0, MAX_PRODUCT_IMAGES - current)
  const batch = files.slice(0, allowed)

  if (batch.length === 0) {
    throw new Error(`Máximo ${MAX_PRODUCT_IMAGES} imágenes por producto.`)
  }
  if (batch.length < files.length) {
    throw new Error(
      `Solo puedes añadir ${allowed} imagen(es) más (máximo ${MAX_PRODUCT_IMAGES} en total).`
    )
  }

  const { data: existingRows, error: existingError } = await supabase
    .from('product_images')
    .select('is_primary')
    .eq('product_id', productId)

  if (existingError) throw existingError
  const hasPrimary = existingRows?.some((row) => row.is_primary) ?? false

  for (let i = 0; i < batch.length; i++) {
    await uploadOneProductImage(productId, batch[i], {
      isPrimary: !hasPrimary && i === 0,
      sortOrder: current + i,
    })
  }

  await ensurePrimaryProductImage(productId)
}

export async function deleteProductImage(
  imageId: string,
  productId: string
): Promise<void> {
  const { error } = await supabase.from('product_images').delete().eq('id', imageId)
  if (error) throw error
  await ensurePrimaryProductImage(productId)
}

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('name')

  if (error) throw error
  return (data ?? []) as Category[]
}

export interface CategoryInput {
  name: string
  description?: string | null
  parentId?: string | null
  sortOrder?: number
}

export async function createCategory(input: CategoryInput): Promise<Category> {
  const name = input.name.trim()
  const slug = slugify(name)
  if (!slug) {
    throw new Error('El nombre debe incluir letras o números.')
  }

  const { data, error } = await supabase
    .from('categories')
    .insert({
      name,
      slug,
      description: input.description?.trim() || null,
      parent_id: input.parentId || null,
      sort_order: input.sortOrder ?? 0,
    })
    .select('*')
    .single()

  if (error) {
    if (error.code === '23505') {
      throw new Error('Ya existe una categoría con ese nombre.')
    }
    throw error
  }
  return data as Category
}

export async function updateCategory(
  id: string,
  input: Partial<CategoryInput>
): Promise<void> {
  const payload: Record<string, unknown> = {}
  if (input.name !== undefined) {
    payload.name = input.name
    payload.slug = slugify(input.name)
  }
  if (input.description !== undefined) payload.description = input.description
  if (input.parentId !== undefined) payload.parent_id = input.parentId || null
  if (input.sortOrder !== undefined) payload.sort_order = input.sortOrder

  const { error } = await supabase.from('categories').update(payload).eq('id', id)
  if (error) throw error
}

export async function deleteCategory(id: string): Promise<void> {
  const { error } = await supabase.from('categories').delete().eq('id', id)
  if (error) throw error
}

export async function updateOrderStatusAdmin(
  orderId: string,
  status: OrderStatus
): Promise<void> {
  const { error: rpcError } = await supabase.rpc('update_order_status_admin', {
    p_order_id: orderId,
    p_status: status,
  })

  if (!rpcError) return

  const { error } = await supabase.from('orders').update({ status }).eq('id', orderId)
  if (error) throw error
}

export async function fetchProfile(userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle()

  if (error) throw error
  return data
}

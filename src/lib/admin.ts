import { supabase } from '@/lib/supabase'
import { slugify } from '@/lib/format'
import type { Category, OrderStatus, Product } from '@/types/database'

const productSelect = `*, product_images ( * ), categories ( * )`

export async function fetchAdminProducts(): Promise<Product[]> {
  const { data, error } = await supabase
    .from('products')
    .select(productSelect)
    .order('created_at', { ascending: false })

  if (error) throw error
  return (data ?? []) as Product[]
}

export interface ProductInput {
  name: string
  description: string
  price: number
  stock: number
  categoryId: string | null
  isActive: boolean
}

export async function createProduct(input: ProductInput): Promise<Product> {
  const slug = slugify(input.name)
  const { data, error } = await supabase
    .from('products')
    .insert({
      name: input.name,
      slug,
      description: input.description || null,
      price: input.price,
      stock: input.stock,
      category_id: input.categoryId,
      is_active: input.isActive,
    })
    .select(productSelect)
    .single()

  if (error) throw error
  return data as Product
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
  if (input.price !== undefined) payload.price = input.price
  if (input.stock !== undefined) payload.stock = input.stock
  if (input.categoryId !== undefined) payload.category_id = input.categoryId
  if (input.isActive !== undefined) payload.is_active = input.isActive

  const { error } = await supabase.from('products').update(payload).eq('id', id)
  if (error) throw error
}

export async function deleteProduct(id: string): Promise<void> {
  const { error } = await supabase.from('products').delete().eq('id', id)
  if (error) throw error
}

export async function uploadProductImage(
  productId: string,
  file: File
): Promise<string> {
  const ext = file.name.split('.').pop() ?? 'jpg'
  const path = `${productId}/${Date.now()}.${ext}`

  const { error: uploadError } = await supabase.storage
    .from('product-images')
    .upload(path, file, { upsert: false })

  if (uploadError) throw uploadError

  const { data: urlData } = supabase.storage.from('product-images').getPublicUrl(path)
  const url = urlData.publicUrl

  const { error: imgError } = await supabase.from('product_images').insert({
    product_id: productId,
    url,
    alt_text: file.name,
    is_primary: true,
    sort_order: 0,
  })

  if (imgError) throw imgError
  return url
}

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .order('name')

  if (error) throw error
  return (data ?? []) as Category[]
}

export interface CategoryInput {
  name: string
  description: string
}

export async function createCategory(input: CategoryInput): Promise<Category> {
  const slug = slugify(input.name)
  const { data, error } = await supabase
    .from('categories')
    .insert({
      name: input.name,
      slug,
      description: input.description || null,
    })
    .select('*')
    .single()

  if (error) throw error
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

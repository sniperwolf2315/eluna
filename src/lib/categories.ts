import { supabase } from '@/lib/supabase'
import type { Category } from '@/types/database'

export interface CategoryTree {
  roots: Category[]
  childrenByParentId: Map<string, Category[]>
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

export function buildCategoryTree(categories: Category[]): CategoryTree {
  const childrenByParentId = new Map<string, Category[]>()
  const roots: Category[] = []

  for (const cat of categories) {
    if (cat.parent_id) {
      const list = childrenByParentId.get(cat.parent_id) ?? []
      list.push(cat)
      childrenByParentId.set(cat.parent_id, list)
    } else {
      roots.push(cat)
    }
  }

  return { roots, childrenByParentId }
}

export function getChildren(categories: Category[], parentId: string): Category[] {
  return categories.filter((c) => c.parent_id === parentId)
}

export function findCategoryBySlug(
  categories: Category[],
  slug: string
): Category | undefined {
  return categories.find((c) => c.slug === slug)
}

/** IDs de la categoría y todas sus subcategorías (para filtrar productos). */
export function getCategoryTreeIds(
  categoryId: string,
  categories: Category[]
): string[] {
  const ids = [categoryId]
  for (const child of getChildren(categories, categoryId)) {
    ids.push(...getCategoryTreeIds(child.id, categories))
  }
  return ids
}

/** Etiquetas para select admin con sangría. */
export function formatCategoriesForSelect(categories: Category[]): Array<{
  id: string
  label: string
}> {
  const { roots } = buildCategoryTree(categories)
  const rows: Array<{ id: string; label: string }> = []

  function walk(parent: Category, depth: number) {
    rows.push({
      id: parent.id,
      label: `${depth > 0 ? '— '.repeat(depth) : ''}${parent.name}`,
    })
    for (const child of getChildren(categories, parent.id)) {
      walk(child, depth + 1)
    }
  }

  for (const root of roots) {
    walk(root, 0)
  }

  return rows
}

import { CategoryTreeNav } from '@/components/CategoryTreeNav'
import type { Category } from '@/types/database'

interface CategoryFilterProps {
  categories: Category[]
  basePath?: string
}

export function CategoryFilter({ categories, basePath = '/productos' }: CategoryFilterProps) {
  return (
    <CategoryTreeNav
      categories={categories}
      linkMode={false}
      basePath={basePath}
      showSpecials
    />
  )
}

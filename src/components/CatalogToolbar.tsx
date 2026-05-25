import type { Category } from '@/types/database'
import { CategoryFilter } from '@/components/CategoryFilter'
import { PriceSort } from '@/components/PriceSort'

interface CatalogToolbarProps {
  categories: Category[]
  showCategoryFilter?: boolean
}

export function CatalogToolbar({
  categories,
  showCategoryFilter = true,
}: CatalogToolbarProps) {
  return (
    <div className="catalog-toolbar">
      {showCategoryFilter && categories.length > 0 && (
        <CategoryFilter categories={categories} />
      )}
      <PriceSort />
    </div>
  )
}

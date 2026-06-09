import type { Category } from '@/types/database'
import type { CatalogColor } from '@/types/catalogColor'
import { CategoryFilter } from '@/components/CategoryFilter'
import { ColorFilter } from '@/components/ColorFilter'
import { PriceSort } from '@/components/PriceSort'

interface CatalogToolbarProps {
  categories: Category[]
  catalogColors?: CatalogColor[]
  showCategoryFilter?: boolean
  showColorFilter?: boolean
}

export function CatalogToolbar({
  categories,
  catalogColors = [],
  showCategoryFilter = false,
  showColorFilter = true,
}: CatalogToolbarProps) {
  return (
    <div className="catalog-toolbar">
      {showCategoryFilter && categories.length > 0 && (
        <CategoryFilter categories={categories} />
      )}
      {showColorFilter && catalogColors.length > 0 && (
        <ColorFilter colors={catalogColors} />
      )}
      <PriceSort />
    </div>
  )
}

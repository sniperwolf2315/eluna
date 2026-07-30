import { ProductCatalog } from '@/components/ProductCatalog'

export function ProductsPage() {
  return (
    <div className="page page-products">
      <ProductCatalog
        title="Catálogo"
        showTitle={false}
        showFilters={false}
        fallbackWhenEmpty
      />
    </div>
  )
}

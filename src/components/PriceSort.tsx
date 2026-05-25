import { useSearchParams } from 'react-router-dom'
import { PRODUCT_SORT_OPTIONS, parseProductSort, type ProductSort } from '@/types/catalog'

export function PriceSort() {
  const [params, setParams] = useSearchParams()
  const active = parseProductSort(params.get('orden'))

  function setSort(value: ProductSort) {
    const next = new URLSearchParams(params)
    if (value === 'recientes') next.delete('orden')
    else next.set('orden', value)
    setParams(next)
  }

  return (
    <div className="price-sort">
      <label htmlFor="orden-precio" className="price-sort-label">
        Ordenar
      </label>
      <select
        id="orden-precio"
        className="price-sort-select"
        value={active}
        onChange={(e) => setSort(e.target.value as ProductSort)}
        aria-label="Ordenar por precio"
      >
        {PRODUCT_SORT_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  )
}

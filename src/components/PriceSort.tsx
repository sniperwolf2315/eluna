import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PRODUCT_SORT_OPTIONS, parseProductSort, type ProductSort } from '@/types/catalog'

interface PriceSortProps {
  variant?: 'default' | 'compact'
}

function SortIcon() {
  return (
    <svg
      className="price-sort-icon"
      viewBox="0 0 24 24"
      aria-hidden
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 7h10" />
      <path d="M4 12h7" />
      <path d="M4 17h4" />
      <path d="M18 6v12" />
      <path d="M15 9l3-3 3 3" />
      <path d="M15 15l3 3 3-3" />
    </svg>
  )
}

export function PriceSort({ variant = 'default' }: PriceSortProps) {
  const [params, setParams] = useSearchParams()
  const active = parseProductSort(params.get('orden'))
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  const activeLabel =
    PRODUCT_SORT_OPTIONS.find((opt) => opt.value === active)?.label ?? 'Más recientes'

  function setSort(value: ProductSort) {
    const next = new URLSearchParams(params)
    if (value === 'recientes') next.delete('orden')
    else next.set('orden', value)
    setParams(next)
    setOpen(false)
  }

  useEffect(() => {
    if (variant !== 'compact' || !open) return

    function onPointerDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, variant])

  if (variant === 'compact') {
    return (
      <div
        ref={rootRef}
        className={`price-sort price-sort--compact${open ? ' is-open' : ''}${
          active !== 'recientes' ? ' is-active' : ''
        }`}
      >
        <button
          type="button"
          className="price-sort-trigger"
          aria-label={`Ordenar: ${activeLabel}`}
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((value) => !value)}
        >
          <SortIcon />
        </button>
        {open && (
          <ul className="price-sort-menu" role="listbox" aria-label="Ordenar productos">
            {PRODUCT_SORT_OPTIONS.map((opt) => (
              <li key={opt.value} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={active === opt.value}
                  className={active === opt.value ? 'is-selected' : ''}
                  onClick={() => setSort(opt.value)}
                >
                  {opt.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    )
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

import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  buildCategoryTree,
  findCategoryBySlug,
  getChildren,
} from '@/lib/categories'
import { NOVELTIES_CATEGORY_SLUG, OFFERS_CATEGORY_SLUG } from '@/lib/products'
import type { Category } from '@/types/database'

interface CategoryTreeNavProps {
  categories: Category[]
  /** true en inicio (enlaces); false en catálogo (filtro por query) */
  linkMode?: boolean
  basePath?: string
  showSpecials?: boolean
}

export function CategoryTreeNav({
  categories,
  linkMode = false,
  basePath = '/productos',
  showSpecials = true,
}: CategoryTreeNavProps) {
  const [params, setParams] = useSearchParams()
  const active = linkMode ? null : params.get('categoria')
  const { roots } = useMemo(() => buildCategoryTree(categories), [categories])
  const [expandedParentId, setExpandedParentId] = useState<string | null>(null)

  useEffect(() => {
    if (linkMode || !active) return
    const cat = findCategoryBySlug(categories, active)
    if (!cat) return
    if (cat.parent_id) {
      setExpandedParentId(cat.parent_id)
      return
    }
    if (getChildren(categories, cat.id).length > 0) {
      setExpandedParentId(cat.id)
    }
  }, [active, categories, linkMode])

  function setCategory(slug: string | null) {
    const next = new URLSearchParams(params)
    if (slug) next.set('categoria', slug)
    else next.delete('categoria')
    setParams(next)
  }

  function toggleParent(parent: Category) {
    const children = getChildren(categories, parent.id)
    if (children.length > 0) {
      setExpandedParentId((id) => (id === parent.id ? null : parent.id))
    }
    if (!linkMode) {
      setCategory(parent.slug)
    }
  }

  function chipClass(isActive: boolean, extra = '') {
    return `filter-chip ${extra} ${isActive ? 'active' : ''}`.trim()
  }

  const expandedParent = expandedParentId
    ? categories.find((c) => c.id === expandedParentId)
    : null
  const subcategories = expandedParent
    ? getChildren(categories, expandedParent.id)
    : []

  return (
    <div className="category-tree-nav">
      <div className="category-filter category-tree-nav-main" role="tablist" aria-label="Categorías principales">
        {!linkMode && (
          <button
            type="button"
            role="tab"
            aria-selected={!active}
            className={chipClass(!active)}
            onClick={() => setCategory(null)}
          >
            Todas
          </button>
        )}
        {showSpecials && (
          <>
            {linkMode ? (
              <Link
                to={`${basePath}?categoria=${OFFERS_CATEGORY_SLUG}`}
                className="filter-chip filter-chip-offer"
              >
                Ofertas
              </Link>
            ) : (
              <button
                type="button"
                role="tab"
                aria-selected={active === OFFERS_CATEGORY_SLUG}
                className={chipClass(active === OFFERS_CATEGORY_SLUG, 'filter-chip-offer')}
                onClick={() => setCategory(OFFERS_CATEGORY_SLUG)}
              >
                Ofertas
              </button>
            )}
            {linkMode ? (
              <Link
                to={`${basePath}?categoria=${NOVELTIES_CATEGORY_SLUG}`}
                className="filter-chip"
              >
                Novedades
              </Link>
            ) : (
              <button
                type="button"
                role="tab"
                aria-selected={active === NOVELTIES_CATEGORY_SLUG}
                className={chipClass(active === NOVELTIES_CATEGORY_SLUG)}
                onClick={() => setCategory(NOVELTIES_CATEGORY_SLUG)}
              >
                Novedades
              </button>
            )}
          </>
        )}
        {roots.map((parent) => {
          const children = getChildren(categories, parent.id)
          const isParentActive =
            active === parent.slug ||
            children.some((c) => c.slug === active)
          const isExpanded = expandedParentId === parent.id

          if (linkMode && children.length === 0) {
            return (
              <Link
                key={parent.id}
                to={`${basePath}?categoria=${parent.slug}`}
                className="filter-chip"
              >
                {parent.name}
              </Link>
            )
          }

          if (linkMode) {
            return (
              <button
                key={parent.id}
                type="button"
                className={chipClass(isParentActive || isExpanded)}
                aria-expanded={isExpanded}
                onClick={() => toggleParent(parent)}
              >
                {parent.name}
              </button>
            )
          }

          return (
            <button
              key={parent.id}
              type="button"
              role="tab"
              aria-selected={isParentActive}
              aria-expanded={isExpanded}
              className={chipClass(isParentActive)}
              onClick={() => toggleParent(parent)}
            >
              {parent.name}
            </button>
          )
        })}
        {!linkMode && active && (
          <Link to={basePath} className="filter-clear small">
            Limpiar filtro
          </Link>
        )}
      </div>

      {subcategories.length > 0 && (
        <div
          className="category-filter category-tree-nav-sub"
          role="tablist"
          aria-label={`Subcategorías de ${expandedParent?.name ?? ''}`}
        >
          {subcategories.map((sub) =>
            linkMode ? (
              <Link
                key={sub.id}
                to={`${basePath}?categoria=${sub.slug}`}
                className="filter-chip filter-chip-sub"
              >
                {sub.name}
              </Link>
            ) : (
              <button
                key={sub.id}
                type="button"
                role="tab"
                aria-selected={active === sub.slug}
                className={chipClass(active === sub.slug, 'filter-chip-sub')}
                onClick={() => setCategory(sub.slug)}
              >
                {sub.name}
              </button>
            )
          )}
        </div>
      )}
    </div>
  )
}

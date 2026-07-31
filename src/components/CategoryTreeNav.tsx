import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  buildCategoryTree,
  findCategoryBySlug,
  getChildren,
} from '@/lib/categories'
import { NOVELTIES_CATEGORY_SLUG, OFFERS_CATEGORY_SLUG } from '@/lib/products'
import type { Category } from '@/types/database'

interface NavbarScrollStripProps {
  trackClassName: string
  ariaLabel: string
  fadeColor: string
  scrollToActiveKey?: string | null
  children: ReactNode
}

interface DragState {
  pointerId: number
  startX: number
  startScroll: number
  moved: boolean
}

function NavbarScrollStrip({
  trackClassName,
  ariaLabel,
  fadeColor,
  scrollToActiveKey,
  children,
}: NavbarScrollStripProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const suppressClickRef = useRef(false)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  const [isDragging, setIsDragging] = useState(false)

  const measure = useCallback(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const maxScroll = viewport.scrollWidth - viewport.clientWidth
    if (maxScroll <= 2) {
      setCanScrollLeft(false)
      setCanScrollRight(false)
      return
    }
    setCanScrollLeft(viewport.scrollLeft > 4)
    setCanScrollRight(viewport.scrollLeft < maxScroll - 4)
  }, [])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const runMeasure = () => measure()
    runMeasure()
    const raf = requestAnimationFrame(() => requestAnimationFrame(runMeasure))

    viewport.addEventListener('scroll', runMeasure, { passive: true })
    const observer = new ResizeObserver(runMeasure)
    observer.observe(viewport)

    return () => {
      cancelAnimationFrame(raf)
      viewport.removeEventListener('scroll', runMeasure)
      observer.disconnect()
    }
  }, [measure, children])

  useEffect(() => {
    if (!scrollToActiveKey) return
    const viewport = viewportRef.current
    if (!viewport) return
    const activeEl = viewport.querySelector<HTMLElement>('.category-navbar-item.active')
    activeEl?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
    const timer = window.setTimeout(measure, 320)
    return () => window.clearTimeout(timer)
  }, [scrollToActiveKey, measure])

  function scrollStep(direction: -1 | 1) {
    const viewport = viewportRef.current
    if (!viewport) return
    const step = Math.max(viewport.clientWidth * 0.65, 160)
    viewport.scrollBy({ left: direction * step, behavior: 'smooth' })
  }

  function endDrag(pointerId: number) {
    const viewport = viewportRef.current
    if (viewport?.hasPointerCapture(pointerId)) {
      viewport.releasePointerCapture(pointerId)
    }
    dragRef.current = null
    setIsDragging(false)
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    // Solo mouse: en touch el scroll nativo maneja el deslizamiento.
    if (e.button !== 0 || e.pointerType === 'touch') return
    const viewport = viewportRef.current
    if (!viewport) return

    suppressClickRef.current = false
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startScroll: viewport.scrollLeft,
      moved: false,
    }
    // No marcar is-dragging ni capturar pointer hasta superar el umbral:
    // si no, pointer-events:none / capture anulan el clic en Ofertas, etc.
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    const viewport = viewportRef.current
    if (!drag || !viewport || drag.pointerId !== e.pointerId) return

    const delta = e.clientX - drag.startX
    if (!drag.moved) {
      if (Math.abs(delta) <= 6) return
      drag.moved = true
      suppressClickRef.current = true
      setIsDragging(true)
      if (!viewport.hasPointerCapture(e.pointerId)) {
        viewport.setPointerCapture(e.pointerId)
      }
    }
    viewport.scrollLeft = drag.startScroll - delta
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== e.pointerId) return
    endDrag(e.pointerId)
  }

  function handleClickCapture(e: React.MouseEvent<HTMLDivElement>) {
    if (!suppressClickRef.current) return
    e.preventDefault()
    e.stopPropagation()
    suppressClickRef.current = false
  }

  const wrapClass = [
    'category-navbar-scroll',
    canScrollLeft ? 'can-scroll-left' : '',
    canScrollRight ? 'can-scroll-right' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const trackClass = [
    trackClassName,
    isDragging ? 'is-dragging' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={wrapClass}
      style={{ '--navbar-fade': fadeColor } as React.CSSProperties}
    >
      {canScrollLeft && (
        <button
          type="button"
          className="category-navbar-scroll-btn category-navbar-scroll-btn--prev"
          aria-label="Desplazar categorías a la izquierda"
          onClick={() => scrollStep(-1)}
        >
          <span aria-hidden>‹</span>
        </button>
      )}
      <div
        ref={viewportRef}
        className={trackClass}
        role="tablist"
        aria-label={ariaLabel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClickCapture={handleClickCapture}
      >
        {children}
      </div>
      {canScrollRight && (
        <button
          type="button"
          className="category-navbar-scroll-btn category-navbar-scroll-btn--next"
          aria-label="Desplazar categorías a la derecha"
          onClick={() => scrollStep(1)}
        >
          <span aria-hidden>›</span>
        </button>
      )}
    </div>
  )
}

interface CategoryTreeNavProps {
  categories: Category[]
  /** true en inicio (enlaces); false en catálogo (filtro por query) */
  linkMode?: boolean
  basePath?: string
  showSpecials?: boolean
  /** chips = pastillas; bar = franja horizontal; select = desplegables */
  variant?: 'chips' | 'bar' | 'select'
  /** Puntero dentro de la barra (solo variant bar): muestra subcategorías */
  navbarHovered?: boolean
}

export function CategoryTreeNav({
  categories,
  linkMode = false,
  basePath = '/productos',
  showSpecials = true,
  variant = 'chips',
  navbarHovered = false,
}: CategoryTreeNavProps) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const active = params.get('categoria')
  const { roots } = useMemo(() => buildCategoryTree(categories), [categories])
  const [expandedParentId, setExpandedParentId] = useState<string | null>(null)
  const [suppressHoverFx, setSuppressHoverFx] = useState(false)

  const impliedParentId = useMemo(() => {
    if (!active) return null
    const cat = findCategoryBySlug(categories, active)
    if (!cat) return null
    if (cat.parent_id) return cat.parent_id
    if (getChildren(categories, cat.id).length > 0) return cat.id
    return null
  }, [active, categories])

  useEffect(() => {
    if (variant !== 'bar') {
      if (!active) return
      const cat = findCategoryBySlug(categories, active)
      if (!cat) return
      if (cat.parent_id) {
        setExpandedParentId(cat.parent_id)
        return
      }
      if (getChildren(categories, cat.id).length > 0) {
        setExpandedParentId(cat.id)
      }
      return
    }

    const onScroll = () => {
      setSuppressHoverFx(true)
      setExpandedParentId(null)
    }
    const onPointerMove = () => setSuppressHoverFx(false)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pointermove', onPointerMove)
    }
  }, [variant, active, categories])

  function applyCategory(slug: string | null) {
    if (linkMode) {
      navigate(slug ? `${basePath}?categoria=${slug}` : basePath)
      return
    }
    const next = new URLSearchParams(params)
    if (slug) next.set('categoria', slug)
    else next.delete('categoria')
    setParams(next)
  }

  if (variant === 'select') {
    const activeCat = active ? findCategoryBySlug(categories, active) : undefined
    const isSpecial =
      active === OFFERS_CATEGORY_SLUG || active === NOVELTIES_CATEGORY_SLUG
    const parentCat = isSpecial
      ? undefined
      : activeCat?.parent_id
        ? categories.find((c) => c.id === activeCat.parent_id)
        : activeCat && getChildren(categories, activeCat.id).length > 0
          ? activeCat
          : activeCat

    const categoryValue =
      !active || !activeCat
        ? ''
        : active === OFFERS_CATEGORY_SLUG
          ? OFFERS_CATEGORY_SLUG
          : active === NOVELTIES_CATEGORY_SLUG
            ? NOVELTIES_CATEGORY_SLUG
            : parentCat?.slug ?? activeCat.slug

    const subcategories =
      parentCat && !isSpecial ? getChildren(categories, parentCat.id) : []
    const showSubSelect = subcategories.length > 0
    const subValue =
      activeCat?.parent_id && parentCat && active && active !== parentCat.slug
        ? active
        : ''

    return (
      <div className="category-tree-nav category-tree-nav--select">
        <label className="category-select-wrap">
          <span className="sr-only">Categoría</span>
          <select
            className="category-select"
            value={categoryValue}
            aria-label="Categoría"
            onChange={(e) => {
              const value = e.target.value
              applyCategory(value || null)
            }}
          >
            {!linkMode && <option value="">Todas las categorías</option>}
            {linkMode && <option value="">Explorar todo</option>}
            {showSpecials && (
              <>
                <option value={OFFERS_CATEGORY_SLUG}>Ofertas</option>
                <option value={NOVELTIES_CATEGORY_SLUG}>Novedades</option>
              </>
            )}
            {roots.map((parent) => (
              <option key={parent.id} value={parent.slug}>
                {parent.name}
              </option>
            ))}
          </select>
        </label>

        {showSubSelect && parentCat && (
          <label className="category-select-wrap">
            <span className="sr-only">Subcategoría de {parentCat.name}</span>
            <select
              className="category-select category-select--sub"
              value={subValue}
              aria-label={`Subcategoría de ${parentCat.name}`}
              onChange={(e) => {
                const value = e.target.value
                applyCategory(value || parentCat.slug)
              }}
            >
              <option value="">Todas en {parentCat.name}</option>
              {subcategories.map((sub) => (
                <option key={sub.id} value={sub.slug}>
                  {sub.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {!linkMode && active && (
          <button
            type="button"
            className="category-select-clear"
            onClick={() => applyCategory(null)}
          >
            Limpiar
          </button>
        )}
      </div>
    )
  }

  function releaseFocus(el: EventTarget & { blur?: () => void }) {
    if (variant === 'bar') el.blur?.()
  }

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
    const base = variant === 'bar' ? 'category-navbar-item' : 'filter-chip'
    return `${base} ${extra} ${isActive ? 'active' : ''}`.trim()
  }

  // Mantener submenú abierto tras clic (touch / PCs sin hover estable).
  const subParentId =
    variant === 'bar'
      ? expandedParentId ?? (navbarHovered ? impliedParentId : null)
      : expandedParentId

  const expandedParent = subParentId
    ? categories.find((c) => c.id === subParentId)
    : null
  const subcategories = expandedParent
    ? getChildren(categories, expandedParent.id)
    : []

  const rootClass = [
    'category-tree-nav',
    variant === 'bar' ? 'category-tree-nav--bar' : '',
    variant === 'bar' && suppressHoverFx ? 'category-tree-nav--suppress-hover' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const mainTrackClass = `category-filter category-tree-nav-main${
    variant === 'bar' ? ' category-navbar-track' : ''
  }`

  const mainTrackContent = (
    <>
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
                className={chipClass(active === OFFERS_CATEGORY_SLUG, 'filter-chip-offer')}
                onClick={(e) => releaseFocus(e.currentTarget)}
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
                className={chipClass(active === NOVELTIES_CATEGORY_SLUG)}
                onClick={(e) => releaseFocus(e.currentTarget)}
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
          const isExpanded =
            variant === 'bar'
              ? subParentId === parent.id
              : expandedParentId === parent.id

          if (linkMode && children.length === 0) {
            return (
              <Link
                key={parent.id}
                to={`${basePath}?categoria=${parent.slug}`}
                className={chipClass(active === parent.slug)}
                onClick={(e) => releaseFocus(e.currentTarget)}
              >
                {parent.name}
              </Link>
            )
          }

          if (linkMode) {
            return (
              <Link
                key={parent.id}
                to={`${basePath}?categoria=${parent.slug}`}
                className={`${chipClass(isParentActive)}${isExpanded ? ' is-expanded' : ''}`}
                aria-expanded={isExpanded}
                onClick={(e) => {
                  if (children.length > 0) toggleParent(parent)
                  releaseFocus(e.currentTarget)
                }}
              >
                {parent.name}
              </Link>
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
    </>
  )

  const subTrackContent = subcategories.map((sub) =>
            linkMode ? (
              <Link
                key={sub.id}
                to={`${basePath}?categoria=${sub.slug}`}
                className={chipClass(active === sub.slug, 'filter-chip-sub')}
                onClick={(e) => releaseFocus(e.currentTarget)}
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
          )

  return (
    <div className={rootClass}>
      {variant === 'bar' ? (
        <NavbarScrollStrip
          trackClassName={mainTrackClass}
          ariaLabel="Categorías principales"
          fadeColor="#5c4e42"
          scrollToActiveKey={active}
        >
          {mainTrackContent}
        </NavbarScrollStrip>
      ) : (
        <div className={mainTrackClass} role="tablist" aria-label="Categorías principales">
          {mainTrackContent}
        </div>
      )}

      {subcategories.length > 0 &&
        (variant === 'bar' ? (
          <NavbarScrollStrip
            trackClassName="category-filter category-tree-nav-sub category-navbar-subtrack"
            ariaLabel={`Subcategorías de ${expandedParent?.name ?? ''}`}
            fadeColor="#6d5d4f"
            scrollToActiveKey={active}
          >
            {subTrackContent}
          </NavbarScrollStrip>
        ) : (
          <div
            className="category-filter category-tree-nav-sub"
            role="tablist"
            aria-label={`Subcategorías de ${expandedParent?.name ?? ''}`}
          >
            {subTrackContent}
          </div>
        ))}
    </div>
  )
}

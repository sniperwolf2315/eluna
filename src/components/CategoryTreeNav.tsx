import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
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
  autoCarousel?: boolean
  children: ReactNode
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function measureStripContentWidth(container: HTMLElement): number {
  const items = container.querySelectorAll<HTMLElement>('.category-navbar-item, .filter-clear')
  if (items.length === 0) return container.scrollWidth

  const styles = getComputedStyle(container)
  const gap = Number.parseFloat(styles.gap || styles.columnGap || '0') || 4
  let total = 0
  items.forEach((item, index) => {
    total += item.offsetWidth
    if (index > 0) total += gap
  })
  return total
}

function NavbarScrollStrip({
  trackClassName,
  ariaLabel,
  fadeColor,
  scrollToActiveKey,
  autoCarousel = false,
  children,
}: NavbarScrollStripProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const setRef = useRef<HTMLDivElement>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  const [carouselActive, setCarouselActive] = useState(false)
  const [paused, setPaused] = useState(false)
  const [marqueeDuration, setMarqueeDuration] = useState('48s')

  const measure = useCallback(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const set =
      setRef.current ??
      viewport.querySelector<HTMLElement>('.category-navbar-carousel-set')
    const contentWidth = set
      ? measureStripContentWidth(set)
      : measureStripContentWidth(viewport)
    const overflow = contentWidth > viewport.clientWidth + 2
    const useCarousel = overflow && autoCarousel && !prefersReducedMotion()
    setCarouselActive(useCarousel)

    if (useCarousel && set) {
      setMarqueeDuration(`${Math.max(set.scrollWidth / 18, 24)}s`)
      setCanScrollLeft(true)
      setCanScrollRight(true)
      return
    }

    const maxScroll = viewport.scrollWidth - viewport.clientWidth
    if (maxScroll <= 2) {
      setCanScrollLeft(false)
      setCanScrollRight(false)
      return
    }
    setCanScrollLeft(viewport.scrollLeft > 4)
    setCanScrollRight(viewport.scrollLeft < maxScroll - 4)
  }, [autoCarousel])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const runMeasure = () => measure()
    runMeasure()
    const raf = requestAnimationFrame(() => requestAnimationFrame(runMeasure))

    viewport.addEventListener('scroll', runMeasure, { passive: true })
    const observer = new ResizeObserver(runMeasure)
    observer.observe(viewport)
    const setEl = setRef.current ?? viewport.querySelector('.category-navbar-carousel-set')
    if (setEl) observer.observe(setEl)

    return () => {
      cancelAnimationFrame(raf)
      viewport.removeEventListener('scroll', runMeasure)
      observer.disconnect()
    }
  }, [measure, children, carouselActive])

  useEffect(() => {
    if (!carouselActive) return
    const clone = viewportRef.current?.querySelector('.category-navbar-carousel-set--clone')
    clone?.querySelectorAll('a, button').forEach((el) => el.setAttribute('tabindex', '-1'))
  }, [carouselActive, children])

  useEffect(() => {
    if (!scrollToActiveKey || carouselActive) return
    const viewport = viewportRef.current
    if (!viewport) return
    const activeEl = viewport.querySelector<HTMLElement>('.category-navbar-item.active')
    activeEl?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
    const timer = window.setTimeout(measure, 320)
    return () => window.clearTimeout(timer)
  }, [scrollToActiveKey, carouselActive, measure])

  useEffect(() => {
    if (!scrollToActiveKey || !carouselActive) return
    setPaused(true)
    const timer = window.setTimeout(() => setPaused(false), 4500)
    return () => window.clearTimeout(timer)
  }, [scrollToActiveKey, carouselActive])

  const wrapClass = [
    'category-navbar-scroll',
    carouselActive ? 'is-carousel' : '',
    paused ? 'is-paused' : '',
    canScrollLeft ? 'can-scroll-left' : '',
    canScrollRight ? 'can-scroll-right' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={wrapClass}
      style={{ '--navbar-fade': fadeColor } as React.CSSProperties}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => {
        window.setTimeout(() => setPaused(false), 3500)
      }}
    >
      <div
        ref={viewportRef}
        className={`${trackClassName}${carouselActive ? ' category-navbar-carousel-viewport' : ''}`}
        role={carouselActive ? undefined : 'tablist'}
        aria-label={carouselActive ? undefined : ariaLabel}
      >
        {carouselActive ? (
          <div
            className="category-navbar-carousel-track"
            style={{ '--marquee-duration': marqueeDuration } as React.CSSProperties}
          >
            <div
              ref={setRef}
              className="category-navbar-carousel-set"
              role="tablist"
              aria-label={ariaLabel}
            >
              {children}
            </div>
            <div
              className="category-navbar-carousel-set category-navbar-carousel-set--clone"
              aria-hidden="true"
            >
              {children}
            </div>
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  )
}

interface CategoryTreeNavProps {
  categories: Category[]
  /** true en inicio (enlaces); false en catálogo (filtro por query) */
  linkMode?: boolean
  basePath?: string
  showSpecials?: boolean
  /** chips = pastillas; bar = franja horizontal tipo nav (header) */
  variant?: 'chips' | 'bar'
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

  const subParentId =
    variant === 'bar'
      ? navbarHovered
        ? expandedParentId ?? impliedParentId
        : null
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
              <button
                key={parent.id}
                type="button"
                className={`${chipClass(active === parent.slug)}${isExpanded ? ' is-expanded' : ''}`}
                aria-expanded={isExpanded}
                onClick={(e) => {
                  toggleParent(parent)
                  releaseFocus(e.currentTarget)
                }}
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
          autoCarousel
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

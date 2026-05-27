import type { CSSProperties } from 'react'
import { findCatalogColor } from '@/lib/catalogColors'
import type { CatalogColor } from '@/types/catalogColor'

interface ColorFlowerProps {
  hex: string
  /** Accesibilidad (no se muestra como texto visible) */
  label: string
  size?: 'sm' | 'md' | 'lg'
  selected?: boolean
  className?: string
}

/** Flor pequeña rellena con el color del catálogo. */
export function ColorFlower({
  hex,
  label,
  size = 'md',
  selected = false,
  className = '',
}: ColorFlowerProps) {
  const isLight =
    hex.toUpperCase() === '#F5F5F5' ||
    hex.toUpperCase() === '#FFFFFF' ||
    hex.toUpperCase() === '#FFF'

  return (
    <span
      className={`color-flower color-flower--${size} ${selected ? 'is-selected' : ''} ${
        isLight ? 'color-flower--light' : ''
      } ${className}`.trim()}
      style={{ '--flower-fill': hex } as CSSProperties}
      title={label}
      aria-label={label}
      role="img"
    >
      <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <circle className="color-flower-petal" cx="16" cy="7" r="5.5" />
        <circle className="color-flower-petal" cx="24.5" cy="12" r="5.5" />
        <circle className="color-flower-petal" cx="22" cy="21.5" r="5.5" />
        <circle className="color-flower-petal" cx="10" cy="21.5" r="5.5" />
        <circle className="color-flower-petal" cx="7.5" cy="12" r="5.5" />
        <circle className="color-flower-center" cx="16" cy="16" r="4" />
      </svg>
    </span>
  )
}

interface ColorFlowerBySlugProps {
  slugOrName: string
  catalogColors: CatalogColor[]
  size?: 'sm' | 'md' | 'lg'
  selected?: boolean
  className?: string
}

export function ColorFlowerBySlug({
  slugOrName,
  catalogColors,
  size = 'md',
  selected,
  className,
}: ColorFlowerBySlugProps) {
  const color = findCatalogColor(catalogColors, slugOrName)
  if (!color) {
    return (
      <span className={`color-flower-fallback ${className}`} title={slugOrName}>
        {slugOrName}
      </span>
    )
  }
  return (
    <ColorFlower
      hex={color.hex}
      label={color.name}
      size={size}
      selected={selected}
      className={className}
    />
  )
}

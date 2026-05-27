import { Link } from 'react-router-dom'
import { ElunaAnimatedLogo } from '@/components/ElunaAnimatedLogo'

interface BrandLogoProps {
  to?: string
  className?: string
  onClick?: () => void
}

/** Marca: logo animado + nombre Eluna (tamaño alineado al header). */
export function BrandLogo({ to = '/', className = '', onClick }: BrandLogoProps) {
  const content = (
    <>
      <ElunaAnimatedLogo size={36} />
      <span className="brand-logo-text">Eluna</span>
    </>
  )

  if (to) {
    return (
      <Link to={to} className={`logo brand-logo ${className}`.trim()} onClick={onClick}>
        {content}
      </Link>
    )
  }

  return <span className={`logo brand-logo ${className}`.trim()}>{content}</span>
}

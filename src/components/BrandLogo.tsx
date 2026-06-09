import { Link } from 'react-router-dom'

interface BrandLogoProps {
  to?: string
  className?: string
  onClick?: () => void
}

/** Marca oficial: imagen ELUNA con tipografía de marca. */
export function BrandLogo({ to = '/', className = '', onClick }: BrandLogoProps) {
  const content = (
    <img
      src="/images/eluna-brand.png"
      alt="ELUNA — Sueña bonito, vive bonito"
      className="brand-logo-img"
      width={160}
      height={80}
      decoding="async"
    />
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

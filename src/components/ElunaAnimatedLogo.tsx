import type { CSSProperties } from 'react'

const DEFAULT_LOGO_SRC =
  import.meta.env.VITE_BRAND_LOGO_URL?.trim() ||
  'https://cdn.beacons.ai/user_content/eQ127a1uMGOFB2G6XsxXN4ud8Dx2/profile_eluashop.png'

interface ElunaAnimatedLogoProps {
  /** Altura del avatar en px (alinear con el texto del header ~32–40) */
  size?: number
  src?: string
  className?: string
}

/** Logo con borde rose-gold giratorio, brillo y “respiración” (versión compacta para header). */
export function ElunaAnimatedLogo({
  size = 36,
  src = DEFAULT_LOGO_SRC,
  className = '',
}: ElunaAnimatedLogoProps) {
  return (
    <span
      className={`eluna-animated-logo ${className}`.trim()}
      style={
        {
          '--eluna-logo-size': `${size}px`,
        } as CSSProperties
      }
      aria-hidden
    >
      <span className="eluna-animated-logo__border" />
      <span className="eluna-animated-logo__sparkles" />
      <img src={src} alt="" className="eluna-animated-logo__img" decoding="async" />
    </span>
  )
}

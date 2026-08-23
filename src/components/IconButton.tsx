import type { ButtonHTMLAttributes } from 'react'

export type CrudIcon = 'plus' | 'save' | 'edit' | 'trash' | 'cancel' | 'folderPlus'

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: CrudIcon
  /** Texto accesible y tooltip al pasar el mouse. */
  label: string
  variant?: 'ghost' | 'primary' | 'danger'
  busy?: boolean
}

function Icon({ name }: { name: CrudIcon }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.85,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }

  switch (name) {
    case 'plus':
      return (
        <svg {...common}>
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </svg>
      )
    case 'save':
      return (
        <svg {...common}>
          <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
          <path d="M17 21v-8H7v8" />
          <path d="M7 3v5h8" />
        </svg>
      )
    case 'edit':
      return (
        <svg {...common}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      )
    case 'trash':
      return (
        <svg {...common}>
          <path d="M3 6h18" />
          <path d="M8 6V4h8v2" />
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
        </svg>
      )
    case 'cancel':
      return (
        <svg {...common}>
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      )
    case 'folderPlus':
      return (
        <svg {...common}>
          <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
          <path d="M12 10v6" />
          <path d="M9 13h6" />
        </svg>
      )
  }
}

function Spinner() {
  return (
    <svg className="icon-btn-spinner" viewBox="0 0 24 24" aria-hidden>
      <circle
        cx="12"
        cy="12"
        r="8"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeDasharray="36"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function IconButton({
  icon,
  label,
  variant = 'ghost',
  busy = false,
  className = '',
  disabled,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const tone = variant === 'danger' ? 'icon-btn-danger' : `icon-btn-${variant}`
  return (
    <button
      {...rest}
      type={type}
      className={`icon-btn ${tone} ${className}`.trim()}
      aria-label={label}
      title={label}
      disabled={disabled || busy}
    >
      {busy ? <Spinner /> : <Icon name={icon} />}
    </button>
  )
}

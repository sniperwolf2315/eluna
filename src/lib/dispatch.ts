import type { DispatchMode } from '@/types/database'

/** Ciudad por defecto para productos que despacha Eluna (solo cálculo interno) */
export const DEFAULT_STORE_ORIGIN_CITY = 'Facatativá'

export const DISPATCH_OPTIONS: { value: DispatchMode; label: string; hint: string }[] = [
  {
    value: 'store',
    label: 'Despacha Eluna (tienda)',
    hint: 'Envío calculado desde la tienda (origen interno)',
  },
  {
    value: 'supplier',
    label: 'Proveedor envía al cliente',
    hint: 'Elige el proveedor de la lista; sin cargo de envío en checkout',
  },
]

export function dispatchModeLabel(mode: DispatchMode): string {
  return DISPATCH_OPTIONS.find((o) => o.value === mode)?.label ?? mode
}

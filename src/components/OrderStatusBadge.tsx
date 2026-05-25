import type { OrderStatus } from '@/types/database'

const labels: Record<OrderStatus, string> = {
  pendiente: 'Pendiente',
  pagado: 'Pagado',
  enviado: 'Enviado',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
}

const classes: Record<OrderStatus, string> = {
  pendiente: 'tag-warn',
  pagado: 'tag-ok',
  enviado: 'tag-info',
  entregado: 'tag-ok',
  cancelado: 'tag-muted',
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`tag ${classes[status]}`}>{labels[status]}</span>
}

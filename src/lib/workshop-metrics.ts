import { isTimestampInRange } from '@/lib/format'

export interface MetricsOrderItemInput {
  type?: string | null
  quantity: number | null
  unit_price: number | null
  approved: boolean | null
}

export interface MetricsOrderInput {
  id: string
  status: string | null
  created_at: string | null
  updated_at: string | null
  order_items?: MetricsOrderItemInput[] | null
}

export interface OrderPeriodEvaluation {
  status: string
  isActive: boolean
  isDeliveredInPeriod: boolean
  inPeriodForRevenue: boolean
  approvedLabor: number
  approvedTotal: number
  hasApprovedItems: boolean
}

export interface WorkshopPeriodTotals {
  activeBikesCount: number
  deliveredInPeriodCount: number
  approvedLabor: number
  approvedRevenue: number
  ordersWithApprovedItemsCount: number
  averageTicket: number
}

/**
 * Regla temporal unificada (America/Bogota) compartida entre `/dashboard/orders`
 * y `/dashboard/performance`:
 * - **Motos Activas:** órdenes con estado distinto a `delivered` y `cancelled` (actuales en taller).
 * - **Entregadas en el período:** órdenes con `status === 'delivered'` cuya fecha de cierre/actualización
 *   (`updated_at || created_at`) cae dentro del rango `[startMs, endMs)`.
 * - **Ingresos Aprobados / Mano de Obra Aprobada:** ítems con `approved === true` de órdenes
 *   no canceladas atribuidas al período mediante la fecha efectiva de la orden:
 *   - Si `status === 'delivered'`, se atribuye a su fecha de cierre (`updated_at || created_at`) para
 *     que cada entrega del período cuadre 1:1 con su ingreso y nunca se duplique entre meses.
 *   - Si la orden sigue abierta (no `delivered` ni `cancelled`), se atribuye a su fecha de ingreso (`created_at`).
 */
export function evaluateOrderForPeriod(
  order: MetricsOrderInput,
  startMs: number | null,
  endMs: number | null
): OrderPeriodEvaluation {
  const status = order.status || 'received'
  const isActive = status !== 'delivered' && status !== 'cancelled'
  const closingTimestamp = order.updated_at || order.created_at
  const isDeliveredInPeriod =
    status === 'delivered' && isTimestampInRange(closingTimestamp, startMs, endMs)

  const attributionTimestamp =
    status === 'delivered' ? closingTimestamp : order.created_at
  const inPeriodForRevenue =
    status !== 'cancelled' && isTimestampInRange(attributionTimestamp, startMs, endMs)

  let approvedLabor = 0
  let approvedTotal = 0
  let hasApprovedItems = false

  if (inPeriodForRevenue) {
    for (const item of order.order_items || []) {
      if (item.approved !== true) continue
      hasApprovedItems = true
      const lineTotal = Number(item.quantity ?? 1) * Number(item.unit_price ?? 0)
      approvedTotal += lineTotal
      if (item.type === 'labor') {
        approvedLabor += lineTotal
      }
    }
  }

  return {
    status,
    isActive,
    isDeliveredInPeriod,
    inPeriodForRevenue,
    approvedLabor,
    approvedTotal,
    hasApprovedItems,
  }
}

/**
 * Calcula los KPIs globales del taller para un período dado en `America/Bogota`.
 * Garantiza cuadre 1:1 con la suma de mecánicos + "Sin asignar" en `/dashboard/performance`.
 */
export function calculateWorkshopPeriodTotals(
  orders: MetricsOrderInput[],
  startMs: number | null,
  endMs: number | null
): WorkshopPeriodTotals {
  let activeBikesCount = 0
  let deliveredInPeriodCount = 0
  let approvedLabor = 0
  let approvedRevenue = 0
  let ordersWithApprovedItemsCount = 0

  for (const order of orders) {
    const evalResult = evaluateOrderForPeriod(order, startMs, endMs)
    if (evalResult.isActive) {
      activeBikesCount += 1
    }
    if (evalResult.isDeliveredInPeriod) {
      deliveredInPeriodCount += 1
    }
    if (evalResult.inPeriodForRevenue) {
      approvedLabor += evalResult.approvedLabor
      approvedRevenue += evalResult.approvedTotal
      if (evalResult.hasApprovedItems) {
        ordersWithApprovedItemsCount += 1
      }
    }
  }

  const averageTicket =
    ordersWithApprovedItemsCount > 0
      ? Math.round(approvedRevenue / ordersWithApprovedItemsCount)
      : 0

  return {
    activeBikesCount,
    deliveredInPeriodCount,
    approvedLabor,
    approvedRevenue,
    ordersWithApprovedItemsCount,
    averageTicket,
  }
}

import { Database } from '@/types/database.types'
import { validateSafeUrl } from './sanitize'

export type WorkOrderStatus = Database['public']['Enums']['order_status']

export const WORKORDER_STATUS_ORDER: WorkOrderStatus[] = [
  'received',
  'diagnosing',
  'waiting_approval',
  'in_progress',
  'testing',
  'ready',
  'delivered',
]

export const WORKORDER_STATUS_LABELS: Record<WorkOrderStatus, string> = {
  received: 'Recibida',
  diagnosing: 'Diagnosticando',
  waiting_approval: 'Esperando Aprobación',
  in_progress: 'En Reparación',
  testing: 'Control de Calidad',
  ready: 'Lista para Entrega',
  delivered: 'Entregada',
  cancelled: 'Cancelada',
}

export function getWorkOrderStatusLabel(status: string | null | undefined): string {
  if (!status) return 'Recibida'
  return WORKORDER_STATUS_LABELS[status as WorkOrderStatus] || status
}

export function normalizePlate(plate: string): string {
  return plate.replace(/[\s-]+/g, '').toUpperCase()
}

/**
 * Genera variantes exactas de búsqueda para encontrar placas registradas tanto
 * en formato compacto ("ABC99Z") como con guiones históricos ("ABC-99Z").
 */
export function getPlateSearchVariants(plate: string): string[] {
  const rawUpper = plate.trim().replace(/\s+/g, '').toUpperCase()
  const compact = normalizePlate(plate)
  const variants = new Set<string>()

  if (compact) variants.add(compact)
  if (rawUpper) variants.add(rawUpper)

  if (compact.length >= 4) {
    for (let i = 2; i < compact.length; i += 1) {
      variants.add(`${compact.slice(0, i)}-${compact.slice(i)}`)
    }
  }

  return Array.from(variants)
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isValidUUID(value: string): boolean {
  return typeof value === 'string' && UUID_REGEX.test(value.trim())
}

export function parseMediaUrls(mediaUrls: unknown): string[] {
  if (!Array.isArray(mediaUrls)) return []
  return mediaUrls.filter(
    (u): u is string => typeof u === 'string' && u.length > 0 && validateSafeUrl(u)
  )
}

export const FUEL_LEVEL_LABELS: Record<string, string> = {
  empty: 'Vacío',
  low: '1/4',
  half: '1/2',
  high: '3/4',
  full: 'Lleno',
}

export function getFuelLevelLabel(level: string | null | undefined): string {
  if (!level) return 'No registrado'
  return FUEL_LEVEL_LABELS[level] || level
}

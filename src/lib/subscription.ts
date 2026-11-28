import 'server-only'
import { createAdminSupabaseClient } from '@/supabase/admin'
import { isValidUUID } from '@/lib/workorder-status'
import {
  EvaluatedSubscription,
  evaluateSubscription,
  WorkshopSubscriptionRow,
} from '@/lib/subscription-shared'

export * from '@/lib/subscription-shared'

export interface WorkshopSubscriptionStatus extends EvaluatedSubscription {
  workshopId: string
  workshopSlug: string
  workshopName: string
  subscription: WorkshopSubscriptionRow | null
}

export const SUSPENDED_WRITE_ERROR_MESSAGE =
  'La suscripción del taller está suspendida por pago pendiente. Contacta al administrador para reactivarla.'

export async function getWorkshopSubscriptionStatus(
  workshopId: string
): Promise<WorkshopSubscriptionStatus> {
  if (!workshopId || !isValidUUID(workshopId)) {
    const fallback = evaluateSubscription(null, null)
    return {
      ...fallback,
      workshopId: workshopId || '',
      workshopSlug: '',
      workshopName: 'Taller',
      subscription: null,
    }
  }

  try {
    const adminClient = createAdminSupabaseClient()
    const [workshopRes, subRes] = await Promise.all([
      adminClient
        .from('workshops')
        .select('id, slug, name')
        .eq('id', workshopId)
        .maybeSingle(),
      adminClient
        .from('workshop_subscriptions')
        .select('*')
        .eq('workshop_id', workshopId)
        .maybeSingle(),
    ])

    const workshopSlug = workshopRes.data?.slug || ''
    const workshopName = workshopRes.data?.name || 'Mi Taller'
    const subRow = subRes.data ?? null

    if (subRes.error) {
      console.error('[subscription] Error fetching workshop_subscriptions:', subRes.error.code)
    }

    const evaluated = evaluateSubscription(subRow, workshopSlug)

    return {
      ...evaluated,
      workshopId,
      workshopSlug,
      workshopName,
      subscription: subRow,
    }
  } catch (err) {
    console.error('[subscription] Unexpected error reading subscription:', err)
    const fallback = evaluateSubscription(null, null)
    return {
      ...fallback,
      workshopId,
      workshopSlug: '',
      workshopName: 'Mi Taller',
      subscription: null,
    }
  }
}

export async function assertWorkshopSubscriptionOperational(
  workshopId: string
): Promise<
  | { ok: true; status: WorkshopSubscriptionStatus }
  | { ok: false; error: string; status: WorkshopSubscriptionStatus }
> {
  const status = await getWorkshopSubscriptionStatus(workshopId)
  if (!status.isOperational) {
    return {
      ok: false,
      error: SUSPENDED_WRITE_ERROR_MESSAGE,
      status,
    }
  }
  return { ok: true, status }
}

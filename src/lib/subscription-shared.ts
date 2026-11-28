import { getBogotaDateParts, formatCOP } from '@/lib/format'
import { cleanWhatsAppPhone } from '@/lib/workshop-theme'
import { buildCommercialWhatsAppUrl } from '@/components/landing/pricing-data'
import { Database } from '@/types/database.types'

export type PlanTier = 'inicial' | 'pro' | 'multisede'
export type SubscriptionBillingCycle = 'monthly' | 'annual'
export type PaymentBillingCycle = 'monthly' | 'annual' | 'activation' | 'custom'
export type PaymentMethod =
  | 'nequi'
  | 'transferencia'
  | 'bre_b'
  | 'link_pago'
  | 'efectivo'
  | 'otro'
export type StoredSubscriptionStatus =
  | 'trial'
  | 'active'
  | 'past_due'
  | 'suspended'
  | 'cancelled'
export type EffectiveSubscriptionStatus =
  | 'trial'
  | 'active'
  | 'expiring_soon'
  | 'past_due'
  | 'suspended'
export type SubscriptionBannerLevel = 'none' | 'warning' | 'grace'

export type WorkshopSubscriptionRow =
  Database['public']['Tables']['workshop_subscriptions']['Row']
export type SubscriptionPaymentRow =
  Database['public']['Tables']['subscription_payments']['Row']
export type WorkshopPlanEnum = Database['public']['Enums']['workshop_plan']

export interface SubscriptionInput {
  plan_tier: string
  billing_cycle: string
  subscription_status: string
  monthly_price_cop: number
  current_period_start: string | null
  current_period_end: string | null
  grace_days: number
  activation_fee_paid: boolean
  order_reference: string | null
  notes: string | null
}

export interface EvaluatedSubscription {
  effectiveStatus: EffectiveSubscriptionStatus
  storedStatus: StoredSubscriptionStatus
  isOperational: boolean
  isDemoExempt: boolean
  bannerLevel: SubscriptionBannerLevel
  daysRemaining: number
  graceDays: number
  graceDaysLeft: number
  planTier: PlanTier
  planLabel: string
  billingCycle: SubscriptionBillingCycle
  monthlyPriceCop: number
  currentPeriodStart: string | null
  currentPeriodEnd: string | null
  activationFeePaid: boolean
  orderReference: string | null
  notes: string | null
  missingRecord: boolean
}

export const PLAN_TIER_META: Record<
  PlanTier,
  {
    label: string
    defaultPriceCop: number
    workshopPlan: WorkshopPlanEnum
    badgeClass: string
  }
> = {
  inicial: {
    label: 'Inicial',
    defaultPriceCop: 89000,
    workshopPlan: 'free',
    badgeClass: 'border-slate-500/35 bg-slate-500/15 text-slate-300',
  },
  pro: {
    label: 'Pro',
    defaultPriceCop: 149000,
    workshopPlan: 'pro',
    badgeClass: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
  },
  multisede: {
    label: 'Multi-Sede',
    defaultPriceCop: 299000,
    workshopPlan: 'enterprise',
    badgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  },
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  nequi: 'Nequi',
  transferencia: 'Transferencia',
  bre_b: 'Llave Bre-B',
  link_pago: 'Link de Pago',
  efectivo: 'Efectivo',
  otro: 'Otro',
}

export const PAYMENT_CYCLE_META: Record<
  PaymentBillingCycle,
  { label: string; shortLabel: string; defaultDays: number }
> = {
  monthly: { label: 'Mensual (+30 días)', shortLabel: 'Mensual', defaultDays: 30 },
  annual: { label: 'Anual (+365 días)', shortLabel: 'Anual', defaultDays: 365 },
  activation: { label: 'Solo Activación (+0 días)', shortLabel: 'Activación', defaultDays: 0 },
  custom: { label: 'Personalizado', shortLabel: 'Personalizado', defaultDays: 30 },
}

export const EFFECTIVE_STATUS_META: Record<
  EffectiveSubscriptionStatus,
  { label: string; badgeClass: string }
> = {
  trial: {
    label: 'En Prueba',
    badgeClass: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
  },
  active: {
    label: 'Activo',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  expiring_soon: {
    label: 'Por Vencer',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  past_due: {
    label: 'En Gracia',
    badgeClass: 'border-orange-500/45 bg-orange-500/15 text-orange-300',
  },
  suspended: {
    label: 'Suspendido',
    badgeClass: 'border-rose-500/45 bg-rose-500/15 text-rose-300',
  },
}

export function normalizePlanTier(value?: string | null): PlanTier {
  if (value === 'pro' || value === 'multisede') return value
  return 'inicial'
}

export function normalizeBillingCycle(value?: string | null): SubscriptionBillingCycle {
  return value === 'annual' ? 'annual' : 'monthly'
}

export function normalizeStoredStatus(value?: string | null): StoredSubscriptionStatus {
  if (
    value === 'trial' ||
    value === 'active' ||
    value === 'past_due' ||
    value === 'suspended' ||
    value === 'cancelled'
  ) {
    return value
  }
  return 'active'
}

function computeBogotaDaysRemaining(
  periodEndIso: string | null | undefined,
  now: Date
): number {
  if (!periodEndIso) return 0
  const endDate = new Date(periodEndIso)
  if (Number.isNaN(endDate.getTime())) return 0

  const nowParts = getBogotaDateParts(now)
  const endParts = getBogotaDateParts(endDate)

  const nowUtcDay = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day)
  const endUtcDay = Date.UTC(endParts.year, endParts.month - 1, endParts.day)

  return Math.round((endUtcDay - nowUtcDay) / 86_400_000)
}

export function evaluateSubscription(
  sub: SubscriptionInput | null | undefined,
  workshopSlug?: string | null,
  now: Date = new Date()
): EvaluatedSubscription {
  const isDemo = (workshopSlug || '').trim().toLowerCase() === 'taller-demo'
  const planTier = normalizePlanTier(sub?.plan_tier)
  const planLabel = PLAN_TIER_META[planTier].label
  const billingCycle = normalizeBillingCycle(sub?.billing_cycle)
  const storedStatus = normalizeStoredStatus(sub?.subscription_status)
  const graceDays =
    typeof sub?.grace_days === 'number' && Number.isFinite(sub.grace_days)
      ? Math.max(0, Math.min(30, Math.trunc(sub.grace_days)))
      : 5
  const monthlyPriceCop =
    typeof sub?.monthly_price_cop === 'number' && Number.isFinite(sub.monthly_price_cop)
      ? Math.max(0, Math.round(sub.monthly_price_cop))
      : PLAN_TIER_META[planTier].defaultPriceCop

  if (isDemo) {
    const daysRemaining = sub?.current_period_end
      ? computeBogotaDaysRemaining(sub.current_period_end, now)
      : 3650
    return {
      effectiveStatus: 'active',
      storedStatus: 'active',
      isOperational: true,
      isDemoExempt: true,
      bannerLevel: 'none',
      daysRemaining,
      graceDays,
      graceDaysLeft: graceDays,
      planTier: sub ? planTier : 'pro',
      planLabel: sub ? planLabel : PLAN_TIER_META.pro.label,
      billingCycle,
      monthlyPriceCop,
      currentPeriodStart: sub?.current_period_start ?? null,
      currentPeriodEnd: sub?.current_period_end ?? null,
      activationFeePaid: sub?.activation_fee_paid ?? true,
      orderReference: sub?.order_reference ?? null,
      notes: sub?.notes ?? null,
      missingRecord: !sub,
    }
  }

  if (!sub) {
    return {
      effectiveStatus: 'active',
      storedStatus: 'active',
      isOperational: true,
      isDemoExempt: false,
      bannerLevel: 'none',
      daysRemaining: 14,
      graceDays: 5,
      graceDaysLeft: 5,
      planTier: 'inicial',
      planLabel: PLAN_TIER_META.inicial.label,
      billingCycle: 'monthly',
      monthlyPriceCop: PLAN_TIER_META.inicial.defaultPriceCop,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      activationFeePaid: false,
      orderReference: null,
      notes: null,
      missingRecord: true,
    }
  }

  const daysRemaining = computeBogotaDaysRemaining(sub.current_period_end, now)

  if (storedStatus === 'suspended' || storedStatus === 'cancelled') {
    return {
      effectiveStatus: 'suspended',
      storedStatus,
      isOperational: false,
      isDemoExempt: false,
      bannerLevel: 'none',
      daysRemaining,
      graceDays,
      graceDaysLeft: 0,
      planTier,
      planLabel,
      billingCycle,
      monthlyPriceCop,
      currentPeriodStart: sub.current_period_start,
      currentPeriodEnd: sub.current_period_end,
      activationFeePaid: sub.activation_fee_paid,
      orderReference: sub.order_reference,
      notes: sub.notes,
      missingRecord: false,
    }
  }

  if (daysRemaining > 3) {
    return {
      effectiveStatus: storedStatus === 'trial' ? 'trial' : 'active',
      storedStatus,
      isOperational: true,
      isDemoExempt: false,
      bannerLevel: 'none',
      daysRemaining,
      graceDays,
      graceDaysLeft: graceDays,
      planTier,
      planLabel,
      billingCycle,
      monthlyPriceCop,
      currentPeriodStart: sub.current_period_start,
      currentPeriodEnd: sub.current_period_end,
      activationFeePaid: sub.activation_fee_paid,
      orderReference: sub.order_reference,
      notes: sub.notes,
      missingRecord: false,
    }
  }

  if (daysRemaining >= 0) {
    return {
      effectiveStatus: 'expiring_soon',
      storedStatus,
      isOperational: true,
      isDemoExempt: false,
      bannerLevel: 'warning',
      daysRemaining,
      graceDays,
      graceDaysLeft: graceDays,
      planTier,
      planLabel,
      billingCycle,
      monthlyPriceCop,
      currentPeriodStart: sub.current_period_start,
      currentPeriodEnd: sub.current_period_end,
      activationFeePaid: sub.activation_fee_paid,
      orderReference: sub.order_reference,
      notes: sub.notes,
      missingRecord: false,
    }
  }

  if (daysRemaining >= -graceDays) {
    return {
      effectiveStatus: 'past_due',
      storedStatus,
      isOperational: true,
      isDemoExempt: false,
      bannerLevel: 'grace',
      daysRemaining,
      graceDays,
      graceDaysLeft: Math.max(0, graceDays + daysRemaining),
      planTier,
      planLabel,
      billingCycle,
      monthlyPriceCop,
      currentPeriodStart: sub.current_period_start,
      currentPeriodEnd: sub.current_period_end,
      activationFeePaid: sub.activation_fee_paid,
      orderReference: sub.order_reference,
      notes: sub.notes,
      missingRecord: false,
    }
  }

  return {
    effectiveStatus: 'suspended',
    storedStatus,
    isOperational: false,
    isDemoExempt: false,
    bannerLevel: 'none',
    daysRemaining,
    graceDays,
    graceDaysLeft: 0,
    planTier,
    planLabel,
    billingCycle,
    monthlyPriceCop,
    currentPeriodStart: sub.current_period_start,
    currentPeriodEnd: sub.current_period_end,
    activationFeePaid: sub.activation_fee_paid,
    orderReference: sub.order_reference,
    notes: sub.notes,
    missingRecord: false,
  }
}

export function buildCollectionWhatsAppUrl(
  workshopName: string,
  phone: string | null | undefined,
  planLabel: string,
  dueDateText: string,
  amountCop: number,
  isPastDue: boolean
): string {
  const cleanPhone = cleanWhatsAppPhone(phone)
  if (!cleanPhone) return ''

  const formattedAmount = formatCOP(amountCop)
  const message = isPastDue
    ? `Hola, equipo de *${workshopName}*. Te escribimos de *MotoTrack*.\n\nTu suscripción del *Plan ${planLabel}* venció el *${dueDateText}* y se encuentra pendiente de renovación por *${formattedAmount} COP*.\n\nPara evitar la suspensión operativa de tu panel, puedes realizar el pago por Nequi, transferencia o Bre-B y enviarnos el comprobante por este medio. ¡Con gusto lo activamos de inmediato!`
    : `Hola, equipo de *${workshopName}*. Te recordamos desde *MotoTrack* que tu suscripción del *Plan ${planLabel}* vence el *${dueDateText}* (valor: *${formattedAmount} COP*).\n\nPuedes enviarnos tu comprobante de pago por aquí para renovar tu período sin interrupciones.`

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`
}

export function buildRenewalRequestWhatsAppUrl(
  workshopName: string,
  slug: string,
  planLabel: string
): string {
  const message = `Hola MotoTrack, quiero reportar o gestionar el pago de renovación para el taller *${workshopName}* (${slug}) - Plan *${planLabel}*.`
  return buildCommercialWhatsAppUrl(message)
}

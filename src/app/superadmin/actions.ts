'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createAdminSupabaseClient } from '@/supabase/admin'
import { Constants, Database } from '@/types/database.types'
import { getAuthenticatedSuperAdmin } from './auth'
import {
  evaluateSubscription,
  PLAN_TIER_META,
  PlanTier,
  PaymentBillingCycle,
  PaymentMethod,
  SubscriptionBillingCycle,
  SubscriptionPaymentRow,
  WorkshopSubscriptionRow,
} from '@/lib/subscription'
import { sanitizeText } from '@/lib/sanitize'

export type WorkshopPlan = Database['public']['Enums']['workshop_plan']

export interface SuperadminWorkshopRow {
  id: string
  name: string
  slug: string
  plan_type: WorkshopPlan
  phone_whatsapp: string | null
  address: string | null
  primary_color: string | null
  created_at: string | null
  activeUsersCount: number
  ordersCount: number
  subscription: WorkshopSubscriptionRow | null
  payments: SubscriptionPaymentRow[]
}

export interface OnboardingDeliveryCredentials {
  workshopName: string
  slug: string
  planType: WorkshopPlan
  planTier: PlanTier
  monthlyPriceCop: number
  trialDays: number
  orderReference: string | null
  phoneWhatsapp: string
  ownerName: string
  ownerEmail: string
  tempPassword: string
  loginPath: string
  publicSitePath: string
}

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/

const createWorkshopSchema = z.object({
  workshopName: z
    .string()
    .trim()
    .min(2, 'El nombre del taller debe tener al menos 2 caracteres.')
    .max(100, 'El nombre del taller no puede superar los 100 caracteres.'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'El slug debe tener al menos 3 caracteres.')
    .max(60, 'El slug no puede superar los 60 caracteres.')
    .regex(
      SLUG_REGEX,
      'El slug solo puede contener letras minúsculas, números y guiones medios (sin espacios ni guiones al inicio o final).'
    ),
  phoneWhatsapp: z
    .string()
    .trim()
    .min(7, 'Ingresa un número de WhatsApp válido.')
    .max(25, 'El número de WhatsApp es demasiado largo.'),
  address: z
    .string()
    .trim()
    .max(200, 'La dirección no puede superar los 200 caracteres.')
    .optional()
    .or(z.literal('')),
  primaryColor: z
    .string()
    .trim()
    .regex(HEX_COLOR_REGEX, 'El color corporativo debe tener formato hexadecimal (#RRGGBB).'),
  planType: z.enum(Constants.public.Enums.workshop_plan).optional(),
  planTier: z.enum(['inicial', 'pro', 'multisede']).optional(),
  monthlyPriceCop: z.coerce
    .number()
    .int('La tarifa mensual debe ser un número entero.')
    .min(0, 'La tarifa mensual no puede ser negativa.')
    .max(100_000_000, 'La tarifa mensual excede el límite permitido.')
    .optional(),
  trialDays: z.coerce
    .number()
    .int('Los días de prueba deben ser un número entero.')
    .min(0, 'Los días de prueba no pueden ser negativos.')
    .max(365, 'Los días de prueba no pueden superar 365.')
    .optional(),
  orderReference: z
    .string()
    .trim()
    .max(60, 'La referencia de orden no puede superar los 60 caracteres.')
    .optional()
    .or(z.literal('')),
  ownerFullName: z
    .string()
    .trim()
    .min(2, 'El nombre del propietario debe tener al menos 2 caracteres.')
    .max(100, 'El nombre del propietario es demasiado largo.'),
  ownerEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email('Ingresa un correo electrónico válido para el propietario.'),
  ownerPassword: z
    .string()
    .min(8, 'La contraseña temporal debe tener al menos 8 caracteres.')
    .max(72, 'La contraseña temporal no puede superar los 72 caracteres.'),
})

const recordPaymentSchema = z.object({
  workshopId: z.string().uuid('Identificador de taller inválido.'),
  billingCycle: z.enum(['monthly', 'annual', 'activation', 'custom']),
  daysAdded: z.coerce
    .number()
    .int('Los días agregados deben ser un número entero.')
    .min(0, 'Los días agregados no pueden ser negativos.')
    .max(3650, 'Los días agregados no pueden superar 3650.'),
  amountCop: z.coerce
    .number()
    .int('El monto debe ser un número entero en COP.')
    .min(0, 'El monto no puede ser negativo.')
    .max(500_000_000, 'El monto excede el límite permitido.'),
  paymentMethod: z.enum(['nequi', 'transferencia', 'bre_b', 'link_pago', 'efectivo', 'otro']),
  reference: z
    .string()
    .trim()
    .max(100, 'La referencia no puede superar los 100 caracteres.')
    .optional()
    .or(z.literal('')),
  notes: z
    .string()
    .trim()
    .max(500, 'Las notas no pueden superar los 500 caracteres.')
    .optional()
    .or(z.literal('')),
})

const updateSubscriptionSchema = z.object({
  workshopId: z.string().uuid('Identificador de taller inválido.'),
  planTier: z.enum(['inicial', 'pro', 'multisede']),
  billingCycle: z.enum(['monthly', 'annual']),
  monthlyPriceCop: z.coerce
    .number()
    .int('El precio mensual debe ser un número entero en COP.')
    .min(0, 'El precio mensual no puede ser negativo.')
    .max(100_000_000, 'El precio mensual excede el límite permitido.'),
  currentPeriodEnd: z
    .string()
    .trim()
    .min(4, 'La fecha de vencimiento es requerida.'),
  graceDays: z.coerce
    .number()
    .int('Los días de gracia deben ser un número entero.')
    .min(0, 'Los días de gracia mínimos son 0.')
    .max(30, 'Los días de gracia máximos son 30.'),
  orderReference: z
    .string()
    .trim()
    .max(60, 'La referencia no puede superar los 60 caracteres.')
    .optional()
    .or(z.literal('')),
  activationFeePaid: z.boolean(),
  notes: z
    .string()
    .trim()
    .max(500, 'Las notas no pueden superar los 500 caracteres.')
    .optional()
    .or(z.literal('')),
})

const toggleSuspensionSchema = z.object({
  workshopId: z.string().uuid('Identificador de taller inválido.'),
  action: z.enum(['suspend', 'reactivate']),
})

function mapAuthCreateError(error: { message?: string; code?: string }): string {
  const code = error.code?.toLowerCase() || ''
  const msg = error.message?.toLowerCase() || ''

  if (
    code === 'email_exists' ||
    code === 'user_already_exists' ||
    msg.includes('already been registered') ||
    msg.includes('already exists')
  ) {
    return 'Ya existe una cuenta registrada con ese correo electrónico.'
  }

  if (code === 'weak_password' || msg.includes('password')) {
    return 'La contraseña temporal no cumple los requisitos mínimos (mínimo 8 caracteres).'
  }

  if (msg.includes('email')) {
    return 'El correo electrónico proporcionado no es válido.'
  }

  console.error('[superadmin] Auth create error:', code || 'unknown')
  return 'No se pudo crear la cuenta del propietario en autenticación.'
}

async function isEmailOccupiedInAuth(
  adminClient: ReturnType<typeof createAdminSupabaseClient>,
  targetEmail: string
): Promise<{ occupied: boolean; error?: string }> {
  const normalized = targetEmail.trim().toLowerCase()
  const perPage = 200

  for (let page = 1; page <= 25; page++) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage,
    })

    if (error) {
      return {
        occupied: false,
        error: 'No se pudo verificar la disponibilidad del correo electrónico.',
      }
    }

    const users = data?.users || []
    if (users.some((u) => (u.email || '').trim().toLowerCase() === normalized)) {
      return { occupied: true }
    }

    if (users.length < perPage) {
      break
    }
  }

  return { occupied: false }
}

function resolvePlanTierFromInput(planTier?: PlanTier, planType?: WorkshopPlan): PlanTier {
  if (planTier) return planTier
  if (planType === 'enterprise') return 'multisede'
  if (planType === 'pro') return 'pro'
  return 'inicial'
}

function parseBogotaDateInputToIso(value: string): string | null {
  const trimmed = value.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    // 23:59:59 America/Bogota (UTC-5) => 04:59:59 UTC del día siguiente
    const [y, m, d] = trimmed.split('-').map(Number)
    const utcMs = Date.UTC(y, m - 1, d, 23 + 5, 59, 59, 0)
    const parsed = new Date(utcMs)
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
  }
  const parsed = new Date(trimmed)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

function revalidateSuperadminAndTenantRoutes() {
  revalidatePath('/superadmin')
  revalidatePath('/dashboard', 'layout')
  revalidatePath('/dashboard/orders')
  revalidatePath('/dashboard/suspended')
  revalidatePath('/mechanic')
}

export async function createWorkshopWithOwner(input: {
  workshopName: string
  slug: string
  phoneWhatsapp: string
  address?: string
  primaryColor: string
  planType?: WorkshopPlan
  planTier?: PlanTier
  monthlyPriceCop?: number
  trialDays?: number
  orderReference?: string
  ownerFullName: string
  ownerEmail: string
  ownerPassword: string
}): Promise<{
  success: boolean
  workshop?: SuperadminWorkshopRow
  credentials?: OnboardingDeliveryCredentials
  error?: string
}> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      success: false,
      error:
        'Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor para crear talleres y usuarios.',
    }
  }

  const auth = await getAuthenticatedSuperAdmin()
  if (auth.status !== 'authorized') {
    return {
      success: false,
      error: 'No autorizado. Esta acción requiere permisos de superadministrador.',
    }
  }

  const parsed = createWorkshopSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Datos del formulario inválidos.',
    }
  }

  const {
    workshopName,
    slug,
    phoneWhatsapp,
    address,
    primaryColor,
    ownerFullName,
    ownerEmail,
    ownerPassword,
  } = parsed.data

  const resolvedPlanTier = resolvePlanTierFromInput(parsed.data.planTier, parsed.data.planType)
  const resolvedWorkshopPlan = PLAN_TIER_META[resolvedPlanTier].workshopPlan
  const resolvedPriceCop =
    parsed.data.monthlyPriceCop !== undefined
      ? parsed.data.monthlyPriceCop
      : PLAN_TIER_META[resolvedPlanTier].defaultPriceCop
  const resolvedTrialDays = parsed.data.trialDays !== undefined ? parsed.data.trialDays : 14
  const cleanOrderRef = sanitizeText(parsed.data.orderReference || '', 60)

  const adminClient = createAdminSupabaseClient()

  // Paso A: Validar unicidad de slug y correo antes de insertar
  const { data: existingWorkshop, error: slugCheckError } = await adminClient
    .from('workshops')
    .select('id')
    .eq('slug', slug)
    .maybeSingle()

  if (slugCheckError) {
    return {
      success: false,
      error: 'No se pudo validar la disponibilidad del slug en la base de datos.',
    }
  }

  if (existingWorkshop) {
    return {
      success: false,
      error: `El slug "${slug}" ya está en uso por otro taller. Elige uno distinto.`,
    }
  }

  const emailCheck = await isEmailOccupiedInAuth(adminClient, ownerEmail)
  if (emailCheck.error) {
    return { success: false, error: emailCheck.error }
  }
  if (emailCheck.occupied) {
    return {
      success: false,
      error: `El correo "${ownerEmail}" ya está registrado en el sistema.`,
    }
  }

  // Paso B: Insertar el taller en public.workshops
  const { data: createdWorkshop, error: workshopInsertError } = await adminClient
    .from('workshops')
    .insert({
      name: workshopName,
      slug,
      phone_whatsapp: phoneWhatsapp,
      address: address ? address : null,
      primary_color: primaryColor.toUpperCase(),
      plan_type: resolvedWorkshopPlan,
    })
    .select('id, name, slug, plan_type, phone_whatsapp, address, primary_color, created_at')
    .single()

  if (workshopInsertError || !createdWorkshop) {
    if (workshopInsertError?.code === '23505') {
      return {
        success: false,
        error: `El slug "${slug}" ya fue asignado a otro taller.`,
      }
    }
    console.error('[superadmin] Error inserting workshop:', workshopInsertError?.code)
    return {
      success: false,
      error: 'No se pudo registrar el nuevo taller en la base de datos.',
    }
  }

  // Paso B2: Insertar suscripción atómica en public.workshop_subscriptions
  const now = new Date()
  const periodEnd = new Date(now.getTime() + resolvedTrialDays * 86_400_000)

  const { data: createdSubscription, error: subscriptionError } = await adminClient
    .from('workshop_subscriptions')
    .insert({
      workshop_id: createdWorkshop.id,
      plan_tier: resolvedPlanTier,
      billing_cycle: 'monthly',
      subscription_status: resolvedTrialDays > 0 ? 'trial' : 'active',
      monthly_price_cop: resolvedPriceCop,
      current_period_start: now.toISOString(),
      current_period_end: periodEnd.toISOString(),
      grace_days: 5,
      activation_fee_paid: false,
      order_reference: cleanOrderRef || null,
      notes:
        resolvedTrialDays > 0
          ? `Prueba inicial de ${resolvedTrialDays} días`
          : 'Activación inicial sin período de prueba',
      updated_at: now.toISOString(),
    })
    .select('*')
    .single()

  if (subscriptionError || !createdSubscription) {
    console.error('[superadmin] Error inserting workshop_subscription:', subscriptionError?.code)
    await adminClient.from('workshops').delete().eq('id', createdWorkshop.id)
    return {
      success: false,
      error:
        'No se pudo inicializar la suscripción del taller. Se revirtió la creación del taller.',
    }
  }

  // Paso C: Crear usuario owner en Auth y asegurar perfil en public.profiles (con rollback obligatorio)
  let createdAuthUserId: string | null = null

  const rollbackWorkshopAndUser = async () => {
    if (createdAuthUserId) {
      try {
        await adminClient.auth.admin.deleteUser(createdAuthUserId)
      } catch (rollbackAuthErr) {
        console.error('Rollback auth user error:', rollbackAuthErr)
      }
    }

    try {
      await adminClient.from('workshops').delete().eq('id', createdWorkshop.id)
    } catch (rollbackWorkshopErr) {
      console.error('Rollback workshop error:', rollbackWorkshopErr)
    }
  }

  try {
    const { data: createdAuth, error: createUserError } =
      await adminClient.auth.admin.createUser({
        email: ownerEmail,
        password: ownerPassword,
        email_confirm: true,
        user_metadata: {
          full_name: ownerFullName,
          workshop_id: createdWorkshop.id,
        },
        app_metadata: {
          role: 'owner',
        },
      })

    if (createUserError || !createdAuth?.user) {
      await rollbackWorkshopAndUser()
      return {
        success: false,
        error: mapAuthCreateError(createUserError || {}),
      }
    }

    createdAuthUserId = createdAuth.user.id

    const { error: profileError } = await adminClient.from('profiles').upsert(
      {
        id: createdAuthUserId,
        workshop_id: createdWorkshop.id,
        full_name: ownerFullName,
        role: 'owner',
        active: true,
      },
      { onConflict: 'id' }
    )

    if (profileError) {
      await rollbackWorkshopAndUser()
      return {
        success: false,
        error:
          'No se pudo crear el perfil del propietario en el taller. Se revirtió la creación del taller.',
      }
    }
  } catch (err: unknown) {
    await rollbackWorkshopAndUser()
    console.error('Unexpected error during superadmin onboarding Paso C:', err)
    return {
      success: false,
      error:
        'Ocurrió un error inesperado al crear el propietario. Se revirtió la creación del taller.',
    }
  }

  revalidateSuperadminAndTenantRoutes()
  revalidatePath(`/t/${createdWorkshop.slug}`)

  return {
    success: true,
    workshop: {
      id: createdWorkshop.id,
      name: createdWorkshop.name,
      slug: createdWorkshop.slug,
      plan_type: createdWorkshop.plan_type || resolvedWorkshopPlan,
      phone_whatsapp: createdWorkshop.phone_whatsapp,
      address: createdWorkshop.address,
      primary_color: createdWorkshop.primary_color,
      created_at: createdWorkshop.created_at,
      activeUsersCount: 1,
      ordersCount: 0,
      subscription: createdSubscription,
      payments: [],
    },
    credentials: {
      workshopName: createdWorkshop.name,
      slug: createdWorkshop.slug,
      planType: createdWorkshop.plan_type || resolvedWorkshopPlan,
      planTier: resolvedPlanTier,
      monthlyPriceCop: resolvedPriceCop,
      trialDays: resolvedTrialDays,
      orderReference: cleanOrderRef || null,
      phoneWhatsapp,
      ownerName: ownerFullName,
      ownerEmail: ownerEmail,
      tempPassword: ownerPassword,
      loginPath: '/login',
      publicSitePath: `/t/${createdWorkshop.slug}`,
    },
  }
}

export const createWorkshopAction = createWorkshopWithOwner

export async function recordSubscriptionPaymentAction(input: {
  workshopId: string
  billingCycle: PaymentBillingCycle
  daysAdded: number
  amountCop: number
  paymentMethod: PaymentMethod
  reference?: string
  notes?: string
}): Promise<{
  success: boolean
  subscription?: WorkshopSubscriptionRow
  payment?: SubscriptionPaymentRow
  error?: string
}> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      success: false,
      error: 'Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor.',
    }
  }

  const auth = await getAuthenticatedSuperAdmin()
  if (auth.status !== 'authorized') {
    return {
      success: false,
      error: 'No autorizado. Esta acción requiere permisos de superadministrador.',
    }
  }

  const parsed = recordPaymentSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Datos del pago inválidos.',
    }
  }

  const { workshopId, billingCycle, daysAdded, amountCop, paymentMethod, reference, notes } =
    parsed.data

  const adminClient = createAdminSupabaseClient()

  const [workshopRes, subRes] = await Promise.all([
    adminClient.from('workshops').select('id, slug, plan_type').eq('id', workshopId).maybeSingle(),
    adminClient.from('workshop_subscriptions').select('*').eq('workshop_id', workshopId).maybeSingle(),
  ])

  if (workshopRes.error || !workshopRes.data) {
    return { success: false, error: 'El taller seleccionado no existe.' }
  }

  const existingSub = subRes.data
  const now = new Date()
  const currentEnd = existingSub?.current_period_end
    ? new Date(existingSub.current_period_end)
    : now
  const isCurrentPeriodValidFuture =
    !Number.isNaN(currentEnd.getTime()) && currentEnd.getTime() > now.getTime()

  const baseDate = isCurrentPeriodValidFuture ? currentEnd : now
  const nextPeriodEnd =
    daysAdded > 0 ? new Date(baseDate.getTime() + daysAdded * 86_400_000) : currentEnd

  const defaultTier: PlanTier =
    workshopRes.data.plan_type === 'enterprise'
      ? 'multisede'
      : workshopRes.data.plan_type === 'pro'
      ? 'pro'
      : 'inicial'

  const nextBillingCycle: SubscriptionBillingCycle =
    billingCycle === 'annual'
      ? 'annual'
      : billingCycle === 'monthly'
      ? 'monthly'
      : existingSub?.billing_cycle === 'annual'
      ? 'annual'
      : 'monthly'

  const nextStatus =
    billingCycle === 'activation' && daysAdded === 0
      ? existingSub?.subscription_status || 'trial'
      : 'active'

  const subscriptionPayload = {
    workshop_id: workshopId,
    plan_tier: existingSub?.plan_tier || defaultTier,
    billing_cycle: nextBillingCycle,
    subscription_status: nextStatus,
    monthly_price_cop:
      existingSub?.monthly_price_cop ?? PLAN_TIER_META[defaultTier].defaultPriceCop,
    current_period_start:
      !existingSub || !isCurrentPeriodValidFuture
        ? now.toISOString()
        : existingSub.current_period_start,
    current_period_end: Number.isNaN(nextPeriodEnd.getTime())
      ? now.toISOString()
      : nextPeriodEnd.toISOString(),
    grace_days: existingSub?.grace_days ?? 5,
    activation_fee_paid:
      billingCycle === 'activation' ? true : existingSub?.activation_fee_paid ?? false,
    order_reference: existingSub?.order_reference ?? null,
    notes: existingSub?.notes ?? null,
    updated_at: now.toISOString(),
  }

  const { data: updatedSub, error: subUpdateError } = await adminClient
    .from('workshop_subscriptions')
    .upsert(subscriptionPayload, { onConflict: 'workshop_id' })
    .select('*')
    .single()

  if (subUpdateError || !updatedSub) {
    console.error('[superadmin] Error updating subscription on payment:', subUpdateError?.code)
    return {
      success: false,
      error: 'No se pudo actualizar el estado de la suscripción.',
    }
  }

  const cleanRef = sanitizeText(reference || '', 100)
  const cleanNotes = sanitizeText(notes || '', 500)

  const { data: insertedPayment, error: paymentError } = await adminClient
    .from('subscription_payments')
    .insert({
      workshop_id: workshopId,
      amount_cop: amountCop,
      payment_method: paymentMethod,
      billing_cycle: billingCycle,
      days_added: daysAdded,
      reference: cleanRef || null,
      notes: cleanNotes || null,
      paid_at: now.toISOString(),
      recorded_by_email: auth.user.email || 'superadmin',
    })
    .select('*')
    .single()

  if (paymentError || !insertedPayment) {
    console.error('[superadmin] Error inserting subscription payment:', paymentError?.code)
    if (existingSub) {
      await adminClient
        .from('workshop_subscriptions')
        .update({
          subscription_status: existingSub.subscription_status,
          billing_cycle: existingSub.billing_cycle,
          current_period_start: existingSub.current_period_start,
          current_period_end: existingSub.current_period_end,
          activation_fee_paid: existingSub.activation_fee_paid,
          updated_at: existingSub.updated_at,
        })
        .eq('workshop_id', workshopId)
    }
    return {
      success: false,
      error: 'No se pudo registrar el pago en el historial. Se revirtió el cambio.',
    }
  }

  revalidateSuperadminAndTenantRoutes()

  return {
    success: true,
    subscription: updatedSub,
    payment: insertedPayment,
  }
}

export async function updateSubscriptionAction(input: {
  workshopId: string
  planTier: PlanTier
  billingCycle: SubscriptionBillingCycle
  monthlyPriceCop: number
  currentPeriodEnd: string
  graceDays: number
  orderReference?: string
  activationFeePaid: boolean
  notes?: string
}): Promise<{
  success: boolean
  subscription?: WorkshopSubscriptionRow
  error?: string
}> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      success: false,
      error: 'Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor.',
    }
  }

  const auth = await getAuthenticatedSuperAdmin()
  if (auth.status !== 'authorized') {
    return {
      success: false,
      error: 'No autorizado. Esta acción requiere permisos de superadministrador.',
    }
  }

  const parsed = updateSubscriptionSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Datos de suscripción inválidos.',
    }
  }

  const {
    workshopId,
    planTier,
    billingCycle,
    monthlyPriceCop,
    currentPeriodEnd,
    graceDays,
    orderReference,
    activationFeePaid,
    notes,
  } = parsed.data

  const resolvedEndIso = parseBogotaDateInputToIso(currentPeriodEnd)
  if (!resolvedEndIso) {
    return {
      success: false,
      error: 'La fecha de vencimiento ingresada no es válida.',
    }
  }

  const adminClient = createAdminSupabaseClient()

  const [workshopRes, subRes] = await Promise.all([
    adminClient.from('workshops').select('id, slug').eq('id', workshopId).maybeSingle(),
    adminClient.from('workshop_subscriptions').select('*').eq('workshop_id', workshopId).maybeSingle(),
  ])

  if (workshopRes.error || !workshopRes.data) {
    return { success: false, error: 'Taller no encontrado.' }
  }

  const existingSub = subRes.data
  const nowIso = new Date().toISOString()
  const cleanRef = sanitizeText(orderReference || '', 60)
  const cleanNotes = sanitizeText(notes || '', 500)

  const { data: updatedSub, error: updateError } = await adminClient
    .from('workshop_subscriptions')
    .upsert(
      {
        workshop_id: workshopId,
        plan_tier: planTier,
        billing_cycle: billingCycle,
        subscription_status: existingSub?.subscription_status || 'active',
        monthly_price_cop: monthlyPriceCop,
        current_period_start: existingSub?.current_period_start || nowIso,
        current_period_end: resolvedEndIso,
        grace_days: graceDays,
        activation_fee_paid: activationFeePaid,
        order_reference: cleanRef || null,
        notes: cleanNotes || null,
        updated_at: nowIso,
      },
      { onConflict: 'workshop_id' }
    )
    .select('*')
    .single()

  if (updateError || !updatedSub) {
    console.error('[superadmin] Error updating subscription:', updateError?.code)
    return {
      success: false,
      error: 'No se pudo actualizar la suscripción.',
    }
  }

  await adminClient
    .from('workshops')
    .update({ plan_type: PLAN_TIER_META[planTier].workshopPlan })
    .eq('id', workshopId)

  revalidateSuperadminAndTenantRoutes()

  return {
    success: true,
    subscription: updatedSub,
  }
}

export async function toggleWorkshopSuspensionAction(input: {
  workshopId: string
  action: 'suspend' | 'reactivate'
}): Promise<{
  success: boolean
  subscription?: WorkshopSubscriptionRow
  error?: string
}> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      success: false,
      error: 'Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor.',
    }
  }

  const auth = await getAuthenticatedSuperAdmin()
  if (auth.status !== 'authorized') {
    return {
      success: false,
      error: 'No autorizado. Esta acción requiere permisos de superadministrador.',
    }
  }

  const parsed = toggleSuspensionSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || 'Solicitud inválida.',
    }
  }

  const { workshopId, action } = parsed.data
  const adminClient = createAdminSupabaseClient()

  const [workshopRes, subRes, paymentsRes] = await Promise.all([
    adminClient.from('workshops').select('id, slug').eq('id', workshopId).maybeSingle(),
    adminClient.from('workshop_subscriptions').select('*').eq('workshop_id', workshopId).maybeSingle(),
    adminClient
      .from('subscription_payments')
      .select('id')
      .eq('workshop_id', workshopId)
      .limit(1),
  ])

  if (workshopRes.error || !workshopRes.data) {
    return { success: false, error: 'Taller no encontrado.' }
  }

  if (workshopRes.data.slug === 'taller-demo' && action === 'suspend') {
    return {
      success: false,
      error: 'El taller demo está exento y no puede suspenderse.',
    }
  }

  const existingSub = subRes.data
  if (!existingSub) {
    return {
      success: false,
      error: 'El taller aún no tiene registro de suscripción.',
    }
  }

  const now = new Date()
  let nextStatus: 'suspended' | 'active' | 'trial' = 'suspended'

  if (action === 'reactivate') {
    const hasPayments = (paymentsRes.data?.length || 0) > 0
    const endDate = new Date(existingSub.current_period_end)
    const isStillInPeriod = !Number.isNaN(endDate.getTime()) && endDate.getTime() > now.getTime()

    const candidateStatus = !hasPayments && isStillInPeriod ? 'trial' : 'active'
    const wouldBe = evaluateSubscription(
      {
        ...existingSub,
        subscription_status: candidateStatus,
      },
      workshopRes.data.slug,
      now
    )

    if (!wouldBe.isOperational) {
      return {
        success: false,
        error: `El período de este taller venció hace más de ${existingSub.grace_days} días. Registra un pago o amplía la fecha de vencimiento en Editar para reactivarlo.`,
      }
    }

    nextStatus = candidateStatus
  }

  const { data: updatedSub, error: updateError } = await adminClient
    .from('workshop_subscriptions')
    .update({
      subscription_status: nextStatus,
      updated_at: now.toISOString(),
    })
    .eq('workshop_id', workshopId)
    .select('*')
    .single()

  if (updateError || !updatedSub) {
    console.error('[superadmin] Error toggling workshop suspension:', updateError?.code)
    return {
      success: false,
      error: 'No se pudo cambiar el estado de la suscripción.',
    }
  }

  revalidateSuperadminAndTenantRoutes()

  return {
    success: true,
    subscription: updatedSub,
  }
}

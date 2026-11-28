'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  CreditCard,
  Edit3,
  ExternalLink,
  Globe,
  History,
  Loader2,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  Receipt,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { formatBogotaDate, formatBogotaDateTime, formatCOP, getBogotaDateParts } from '@/lib/format'
import {
  buildCollectionWhatsAppUrl,
  EFFECTIVE_STATUS_META,
  EffectiveSubscriptionStatus,
  evaluateSubscription,
  PAYMENT_CYCLE_META,
  PAYMENT_METHOD_LABELS,
  PaymentBillingCycle,
  PaymentMethod,
  PLAN_TIER_META,
  PlanTier,
  SubscriptionBillingCycle,
  SubscriptionPaymentRow,
  WorkshopSubscriptionRow,
} from '@/lib/subscription-shared'
import {
  recordSubscriptionPaymentAction,
  SuperadminWorkshopRow,
  toggleWorkshopSuspensionAction,
  updateSubscriptionAction,
} from './actions'

interface SubscriptionManagerProps {
  workshops: SuperadminWorkshopRow[]
  onSubscriptionUpdated: (
    workshopId: string,
    subscription: WorkshopSubscriptionRow,
    newPayment?: SubscriptionPaymentRow,
    planType?: SuperadminWorkshopRow['plan_type']
  ) => void
}

type FilterKey = 'all' | 'attention' | 'trial' | 'active' | 'suspended'

const FILTER_OPTIONS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'attention', label: 'Por vencer / Mora' },
  { key: 'trial', label: 'En prueba' },
  { key: 'active', label: 'Activos' },
  { key: 'suspended', label: 'Suspendidos' },
]

const STATUS_SORT_PRIORITY: Record<EffectiveSubscriptionStatus, number> = {
  past_due: 0,
  expiring_soon: 1,
  suspended: 2,
  trial: 3,
  active: 4,
}

const DARK_INPUT_CLASS =
  'h-10 rounded-xl border-white/10 bg-[#0B0D13] text-white placeholder:text-slate-500 focus-visible:border-orange-500/60 focus-visible:ring-orange-500/30 focus-visible:ring-offset-0 [color-scheme:dark]'

const DARK_SELECT_CLASS =
  'flex h-10 w-full rounded-xl border border-white/10 bg-[#0B0D13] px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500/60 focus:ring-2 focus:ring-orange-500/25 [color-scheme:dark]'

function toBogotaDateInputValue(isoString: string | null | undefined): string {
  const date = isoString ? new Date(isoString) : new Date()
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date
  const parts = getBogotaDateParts(safeDate)
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

function getTimeBadgeText(evaluated: ReturnType<typeof evaluateSubscription>): string {
  if (evaluated.isDemoExempt) {
    return 'Demo Exento'
  }
  if (evaluated.effectiveStatus === 'suspended') {
    if (evaluated.storedStatus === 'suspended' || evaluated.storedStatus === 'cancelled') {
      return 'Suspensión manual'
    }
    return `Vencido hace ${Math.abs(evaluated.daysRemaining)} d`
  }
  if (evaluated.effectiveStatus === 'past_due') {
    const absDays = Math.abs(evaluated.daysRemaining)
    return `Mora ${absDays}d · ${evaluated.graceDaysLeft}d gracia`
  }
  if (evaluated.daysRemaining === 0) {
    return 'Vence hoy'
  }
  if (evaluated.daysRemaining === 1) {
    return 'Vence en 1 día'
  }
  return `${evaluated.daysRemaining} días rest.`
}

export function SubscriptionManager({
  workshops,
  onSubscriptionUpdated,
}: SubscriptionManagerProps) {
  const router = useRouter()
  const [search, setSearch] = React.useState('')
  const [filter, setFilter] = React.useState<FilterKey>('all')
  const [bannerFeedback, setBannerFeedback] = React.useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  // Payment Modal State
  const [paymentTarget, setPaymentTarget] = React.useState<SuperadminWorkshopRow | null>(null)
  const [payCycle, setPayCycle] = React.useState<PaymentBillingCycle>('monthly')
  const [payDaysAdded, setPayDaysAdded] = React.useState('30')
  const [payAmountCop, setPayAmountCop] = React.useState('89000')
  const [payMethod, setPayMethod] = React.useState<PaymentMethod>('nequi')
  const [payReference, setPayReference] = React.useState('')
  const [payNotes, setPayNotes] = React.useState('')
  const [isSavingPayment, setIsSavingPayment] = React.useState(false)
  const [paymentError, setPaymentError] = React.useState<string | null>(null)

  // Edit Subscription Modal State
  const [editTarget, setEditTarget] = React.useState<SuperadminWorkshopRow | null>(null)
  const [editPlanTier, setEditPlanTier] = React.useState<PlanTier>('inicial')
  const [editBillingCycle, setEditBillingCycle] = React.useState<SubscriptionBillingCycle>('monthly')
  const [editPriceCop, setEditPriceCop] = React.useState('89000')
  const [editPeriodEnd, setEditPeriodEnd] = React.useState('')
  const [editGraceDays, setEditGraceDays] = React.useState('5')
  const [editOrderRef, setEditOrderRef] = React.useState('')
  const [editActivationPaid, setEditActivationPaid] = React.useState(false)
  const [editNotes, setEditNotes] = React.useState('')
  const [isSavingEdit, setIsSavingEdit] = React.useState(false)
  const [editError, setEditError] = React.useState<string | null>(null)

  // History Modal State
  const [historyTarget, setHistoryTarget] = React.useState<SuperadminWorkshopRow | null>(null)

  // Suspension Confirm Modal State
  const [suspendTarget, setSuspendTarget] = React.useState<{
    workshop: SuperadminWorkshopRow
    action: 'suspend' | 'reactivate'
  } | null>(null)
  const [isTogglingSuspend, setIsTogglingSuspend] = React.useState(false)

  const enrichedWorkshops = React.useMemo(() => {
    const items = workshops.map((w) => {
      const evaluated = evaluateSubscription(w.subscription, w.slug)
      return { workshop: w, evaluated }
    })

    items.sort((a, b) => {
      if (a.evaluated.isDemoExempt !== b.evaluated.isDemoExempt) {
        return a.evaluated.isDemoExempt ? 1 : -1
      }
      const prioDiff =
        STATUS_SORT_PRIORITY[a.evaluated.effectiveStatus] -
        STATUS_SORT_PRIORITY[b.evaluated.effectiveStatus]
      if (prioDiff !== 0) return prioDiff
      return a.evaluated.daysRemaining - b.evaluated.daysRemaining
    })

    return items
  }, [workshops])

  const filterCounts = React.useMemo(() => {
    const counts: Record<FilterKey, number> = {
      all: enrichedWorkshops.length,
      attention: 0,
      trial: 0,
      active: 0,
      suspended: 0,
    }
    for (const item of enrichedWorkshops) {
      const st = item.evaluated.effectiveStatus
      if (st === 'expiring_soon' || st === 'past_due') counts.attention += 1
      else if (st === 'trial') counts.trial += 1
      else if (st === 'active') counts.active += 1
      else if (st === 'suspended') counts.suspended += 1
    }
    return counts
  }, [enrichedWorkshops])

  const filteredItems = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return enrichedWorkshops.filter(({ workshop, evaluated }) => {
      if (filter === 'attention') {
        if (evaluated.effectiveStatus !== 'expiring_soon' && evaluated.effectiveStatus !== 'past_due') {
          return false
        }
      } else if (filter === 'trial' && evaluated.effectiveStatus !== 'trial') {
        return false
      } else if (filter === 'active' && evaluated.effectiveStatus !== 'active') {
        return false
      } else if (filter === 'suspended' && evaluated.effectiveStatus !== 'suspended') {
        return false
      }

      if (!q) return true
      return (
        workshop.name.toLowerCase().includes(q) ||
        workshop.slug.toLowerCase().includes(q) ||
        (evaluated.orderReference || '').toLowerCase().includes(q) ||
        (workshop.phone_whatsapp || '').toLowerCase().includes(q)
      )
    })
  }, [enrichedWorkshops, filter, search])

  const openPaymentModal = (workshop: SuperadminWorkshopRow) => {
    const evaluated = evaluateSubscription(workshop.subscription, workshop.slug)
    setPaymentTarget(workshop)
    setPayCycle('monthly')
    setPayDaysAdded('30')
    setPayAmountCop(String(evaluated.monthlyPriceCop))
    setPayMethod('nequi')
    setPayReference('')
    setPayNotes('')
    setPaymentError(null)
  }

  const handlePayCycleChange = (nextCycle: PaymentBillingCycle) => {
    setPayCycle(nextCycle)
    if (!paymentTarget) return
    const evaluated = evaluateSubscription(paymentTarget.subscription, paymentTarget.slug)
    setPayDaysAdded(String(PAYMENT_CYCLE_META[nextCycle].defaultDays))

    if (nextCycle === 'monthly') {
      setPayAmountCop(String(evaluated.monthlyPriceCop))
    } else if (nextCycle === 'annual') {
      setPayAmountCop(String(evaluated.monthlyPriceCop * 12))
    } else if (nextCycle === 'activation') {
      setPayAmountCop('0')
    }
  }

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!paymentTarget) return
    setPaymentError(null)
    setIsSavingPayment(true)

    try {
      const res = await recordSubscriptionPaymentAction({
        workshopId: paymentTarget.id,
        billingCycle: payCycle,
        daysAdded: Number(payDaysAdded),
        amountCop: Number(payAmountCop),
        paymentMethod: payMethod,
        reference: payReference.trim(),
        notes: payNotes.trim(),
      })

      if (!res.success || !res.subscription || !res.payment) {
        setPaymentError(res.error || 'No se pudo registrar el pago.')
        return
      }

      onSubscriptionUpdated(paymentTarget.id, res.subscription, res.payment)
      setBannerFeedback({
        type: 'success',
        message: `Pago registrado para ${paymentTarget.name} (${formatCOP(res.payment.amount_cop)} · +${res.payment.days_added} días).`,
      })
      setPaymentTarget(null)
      router.refresh()
    } catch (err: unknown) {
      setPaymentError(err instanceof Error ? err.message : 'Error inesperado al registrar el pago.')
    } finally {
      setIsSavingPayment(false)
    }
  }

  const openEditModal = (workshop: SuperadminWorkshopRow) => {
    const evaluated = evaluateSubscription(workshop.subscription, workshop.slug)
    setEditTarget(workshop)
    setEditPlanTier(evaluated.planTier)
    setEditBillingCycle(evaluated.billingCycle)
    setEditPriceCop(String(evaluated.monthlyPriceCop))
    setEditPeriodEnd(toBogotaDateInputValue(evaluated.currentPeriodEnd))
    setEditGraceDays(String(evaluated.graceDays))
    setEditOrderRef(evaluated.orderReference || '')
    setEditActivationPaid(evaluated.activationFeePaid)
    setEditNotes(evaluated.notes || '')
    setEditError(null)
  }

  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editTarget) return
    setEditError(null)
    setIsSavingEdit(true)

    try {
      const res = await updateSubscriptionAction({
        workshopId: editTarget.id,
        planTier: editPlanTier,
        billingCycle: editBillingCycle,
        monthlyPriceCop: Number(editPriceCop),
        currentPeriodEnd: editPeriodEnd,
        graceDays: Number(editGraceDays),
        orderReference: editOrderRef.trim(),
        activationFeePaid: editActivationPaid,
        notes: editNotes.trim(),
      })

      if (!res.success || !res.subscription) {
        setEditError(res.error || 'No se pudo actualizar la suscripción.')
        return
      }

      onSubscriptionUpdated(
        editTarget.id,
        res.subscription,
        undefined,
        PLAN_TIER_META[editPlanTier].workshopPlan
      )
      setBannerFeedback({
        type: 'success',
        message: `Suscripción actualizada para ${editTarget.name}.`,
      })
      setEditTarget(null)
      router.refresh()
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : 'Error inesperado al editar.')
    } finally {
      setIsSavingEdit(false)
    }
  }

  const handleConfirmSuspension = async () => {
    if (!suspendTarget) return
    setIsTogglingSuspend(true)
    setBannerFeedback(null)

    try {
      const res = await toggleWorkshopSuspensionAction({
        workshopId: suspendTarget.workshop.id,
        action: suspendTarget.action,
      })

      if (!res.success || !res.subscription) {
        setBannerFeedback({
          type: 'error',
          message: res.error || 'No se pudo cambiar el estado del taller.',
        })
        setSuspendTarget(null)
        return
      }

      onSubscriptionUpdated(suspendTarget.workshop.id, res.subscription)
      setBannerFeedback({
        type: 'success',
        message:
          suspendTarget.action === 'suspend'
            ? `${suspendTarget.workshop.name} fue suspendido.`
            : `${suspendTarget.workshop.name} fue reactivado.`,
      })
      setSuspendTarget(null)
      router.refresh()
    } catch (err: unknown) {
      setBannerFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Error al cambiar el estado.',
      })
      setSuspendTarget(null)
    } finally {
      setIsTogglingSuspend(false)
    }
  }

  return (
    <div className="space-y-4">
      {bannerFeedback && (
        <div
          role={bannerFeedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-sm ${
            bannerFeedback.type === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {bannerFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{bannerFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerFeedback(null)}
            className="text-slate-400 hover:text-white"
            aria-label="Cerrar notificación"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.key
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                  active
                    ? 'border-orange-500/45 bg-orange-500/15 text-orange-300 shadow-[0_0_18px_rgba(249,115,22,0.12)]'
                    : 'border-white/10 bg-[#101218] text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                <span>{opt.label}</span>
                <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] tabular-nums text-slate-300">
                  {filterCounts[opt.key]}
                </span>
              </button>
            )
          })}
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar taller, slug o referencia..."
            className="h-10 pl-10 rounded-xl bg-[#101218] border-white/10 text-white placeholder:text-slate-500 focus-visible:border-orange-500/60 focus-visible:ring-orange-500/30 focus-visible:ring-offset-0 [color-scheme:dark]"
          />
        </div>
      </div>

      {/* Desktop Table */}
      <Card className="hidden lg:block rounded-2xl border border-white/10 bg-[#101218] text-slate-100 shadow-none overflow-hidden">
        <CardContent className="p-0">
          <div className="overflow-x-auto [color-scheme:dark]">
            <table className="w-full text-sm text-left">
              <thead className="text-[11px] text-slate-400 uppercase tracking-wider bg-[#0B0D13] border-b border-white/10">
                <tr>
                  <th className="px-5 py-3.5 font-bold">Taller / Ref.</th>
                  <th className="px-4 py-3.5 font-bold">Plan / Tarifa</th>
                  <th className="px-4 py-3.5 font-bold">Estado Suscripción</th>
                  <th className="px-4 py-3.5 font-bold">Vencimiento</th>
                  <th className="px-4 py-3.5 font-bold text-right">Uso</th>
                  <th className="px-5 py-3.5 font-bold text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredItems.map(({ workshop, evaluated }) => {
                  const statusMeta = EFFECTIVE_STATUS_META[evaluated.effectiveStatus]
                  const planMeta = PLAN_TIER_META[evaluated.planTier]
                  const dueDateText = formatBogotaDate(evaluated.currentPeriodEnd)
                  const whatsappCollectUrl = buildCollectionWhatsAppUrl(
                    workshop.name,
                    workshop.phone_whatsapp,
                    planMeta.label,
                    dueDateText,
                    evaluated.monthlyPriceCop,
                    evaluated.effectiveStatus === 'past_due' ||
                      evaluated.effectiveStatus === 'suspended'
                  )

                  return (
                    <tr key={workshop.id} className="transition-colors hover:bg-white/[0.025]">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <span
                            className="w-2.5 h-9 rounded-full shrink-0 border border-white/15"
                            style={{ backgroundColor: workshop.primary_color || '#F97316' }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="font-semibold text-white truncate max-w-[200px]">
                                {workshop.name}
                              </p>
                              {evaluated.isDemoExempt && (
                                <Badge
                                  variant="outline"
                                  className="border-sky-500/40 bg-sky-500/15 text-sky-300 text-[10px] font-bold"
                                >
                                  Demo Exento
                                </Badge>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs">
                              <Link
                                href={`/t/${workshop.slug}`}
                                target="_blank"
                                className="inline-flex items-center gap-1 font-mono text-sky-300 hover:text-sky-200"
                              >
                                <Globe className="w-3 h-3" />
                                /t/{workshop.slug}
                              </Link>
                              {evaluated.orderReference && (
                                <span className="font-mono text-[11px] text-slate-400">
                                  · {evaluated.orderReference}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className={`text-[11px] font-semibold ${planMeta.badgeClass}`}>
                              {planMeta.label}
                            </Badge>
                            {evaluated.activationFeePaid && (
                              <span
                                title="Activación pagada"
                                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-400"
                              >
                                <Check className="w-3 h-3" />
                                Act.
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-semibold text-slate-200 tabular-nums">
                            {formatCOP(evaluated.monthlyPriceCop)}
                            <span className="text-slate-500 font-normal"> /mes</span>
                          </p>
                        </div>
                      </td>

                      <td className="px-4 py-4">
                        <div className="space-y-1">
                          <Badge
                            variant="outline"
                            className={`text-[11px] font-semibold ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </Badge>
                          <p className="text-[11px] text-slate-400 tabular-nums">
                            {getTimeBadgeText(evaluated)}
                          </p>
                        </div>
                      </td>

                      <td className="px-4 py-4">
                        <p className="text-xs font-medium text-slate-200 tabular-nums">
                          {evaluated.isDemoExempt ? 'Sin vencimiento' : dueDateText}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Gracia: {evaluated.graceDays}d ·{' '}
                          {evaluated.billingCycle === 'annual' ? 'Anual' : 'Mensual'}
                        </p>
                      </td>

                      <td className="px-4 py-4 text-right text-xs tabular-nums">
                        <p className="text-emerald-300 font-semibold">
                          {workshop.activeUsersCount} usr
                        </p>
                        <p className="text-slate-400">{workshop.ordersCount} órd</p>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => openPaymentModal(workshop)}
                            className="h-8 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold text-xs gap-1 px-2.5"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Pago
                          </Button>

                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            title="Editar suscripción"
                            aria-label={`Editar suscripción de ${workshop.name}`}
                            onClick={() => openEditModal(workshop)}
                            className="h-8 w-8 rounded-lg border-white/10 bg-[#0B0D13] text-slate-300 hover:bg-white/[0.08] hover:text-white"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </Button>

                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            title={`Historial de pagos (${workshop.payments.length})`}
                            aria-label={`Historial de pagos de ${workshop.name}`}
                            onClick={() => setHistoryTarget(workshop)}
                            className="h-8 w-8 rounded-lg border-white/10 bg-[#0B0D13] text-slate-300 hover:bg-white/[0.08] hover:text-white relative"
                          >
                            <History className="w-3.5 h-3.5" />
                            {workshop.payments.length > 0 && (
                              <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-sky-500 text-slate-950 text-[9px] font-bold flex items-center justify-center tabular-nums">
                                {workshop.payments.length}
                              </span>
                            )}
                          </Button>

                          {whatsappCollectUrl && (
                            <Button
                              asChild
                              variant="outline"
                              size="icon"
                              title="Cobrar por WhatsApp"
                              className="h-8 w-8 rounded-lg border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200"
                            >
                              <a
                                href={whatsappCollectUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Cobrar por WhatsApp a ${workshop.name}`}
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </a>
                            </Button>
                          )}

                          {!evaluated.isDemoExempt && (
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              title={
                                evaluated.effectiveStatus === 'suspended'
                                  ? 'Reactivar taller'
                                  : 'Suspender taller'
                              }
                              aria-label={
                                evaluated.effectiveStatus === 'suspended'
                                  ? `Reactivar ${workshop.name}`
                                  : `Suspender ${workshop.name}`
                              }
                              onClick={() =>
                                setSuspendTarget({
                                  workshop,
                                  action:
                                    evaluated.effectiveStatus === 'suspended'
                                      ? 'reactivate'
                                      : 'suspend',
                                })
                              }
                              className={`h-8 w-8 rounded-lg border-white/10 bg-[#0B0D13] ${
                                evaluated.effectiveStatus === 'suspended'
                                  ? 'text-emerald-300 hover:border-emerald-500/40 hover:bg-emerald-500/15'
                                  : 'text-rose-300 hover:border-rose-500/40 hover:bg-rose-500/15'
                              }`}
                            >
                              {evaluated.effectiveStatus === 'suspended' ? (
                                <PlayCircle className="w-3.5 h-3.5" />
                              ) : (
                                <PauseCircle className="w-3.5 h-3.5" />
                              )}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}

                {filteredItems.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-slate-400 text-sm">
                      No hay talleres que coincidan con este filtro.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Mobile / Tablet Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:hidden gap-3">
        {filteredItems.map(({ workshop, evaluated }) => {
          const statusMeta = EFFECTIVE_STATUS_META[evaluated.effectiveStatus]
          const planMeta = PLAN_TIER_META[evaluated.planTier]
          const dueDateText = formatBogotaDate(evaluated.currentPeriodEnd)
          const whatsappCollectUrl = buildCollectionWhatsAppUrl(
            workshop.name,
            workshop.phone_whatsapp,
            planMeta.label,
            dueDateText,
            evaluated.monthlyPriceCop,
            evaluated.effectiveStatus === 'past_due' ||
              evaluated.effectiveStatus === 'suspended'
          )

          return (
            <div
              key={workshop.id}
              className="rounded-2xl border border-white/10 bg-[#101218] p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-9 rounded-full shrink-0 border border-white/15"
                    style={{ backgroundColor: workshop.primary_color || '#F97316' }}
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">{workshop.name}</p>
                    <Link
                      href={`/t/${workshop.slug}`}
                      target="_blank"
                      className="inline-flex items-center gap-1 font-mono text-xs text-sky-300"
                    >
                      /t/{workshop.slug}
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
                <Badge
                  variant="outline"
                  className={`text-[11px] font-semibold shrink-0 ${statusMeta.badgeClass}`}
                >
                  {statusMeta.label}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-white/[0.06]">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className={`text-[11px] ${planMeta.badgeClass}`}>
                    {planMeta.label}
                  </Badge>
                  <span className="font-semibold text-white tabular-nums">
                    {formatCOP(evaluated.monthlyPriceCop)}/mes
                  </span>
                </div>
                <span className="text-slate-400 tabular-nums">
                  {evaluated.isDemoExempt ? 'Demo Exento' : `${dueDateText} · ${getTimeBadgeText(evaluated)}`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openPaymentModal(workshop)}
                  className="h-9 flex-1 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold text-xs gap-1.5"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Registrar Pago
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openEditModal(workshop)}
                  className="h-9 rounded-xl border-white/10 bg-[#0B0D13] text-slate-300 hover:text-white text-xs gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Editar
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setHistoryTarget(workshop)}
                  className="h-9 rounded-xl border-white/10 bg-[#0B0D13] text-slate-300 hover:text-white text-xs gap-1"
                >
                  <History className="w-3.5 h-3.5" />
                  {workshop.payments.length}
                </Button>

                {whatsappCollectUrl && (
                  <Button
                    asChild
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 rounded-xl border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                  >
                    <a href={whatsappCollectUrl} target="_blank" rel="noopener noreferrer" aria-label="Cobrar por WhatsApp">
                      <MessageSquare className="w-4 h-4" />
                    </a>
                  </Button>
                )}

                {!evaluated.isDemoExempt && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() =>
                      setSuspendTarget({
                        workshop,
                        action:
                          evaluated.effectiveStatus === 'suspended' ? 'reactivate' : 'suspend',
                      })
                    }
                    className={`h-9 w-9 rounded-xl border-white/10 bg-[#0B0D13] ${
                      evaluated.effectiveStatus === 'suspended'
                        ? 'text-emerald-300'
                        : 'text-rose-300'
                    }`}
                    aria-label={
                      evaluated.effectiveStatus === 'suspended' ? 'Reactivar' : 'Suspender'
                    }
                  >
                    {evaluated.effectiveStatus === 'suspended' ? (
                      <PlayCircle className="w-4 h-4" />
                    ) : (
                      <PauseCircle className="w-4 h-4" />
                    )}
                  </Button>
                )}
              </div>
            </div>
          )
        })}

        {filteredItems.length === 0 && (
          <div className="col-span-full rounded-2xl border border-white/10 bg-[#101218] p-8 text-center text-sm text-slate-400">
            No hay talleres que coincidan con este filtro.
          </div>
        )}
      </div>

      {/* Modal: Registrar Pago */}
      {paymentTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-2xl border border-white/15 bg-[#101218] p-5 sm:p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-orange-400" />
                  Registrar Pago y Renovar
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {paymentTarget.name} · <span className="font-mono">/t/{paymentTarget.slug}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentTarget(null)}
                className="text-slate-400 hover:text-white"
                aria-label="Cerrar modal de pago"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitPayment} className="space-y-4">
              {paymentError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200"
                >
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{paymentError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="pay-cycle" className="text-xs font-semibold text-slate-300">
                    Concepto / Ciclo *
                  </Label>
                  <select
                    id="pay-cycle"
                    value={payCycle}
                    onChange={(e) => handlePayCycleChange(e.target.value as PaymentBillingCycle)}
                    className={DARK_SELECT_CLASS}
                    disabled={isSavingPayment}
                  >
                    {(Object.keys(PAYMENT_CYCLE_META) as PaymentBillingCycle[]).map((key) => (
                      <option key={key} value={key} className="bg-[#101218] text-white">
                        {PAYMENT_CYCLE_META[key].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pay-days" className="text-xs font-semibold text-slate-300">
                    Días a sumar *
                  </Label>
                  <Input
                    id="pay-days"
                    type="number"
                    min={0}
                    max={3650}
                    value={payDaysAdded}
                    onChange={(e) => setPayDaysAdded(e.target.value)}
                    className={`${DARK_INPUT_CLASS} tabular-nums`}
                    required
                    disabled={isSavingPayment}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="pay-amount" className="text-xs font-semibold text-slate-300">
                    Monto Pagado (COP) *
                  </Label>
                  <Input
                    id="pay-amount"
                    type="number"
                    min={0}
                    value={payAmountCop}
                    onChange={(e) => setPayAmountCop(e.target.value)}
                    className={`${DARK_INPUT_CLASS} tabular-nums`}
                    required
                    disabled={isSavingPayment}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pay-method" className="text-xs font-semibold text-slate-300">
                    Método de Pago *
                  </Label>
                  <select
                    id="pay-method"
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className={DARK_SELECT_CLASS}
                    disabled={isSavingPayment}
                  >
                    {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((method) => (
                      <option key={method} value={method} className="bg-[#101218] text-white">
                        {PAYMENT_METHOD_LABELS[method]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pay-ref" className="text-xs font-semibold text-slate-300">
                  Referencia / Comprobante <span className="text-slate-500 font-normal">(opcional)</span>
                </Label>
                <Input
                  id="pay-ref"
                  value={payReference}
                  onChange={(e) => setPayReference(e.target.value)}
                  placeholder="Ej. NQ-849201 o Comp. Bancolombia"
                  className={DARK_INPUT_CLASS}
                  disabled={isSavingPayment}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pay-notes" className="text-xs font-semibold text-slate-300">
                  Notas internas <span className="text-slate-500 font-normal">(opcional)</span>
                </Label>
                <Input
                  id="pay-notes"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Observaciones del abono o descuento piloto"
                  className={DARK_INPUT_CLASS}
                  disabled={isSavingPayment}
                />
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0D13] p-3 text-xs text-slate-300 flex items-center gap-2.5">
                <CalendarClock className="w-4 h-4 text-orange-400 shrink-0" />
                <span>
                  Si la fecha actual aún es vigente, los días se suman sobre el vencimiento actual; si ya venció, se suman desde hoy.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPaymentTarget(null)}
                  disabled={isSavingPayment}
                  className="h-10 rounded-xl border-white/10 bg-[#0B0D13] text-slate-300 hover:text-white"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={isSavingPayment}
                  className="h-10 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold gap-2"
                >
                  {isSavingPayment ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Registrando...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Confirmar Pago
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Editar Suscripción */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-2xl border border-white/15 bg-[#101218] p-5 sm:p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-sky-400" />
                  Editar Suscripción
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">{editTarget.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="text-slate-400 hover:text-white"
                aria-label="Cerrar modal de edición"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitEdit} className="space-y-4">
              {editError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200"
                >
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-plan-tier" className="text-xs font-semibold text-slate-300">
                    Plan *
                  </Label>
                  <select
                    id="edit-plan-tier"
                    value={editPlanTier}
                    onChange={(e) => setEditPlanTier(e.target.value as PlanTier)}
                    className={DARK_SELECT_CLASS}
                    disabled={isSavingEdit}
                  >
                    {(Object.keys(PLAN_TIER_META) as PlanTier[]).map((tier) => (
                      <option key={tier} value={tier} className="bg-[#101218] text-white">
                        {PLAN_TIER_META[tier].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-cycle" className="text-xs font-semibold text-slate-300">
                    Ciclo *
                  </Label>
                  <select
                    id="edit-cycle"
                    value={editBillingCycle}
                    onChange={(e) => setEditBillingCycle(e.target.value as SubscriptionBillingCycle)}
                    className={DARK_SELECT_CLASS}
                    disabled={isSavingEdit}
                  >
                    <option value="monthly" className="bg-[#101218] text-white">
                      Mensual
                    </option>
                    <option value="annual" className="bg-[#101218] text-white">
                      Anual
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-price" className="text-xs font-semibold text-slate-300">
                    Tarifa Mensual (COP) *
                  </Label>
                  <Input
                    id="edit-price"
                    type="number"
                    min={0}
                    value={editPriceCop}
                    onChange={(e) => setEditPriceCop(e.target.value)}
                    className={`${DARK_INPUT_CLASS} tabular-nums`}
                    required
                    disabled={isSavingEdit}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-end" className="text-xs font-semibold text-slate-300">
                    Fecha Vencimiento *
                  </Label>
                  <Input
                    id="edit-end"
                    type="date"
                    value={editPeriodEnd}
                    onChange={(e) => setEditPeriodEnd(e.target.value)}
                    className={DARK_INPUT_CLASS}
                    required
                    disabled={isSavingEdit}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-grace" className="text-xs font-semibold text-slate-300">
                    Días de Gracia *
                  </Label>
                  <Input
                    id="edit-grace"
                    type="number"
                    min={0}
                    max={30}
                    value={editGraceDays}
                    onChange={(e) => setEditGraceDays(e.target.value)}
                    className={`${DARK_INPUT_CLASS} tabular-nums`}
                    required
                    disabled={isSavingEdit}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-order-ref" className="text-xs font-semibold text-slate-300">
                  Referencia de Orden / Contrato
                </Label>
                <Input
                  id="edit-order-ref"
                  value={editOrderRef}
                  onChange={(e) => setEditOrderRef(e.target.value)}
                  placeholder="Ej. MT-2026-001"
                  className={DARK_INPUT_CLASS}
                  disabled={isSavingEdit}
                />
              </div>

              <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#0B0D13] px-3.5 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editActivationPaid}
                  onChange={(e) => setEditActivationPaid(e.target.checked)}
                  disabled={isSavingEdit}
                  className="h-4 w-4 rounded border-white/20 bg-[#101218] text-orange-500 focus:ring-orange-500/40"
                />
                <span className="text-xs font-semibold text-slate-200">
                  Cuota de activación / onboarding pagada
                </span>
              </label>

              <div className="space-y-1.5">
                <Label htmlFor="edit-notes" className="text-xs font-semibold text-slate-300">
                  Notas
                </Label>
                <Input
                  id="edit-notes"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Acuerdos piloto, descuentos o notas de seguimiento"
                  className={DARK_INPUT_CLASS}
                  disabled={isSavingEdit}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditTarget(null)}
                  disabled={isSavingEdit}
                  className="h-10 rounded-xl border-white/10 bg-[#0B0D13] text-slate-300 hover:text-white"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={isSavingEdit}
                  className="h-10 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold gap-2"
                >
                  {isSavingEdit ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Guardando...
                    </>
                  ) : (
                    'Guardar Cambios'
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Historial de Pagos */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="relative w-full max-w-xl rounded-2xl border border-white/15 bg-[#101218] p-5 sm:p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10 shrink-0">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-sky-400" />
                  Historial de Pagos
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">{historyTarget.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="text-slate-400 hover:text-white"
                aria-label="Cerrar historial de pagos"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {historyTarget.payments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 bg-[#0B0D13] p-8 text-center text-sm text-slate-400">
                  Aún no se han registrado pagos para este taller.
                </div>
              ) : (
                historyTarget.payments.map((p) => {
                  const methodLabel =
                    PAYMENT_METHOD_LABELS[p.payment_method as PaymentMethod] || p.payment_method
                  const cycleLabel =
                    PAYMENT_CYCLE_META[p.billing_cycle as PaymentBillingCycle]?.shortLabel ||
                    p.billing_cycle
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-white/10 bg-[#0B0D13] p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-emerald-300 tabular-nums">
                            {formatCOP(p.amount_cop)}
                          </span>
                          <Badge
                            variant="outline"
                            className="border-white/15 bg-white/[0.04] text-slate-300 text-[10px]"
                          >
                            {methodLabel}
                          </Badge>
                          <Badge
                            variant="outline"
                            className="border-sky-500/30 bg-sky-500/10 text-sky-300 text-[10px]"
                          >
                            {cycleLabel} · +{p.days_added}d
                          </Badge>
                        </div>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {formatBogotaDateTime(p.paid_at)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span>
                          {p.reference ? `Ref: ${p.reference}` : 'Sin referencia'}
                          {p.notes ? ` · ${p.notes}` : ''}
                        </span>
                        <span className="font-mono text-slate-500">{p.recorded_by_email}</span>
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-white/10 shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setHistoryTarget(null)}
                className="h-9 rounded-xl border-white/10 bg-[#0B0D13] text-slate-200 hover:text-white"
              >
                Cerrar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirmar Suspensión / Reactivación */}
      {suspendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#101218] p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  suspendTarget.action === 'suspend'
                    ? 'bg-rose-500/15 border border-rose-500/30 text-rose-400'
                    : 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
                }`}
              >
                {suspendTarget.action === 'suspend' ? (
                  <PauseCircle className="w-5 h-5" />
                ) : (
                  <Sparkles className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {suspendTarget.action === 'suspend'
                    ? `¿Suspender ${suspendTarget.workshop.name}?`
                    : `¿Reactivar ${suspendTarget.workshop.name}?`}
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  {suspendTarget.action === 'suspend'
                    ? 'Se bloqueará el acceso al panel y modo mecánico, pero sus datos, historial y enlaces públicos de seguimiento seguirán intactos.'
                    : 'El taller recuperará el acceso operativo al dashboard y al modo mecánico.'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSuspendTarget(null)}
                disabled={isTogglingSuspend}
                className="h-9 rounded-xl border-white/10 bg-[#0B0D13] text-slate-300 hover:text-white"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleConfirmSuspension}
                disabled={isTogglingSuspend}
                className={`h-9 rounded-xl font-bold gap-1.5 ${
                  suspendTarget.action === 'suspend'
                    ? 'bg-rose-500 hover:bg-rose-400 text-white'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                }`}
              >
                {isTogglingSuspend ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Aplicando...
                  </>
                ) : suspendTarget.action === 'suspend' ? (
                  'Sí, suspender'
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    Sí, reactivar
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

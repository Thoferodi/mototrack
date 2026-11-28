import { redirect } from 'next/navigation'
import { ShieldCheck, MessageSquare, PauseCircle, CalendarClock } from 'lucide-react'
import { createServerSupabaseClient } from '@/supabase/server'
import { formatBogotaDate } from '@/lib/format'
import {
  buildRenewalRequestWhatsAppUrl,
  getWorkshopSubscriptionStatus,
} from '@/lib/subscription'
import { MotoTrackBrand } from '@/components/brand/MotoTrackBrand'
import { SuspendedSignOutButton } from './SignOutButton'

export const dynamic = 'force-dynamic'

const MANAGER_ROLES = new Set(['owner', 'admin', 'manager'])

export default async function DashboardSuspendedPage() {
  const supabase = createServerSupabaseClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('workshop_id, full_name, role, active')
    .eq('id', user.id)
    .single()

  if (!profile || !profile.workshop_id) {
    redirect('/login')
  }

  if (profile.active === false) {
    redirect('/login?error=account_disabled')
  }

  if (profile.role === 'mechanic') {
    redirect('/mechanic')
  }

  const subStatus = await getWorkshopSubscriptionStatus(profile.workshop_id)

  if (subStatus.isOperational) {
    redirect('/dashboard/orders')
  }

  const isManager = MANAGER_ROLES.has(String(profile.role))
  const dueDateText = formatBogotaDate(subStatus.currentPeriodEnd)
  const whatsappUrl = buildRenewalRequestWhatsAppUrl(
    subStatus.workshopName,
    subStatus.workshopSlug,
    subStatus.planLabel
  )

  return (
    <div className="relative min-h-screen bg-[#08090C] text-slate-100 flex items-center justify-center p-6 [color-scheme:dark]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute left-1/2 top-1/3 h-[460px] w-[680px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-35 blur-[120px]"
          style={{
            background:
              'radial-gradient(ellipse at 50% 45%, rgba(249,115,22,0.28) 0%, rgba(244,63,94,0.16) 55%, rgba(8,9,12,0) 80%)',
          }}
        />
      </div>

      <div className="relative z-10 w-full max-w-lg rounded-3xl border border-white/10 bg-[#101218] p-6 sm:p-8 shadow-2xl space-y-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-12 -top-px h-px bg-gradient-to-r from-transparent via-orange-400/80 to-transparent"
        />

        <div className="flex items-center justify-between gap-3">
          <MotoTrackBrand variant="horizontal" theme="dark" size="sm" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/15 px-3 py-1 text-xs font-bold text-rose-300">
            <PauseCircle className="w-3.5 h-3.5" />
            Acceso Pausado
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-white">
            {isManager
              ? `Suscripción suspendida · ${subStatus.workshopName}`
              : `Panel pausado temporalmente`}
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            {isManager
              ? 'El período de suscripción del taller finalizó y superó los días de gracia. Para retomar la operación en el panel y modo mecánico, realiza o reporta tu renovación.'
              : 'El acceso operativo del taller está pausado temporalmente. Por favor comunícate con el administrador o propietario del taller para más información.'}
          </p>
        </div>

        {isManager && (
          <div className="rounded-2xl border border-white/10 bg-[#0B0D13] p-4 grid grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-slate-400 font-medium">Plan Contratado</p>
              <p className="mt-1 text-sm font-bold text-white">Plan {subStatus.planLabel}</p>
            </div>
            <div>
              <p className="text-slate-400 font-medium flex items-center gap-1">
                <CalendarClock className="w-3.5 h-3.5 text-orange-400" />
                Vencimiento
              </p>
              <p className="mt-1 text-sm font-bold text-rose-300 tabular-nums">{dueDateText}</p>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-xs text-emerald-100 leading-relaxed">
            <span className="font-bold">Tus datos están completamente a salvo.</span> Todas tus
            órdenes de trabajo, historiales clínicos, fotografías y los enlaces públicos de
            seguimiento de tus clientes permanecen intactos.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
          {isManager ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 min-h-[44px] w-full sm:w-auto sm:flex-1 items-center justify-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-400 px-5 text-sm font-bold text-slate-950 shadow-[0_0_24px_rgba(249,115,22,0.3)] transition-colors"
            >
              <MessageSquare className="w-4 h-4" />
              Renovar por WhatsApp
            </a>
          ) : (
            <div />
          )}

          <SuspendedSignOutButton />
        </div>
      </div>
    </div>
  )
}

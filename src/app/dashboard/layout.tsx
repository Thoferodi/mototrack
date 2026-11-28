import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { createServerSupabaseClient } from '@/supabase/server'
import { validateSafeUrl } from '@/lib/sanitize'
import { isSuperAdminEmail } from '@/lib/superadmin-email'
import { formatBogotaDate } from '@/lib/format'
import {
  buildRenewalRequestWhatsAppUrl,
  getWorkshopSubscriptionStatus,
} from '@/lib/subscription'
import { DashboardShell, SubscriptionBannerInfo } from './DashboardShell'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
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

  if (!profile) {
    if (isSuperAdminEmail(user.email)) {
      redirect('/superadmin')
    }
    redirect('/login')
  }

  if (profile.active === false) {
    redirect('/login?error=account_disabled')
  }

  if (!profile.workshop_id) {
    if (isSuperAdminEmail(user.email)) {
      redirect('/superadmin')
    }
    redirect('/login')
  }

  if (profile.role === 'mechanic') {
    redirect('/mechanic')
  }

  const [workshopRes, subStatus] = await Promise.all([
    supabase
      .from('workshops')
      .select('id, name, slug, logo_url, primary_color')
      .eq('id', profile.workshop_id)
      .single(),
    getWorkshopSubscriptionStatus(profile.workshop_id),
  ])

  const workshop = workshopRes.data
  const pathname = headers().get('x-pathname') || ''
  const isSuspendedRoute =
    pathname === '/dashboard/suspended' || pathname.startsWith('/dashboard/suspended/')

  if (!subStatus.isOperational) {
    if (isSuspendedRoute) {
      return <>{children}</>
    }
    redirect('/dashboard/suspended')
  }

  if (isSuspendedRoute) {
    redirect('/dashboard/orders')
  }

  const primaryColor = workshop?.primary_color || '#EA580C'
  const workshopName = workshop?.name || subStatus.workshopName || 'Mi Taller'
  const workshopSlug = workshop?.slug || subStatus.workshopSlug || ''

  const subscriptionBanner: SubscriptionBannerInfo | null =
    subStatus.bannerLevel === 'warning' || subStatus.bannerLevel === 'grace'
      ? {
          level: subStatus.bannerLevel,
          daysRemaining: subStatus.daysRemaining,
          graceDaysLeft: subStatus.graceDaysLeft,
          planLabel: subStatus.planLabel,
          dueDateText: formatBogotaDate(subStatus.currentPeriodEnd),
          renewalWhatsappUrl: buildRenewalRequestWhatsAppUrl(
            workshopName,
            workshopSlug,
            subStatus.planLabel
          ),
        }
      : null

  return (
    <DashboardShell
      workshop={{
        name: workshopName,
        slug: workshopSlug,
        logoUrl: workshop?.logo_url && validateSafeUrl(workshop.logo_url) ? workshop.logo_url : null,
        primaryColor,
      }}
      user={{
        name: profile.full_name || user.email || 'Usuario',
        role: profile.role,
      }}
      subscriptionBanner={subscriptionBanner}
    >
      {children}
    </DashboardShell>
  )
}

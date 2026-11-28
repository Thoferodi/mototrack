import 'server-only'
import { createServerSupabaseClient } from '@/supabase/server'
import { isSuperAdminEmail, parseSuperAdminEmails } from '@/lib/superadmin-email'

export { isSuperAdminEmail, parseSuperAdminEmails }

export async function getAuthenticatedSuperAdmin() {
  const supabase = createServerSupabaseClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { status: 'unauthenticated' as const, user: null }
  }

  if (!isSuperAdminEmail(user.email)) {
    return { status: 'forbidden' as const, user }
  }

  return { status: 'authorized' as const, user }
}

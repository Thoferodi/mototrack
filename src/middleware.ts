import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isSuperAdminEmail } from '@/lib/superadmin-email'

export async function middleware(request: NextRequest) {
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-pathname', request.nextUrl.pathname)

  let response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value,
            ...options,
          })
          response = NextResponse.next({
            request: {
              headers: requestHeaders,
            },
          })
          response.cookies.set({
            name,
            value,
            ...options,
          })
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value: '',
            ...options,
          })
          response = NextResponse.next({
            request: {
              headers: requestHeaders,
            },
          })
          response.cookies.set({
            name,
            value: '',
            ...options,
          })
        },
      },
    }
  )

  // Public legal routes: always accessible without session or auth refresh
  const pathname = request.nextUrl.pathname
  if (pathname === '/legal' || pathname.startsWith('/legal/')) {
    return response
  }

  // Refresh session if expired - mandatory for SSR
  const { data: { user } } = await supabase.auth.getUser()

  // Protected routes logic
  const isProtectedRoute =
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/mechanic') ||
    pathname.startsWith('/superadmin')

  if (isProtectedRoute && !user) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    // Seguridad: NO pasar el parámetro 'next' con la URL original para evitar Open Redirect
    return NextResponse.redirect(url)
  }

  if (
    (pathname.startsWith('/dashboard') || pathname.startsWith('/mechanic')) &&
    user
  ) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('active, workshop_id')
      .eq('id', user.id)
      .maybeSingle()

    if (profile?.active === false) {
      await supabase.auth.signOut()
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.searchParams.set('error', 'account_disabled')
      const redirectResponse = NextResponse.redirect(url)
      response.cookies.getAll().forEach((cookie) => {
        redirectResponse.cookies.set(cookie)
      })
      return redirectResponse
    }

    if ((!profile || !profile.workshop_id) && isSuperAdminEmail(user.email)) {
      const url = request.nextUrl.clone()
      url.pathname = '/superadmin'
      return NextResponse.redirect(url)
    }
  }

  return response
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}

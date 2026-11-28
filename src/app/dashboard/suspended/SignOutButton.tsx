'use client'

import * as React from 'react'
import { Loader2, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { signOut } from '@/app/login/actions'

export function SuspendedSignOutButton() {
  const [isPending, setIsPending] = React.useState(false)

  const handleSignOut = async () => {
    setIsPending(true)
    try {
      await signOut()
    } catch (err: any) {
      if (err?.digest?.startsWith('NEXT_REDIRECT')) {
        return
      }
      setIsPending(false)
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      onClick={handleSignOut}
      disabled={isPending}
      className="h-11 rounded-xl border-white/10 bg-[#0B0D13] text-slate-300 hover:bg-white/[0.06] hover:text-white gap-2"
    >
      {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
      <span>{isPending ? 'Cerrando sesión...' : 'Cerrar Sesión'}</span>
    </Button>
  )
}

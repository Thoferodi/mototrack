import { PauseCircle, Wrench } from 'lucide-react'
import { MechanicSignOutButton } from './sign-out-button'

export function MechanicPausedView({ workshopName }: { workshopName?: string }) {
  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col justify-between p-6">
      <header className="max-w-md w-full mx-auto flex items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 bg-slate-800 border-2 border-slate-700 rounded-2xl flex items-center justify-center shrink-0">
            <Wrench className="w-6 h-6 text-primary" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-black tracking-tight italic truncate">MANOS SUCIAS</h1>
            {workshopName && (
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest truncate">
                {workshopName}
              </p>
            )}
          </div>
        </div>
        <MechanicSignOutButton />
      </header>

      <main className="max-w-md w-full mx-auto my-auto py-12">
        <div className="rounded-3xl bg-slate-800 border-2 border-slate-700 p-6 sm:p-8 text-center space-y-4 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-700 flex items-center justify-center mx-auto">
            <PauseCircle className="w-8 h-8 text-orange-400" />
          </div>
          <h2 className="text-xl font-black tracking-tight text-white">
            Acceso pausado temporalmente
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Acceso pausado temporalmente. Por favor comunícate con el administrador del taller.
          </p>
        </div>
      </main>

      <footer className="max-w-md w-full mx-auto text-center text-xs text-slate-500 pb-4">
        MotoTrack · Modo Mecánico
      </footer>
    </div>
  )
}

'use client'

import Link from 'next/link'
import { useRef, useState, type ReactNode } from 'react'
import { Arrow } from './Arrow'
import { SolarBrand as Brand } from './SolarBrand'
import { WORKSPACE_PATH } from '../shared'
import { action, container, rail } from './styles'

const headerLinks = [
  ['demo', 'Produktdemo'],
  ['ablauf', 'So funktioniert’s'],
  ['methodik', 'Methodik'],
  ['angebote', 'Preise'],
  ['fragen', 'FAQ'],
]

/**
 * Header of the landing page. The menu state is the only client state; the account block is rendered on the
 * server (real session, see `AccountActions`) and arrives as two slots: the mobile menu and the desktop dropdown.
 */
export function SolarHeader({ accountMobile, accountDesktop }: { accountMobile: ReactNode; accountDesktop: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuToggle = useRef<HTMLButtonElement>(null)
  return (
    <header className="border-b border-[#c9d4dc] bg-[#fafafa] pt-[env(safe-area-inset-top)]" onKeyDown={(event) => {
      if (event.key !== 'Escape' || !menuOpen || !menuToggle.current?.offsetWidth) return
      setMenuOpen(false)
      menuToggle.current.focus()
    }}>
      <div className={`${container} flex min-h-17 flex-wrap items-center justify-between gap-x-3 gap-y-0 py-2 sm:min-h-18 max-md:min-h-0 max-md:gap-x-2 max-md:py-1.5 max-md:pl-[max(1.25rem,env(safe-area-inset-left))] max-md:pr-[max(1.25rem,env(safe-area-inset-right))] md:max-lg:gap-x-2 md:max-lg:px-3`}>
        <Brand />
        <button ref={menuToggle} type="button" aria-label="Menü" aria-controls="solar-nav" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm border border-[#a7b7c1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a33b19] md:hidden">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none"><path d={menuOpen ? 'm5 5 10 10M15 5 5 15' : 'M3 5h14M3 10h14M3 15h14'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
        <nav id="solar-nav" aria-label="Hauptnavigation" className={`order-last w-full flex-wrap items-center gap-x-4 text-sm font-bold text-[#43545f] max-md:mt-1.5 max-md:border-t max-md:border-[#c9d4dc] md:order-0 md:flex md:w-auto md:max-lg:gap-x-0.75 lg:gap-x-8 ${menuOpen ? 'flex max-md:flex-col max-md:items-stretch' : 'hidden'}`}>
          {headerLinks.map(([id, text]) => <a key={id} href={`#${id}`} onClick={() => setMenuOpen(false)} className="inline-flex min-h-11 items-center border-b-2 border-transparent hover:border-[#e65b29] hover:text-[#222d35] max-md:px-1 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#a33b19]">{text}</a>)}
          <Link href={WORKSPACE_PATH} prefetch={false} onClick={() => setMenuOpen(false)} className="inline-flex min-h-11 items-center gap-2 px-1 text-[#a33b19] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#a33b19] md:hidden">Berechnung starten <Arrow /></Link>
          <div className="mt-2 border-t border-[#c9d4dc] pt-2 pb-2 md:hidden">
            <p className={`${rail} px-1 text-[#43545f]`}>Konto</p>
            {accountMobile}
          </div>
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          <details className="relative" onKeyDown={(event) => {
            if (event.key !== 'Escape' || !event.currentTarget.open) return
            event.currentTarget.open = false
            event.currentTarget.querySelector('summary')?.focus()
          }}>
            <summary aria-label="Konto" className="grid size-11 cursor-pointer list-none place-items-center rounded-sm border border-[#a7b7c1] hover:bg-[#dce5ec] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a33b19] [&::-webkit-details-marker]:hidden">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="10" cy="6.5" r="3" /><path d="M4 17v-1.2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4V17" strokeLinecap="round" /></svg>
            </summary>
            <div className="absolute top-full right-0 z-20 mt-2 w-56 border border-[#a7b7c1] bg-[#fafafa] px-3 py-2 shadow-sm">
              {accountDesktop}
            </div>
          </details>
          <Link href={WORKSPACE_PATH} prefetch={false} className={`${action} !min-h-11 !gap-1.5 border border-[#a7b7c1] !px-2.5 hover:bg-[#dce5ec] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a33b19] lg:!px-3.5`}>Zur Berechnung <Arrow /></Link>
        </div>
      </div>
    </header>
  )
}

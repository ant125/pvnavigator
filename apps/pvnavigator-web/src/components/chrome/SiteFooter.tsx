import Link from "next/link";

/** Footer of the public Hub (unchanged design). */
export function SiteFooter() {
  return (
    <footer className="border-t border-[#E2E8F0] bg-white">
      <div className="mx-auto max-w-[1120px] px-4 py-5">
        <p className="text-center text-[13px] text-[#64748B] sm:text-left">
          Ein unabhängiges PV-Projekt.
        </p>
        <div className="mt-4 flex flex-col gap-3 sm:mt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-center text-xs text-[#94a3b8] sm:text-left">
            © {new Date().getFullYear()} PVNAVIGATOR_
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm font-medium text-[#64748B] sm:justify-end">
            <Link href="/impressum" className="transition-colors hover:text-[#0F172A]">
              Impressum
            </Link>
            <Link href="/datenschutz" className="transition-colors hover:text-[#0F172A]">
              Datenschutz
            </Link>
            <Link href="/kontakt" className="transition-colors hover:text-[#0F172A]">
              Kontakt
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

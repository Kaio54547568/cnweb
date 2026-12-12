'use client';

import { BookOpen, Library, UserRound } from 'lucide-react';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

const NAV = [
  { href: '/catalog', label: 'Kho nội dung (API)', icon: Library },
  { href: '/learning', label: 'Sổ tay', icon: BookOpen },
  { href: '/account', label: 'Tài khoản', icon: UserRound },
];

/** Khung chung: sidebar 240px trên desktop, thanh điều hướng ngang trên mobile. */
export function SiteShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="min-h-screen md:flex">
      <aside
        aria-label="Điều hướng chính"
        className="kotoba-glass kotoba-glass-chrome border-x-0 border-t-0 p-4 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r"
      >
        <a href="/" className="mb-3 flex min-h-12 items-center gap-2.5 px-2 text-xl font-bold text-ink">
          <img
            src="/kotoba-icon.png"
            alt=""
            aria-hidden
            className="h-8 w-8 shrink-0 drop-shadow-[0_3px_8px_rgba(217,56,30,0.3)]"
          />
          <span>
            Koto<span className="text-brand-ink">ba</span>
          </span>
        </a>
        <nav aria-label="Menu chính" className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <a
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`kotoba-glass-control kotoba-glass-button flex min-h-11 shrink-0 items-center gap-3 whitespace-nowrap rounded-full px-4 text-sm ${
                  active
                    ? 'kotoba-glass-selected bg-brand-tint font-semibold text-on-brand-tint'
                    : 'font-medium text-fg'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </a>
            );
          })}
        </nav>
      </aside>
      <main className="kaio-page min-w-0 flex-1 p-4 md:p-8">
        <div className="mx-auto w-full max-w-[1280px]">{children}</div>
      </main>
    </div>
  );
}

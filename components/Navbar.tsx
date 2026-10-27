"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "@/lib/data";

// Over the hero the bar is transparent with white text; once scrolled, or on
// any light page (`solid`), it becomes a cream bar with the orange logo.
// Layout follows the mockup: logo, five links centred, "Retail" pill right.
export function Navbar({ solid = false }: { solid?: boolean }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 48);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => setOpen(false), [pathname]);

  const showSolid = scrolled || solid || open;
  const light = !showSolid;
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");

  const linkCls = (href: string) =>
    `relative py-1 text-[15px] transition-colors after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-300 after:ease-smooth hover:after:scale-x-100 ${
      light ? "text-white/85 hover:text-white" : "text-ink/75 hover:text-ink"
    } ${isActive(href) ? (light ? "text-white after:scale-x-100" : "text-orange-700 after:scale-x-100") : ""}`;

  return (
    <header className="fixed inset-x-0 top-0 z-50">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-orange-700 focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to content
      </a>
      <div
        className={`transition-[background-color,box-shadow,backdrop-filter] duration-500 ease-smooth ${
          showSolid ? "bg-cream/90 shadow-[0_1px_0_rgba(10,9,8,0.06)] backdrop-blur-md" : "bg-transparent"
        }`}
      >
        <div className="grid grid-cols-[1fr_auto_1fr] items-center px-7 py-4 sm:px-10 lg:px-14">
          <Link href="/" className="flex items-center justify-self-start" aria-label="Sukhna Foods home">
            <Image
              src={light ? "/brand/logo-light.png" : "/brand/logo-orange.png"}
              alt="Sukhna Foods"
              width={2717}
              height={1376}
              className="h-9 w-auto sm:h-10"
              priority
            />
          </Link>

          <nav aria-label="Primary" className="hidden justify-self-center lg:block">
            <ul className="flex items-center gap-7">
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} aria-current={isActive(item.href) ? "page" : undefined} className={linkCls(item.href)}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center gap-3 justify-self-end">
            <Link
              href="/retail"
              aria-current={isActive("/retail") ? "page" : undefined}
              className={`hidden rounded-full px-6 py-2 text-[15px] font-medium transition-colors lg:inline-flex ${
                light
                  ? "bg-white/85 text-ink/80 backdrop-blur-sm hover:bg-white hover:text-ink"
                  : "bg-orange-700 text-white hover:bg-orange-600"
              }`}
            >
              Retail
            </Link>

            <button
              onClick={() => setOpen((v) => !v)}
              className={`grid h-11 w-11 place-items-center rounded-full lg:hidden ${light ? "text-white" : "text-ink"}`}
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              aria-controls="mobile-menu"
            >
              <div className="space-y-1.5">
                <span className={`block h-0.5 w-5 bg-current transition-transform duration-300 ${open ? "translate-y-2 rotate-45" : ""}`} />
                <span className={`block h-0.5 w-5 bg-current transition-opacity duration-300 ${open ? "opacity-0" : ""}`} />
                <span className={`block h-0.5 w-5 bg-current transition-transform duration-300 ${open ? "-translate-y-2 -rotate-45" : ""}`} />
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Mobile sheet */}
      <nav
        id="mobile-menu"
        aria-label="Mobile"
        className={`on-orange fixed inset-0 z-40 bg-orange px-7 pt-28 transition-opacity duration-300 ease-smooth lg:hidden ${
          open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden={!open}
      >
        <ul>
          {NAV.map((item) => (
            <li key={item.href}>
              <Link href={item.href} tabIndex={open ? 0 : -1} className="block border-b border-white/20 py-4 text-3xl font-medium tracking-tight text-white">
                {item.label}
              </Link>
            </li>
          ))}
          <li>
            <Link href="/retail" tabIndex={open ? 0 : -1} className="block py-4 text-3xl font-medium tracking-tight text-white/80">
              Retail
            </Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}

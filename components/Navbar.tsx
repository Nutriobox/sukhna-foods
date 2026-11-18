"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "@/lib/data";
import { fl } from "@/lib/fluid";

// From the frame: logo ~100px tall at x=120, links (26px) right-aligned
// beside the 190×60 "Retail" pill. Transparent over the hero, cream once
// scrolled or on light pages (`solid`).
export function Navbar({ solid = false, heroHeader = false }: { solid?: boolean; heroHeader?: boolean }) {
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
  // Full reference-size header: big logo + generous padding at the top of hero
  // pages (homepage over the hero, and the Products page). Shrinks on scroll.
  // Other light/interior pages keep the compact header.
  const big = !scrolled && (heroHeader || !showSolid);
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");

  const linkCls = (href: string) =>
    `py-1 font-semibold transition-colors ${
      light ? "text-white hover:text-white/85" : "text-orange hover:text-ink"
    } ${isActive(href) ? (light ? "text-white" : "text-ink") : ""}`;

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
        <div
          className="flex items-center justify-between"
          style={{ padding: `${big ? fl(58, 16) : fl(18, 10)} ${fl(120, 24)}`, transition: "padding 400ms cubic-bezier(0.16,1,0.3,1)" }}
        >
          <Link href="/" className="flex items-center" aria-label="Sukhna Foods home">
            <Image
              src={light ? "/brand/logo-light.png" : "/brand/logo-orange.png"}
              alt="Sukhna Foods"
              width={2717}
              height={1376}
              className="w-auto"
              style={{ height: big ? fl(104, 36) : fl(56, 34), transition: "height 400ms cubic-bezier(0.16,1,0.3,1)" }}
              priority
            />
          </Link>

          <div className="flex items-center" style={{ gap: fl(36, 12) }}>
            <nav aria-label="Primary" className="hidden lg:block">
              <ul className="flex items-center" style={{ gap: fl(32, 16), fontSize: fl(26, 15) }}>
                {NAV.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} aria-current={isActive(item.href) ? "page" : undefined} className={linkCls(item.href)}>
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <Link
              href="/retail"
              aria-current={isActive("/retail") ? "page" : undefined}
              className={`hidden items-center justify-center rounded-full font-medium transition-colors lg:inline-flex ${
                light ? "bg-cream/80 text-ink/70 backdrop-blur-sm hover:bg-cream hover:text-ink" : "bg-orange text-white hover:bg-orange-600"
              }`}
              style={{ height: fl(60, 40), paddingInline: fl(56, 22), fontSize: fl(26, 15) }}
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

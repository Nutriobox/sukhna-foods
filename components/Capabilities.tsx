"use client";

import { useEffect, useRef, useState } from "react";
import { useInView } from "framer-motion";
import Link from "next/link";
import { AUDIENCES, CAPABILITIES, STATS } from "@/lib/data";
import { Reveal } from "./Reveal";
import { EdgeMark } from "./EdgeMark";

function useCountUp(target: string, run: boolean) {
  const [out, setOut] = useState(target);
  useEffect(() => {
    if (!run) return;
    const num = parseFloat(target.replace(/[^0-9.]/g, ""));
    if (!num || Number.isNaN(num)) return;
    const prefix = target.match(/^[^0-9]*/)?.[0] ?? "";
    const suffix = target.match(/[^0-9.,]*$/)?.[0] ?? "";
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 1200);
      const eased = 1 - Math.pow(1 - p, 3);
      setOut(prefix + Math.round(num * eased).toLocaleString("en-IN") + suffix);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, target]);
  return out;
}

function Stat({ value, label, run }: { value: string; label: string; run: boolean }) {
  const numeric = /^[^A-Za-z]*[0-9]/.test(value) && !/[A-Z]{2,}/.test(value);
  const shown = useCountUp(value, run && numeric);
  return (
    <div>
      <dd className="text-[clamp(1.7rem,2.4vw,2.4rem)] font-semibold leading-none tracking-tight text-ink">
        {numeric ? shown : value}
      </dd>
      <dt className="mt-2 text-sm text-ink-mute">{label}</dt>
    </div>
  );
}

// Why Sukhna: verified numbers, the capabilities behind them, and who they're
// for. The capability list highlights on hover/focus instead of being cards.
export function Capabilities({ showAudiences = true }: { showAudiences?: boolean }) {
  const statsRef = useRef<HTMLDListElement>(null);
  const inView = useInView(statsRef, { once: true, margin: "-80px" });
  const [active, setActive] = useState(0);

  return (
    <section id="why" className="relative py-20 sm:py-28" aria-labelledby="why-title">
      <EdgeMark side="left" top="10%" className="hidden sm:block" />
      <div className="shell">
        <Reveal className="grid gap-8 lg:grid-cols-[1fr_1.2fr] lg:items-end">
          <h2 id="why-title" className="h-orange text-[clamp(2.1rem,4.4vw,3.2rem)] leading-[1.02]">
            Why kitchens
            <br />
            stay with Sukhna.
          </h2>
          <dl ref={statsRef} className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
            {STATS.map((s) => (
              <Stat key={s.label} value={s.value} label={s.label} run={inView} />
            ))}
          </dl>
        </Reveal>

        <div className="mt-14 grid gap-12 border-t border-ink/10 pt-10 lg:grid-cols-[1.2fr_1fr] lg:gap-20">
          <ul>
            {CAPABILITIES.map((c, i) => (
              <li key={c.title} className="border-b border-ink/10 last:border-b-0">
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onClick={() => setActive(i)}
                  aria-expanded={active === i}
                  className="flex w-full items-baseline justify-between gap-6 py-4 text-left"
                >
                  <span
                    className={`text-xl font-semibold tracking-tight transition-colors duration-300 sm:text-2xl ${
                      active === i ? "text-orange-700" : "text-ink"
                    }`}
                  >
                    {c.title}
                  </span>
                  <span
                    aria-hidden
                    className={`shrink-0 transition-transform duration-300 ease-smooth ${active === i ? "rotate-90 text-orange-700" : "text-ink-mute"}`}
                  >
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M5 2.5 10.5 8 5 13.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </span>
                </button>
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-400 ease-smooth ${
                    active === i ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                  }`}
                >
                  <p className="overflow-hidden text-[15px] leading-relaxed text-ink-soft">
                    <span className="block pb-5">{c.body}</span>
                  </p>
                </div>
              </li>
            ))}
          </ul>

          {showAudiences && (
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-mute">Who we cook for</h3>
              <ul className="mt-5 space-y-4">
                {AUDIENCES.map((a) => (
                  <li key={a.title} className="grid gap-0.5 sm:grid-cols-[11rem_1fr] sm:gap-4">
                    <span className="font-semibold text-ink">{a.title}</span>
                    <span className="text-[15px] text-ink-soft">{a.promise}</span>
                  </li>
                ))}
              </ul>
              <Link
                href="/solutions"
                className="mt-8 inline-flex items-center gap-2 text-[15px] font-medium text-orange-700 underline-offset-4 hover:underline"
              >
                See the solutions for your format
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden><path d="M5 2.5 10.5 8 5 13.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </Link>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

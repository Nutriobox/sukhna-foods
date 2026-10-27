"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import Image from "next/image";
import { fl } from "@/lib/fluid";

const LINES = ["From process", "to product,"];

// The inset hero card from the frame: 22px inset, 36px radius, headline
// bottom-left (88px light + bold), 24px sub-copy. No edge marks here.
// Photo is temporary stock (public/CREDITS.md) until the team's hero
// photograph is supplied without the headline baked in.
export function Hero() {
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap
        .timeline({ defaults: { ease: "expo.out" } })
        .from("[data-line]", { yPercent: 110, duration: 1.1, stagger: 0.1, delay: 0.15 })
        .from("[data-sub]", { y: 18, opacity: 0, duration: 0.8 }, "-=0.7");
    }, root);
    return () => ctx.revert();
  }, []);

  return (
    <section className="relative" style={{ padding: fl(22, 12) }} aria-labelledby="hero-title">
      <div
        ref={root}
        className="relative overflow-hidden bg-ink"
        style={{ borderRadius: fl(36, 20), height: "calc(100svh - 2 * " + fl(22, 12) + ")", minHeight: "min(600px, 70svh)" }}
      >
        <Image
          src="/hero/factory-line.jpg"
          alt="A bright food production line with the team at work"
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-ink/20" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/10 to-ink/30" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink/40 via-transparent to-transparent" />

        <div
          className="absolute inset-0 flex flex-col justify-end"
          style={{ padding: `${fl(200, 120)} ${fl(100, 24)} ${fl(118, 40)}` }}
        >
          <div style={{ maxWidth: fl(1100, 320) }}>
            <h1
              id="hero-title"
              className="font-light text-white"
              style={{ fontSize: fl(88, 38), lineHeight: 1.12, letterSpacing: "-0.02em" }}
            >
              {LINES.map((line, i) => (
                <span key={line} className="block overflow-hidden pb-[0.06em]">
                  <span data-line className="block">
                    {line}
                    {i === LINES.length - 1 && (
                      <>
                        {" "}
                        <strong className="font-bold">we get it right!</strong>
                      </>
                    )}
                  </span>
                </span>
              ))}
            </h1>
            <p
              data-sub
              className="text-white/90"
              style={{ fontSize: fl(24, 15), lineHeight: 1.6, marginTop: fl(36, 16), maxWidth: fl(900, 320) }}
            >
              Ready-to-eat and ready-to-cook desi food, made at scale in FSSC 22000
              certified units for hotels, restaurants, cloud kitchens and caterers
              that can&apos;t afford an off day.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import Image from "next/image";
import { EdgeMark } from "./EdgeMark";
import { PillButton } from "./PillButton";

const LINES = ["From process", "to product,"];

// The inset hero card: the cooking video sits in a rounded frame with the
// cream page showing around it, and the red marks straddle its edges.
// The video only loads on wider screens; phones get the poster frame.
export function Hero() {
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  useLayoutEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Load the 13 MB clip only where it will actually be seen in motion.
    const v = video.current;
    if (v && !reduce && window.matchMedia("(min-width: 768px)").matches) {
      v.src = "/video/hero-cooking.mp4";
      v.load();
      v.play().catch(() => {});
    }

    if (reduce) return;
    const ctx = gsap.context(() => {
      gsap
        .timeline({ defaults: { ease: "expo.out" } })
        .from("[data-line]", { yPercent: 110, duration: 1.1, stagger: 0.1, delay: 0.15 })
        .from("[data-sub]", { y: 18, opacity: 0, duration: 0.8 }, "-=0.7")
        .from("[data-cta]", { y: 14, opacity: 0, duration: 0.7, stagger: 0.08 }, "-=0.6");
    }, root);
    return () => ctx.revert();
  }, []);

  return (
    <section className="relative px-3 pt-3 sm:px-4 sm:pt-4" aria-labelledby="hero-title">
      <EdgeMark side="left" top="46%" />
      <EdgeMark side="right" top="46%" />
      <EdgeMark side="left" top="85%" className="hidden sm:block" />

      <div ref={root} className="relative min-h-[92svh] overflow-hidden rounded-[22px] bg-ink sm:rounded-card">
        {/* Poster as a prioritised, responsive image: it is the LCP element on every device */}
        <Image
          src="/video/hero-cooking-poster.jpg"
          alt="Momos moving along the production line at Sukhna Foods"
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />
        <video
          ref={video}
          className="absolute inset-0 h-full w-full object-cover"
          muted
          loop
          playsInline
          preload="none"
          aria-hidden
        />

        {/* Legibility: a quiet wash, heavier at the bottom-left where the type sits */}
        <div className="absolute inset-0 bg-ink/25" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/10 to-ink/35" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink/45 via-transparent to-transparent" />

        <div className="relative flex min-h-[92svh] flex-col justify-end px-6 pb-14 pt-32 sm:px-12 sm:pb-16 lg:px-14">
          <div className="max-w-4xl">
            <h1
              id="hero-title"
              className="text-[clamp(2.4rem,4.6vw,4.4rem)] font-light leading-[1.04] tracking-[-0.03em] text-white"
            >
              {LINES.map((line, i) => (
                <span key={line} className="block overflow-hidden pb-[0.08em]">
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
            <p data-sub className="mt-5 max-w-[34rem] text-[15px] leading-relaxed text-white/85 sm:text-base">
              Ready-to-eat and ready-to-cook desi food, made at scale in FSSC 22000
              certified units for hotels, restaurants, cloud kitchens and caterers
              that can&apos;t afford an off day.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <div data-cta>
                <PillButton href="/products">Explore our products</PillButton>
              </div>
              <div data-cta>
                <PillButton href="/solutions" tone="white">
                  See how we make it
                </PillButton>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

"use client";

import { useState } from "react";
import Image from "next/image";
import { TESTIMONIALS } from "@/lib/range";
import { fl } from "@/lib/fluid";
import { Reveal } from "./Reveal";

// From the frame: heading 130px extrabold on #F1E8DD, a 487px-tall row of
// 317 | 378 | 815 (white card) | 317 with bare white chevrons on the outer
// photos, 90px quote mark, 30px quote, 44px name, 24px role.
export function Testimonials() {
  const [i, setI] = useState(0);
  // The outer photos carry an orange wash until an arrow is used.
  const [touched, setTouched] = useState(false);
  const n = TESTIMONIALS.length;
  const t = TESTIMONIALS[i];
  const prev = () => {
    setTouched(true);
    setI((v) => (v - 1 + n) % n);
  };
  const next = () => {
    setTouched(true);
    setI((v) => (v + 1) % n);
  };
  const wash = `pointer-events-none absolute inset-0 bg-orange mix-blend-multiply transition-opacity duration-700 ease-smooth ${touched ? "opacity-0" : "opacity-80"}`;
  const left = TESTIMONIALS[(i + n - 1) % n];
  const right = TESTIMONIALS[(i + 1) % n];

  const Chevron = ({ dir }: { dir: "prev" | "next" }) => (
    <button
      type="button"
      onClick={dir === "prev" ? prev : next}
      aria-label={dir === "prev" ? "Previous testimonial" : "Next testimonial"}
      className="absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.5)] transition-transform hover:scale-110"
      style={{ width: fl(80, 44), height: fl(80, 44) }}
    >
      <svg viewBox="0 0 16 16" fill="none" aria-hidden className={`h-full w-full ${dir === "prev" ? "rotate-180" : ""}`}>
        <path d="M5 2 11 8 5 14" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );

  return (
    <section className="bg-[#F1E8DD]" style={{ marginTop: fl(75, 32), paddingTop: fl(90, 56), paddingBottom: fl(110, 56) }} aria-labelledby="brands-title">
      <Reveal className="shell text-center">
        <h2 id="brands-title" className="font-extrabold text-orange" style={{ fontSize: fl(130, 44), lineHeight: 0.95, letterSpacing: "-0.03em" }}>
          Serving brands
          <br />
          that Serve Millions
        </h2>
      </Reveal>

      <div
        className="grid sm:grid-cols-[317fr_40fr_378fr_815fr_44fr_317fr]"
        style={{ marginTop: fl(135, 40), paddingInline: fl(8, 0), height: undefined }}
        aria-live="polite"
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") prev();
          if (e.key === "ArrowRight") next();
        }}
      >
        {/* Left photo with prev */}
        <div className="relative hidden sm:block" style={{ height: fl(487, 260) }}>
          <Image src={left.photo} alt={left.alt} fill sizes="17vw" className="object-cover" />
          <span aria-hidden className={wash} />
          <Chevron dir="prev" />
        </div>
        <div className="hidden sm:block" aria-hidden />

        {/* Active person */}
        <div className="relative aspect-[4/3] sm:aspect-auto" style={{ height: undefined }}>
          <Image src={t.photo} alt={t.alt} fill sizes="(min-width: 640px) 20vw, 100vw" className="object-cover" />
          <div className="absolute inset-x-3 bottom-3 flex justify-between sm:hidden">
            <button type="button" onClick={prev} aria-label="Previous testimonial" className="grid h-11 w-11 place-items-center rounded-full bg-ink/55 text-white">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden className="rotate-180"><path d="M5 2.5 10.5 8 5 13.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <button type="button" onClick={next} aria-label="Next testimonial" className="grid h-11 w-11 place-items-center rounded-full bg-ink/55 text-white">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden><path d="M5 2.5 10.5 8 5 13.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
        </div>

        {/* Quote card */}
        <figure className="flex flex-col justify-center bg-white" style={{ paddingInline: fl(105, 24), paddingBlock: fl(60, 32), minHeight: fl(487, 260) }}>
          <span aria-hidden className="font-black leading-none text-orange" style={{ fontSize: fl(90, 44) }}>&ldquo;</span>
          <blockquote className="text-ink" style={{ fontSize: fl(30, 15), lineHeight: 1.2, marginTop: fl(10, 6), maxWidth: fl(620, 420) }}>
            {t.quote}
          </blockquote>
          <figcaption style={{ marginTop: fl(60, 24) }}>
            <p className="font-bold text-orange" style={{ fontSize: fl(44, 20), lineHeight: 1 }}>{t.name}</p>
            <p className="font-bold text-orange" style={{ fontSize: fl(24, 13), marginTop: fl(10, 4) }}>{t.role}</p>
          </figcaption>
        </figure>

        <div className="hidden sm:block" aria-hidden />
        {/* Right photo with next */}
        <div className="relative hidden sm:block" style={{ height: fl(487, 260) }}>
          <Image src={right.photo} alt={right.alt} fill sizes="17vw" className="object-cover" />
          <span aria-hidden className={wash} />
          <Chevron dir="next" />
        </div>
      </div>
    </section>
  );
}

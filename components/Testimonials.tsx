"use client";

import { useState } from "react";
import Image from "next/image";
import { TESTIMONIALS } from "@/lib/range";
import { Reveal } from "./Reveal";

// "Serving brands that Serve Millions": the people on either side, the quote
// card in the middle, arrows on the outer photos. The active person's photo
// is in colour; the others sit back.
export function Testimonials() {
  const [i, setI] = useState(0);
  const n = TESTIMONIALS.length;
  const t = TESTIMONIALS[i];
  const prev = () => setI((v) => (v - 1 + n) % n);
  const next = () => setI((v) => (v + 1) % n);
  const order = [TESTIMONIALS[(i + n - 1) % n], t, TESTIMONIALS[(i + 1) % n]];

  const Arrow = ({ dir }: { dir: "prev" | "next" }) => (
    <button
      type="button"
      onClick={dir === "prev" ? prev : next}
      aria-label={dir === "prev" ? "Previous testimonial" : "Next testimonial"}
      className="absolute left-1/2 top-1/2 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-ink/60 text-white backdrop-blur-md transition-colors hover:bg-ink/80"
    >
      <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden className={dir === "prev" ? "rotate-180" : ""}>
        <path d="M5 2.5 10.5 8 5 13.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );

  return (
    <section className="bg-cream-200 py-20 sm:py-28" aria-labelledby="brands-title">
      <Reveal className="shell text-center">
        <h2 id="brands-title" className="h-orange text-[clamp(2.2rem,5vw,3.6rem)] leading-[1.02]">
          Serving brands
          <br />
          that Serve Millions
        </h2>
      </Reveal>

      <div
        className="mt-12 grid items-stretch sm:mt-16 sm:grid-cols-[1fr_1.2fr_2.4fr_1fr]"
        aria-live="polite"
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") prev();
          if (e.key === "ArrowRight") next();
        }}
      >
        {/* Left photo with prev arrow */}
        <div className="relative hidden aspect-[3/4] sm:block">
          <Image src={order[0].photo} alt={order[0].alt} fill sizes="20vw" className="object-cover" />
          <Arrow dir="prev" />
        </div>

        {/* Active person */}
        <div className="relative aspect-[4/3] sm:aspect-auto">
          <Image src={t.photo} alt={t.alt} fill sizes="(min-width: 640px) 25vw, 100vw" className="object-cover" />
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
        <figure className="flex flex-col justify-center bg-white px-8 py-10 sm:px-12">
          <span aria-hidden className="font-black text-[64px] leading-none text-orange">&ldquo;</span>
          <blockquote className="mt-2 text-[15px] leading-relaxed text-ink">
            {t.quote}
          </blockquote>
          <figcaption className="mt-8">
            <p className="text-lg font-bold text-orange-700">{t.name}</p>
            <p className="text-[13px] text-orange-700/80">{t.role}</p>
          </figcaption>
        </figure>

        {/* Right photo with next arrow */}
        <div className="relative hidden aspect-[3/4] sm:block">
          <Image src={order[2].photo} alt={order[2].alt} fill sizes="20vw" className="object-cover" />
          <Arrow dir="next" />
        </div>
      </div>
    </section>
  );
}

"use client";

import { useState } from "react";
import Image from "next/image";
import { PROMISE } from "@/lib/range";
import { Reveal } from "./Reveal";

// "The Sukhna Foods Promise": two drifting rows of chips with food thumbs
// between them; the chosen chip opens a speech-bubble with the detail.

function Row({ items, reverse, active, onPick }: { items: typeof PROMISE; reverse?: boolean; active: string; onPick: (k: string) => void }) {
  const pass = [...items, ...items];
  return (
    <div className={`flex w-max items-center gap-3 ${reverse ? "animate-marquee-reverse" : "animate-marquee"} [animation-duration:60s] motion-reduce:animate-none group-focus-within/promise:[animation-play-state:paused] group-hover/promise:[animation-play-state:paused]`}>
      {pass.map((p, i) => {
        const dup = i >= items.length;
        return (
          <span key={`${p.key}-${i}`} className="flex items-center gap-3">
            {p.thumb && (
              <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-white p-1" aria-hidden>
                <Image src={p.thumb} alt="" width={80} height={80} className="h-full w-full object-contain" />
              </span>
            )}
            <button
              type="button"
              onClick={() => onPick(p.key)}
              tabIndex={dup ? -1 : 0}
              aria-hidden={dup || undefined}
              aria-pressed={!dup && active === p.key}
              className={`whitespace-nowrap rounded-full border px-5 py-2 text-[14px] font-semibold transition-colors ${
                active === p.key
                  ? "border-orange-700 bg-cream text-orange-700"
                  : "border-orange-700 bg-orange-700 text-white hover:bg-orange-600"
              }`}
            >
              {p.label}
            </button>
          </span>
        );
      })}
    </div>
  );
}

export function PromiseSection() {
  const [active, setActive] = useState("freezing");
  const current = PROMISE.find((p) => p.key === active) ?? PROMISE[0];
  const rowA = PROMISE.slice(0, 4);
  const rowB = PROMISE.slice(4);

  return (
    <section id="why" className="group/promise py-20 sm:py-28" aria-labelledby="promise-title">
      <Reveal className="shell text-center">
        <p className="text-[13px] text-orange-700">· Why Sukhna ·</p>
        <h2 id="promise-title" className="h-orange mt-3 text-[clamp(2.2rem,5vw,3.6rem)] leading-[1.02]">
          The Sukhna
          <br />
          Foods Promise
        </h2>
      </Reveal>

      <div className="mt-12 space-y-3 overflow-hidden">
        <Row items={rowA} active={active} onPick={setActive} />
        <Row items={rowB} reverse active={active} onPick={setActive} />
      </div>

      <div className="shell mt-6 flex justify-center">
        <div
          key={current.key}
          role="status"
          className="relative max-w-sm rounded-[18px] bg-orange-700 px-6 py-5 text-center text-[14px] leading-relaxed text-white"
        >
          <span aria-hidden className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 bg-orange-700" />
          <span className="sr-only">{current.label}: </span>
          {current.body}
        </div>
      </div>
    </section>
  );
}

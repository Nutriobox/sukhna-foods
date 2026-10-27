"use client";

import { useState } from "react";
import Image from "next/image";
import { PROMISE } from "@/lib/range";
import { fl } from "@/lib/fluid";
import { Reveal } from "./Reveal";

// From the frame: "- Why Sukhna -" 24px, heading 130px extrabold, two rows
// of 84px chips (30px bold, alternating filled/outline) with 84px round food
// thumbs between them, and a 565×283 orange speech bubble under the chosen chip.

function Row({ items, offset, reverse, active, onPick }: { items: typeof PROMISE; offset: number; reverse?: boolean; active: string; onPick: (k: string) => void }) {
  const pass = [...items, ...items];
  return (
    <div
      className={`flex w-max items-center ${reverse ? "animate-marquee-reverse" : "animate-marquee"} [animation-duration:70s] motion-reduce:animate-none group-focus-within/promise:[animation-play-state:paused] group-hover/promise:[animation-play-state:paused]`}
      style={{ gap: fl(14, 8) }}
    >
      {pass.map((p, i) => {
        const dup = i >= items.length;
        const filled = (i + offset) % 2 === 0;
        return (
          <span key={`${p.key}-${i}`} className="flex items-center" style={{ gap: fl(14, 8) }}>
            {p.thumb && (
              <span className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-white" style={{ width: fl(84, 44), height: fl(84, 44), padding: fl(6, 3) }} aria-hidden>
                <Image src={p.thumb} alt="" width={120} height={120} className="h-full w-full object-contain" />
              </span>
            )}
            <button
              type="button"
              onClick={() => onPick(p.key)}
              tabIndex={dup ? -1 : 0}
              aria-hidden={dup || undefined}
              aria-pressed={!dup && active === p.key}
              className={`whitespace-nowrap rounded-full border-2 border-orange font-bold leading-none transition-[box-shadow,background-color] ${
                filled ? "bg-orange text-white hover:bg-orange-600" : "bg-transparent text-orange hover:bg-orange/10"
              } ${active === p.key ? "shadow-[0_0_0_3px_#FBF7F3,0_0_0_5px_#EB5A00]" : ""}`}
              style={{ height: fl(84, 44), paddingInline: fl(60, 22), fontSize: fl(30, 15) }}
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

  return (
    <section id="why" className="group/promise" style={{ paddingTop: fl(80, 56), paddingBottom: fl(120, 56) }} aria-labelledby="promise-title">
      <Reveal className="shell text-center">
        <p className="text-orange" style={{ fontSize: fl(24, 13) }}>-&nbsp;&nbsp;Why Sukhna&nbsp;&nbsp;-</p>
        <h2 id="promise-title" className="font-extrabold text-orange" style={{ fontSize: fl(130, 44), lineHeight: 0.95, letterSpacing: "-0.03em", marginTop: fl(50, 16) }}>
          The Sukhna
          <br />
          Foods Promise
        </h2>
      </Reveal>

      <div className="overflow-hidden" style={{ marginTop: fl(115, 40), display: "grid", gap: fl(18, 10) }}>
        <Row items={PROMISE.slice(0, 4)} offset={0} active={active} onPick={setActive} />
        <Row items={PROMISE.slice(4)} offset={1} reverse active={active} onPick={setActive} />
      </div>

      <div className="shell flex justify-center" style={{ marginTop: fl(-12, -6) }}>
        <div
          key={current.key}
          role="status"
          className="relative bg-orange text-center text-white"
          style={{ width: fl(565, 300), padding: fl(50, 22), borderRadius: fl(40, 20), fontSize: fl(28, 15), lineHeight: 1.35 }}
        >
          <span aria-hidden className="absolute left-[22%] bg-orange" style={{ top: `calc(-1 * ${fl(14, 8)})`, width: fl(44, 22), height: fl(44, 22), clipPath: "polygon(50% 0, 100% 100%, 0 100%)" }} />
          <span className="sr-only">{current.label}: </span>
          {current.body}
        </div>
      </div>
    </section>
  );
}

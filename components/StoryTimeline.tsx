"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { MILESTONES, STORY_INTRO, type Milestone } from "@/lib/range";

gsap.registerPlugin(ScrollTrigger);

function YearPill({ year }: { year: string }) {
  return (
    <span className="inline-block rounded-full bg-white px-5 py-1.5 text-xl font-extrabold tracking-tight text-ink">
      {year}
    </span>
  );
}

function Badge({ text }: { text: string }) {
  const id = "badge-path";
  return (
    <div className="relative h-36 w-36 animate-spin-slow motion-reduce:animate-none" aria-hidden>
      <svg viewBox="0 0 160 160" className="h-full w-full">
        <defs>
          <path id={id} d="M80,80 m-58,0 a58,58 0 1,1 116,0 a58,58 0 1,1 -116,0" />
        </defs>
        <circle cx="80" cy="80" r="40" fill="#0A0908" />
        <text className="fill-white font-extrabold uppercase" fontSize="15" letterSpacing="3">
          <textPath href={`#${id}`}>{text.repeat(2)}</textPath>
        </text>
      </svg>
    </div>
  );
}

function Doodle() {
  return (
    <svg width="120" height="60" viewBox="0 0 120 60" fill="none" className="doodle text-white" aria-hidden>
      <path d="M4 44c18-30 44-36 70-22 12 7 20 10 40 2" stroke="currentColor" strokeWidth="3" />
      <path d="M102 12l14 10-16 8" stroke="currentColor" strokeWidth="3" />
    </svg>
  );
}

function Panel({ m }: { m: Milestone }) {
  return (
    <div className="relative flex w-full shrink-0 flex-col py-8 lg:h-screen lg:w-[min(62vw,720px)] lg:justify-center lg:py-0 lg:pb-32">
      <div className="lg:pr-24">
        <YearPill year={m.year} />
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-start">
          <p className="max-w-[26rem] text-[15px] leading-relaxed text-ink">{m.body}</p>

          <div className="flex flex-col items-start gap-4 lg:pt-2">
            {m.sticker && (
              <span className="rounded-md bg-white px-3 py-1.5 text-[13px] font-medium text-ink shadow-[0_6px_18px_rgba(0,0,0,0.12)]">
                {m.sticker}
              </span>
            )}
            {m.note && (
              <p className="max-w-[16rem] rotate-1 rounded-lg bg-white px-4 py-3 text-[13px] leading-snug text-ink shadow-[0_10px_26px_rgba(0,0,0,0.16)]">
                {m.note}
              </p>
            )}
            {m.badge && <Badge text={m.badge} />}
            {m.clients && (
              <ul className="grid w-[15rem] grid-cols-2 gap-x-4 gap-y-3 rounded-[22px] bg-ink px-5 py-6 text-white shadow-[0_14px_34px_rgba(0,0,0,0.25)]">
                {m.clients.map((c) => (
                  <li key={c} className="font-black text-[15px] uppercase leading-tight tracking-wide">
                    {c}
                  </li>
                ))}
              </ul>
            )}
            {m.highlight && (
              <p className="max-w-[15rem] -rotate-1 rounded-lg bg-sun px-4 py-3 text-[13px] font-medium leading-snug text-ink shadow-[0_10px_26px_rgba(0,0,0,0.16)]">
                {m.highlight}
              </p>
            )}
            {m.year === "2025" && (
              <div className="flex items-center gap-4">
                <Doodle />
                <span className="grid h-28 w-28 place-items-center rounded-full bg-white text-center text-[11px] font-semibold uppercase leading-tight tracking-wider text-ink">
                  India
                  <br />
                  to
                  <br />
                  Australia
                </span>
              </div>
            )}
            {m.closing && (
              <p className="text-2xl font-semibold tracking-tight text-ink">{m.closing}</p>
            )}
          </div>
        </div>
      </div>

      {/* Rail dot */}
      <div className="absolute inset-x-0 bottom-[16vh] hidden items-center lg:flex" aria-hidden>
        <span className="h-4 w-4 shrink-0 rounded-full border-[3px] border-white bg-ink" />
        <span className="h-px flex-1 bg-white/70" />
      </div>
    </div>
  );
}

// Horizontal, pinned, scroll-scrubbed on desktop; a vertical read on mobile
// and whenever reduced motion is on.
export function StoryTimeline() {
  const section = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const mm = gsap.matchMedia();
    mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
      const el = track.current!;
      const distance = () => el.scrollWidth - window.innerWidth;
      const tween = gsap.to(el, {
        x: () => -distance(),
        ease: "none",
        scrollTrigger: {
          trigger: section.current,
          start: "top top",
          end: () => `+=${distance()}`,
          pin: true,
          scrub: 0.8,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            if (progress.current) progress.current.style.transform = `scaleX(${self.progress})`;
          },
        },
      });
      return () => {
        tween.scrollTrigger?.kill();
        tween.kill();
      };
    });
    return () => mm.revert();
  }, []);

  return (
    <section ref={section} className="on-orange relative overflow-hidden bg-orange text-white lg:h-screen">
      <div
        ref={track}
        className="flex flex-col gap-4 px-6 pb-16 pt-28 sm:px-10 lg:h-screen lg:w-max lg:flex-row lg:items-center lg:gap-0 lg:px-14 lg:pb-0 lg:pt-0"
      >
        {/* Intro panel */}
        <div className="flex w-full shrink-0 flex-col gap-8 lg:w-[min(80vw,980px)] lg:flex-row lg:items-center lg:gap-12 lg:pr-28">
          <h1 className="font-black text-[clamp(3rem,9vw,6.5rem)] uppercase leading-[0.9]">
            Our
            <br />
            Story
          </h1>

          <figure className="relative w-[260px] shrink-0">
            <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-cream">
              {/* TODO: portrait of Satvik goes here (public/story/satvik.jpg) */}
              <div
                aria-hidden
                className="absolute inset-0 opacity-70"
                style={{
                  backgroundImage: "radial-gradient(circle at 50% 30%, #FFE0CC 0, transparent 55%)",
                }}
              />
              <svg viewBox="0 0 100 125" className="absolute inset-x-0 bottom-0 h-[78%] w-full text-orange/40" aria-hidden>
                <circle cx="50" cy="42" r="22" fill="currentColor" />
                <path d="M8 125c4-32 22-46 42-46s38 14 42 46Z" fill="currentColor" />
              </svg>
            </div>
            <figcaption className="absolute -bottom-5 left-4 rounded-full bg-sun px-4 py-2 text-ink shadow-[0_10px_26px_rgba(0,0,0,0.16)]">
              <span className="block text-[15px] font-bold leading-tight">{STORY_INTRO.name}</span>
              <span className="block text-[11px] leading-tight text-ink/70">{STORY_INTRO.role}</span>
            </figcaption>
          </figure>

          <p className="max-w-[22rem] text-[clamp(1.5rem,2vw,1.8rem)] font-medium leading-[1.15] tracking-tight">
            {STORY_INTRO.statement}
          </p>
        </div>

        {MILESTONES.map((m) => (
          <Panel key={m.year} m={m} />
        ))}

        <div className="hidden w-[14vw] shrink-0 lg:block" aria-hidden />
      </div>

      {/* Scroll progress (desktop) */}
      <div className="absolute inset-x-0 bottom-0 hidden h-1 bg-white/20 lg:block" aria-hidden>
        <div ref={progress} className="h-full w-full origin-left scale-x-0 bg-white" />
      </div>
    </section>
  );
}

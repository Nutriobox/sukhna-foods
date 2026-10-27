"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Image from "next/image";
import { MILESTONES, STORY_INTRO, type Milestone } from "@/lib/range";
import { fl } from "@/lib/fluid";

gsap.registerPlugin(ScrollTrigger);

// Sizes from the frame (1920 wide): OUR STORY 110px black caps, 630px square
// photo with a 60px radius, 560×130 cream caption pill overlapping its
// bottom-right, 64px bold statement, 24px sticker, 500×340 storefront.

function YearPill({ year }: { year: string }) {
  return (
    <span className="inline-block self-start rounded-full bg-white font-extrabold tracking-tight text-ink" style={{ fontSize: fl(26, 16), padding: `${fl(8, 5)} ${fl(28, 16)}` }}>
      {year}
    </span>
  );
}

function Badge({ text }: { text: string }) {
  const id = "badge-path";
  return (
    <div className="relative animate-spin-slow motion-reduce:animate-none" style={{ width: fl(170, 100), height: fl(170, 100) }} aria-hidden>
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
    <svg viewBox="0 0 120 60" fill="none" className="doodle text-white" style={{ width: fl(150, 80) }} aria-hidden>
      <path d="M4 44c18-30 44-36 70-22 12 7 20 10 40 2" stroke="currentColor" strokeWidth="3" />
      <path d="M102 12l14 10-16 8" stroke="currentColor" strokeWidth="3" />
    </svg>
  );
}

function Panel({ m }: { m: Milestone }) {
  const media = !!(m.sticker || m.image || m.clientsImage);
  const side = !!(m.note || m.badge || m.highlight || m.closing || m.year === "2025");
  const width = media && side ? 1250 : media || side ? 880 : 560;
  return (
    <div className="relative flex w-full shrink-0 flex-col py-8 lg:h-full lg:justify-center lg:py-0 lg:pb-32 lg:[width:var(--pw)]" style={{ ["--pw" as string]: fl(width, Math.round(width * 0.6)) }}>
      <div className="flex flex-col lg:flex-row lg:items-start" style={{ gap: fl(40, 20) }}>
        {media && (
          <div className="flex shrink-0 flex-col items-start" style={{ gap: fl(22, 12) }}>
            {m.sticker && (
              <span className="rounded-full bg-[#FFF3D6] font-medium text-ink shadow-[0_6px_18px_rgba(0,0,0,0.12)]" style={{ fontSize: fl(24, 13), padding: `${fl(14, 8)} ${fl(34, 16)}` }}>
                {m.sticker}
              </span>
            )}
            {m.image && (
              <div className="relative overflow-hidden shadow-[0_10px_26px_rgba(0,0,0,0.16)]" style={{ width: fl(500, 240), height: fl(340, 163), borderRadius: fl(28, 14) }}>
                <Image src={m.image.src} alt={m.image.alt} fill sizes="500px" className="object-cover" />
              </div>
            )}
            {m.clientsImage && (
              <div className="relative overflow-hidden shadow-[0_14px_34px_rgba(0,0,0,0.25)]" style={{ width: fl(280, 150), height: fl(250, 134), borderRadius: fl(32, 16) }}>
                <Image src={m.clientsImage} alt="Client logos: Blinkit and Goila" fill sizes="280px" className="object-cover" />
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col" style={{ gap: fl(26, 14), maxWidth: fl(520, 320) }}>
          <YearPill year={m.year} />
          <p className="text-ink" style={{ fontSize: fl(22, 14), lineHeight: 1.6 }}>{m.body}</p>
        </div>

        {side && (
          <div className="flex shrink-0 flex-col items-start" style={{ gap: fl(22, 12), paddingTop: fl(60, 0) }}>
            {m.note && (
              <p className="rotate-1 rounded-lg bg-white text-ink shadow-[0_10px_26px_rgba(0,0,0,0.16)]" style={{ fontSize: fl(20, 13), lineHeight: 1.4, maxWidth: fl(380, 240), padding: `${fl(18, 10)} ${fl(24, 14)}` }}>
                {m.note}
              </p>
            )}
            {m.badge && <Badge text={m.badge} />}
            {m.highlight && (
              <p className="-rotate-1 rounded-lg bg-sun font-medium text-ink shadow-[0_10px_26px_rgba(0,0,0,0.16)]" style={{ fontSize: fl(20, 13), lineHeight: 1.4, maxWidth: fl(360, 230), padding: `${fl(18, 10)} ${fl(24, 14)}` }}>
                {m.highlight}
              </p>
            )}
            {m.year === "2025" && (
              <div className="flex items-center" style={{ gap: fl(24, 12) }}>
                <Doodle />
                <span className="grid place-items-center rounded-full bg-white text-center font-semibold uppercase leading-tight tracking-wider text-ink" style={{ width: fl(170, 100), height: fl(170, 100), fontSize: fl(16, 10) }}>
                  India
                  <br />
                  to
                  <br />
                  Australia
                </span>
              </div>
            )}
            {m.closing && <p className="font-semibold tracking-tight text-ink" style={{ fontSize: fl(40, 22) }}>{m.closing}</p>}
          </div>
        )}
      </div>

      {/* Rail dot: lit up once the shared line reaches it */}
      <span
        data-rail-dot
        className="absolute bottom-[14vh] left-0 z-10 hidden h-4 w-4 translate-y-1/2 rounded-full border-[3px] border-white bg-ink transition-colors duration-300 lg:block data-[lit=true]:bg-white"
        aria-hidden
      />
    </div>
  );
}

// Horizontal, pinned, scroll-scrubbed on desktop; a vertical read on mobile
// and whenever reduced motion is on.
export function StoryTimeline({ headingLevel = "h1" }: { headingLevel?: "h1" | "h2" }) {
  const Heading = headingLevel;
  const section = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);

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
            // The rail starts under the first milestone's photo and reaches the
            // end of the track at full scroll; its tip stays on screen throughout.
            const line = rail.current;
            if (!line) return;
            const dots = el.querySelectorAll<HTMLElement>("[data-rail-dot]");
            const start = dots[0]?.parentElement?.offsetLeft ?? 0;
            const w = self.progress * (el.scrollWidth - start);
            line.style.left = `${start}px`;
            line.style.width = `${w}px`;
            dots.forEach((d) => {
              d.dataset.lit = String(w > 0 && (d.parentElement?.offsetLeft ?? 0) <= start + w);
            });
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
    <div ref={section} className="lg:h-screen" style={{ paddingTop: fl(144, 60), paddingBottom: fl(52, 24) }}>
    <section id="story" aria-label="Our story" className="on-orange relative h-full overflow-hidden bg-orange text-white">
      <div
        ref={track}
        className="relative flex h-full flex-col pb-16 pt-28 lg:w-max lg:flex-row lg:items-center lg:pb-0 lg:pt-0"
        style={{ paddingInline: fl(48, 20), gap: fl(150, 32) }}
      >
        {/* Intro: heading overlaps the photo's left edge, statement to the right */}
        <div className="flex w-full shrink-0 flex-col lg:w-auto lg:flex-row lg:items-start" style={{ gap: fl(45, 20), paddingLeft: fl(0, 0) }}>
          <Heading
            className="relative z-10 font-black uppercase"
            style={{ fontSize: fl(110, 48), lineHeight: 0.92, marginRight: `calc(-1 * ${fl(120, 0)})` }}
          >
            Our
            <br />
            <span style={{ paddingLeft: "0.62em" }}>Story</span>
          </Heading>

          <figure className="relative shrink-0" style={{ width: fl(630, 260) }}>
            <div className="relative aspect-square overflow-hidden bg-orange" style={{ borderRadius: fl(60, 24) }}>
              <Image src={STORY_INTRO.photo} alt={`${STORY_INTRO.name}, ${STORY_INTRO.role}`} fill sizes="(min-width: 1024px) 630px, 80vw" className="object-cover" />
            </div>
            <figcaption
              className="absolute rounded-full bg-[#FFF3D6] text-ink"
              style={{ left: "51%", bottom: "6%", padding: `${fl(26, 10)} ${fl(70, 20)}`, whiteSpace: "nowrap" }}
            >
              <span className="block font-bold" style={{ fontSize: fl(38, 16), lineHeight: 1.1 }}>{STORY_INTRO.name}</span>
              <span className="block font-medium text-ink/80" style={{ fontSize: fl(24, 12), lineHeight: 1.3, marginTop: fl(6, 2) }}>{STORY_INTRO.role}</span>
            </figcaption>
          </figure>

          <p className="font-bold text-white" style={{ fontSize: fl(64, 24), lineHeight: 1.3, width: fl(480, 260), letterSpacing: "-0.01em", marginTop: fl(90, 0) }}>
            {STORY_INTRO.statement}
          </p>
        </div>

        {MILESTONES.map((m) => (
          <Panel key={m.year} m={m} />
        ))}

        <div className="hidden shrink-0 lg:block" style={{ width: fl(270, 100) }} aria-hidden />
        {/* One continuous rail, drawn by scroll (desktop only) */}
        <div ref={rail} className="absolute bottom-[14vh] hidden h-[2px] w-0 translate-y-1/2 bg-white lg:block" aria-hidden />
      </div>

    </section>
    </div>
  );
}

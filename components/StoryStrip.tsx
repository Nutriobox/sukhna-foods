import Image from "next/image";
import { MILESTONES, STORY_INTRO, type Milestone } from "@/lib/range";

// The homepage Our Story band: the whole timeline as one slow, automatic
// horizontal drift (pauses on hover/focus; a plain swipeable row under
// reduced motion). The pinned, scrubbed version lives on /our-story.

function YearPill({ year }: { year: string }) {
  return (
    <span className="inline-block self-start rounded-full bg-white px-4 py-1 text-base font-extrabold tracking-tight text-ink">
      {year}
    </span>
  );
}

function Badge({ text }: { text: string }) {
  return (
    <div className="relative h-28 w-28 animate-spin-slow motion-reduce:animate-none" aria-hidden>
      <svg viewBox="0 0 160 160" className="h-full w-full">
        <defs>
          <path id="strip-badge" d="M80,80 m-58,0 a58,58 0 1,1 116,0 a58,58 0 1,1 -116,0" />
        </defs>
        <circle cx="80" cy="80" r="40" fill="#0A0908" />
        <text className="fill-white font-extrabold uppercase" fontSize="15" letterSpacing="3">
          <textPath href="#strip-badge">{text.repeat(2)}</textPath>
        </text>
      </svg>
    </div>
  );
}

function Extras({ m }: { m: Milestone }) {
  return (
    <div className="flex flex-col items-start gap-3">
      {m.sticker && (
        <span className="rounded-md bg-white px-3 py-1.5 text-[12px] font-medium text-ink shadow-[0_6px_18px_rgba(0,0,0,0.12)]">
          {m.sticker}
        </span>
      )}
      {m.image && (
        <div className="relative h-28 w-56 overflow-hidden rounded-lg shadow-[0_10px_26px_rgba(0,0,0,0.16)]">
          <Image src={m.image.src} alt={m.image.alt} fill sizes="224px" className="object-cover" />
        </div>
      )}
      {m.note && (
        <p className="max-w-[15rem] rotate-1 rounded-lg bg-white px-4 py-3 text-[12px] leading-snug text-ink shadow-[0_10px_26px_rgba(0,0,0,0.16)]">
          {m.note}
        </p>
      )}
      {m.badge && <Badge text={m.badge} />}
      {m.clientsImage && (
        <div className="relative h-32 w-36 overflow-hidden rounded-2xl shadow-[0_14px_34px_rgba(0,0,0,0.25)]">
          <Image src={m.clientsImage} alt="Client logos: Blinkit and Goila" fill sizes="144px" className="object-cover" />
        </div>
      )}
      {m.highlight && (
        <p className="max-w-[14rem] -rotate-1 rounded-lg bg-sun px-4 py-3 text-[12px] font-medium leading-snug text-ink shadow-[0_10px_26px_rgba(0,0,0,0.16)]">
          {m.highlight}
        </p>
      )}
      {m.year === "2025" && (
        <div className="flex items-center gap-3">
          <svg width="90" height="46" viewBox="0 0 120 60" fill="none" className="doodle text-white" aria-hidden>
            <path d="M4 44c18-30 44-36 70-22 12 7 20 10 40 2" stroke="currentColor" strokeWidth="3" />
            <path d="M102 12l14 10-16 8" stroke="currentColor" strokeWidth="3" />
          </svg>
          <span className="grid h-20 w-20 place-items-center rounded-full bg-white text-center text-[10px] font-semibold uppercase leading-tight tracking-wider text-ink">
            India
            <br />
            to
            <br />
            Australia
          </span>
        </div>
      )}
      {m.closing && <p className="text-xl font-semibold tracking-tight text-ink">{m.closing}</p>}
    </div>
  );
}

function Pass({ hidden = false }: { hidden?: boolean }) {
  return (
    <div className="flex shrink-0 items-stretch gap-10 pr-10 sm:gap-14 sm:pr-14" aria-hidden={hidden || undefined}>
      {/* Intro */}
      <div className="flex shrink-0 items-center gap-6 sm:gap-10">
        <h2 className="relative z-10 -mr-10 font-black text-[clamp(3rem,6vw,4.6rem)] uppercase leading-[0.9] text-white sm:-mr-14">
          Our
          <br />
          Story
        </h2>
        <figure className="relative w-[220px] shrink-0 sm:w-[260px]">
          <div className="relative aspect-square -rotate-3 overflow-hidden rounded-2xl bg-cream shadow-[0_18px_40px_rgba(0,0,0,0.2)]">
            <Image src={STORY_INTRO.photo} alt={`${STORY_INTRO.name}, ${STORY_INTRO.role}`} fill sizes="260px" className="object-cover" />
          </div>
          <figcaption className="absolute -bottom-4 left-1/2 w-max -translate-x-1/4 rounded-full bg-[#FFF3D6] px-5 py-2 text-ink shadow-[0_10px_26px_rgba(0,0,0,0.16)]">
            <span className="block text-[15px] font-bold leading-tight">{STORY_INTRO.name}</span>
            <span className="block text-[11px] leading-tight text-ink/70">{STORY_INTRO.role}</span>
          </figcaption>
        </figure>
        <p className="w-[15rem] text-[clamp(1.5rem,2.2vw,1.9rem)] font-semibold leading-[1.15] tracking-tight text-white">
          {STORY_INTRO.statement}
        </p>
      </div>

      {MILESTONES.map((m) => (
        <div key={m.year} className="flex w-[21rem] shrink-0 flex-col justify-center gap-4 sm:w-[24rem]">
          <YearPill year={m.year} />
          <p className="text-[13px] leading-relaxed text-ink">{m.body}</p>
          <Extras m={m} />
        </div>
      ))}
    </div>
  );
}

export function StoryStrip() {
  return (
    <section className="on-orange group/story relative overflow-hidden bg-orange py-16 text-white sm:py-20" aria-label="Our story">
      {/* Drifting strip (motion allowed) */}
      <div className="motion-reduce:hidden">
        <div className="flex w-max animate-marquee [animation-duration:110s] group-focus-within/story:[animation-play-state:paused] group-hover/story:[animation-play-state:paused]">
          <Pass />
          <Pass hidden />
        </div>
      </div>
      {/* Swipeable strip (reduced motion) */}
      <div className="no-scrollbar hidden overflow-x-auto px-6 motion-reduce:block">
        <Pass />
      </div>
    </section>
  );
}

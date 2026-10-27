import { MILESTONES, STORY_INTRO } from "@/lib/range";
import { PillButton } from "./PillButton";
import { Reveal } from "./Reveal";

const PICKS = ["2021", "2023", "2026"];

// The brand moment on the homepage: the orange story band, with three
// milestones and a way into the full timeline.
export function StoryTeaser() {
  const picks = MILESTONES.filter((m) => PICKS.includes(m.year));
  return (
    <section className="on-orange bg-orange py-20 text-white sm:py-28" aria-labelledby="story-title">
      <div className="shell">
        <Reveal className="grid gap-8 lg:grid-cols-[auto_1fr] lg:items-end lg:gap-16">
          <h2 id="story-title" className="font-black text-[clamp(3rem,8vw,5.6rem)] uppercase leading-[0.9]">
            Our
            <br />
            Story
          </h2>
          <p className="max-w-[24rem] text-[clamp(1.5rem,2.2vw,1.9rem)] font-medium leading-[1.15] tracking-tight">
            {STORY_INTRO.statement}
          </p>
        </Reveal>

        <ol className="mt-14 grid gap-10 border-t border-white/30 pt-10 sm:grid-cols-3 sm:gap-8">
          {picks.map((m, i) => (
            <Reveal as="li" key={m.year} delay={i * 0.08}>
              <span className="inline-block rounded-full bg-white px-4 py-1 text-base font-extrabold tracking-tight text-ink">
                {m.year}
              </span>
              <p className="mt-4 text-[15px] leading-relaxed text-ink">{m.body}</p>
            </Reveal>
          ))}
        </ol>

        <div className="mt-12">
          <PillButton href="/our-story" tone="dark">
            Read the whole story
          </PillButton>
        </div>
      </div>
    </section>
  );
}

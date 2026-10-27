import Image from "next/image";
import { APPROACH } from "@/lib/data";
import { Reveal } from "./Reveal";
import { EdgeMark } from "./EdgeMark";

const PHOTOS = [
  { src: "/factory/shaping-line.jpg", alt: "Gloved hands shaping dough on the production line" },
  { src: "/factory/momos-line.jpg", alt: "Momos travelling along the conveyor" },
];

// Manufacturing credibility: the verified five-stage Farm-to-Fork process,
// laid out as one continuous line rather than a row of identical cards.
export function HowWeMakeIt({ compact = false }: { compact?: boolean }) {
  return (
    <section id="process" className="relative py-20 sm:py-28" aria-labelledby="process-title">
      <EdgeMark side="right" top="8%" className="hidden sm:block" />
      <div className="shell">
        <Reveal className="grid gap-6 lg:grid-cols-[1fr_1.2fr] lg:items-end">
          <h2 id="process-title" className="h-orange text-[clamp(2.1rem,4.4vw,3.2rem)] leading-[1.02]">
            Farm to fork,
            <br />
            engineered end to end.
          </h2>
          <p className="max-w-[34rem] text-[15px] leading-relaxed text-ink-soft lg:justify-self-end">
            Taste is the outcome of process. Ours runs from the field to your freezer as
            five controlled stages: sourced direct from farmers, sorted for purity,
            developed by a culinary and research team, packed to hold its profile, and
            checked pack by pack in FSSC 22000 certified units.
          </p>
        </Reveal>

        {!compact && (
          <Reveal className="mt-12 grid gap-4 sm:grid-cols-[1.4fr_1fr] sm:gap-6" delay={0.1}>
            {PHOTOS.map((p, i) => (
              <div
                key={p.src}
                className={`relative overflow-hidden rounded-[22px] bg-cream-100 sm:rounded-card ${
                  i === 0 ? "aspect-[16/10]" : "aspect-[4/5] sm:aspect-auto"
                }`}
              >
                <Image src={p.src} alt={p.alt} fill sizes="(min-width: 640px) 50vw, 100vw" className="object-cover" />
              </div>
            ))}
          </Reveal>
        )}

        <ol className="mt-14 grid gap-x-8 gap-y-10 border-t border-ink/10 pt-10 sm:grid-cols-2 lg:grid-cols-5">
          {APPROACH.map((s, i) => (
            <Reveal as="li" key={s.n} delay={i * 0.06} className="relative">
              <span className="block text-sm font-semibold text-orange">{s.n}</span>
              <h3 className="mt-3 text-xl font-semibold tracking-tight text-ink">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{s.body}</p>
              <p className="mt-3 text-[13px] text-ink-mute">{s.tag}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

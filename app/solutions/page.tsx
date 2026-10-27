import type { Metadata } from "next";
import Image from "next/image";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PageIntro } from "@/components/PageIntro";
import { HowWeMakeIt } from "@/components/HowWeMakeIt";
import { CustomKitchen } from "@/components/CustomKitchen";
import { FactoryCTA } from "@/components/FactoryCTA";
import { Reveal } from "@/components/Reveal";
import { AUDIENCES } from "@/lib/data";

export const metadata: Metadata = {
  title: "Solutions — Sukhna Foods",
  description:
    "Centralised food production for hotels, restaurants, QSRs, cafés, cloud kitchens, caterers and distributors. Frozen, chiller and M.A.P. formats, private label and custom development.",
  alternates: { canonical: "/solutions" },
};

const FORMATS = [
  {
    name: "Frozen",
    body: "Blast-frozen at peak so texture and taste hold. Cook straight from frozen: fry, steam, griddle or heat.",
    fit: "Samosas, momos, kebabs, parathas, biryanis",
  },
  {
    name: "Chiller",
    body: "Fresh-made and chilled for short cycles: dips, chutneys, beverages and ready-to-serve dishes.",
    fit: "Dips & chutneys, beverages, soups",
  },
  {
    name: "M.A.P.",
    body: "Modified-atmosphere packs with nitro-flushing and barrier films for longer shelf life without freezing.",
    fit: "Gravies, curry bases, world-cuisine sauces",
  },
];

const PHOTOS = [
  { src: "/factory/samosas.jpg", alt: "Samosas frying to a golden crisp" },
  { src: "/factory/beverages.jpg", alt: "Bottles being filled on the beverage line" },
  { src: "/factory/gravies.jpg", alt: "Gravy simmering in a kettle" },
];

export default function SolutionsPage() {
  return (
    <>
      <Navbar solid />
      <main id="main">
        <PageIntro
          title={
            <>
              One kitchen behind
              <br />
              every outlet.
            </>
          }
        >
          <p>
            Whatever your format, the problem is the same: consistent, on-brand food at
            volume without the labour, the wastage or the guesswork. Sukhna is the
            centralised production behind your menu, from sourcing to the pack that
            arrives at your door.
          </p>
        </PageIntro>

        {/* Who we serve */}
        <section className="shell mt-16 sm:mt-24" aria-labelledby="serve-title">
          <h2 id="serve-title" className="sr-only">
            Who we serve
          </h2>
          <ol className="grid gap-x-10 gap-y-8 border-t border-ink/10 pt-10 sm:grid-cols-2 lg:grid-cols-3">
            {AUDIENCES.map((a, i) => (
              <Reveal as="li" key={a.title} delay={i * 0.05}>
                <h3 className="text-xl font-semibold tracking-tight text-ink">{a.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{a.promise}</p>
              </Reveal>
            ))}
          </ol>
        </section>

        {/* Formats */}
        <section className="shell mt-20 sm:mt-28" aria-labelledby="formats-title">
          <Reveal className="grid gap-6 lg:grid-cols-[1fr_1.2fr] lg:items-end">
            <h2 id="formats-title" className="h-orange text-[clamp(2.1rem,4.4vw,3.2rem)] leading-[1.02]">
              Three formats,
              <br />
              one standard.
            </h2>
            <p className="max-w-[34rem] text-[15px] leading-relaxed text-ink-soft lg:justify-self-end">
              Every product is packed in the format that protects it best. Frozen for
              fry-and-serve snacks, chiller for fresh dips and drinks, and M.A.P. for
              gravies that need shelf life without a freezer.
            </p>
          </Reveal>

          <div className="mt-12 grid gap-10 lg:grid-cols-3 lg:gap-8">
            {FORMATS.map((f, i) => (
              <Reveal key={f.name} delay={i * 0.08}>
                <div className="relative aspect-[4/3] overflow-hidden rounded-[22px] bg-cream-100 sm:rounded-card">
                  <Image src={PHOTOS[i].src} alt={PHOTOS[i].alt} fill sizes="(min-width: 1024px) 33vw, 100vw" className="object-cover" />
                </div>
                <h3 className="mt-6 text-2xl font-semibold tracking-tight text-ink">{f.name}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{f.body}</p>
                <p className="mt-3 text-[13px] text-ink-mute">{f.fit}</p>
              </Reveal>
            ))}
          </div>
        </section>

        <HowWeMakeIt compact />
        <CustomKitchen />
        <FactoryCTA />
      </main>
      <Footer />
    </>
  );
}

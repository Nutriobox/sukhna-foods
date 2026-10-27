import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { StoryTimeline } from "@/components/StoryTimeline";
import { Reveal } from "@/components/Reveal";
import { FactoryCTA } from "@/components/FactoryCTA";
import { Footer } from "@/components/Footer";
import { ABOUT } from "@/lib/data";

export const metadata: Metadata = {
  title: "Our Story — Sukhna Foods",
  description:
    "A shutdown, a stubborn idea and a business worth building. How Sukhna Foods went from one café kitchen in 2021 to a Noida factory shipping to Australia and the USA.",
  alternates: { canonical: "/our-story" },
};

export default function OurStoryPage() {
  return (
    <>
      <Navbar solid />
      <main id="main">
        <StoryTimeline />

        <section className="shell py-20 sm:py-28" aria-labelledby="philosophy-title">
          <Reveal className="grid gap-8 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
            <h2 id="philosophy-title" className="h-orange text-[clamp(2.1rem,4.4vw,3.2rem)] leading-[1.02]">
              What we believe
              <br />
              about food at scale.
            </h2>
            <div className="max-w-[34rem] space-y-4 text-[15px] leading-relaxed text-ink-soft sm:text-base">
              <p>{ABOUT.origin}</p>
              <p>
                Ready-to-eat used to be a compromise. We think it should be the way a good
                kitchen scales: the same recipe, the same hands-on care, made once and
                made properly, then delivered in the format that protects it best.
              </p>
              <p>
                That means working directly with farmers, sorting for purity, developing
                recipes with a culinary and research team, packing with M.A.P., nitro-flushing
                and blast freezing, and checking every pack in FSSC 22000 certified units.
              </p>
            </div>
          </Reveal>
        </section>

        <FactoryCTA />
      </main>
      <Footer />
    </>
  );
}

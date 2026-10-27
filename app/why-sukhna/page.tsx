import type { Metadata } from "next";
import Image from "next/image";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PageIntro } from "@/components/PageIntro";
import { Capabilities } from "@/components/Capabilities";
import { HowWeMakeIt } from "@/components/HowWeMakeIt";
import { FactoryCTA } from "@/components/FactoryCTA";
import { Reveal } from "@/components/Reveal";
import { ABOUT } from "@/lib/data";

export const metadata: Metadata = {
  title: "Why Sukhna — Sukhna Foods",
  description:
    "12 categories, chef-led development, centralised production, FSSC 22000 processes and blast-freezing technology. Why kitchens across India build on Sukhna.",
  alternates: { canonical: "/why-sukhna" },
};

export default function WhySukhnaPage() {
  return (
    <>
      <Navbar solid />
      <main id="main">
        <PageIntro
          title={
            <>
              Built by operators,
              <br />
              for operators.
            </>
          }
        >
          <p>{ABOUT.origin}</p>
          <p className="mt-4">
            Our strengths lie in {ABOUT.strengths.slice(0, -1).join(", ").toLowerCase()} and{" "}
            {ABOUT.strengths.at(-1)?.toLowerCase()}: the four things that decide whether
            food made at scale still tastes like food made with care.
          </p>
        </PageIntro>

        <Reveal className="shell mt-16 sm:mt-20">
          <div className="relative aspect-[16/8] overflow-hidden rounded-[22px] bg-cream-100 sm:rounded-card">
            <Image
              src="/factory/chef.jpg"
              alt="A chef finishing a dish in a professional kitchen"
              fill
              sizes="100vw"
              className="object-cover"
              priority
            />
          </div>
        </Reveal>

        <Capabilities showAudiences={false} />
        <HowWeMakeIt compact />
        <FactoryCTA />
      </main>
      <Footer />
    </>
  );
}

import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { Hero } from "@/components/Hero";
import { KitchenToYours } from "@/components/KitchenToYours";
import { StoryTimeline } from "@/components/StoryTimeline";
import { PromiseSection } from "@/components/Promise";
import { Testimonials } from "@/components/Testimonials";
import { FactoryCTA } from "@/components/FactoryCTA";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

// Section order follows the team's homepage mockup exactly.
export default function Home() {
  return (
    <>
      <Navbar />
      <main id="main">
        <Hero />
        <KitchenToYours />
        <StoryTimeline headingLevel="h2" />
        <PromiseSection />
        <Testimonials />
        <FactoryCTA />
      </main>
      <Footer />
    </>
  );
}

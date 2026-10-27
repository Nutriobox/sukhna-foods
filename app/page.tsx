import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { Hero } from "@/components/Hero";
import { KitchenToYours } from "@/components/KitchenToYours";
import { HowWeMakeIt } from "@/components/HowWeMakeIt";
import { StoryTeaser } from "@/components/StoryTeaser";
import { Capabilities } from "@/components/Capabilities";
import { CustomKitchen } from "@/components/CustomKitchen";
import { FactoryCTA } from "@/components/FactoryCTA";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

// Narrative: brand → products → how it's made → story → why us → custom → contact.
export default function Home() {
  return (
    <>
      <Navbar />
      <main id="main">
        <Hero />
        <KitchenToYours />
        <HowWeMakeIt />
        <StoryTeaser />
        <Capabilities />
        <CustomKitchen />
        <FactoryCTA />
      </main>
      <Footer />
    </>
  );
}

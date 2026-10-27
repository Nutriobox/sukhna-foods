import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PillButton } from "@/components/PillButton";

export const metadata: Metadata = {
  title: "Retail — Sukhna Foods",
  description: "Sukhna's retail range for home kitchens is on its way.",
  robots: { index: false },
};

// Destination for the "Retail" pill in the mockup's navigation until the
// retail range has its own page or storefront.
export default function RetailPage() {
  return (
    <>
      <Navbar solid />
      <main id="main" className="shell flex min-h-[70svh] flex-col justify-center py-40">
        <h1 className="h-orange text-[clamp(2.2rem,5vw,3.6rem)] leading-[1.05]">
          The retail range
          <br />
          is on its way.
        </h1>
        <p className="mt-6 max-w-md text-[15px] leading-relaxed text-ink-soft">
          Our frozen snacks and ready meals are reaching home kitchens through
          quick-commerce and retail partners. Want to stock Sukhna? Get in touch.
        </p>
        <div className="mt-8">
          <PillButton href="/contact?topic=distribution">Stock Sukhna</PillButton>
        </div>
      </main>
      <Footer />
    </>
  );
}

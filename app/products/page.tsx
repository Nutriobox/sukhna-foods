import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { RangeExplorer } from "@/components/RangeExplorer";
import { CustomKitchen } from "@/components/CustomKitchen";
import { FactoryCTA } from "@/components/FactoryCTA";
import { Footer } from "@/components/Footer";
import { fl } from "@/lib/fluid";

export const metadata: Metadata = {
  title: "Products — Sukhna Foods",
  description:
    "Explore what's cooking at Sukhna: kebabs, biryanis, momos, gravies & curries, samosas, parathas, world cuisine and beverages. Veg and non-veg, made for HORECA.",
  alternates: { canonical: "/products" },
};

export default function ProductsPage() {
  return (
    <>
      <Navbar solid heroHeader />
      <main id="main" style={{ paddingTop: fl(290, 104) }}>
        <h1 className="shell text-center font-black uppercase leading-[0.76] tracking-[-0.01em] text-ink" style={{ fontSize: fl(115, 42) }}>
          Explore
          <br />
          What&apos;s{" "}
          <span className="relative inline-block font-script normal-case tracking-normal text-orange">
            <span className="relative -top-[0.06em] inline-block -rotate-3">Cooking</span>
          </span>
          <br />
          At Sukhna
        </h1>

        <RangeExplorer />
        <CustomKitchen />
        <FactoryCTA />
      </main>
      <Footer />
    </>
  );
}

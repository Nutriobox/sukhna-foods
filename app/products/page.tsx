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
    // Products page scales to viewport WIDTH (not min of width/height), so the
    // layout renders at its full 1920-frame size in a browser window even though
    // the window is shorter than 1080px. Other pages keep the global height-fit.
    <div style={{ ["--fs" as string]: "calc(100vw / 1920)" }}>
      <Navbar solid heroHeader />
      <main id="main" style={{ paddingTop: fl(290, 104) }}>
        <h1
          className="shell text-center font-black uppercase text-ink"
          style={{ fontSize: fl(115, 42), lineHeight: 0.76, letterSpacing: "-0.085em" }}
        >
          Explore
          <br />
          What&apos;s
          <span
            className="relative inline-block font-script normal-case text-orange"
            style={{ marginLeft: "0.22em", fontSize: "1.08em", letterSpacing: "normal" }}
          >
            <span className="relative inline-block" style={{ top: "-0.06em", transform: "rotate(-2deg)" }}>
              Cooking
            </span>
          </span>
          <br />
          At Sukhna
        </h1>

        <RangeExplorer />
        <CustomKitchen />
        <FactoryCTA />
      </main>
      <Footer />
    </div>
  );
}

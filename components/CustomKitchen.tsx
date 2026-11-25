import { PillButton } from "./PillButton";
import { Reveal } from "./Reveal";
import { fl } from "@/lib/fluid";

// The one dark section: product development and custom manufacturing.
export function CustomKitchen() {
  return (
    <section
      className="on-dark flex flex-col items-center justify-center bg-ink px-5 text-center text-white"
      style={{ minHeight: fl(904, 480), marginTop: fl(150, 48), paddingBlock: fl(60, 40) }}
      aria-labelledby="custom-title"
    >
      <Reveal>
        <p className="caps text-orange" style={{ fontSize: fl(14, 11), letterSpacing: "0.22em" }}>Custom kitchen</p>
        <h2
          id="custom-title"
          className="mx-auto font-normal tracking-tight"
          style={{ marginTop: fl(36, 18), maxWidth: fl(1100, 700), fontSize: fl(60, 26), lineHeight: 1.12 }}
        >
          Our R&amp;D team develops recipes that fit your brand, your menu, and your
          customers.
        </h2>
        <div style={{ marginTop: fl(48, 28) }}>
          <PillButton href="/contact?topic=custom" tone="outline">
            Build Your Recipe With Us!
          </PillButton>
        </div>
      </Reveal>
    </section>
  );
}

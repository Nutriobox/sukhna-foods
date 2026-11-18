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
          style={{ marginTop: fl(28, 16), maxWidth: fl(1000, 680), fontSize: fl(60, 26), lineHeight: 1.12 }}
        >
          Recipes developed around your brand, your menu and your customers.
        </h2>
        <p
          className="mx-auto leading-relaxed text-white/70"
          style={{ marginTop: fl(28, 16), maxWidth: fl(620, 460), fontSize: fl(17, 14) }}
        >
          Private label or a bespoke SKU: our culinary and research team develops the
          recipe to your specification, then our lines produce it in frozen, chiller or
          M.A.P. formats.
        </p>
        <div style={{ marginTop: fl(44, 28) }}>
          <PillButton href="/contact?topic=custom" tone="outline">
            Discuss your requirements
          </PillButton>
        </div>
      </Reveal>
    </section>
  );
}

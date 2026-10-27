import { PillButton } from "./PillButton";
import { Reveal } from "./Reveal";

// The one dark section: product development and custom manufacturing.
export function CustomKitchen() {
  return (
    <section className="on-dark bg-ink px-5 py-24 text-center text-white sm:py-32" aria-labelledby="custom-title">
      <Reveal>
        <p className="caps text-[11px] tracking-[0.22em] text-orange">Custom kitchen</p>
        <h2
          id="custom-title"
          className="mx-auto mt-5 max-w-3xl text-[clamp(1.8rem,3.6vw,2.8rem)] font-normal leading-[1.15] tracking-tight"
        >
          Recipes developed around your brand, your menu and your customers.
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-[15px] leading-relaxed text-white/70">
          Private label or a bespoke SKU: our culinary and research team develops the
          recipe to your specification, then our lines produce it in frozen, chiller or
          M.A.P. formats.
        </p>
        <div className="mt-9">
          <PillButton href="/contact?topic=custom" tone="outline">
            Discuss your requirements
          </PillButton>
        </div>
      </Reveal>
    </section>
  );
}

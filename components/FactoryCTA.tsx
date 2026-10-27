import { PillButton } from "./PillButton";
import { Reveal } from "./Reveal";

// Closing block, in the mockup's words: the heading and one Brochure pill.
export function FactoryCTA() {
  return (
    <section className="shell py-20 sm:py-28" aria-labelledby="cta-title">
      <Reveal className="flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="cta-title" className="h-orange text-[clamp(2.2rem,5vw,3.6rem)] font-medium leading-[1.05]">
          Want to step into
          <br />
          the factory?
        </h2>
        <PillButton href="/contact?topic=brochure" size="lg" className="self-start sm:self-auto">
          Brochure
        </PillButton>
      </Reveal>
    </section>
  );
}

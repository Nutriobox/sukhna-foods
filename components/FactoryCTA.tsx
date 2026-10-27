import { PillButton } from "./PillButton";
import { Reveal } from "./Reveal";

// Closing conversion block, in the mockup's words.
export function FactoryCTA() {
  return (
    <section className="shell py-20 sm:py-28" aria-labelledby="cta-title">
      <Reveal className="flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="cta-title" className="h-orange text-[clamp(2.2rem,5vw,3.6rem)] leading-[1.05]">
            Want to step into
            <br />
            the factory?
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-ink-soft">
            Tell us about your kitchens and volumes. We&apos;ll come back with the range,
            formats and samples that fit.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 sm:flex-col sm:items-end">
          <PillButton href="/contact" size="lg">
            Contact our team
          </PillButton>
          <PillButton href="/contact?topic=brochure" tone="outline">
            Request a brochure
          </PillButton>
        </div>
      </Reveal>
    </section>
  );
}

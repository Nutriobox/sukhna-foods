import { fl } from "@/lib/fluid";
import { PillButton } from "./PillButton";
import { Reveal } from "./Reveal";

// From the frame: 88px medium heading at x=120, 354×102 Brochure pill right.
export function FactoryCTA() {
  return (
    <section className="shell" style={{ paddingTop: fl(190, 72), paddingBottom: fl(130, 64) }} aria-labelledby="cta-title">
      <Reveal className="flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="cta-title" className="font-medium text-orange" style={{ fontSize: fl(88, 36), lineHeight: 1.15, letterSpacing: "-0.02em" }}>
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

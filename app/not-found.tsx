import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PillButton } from "@/components/PillButton";

export default function NotFound() {
  return (
    <>
      <Navbar solid />
      <main id="main" className="shell flex min-h-[70svh] flex-col justify-center py-40">
        <p className="caps text-[11px] tracking-[0.22em] text-orange">404</p>
        <h1 className="h-orange mt-4 text-[clamp(2.2rem,5vw,3.6rem)] leading-[1.05]">
          That page isn&apos;t
          <br />
          on the menu.
        </h1>
        <p className="mt-6 max-w-md text-[15px] leading-relaxed text-ink-soft">
          The link may be old or mistyped. The range, our story and the contact form are
          all one click away.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <PillButton href="/">Back to the homepage</PillButton>
          <PillButton href="/products" tone="outline">
            Explore products
          </PillButton>
        </div>
      </main>
      <Footer />
    </>
  );
}

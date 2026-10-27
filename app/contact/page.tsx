import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ContactForm } from "@/components/ContactForm";
import { EdgeMark } from "@/components/EdgeMark";
import { CONTACT } from "@/lib/data";

export const metadata: Metadata = {
  title: "Contact Us — Sukhna Foods",
  description:
    "Talk to the Sukhna Foods team about products, samples, brochures, custom recipes or distribution. Noida, Uttar Pradesh.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage({ searchParams }: { searchParams: { topic?: string } }) {
  return (
    <>
      <Navbar solid />
      <main id="main" className="relative pt-32 sm:pt-40">
        <EdgeMark side="right" top="12%" className="hidden sm:block" />
        <div className="shell grid gap-14 lg:grid-cols-[1fr_1.3fr] lg:gap-20">
          <div>
            <h1 className="h-orange text-[clamp(2.4rem,5.4vw,4.2rem)] leading-[1.0]">
              Let&apos;s build
              <br />
              something good.
            </h1>
            <p className="mt-6 max-w-[26rem] text-[15px] leading-relaxed text-ink-soft sm:text-base">
              Tell us about your kitchens, your menu and your volumes. We reply within
              two working days with the range, formats and samples that fit.
            </p>

            <dl className="mt-10 space-y-6 border-t border-ink/10 pt-8 text-[15px]">
              <div>
                <dt className="text-sm text-ink-mute">Email</dt>
                <dd className="mt-1">
                  <a href={`mailto:${CONTACT.email}`} className="font-medium text-ink hover:text-orange">{CONTACT.email}</a>
                </dd>
              </div>
              <div>
                <dt className="text-sm text-ink-mute">Phone</dt>
                <dd className="mt-1">
                  <a href={`tel:${CONTACT.phoneHref}`} className="font-medium text-ink hover:text-orange">{CONTACT.phone}</a>
                </dd>
              </div>
              <div>
                <dt className="text-sm text-ink-mute">Factory and office</dt>
                <dd className="mt-1 max-w-xs leading-relaxed text-ink">{CONTACT.address}</dd>
              </div>
              <div>
                <dt className="text-sm text-ink-mute">LinkedIn</dt>
                <dd className="mt-1">
                  <a href={CONTACT.linkedin} target="_blank" rel="noopener noreferrer" className="font-medium text-ink hover:text-orange">
                    linkedin.com/company/sukhna-foods
                  </a>
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-[22px] bg-cream-100 p-6 sm:rounded-card sm:p-10">
            <ContactForm initialTopic={searchParams.topic} />
          </div>
        </div>
        <div className="h-20 sm:h-28" />
      </main>
      <Footer />
    </>
  );
}

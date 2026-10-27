"use client";

import { useState } from "react";
import { CONTACT } from "@/lib/data";

type Status = "idle" | "sending" | "sent" | "error" | "unconfigured";

export const TOPICS = [
  { value: "general", label: "General enquiry" },
  { value: "range", label: "Products and samples" },
  { value: "brochure", label: "Request a brochure" },
  { value: "custom", label: "Custom recipe / private label" },
  { value: "distribution", label: "Distribution partnership" },
];

const BUSINESS = ["Hotel", "Restaurant / QSR", "Café / Bakery", "Cloud kitchen", "Caterer / Institution", "Distributor / Retailer", "Other"];

type Errors = Partial<Record<"name" | "email" | "phone" | "message", string>>;

function validate(f: FormData): Errors {
  const e: Errors = {};
  const name = String(f.get("name") || "").trim();
  const email = String(f.get("email") || "").trim();
  const phone = String(f.get("phone") || "").trim();
  const message = String(f.get("message") || "").trim();
  if (name.length < 2) e.name = "Enter your name so we know who to reply to.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = "Enter a valid email address, like name@company.com.";
  if (phone && !/^[+\d][\d\s()-]{6,}$/.test(phone)) e.phone = "Enter a phone number with digits only, for example +91 98765 43210.";
  if (message.length < 10) e.message = "Tell us a little more (at least 10 characters) so we can help.";
  return e;
}

export function ContactForm({ initialTopic = "general" }: { initialTopic?: string }) {
  const [status, setStatus] = useState<Status>("idle");
  const [errors, setErrors] = useState<Errors>({});

  const field =
    "mt-2 block w-full rounded-xl border bg-white px-4 py-3 text-[15px] text-ink placeholder:text-ink-mute focus:outline-none focus:ring-2 focus:ring-orange/40";
  const ok = "border-ink/15 focus:border-orange";
  const bad = "border-red focus:border-red";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const errs = validate(data);
    setErrors(errs);
    if (Object.keys(errs).length) {
      const first = Object.keys(errs)[0];
      (form.elements.namedItem(first) as HTMLElement | null)?.focus();
      return;
    }
    setStatus("sending");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(data.entries())),
      });
      if (res.status === 503) {
        setStatus("unconfigured");
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      setStatus("sent");
      form.reset();
    } catch {
      setStatus("error");
    }
  }

  if (status === "sent") {
    return (
      <div role="status" className="rounded-2xl bg-cream-100 p-8">
        <p className="text-2xl font-semibold tracking-tight text-ink">Thanks, we&apos;ve got it.</p>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">
          Someone from the Sukhna team will reply within two working days. If it&apos;s
          urgent, call us on{" "}
          <a href={`tel:${CONTACT.phoneHref}`} className="text-orange underline underline-offset-4">
            {CONTACT.phone}
          </a>
          .
        </p>
        <button type="button" onClick={() => setStatus("idle")} className="mt-6 text-[15px] font-medium text-orange-700 underline-offset-4 hover:underline">
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5 sm:grid-cols-2">
      {/* Honeypot: real people never see or fill this */}
      <div className="hidden" aria-hidden>
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div>
        <label htmlFor="name" className="text-sm font-medium text-ink">
          Name <span className="text-orange" aria-hidden>*</span>
        </label>
        <input id="name" name="name" required autoComplete="name" aria-invalid={!!errors.name} aria-describedby={errors.name ? "err-name" : undefined} className={`${field} ${errors.name ? bad : ok}`} placeholder="Your name" />
        {errors.name && <p id="err-name" role="alert" className="mt-1.5 text-[13px] text-red">{errors.name}</p>}
      </div>

      <div>
        <label htmlFor="company" className="text-sm font-medium text-ink">
          Company
        </label>
        <input id="company" name="company" autoComplete="organization" className={`${field} ${ok}`} placeholder="Business name" />
      </div>

      <div>
        <label htmlFor="email" className="text-sm font-medium text-ink">
          Email <span className="text-orange" aria-hidden>*</span>
        </label>
        <input id="email" name="email" type="email" required autoComplete="email" inputMode="email" aria-invalid={!!errors.email} aria-describedby={errors.email ? "err-email" : undefined} className={`${field} ${errors.email ? bad : ok}`} placeholder="name@company.com" />
        {errors.email && <p id="err-email" role="alert" className="mt-1.5 text-[13px] text-red">{errors.email}</p>}
      </div>

      <div>
        <label htmlFor="phone" className="text-sm font-medium text-ink">
          Phone
        </label>
        <input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" aria-invalid={!!errors.phone} aria-describedby={errors.phone ? "err-phone" : undefined} className={`${field} ${errors.phone ? bad : ok}`} placeholder="+91" />
        {errors.phone && <p id="err-phone" role="alert" className="mt-1.5 text-[13px] text-red">{errors.phone}</p>}
      </div>

      <div>
        <label htmlFor="business" className="text-sm font-medium text-ink">
          Type of business
        </label>
        <select id="business" name="business" className={`${field} ${ok}`} defaultValue="">
          <option value="">Select one</option>
          {BUSINESS.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="topic" className="text-sm font-medium text-ink">
          What&apos;s this about?
        </label>
        <select id="topic" name="topic" className={`${field} ${ok}`} defaultValue={TOPICS.some((t) => t.value === initialTopic) ? initialTopic : "general"}>
          {TOPICS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      <div className="sm:col-span-2">
        <label htmlFor="message" className="text-sm font-medium text-ink">
          Message <span className="text-orange" aria-hidden>*</span>
        </label>
        <textarea id="message" name="message" required rows={5} aria-invalid={!!errors.message} aria-describedby={errors.message ? "err-message" : "help-message"} className={`${field} ${errors.message ? bad : ok}`} placeholder="Your outlets, the dishes you're after, rough monthly volumes" />
        {errors.message ? (
          <p id="err-message" role="alert" className="mt-1.5 text-[13px] text-red">{errors.message}</p>
        ) : (
          <p id="help-message" className="mt-1.5 text-[13px] text-ink-mute">Outlets, dishes and rough volumes help us reply with the right range.</p>
        )}
      </div>

      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={status === "sending"}
          className="group inline-flex items-center gap-3 rounded-full bg-orange-700 py-1.5 pl-6 pr-1.5 text-base font-semibold text-white transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span>{status === "sending" ? "Sending…" : "Send message"}</span>
          <span className="grid h-9 w-9 place-items-center rounded-full bg-white text-orange-700 transition-transform duration-300 ease-smooth group-hover:translate-x-0.5" aria-hidden>
            {status === "sending" ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-orange-700/30 border-t-orange-700" />
            ) : (
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M5 2.5 10.5 8 5 13.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            )}
          </span>
        </button>

        <div aria-live="polite" className="mt-4 text-[14px] leading-relaxed">
          {status === "error" && (
            <p className="text-red">
              The message didn&apos;t go through. Try again, or email us directly at{" "}
              <a href={`mailto:${CONTACT.email}`} className="underline underline-offset-4">{CONTACT.email}</a>.
            </p>
          )}
          {status === "unconfigured" && (
            <p className="text-ink-soft">
              The enquiry inbox isn&apos;t connected on this deployment yet. Please email{" "}
              <a href={`mailto:${CONTACT.email}`} className="text-orange-700 underline underline-offset-4">{CONTACT.email}</a>{" "}
              or call <a href={`tel:${CONTACT.phoneHref}`} className="text-orange-700 underline underline-offset-4">{CONTACT.phone}</a>.
            </p>
          )}
        </div>
      </div>
    </form>
  );
}

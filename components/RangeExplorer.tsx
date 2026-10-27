"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { fl } from "@/lib/fluid";
import { RANGE, type RangeCategory } from "@/lib/range";
import { EdgeMark } from "./EdgeMark";

type Diet = "all" | "veg" | "non-veg";

const DIETS: { key: Diet; label: string }[] = [
  { key: "all", label: "All" },
  { key: "veg", label: "Veg" },
  { key: "non-veg", label: "Non-Veg" },
];

function matches(cat: RangeCategory, q: string) {
  if (!q) return true;
  const hay = `${cat.name} ${cat.label} ${cat.recipes.map((r) => r.name).join(" ")}`.toLowerCase();
  return hay.includes(q);
}

// Silent looping clip that only plays while it is on screen.
function RowVideo({ src, poster, alt }: { src: string; poster: string; alt: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) v.play().catch(() => {});
        else v.pause();
      },
      { threshold: 0.25 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, []);
  return (
    <video
      ref={ref}
      className="absolute inset-0 h-full w-full scale-[1.03] object-cover"
      style={{ transformOrigin: "center" }}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      preload="metadata"
      aria-label={alt}
    />
  );
}

function Row({ cat, index, diet }: { cat: RangeCategory; index: number; diet: Diet }) {
  const recipes = cat.recipes.filter((r) => diet === "all" || (diet === "veg" ? r.veg : !r.veg));
  const flip = index % 2 === 1;
  return (
    <article
      id={cat.slug}
      className={`grid scroll-mt-28 items-center gap-8 lg:grid-cols-2 lg:gap-14 ${flip ? "lg:[&>*:first-child]:order-2" : ""}`}
    >
      <div className="relative aspect-[4/3] overflow-hidden rounded-[22px] bg-cream-100 sm:rounded-card">
        {cat.video ? (
          <RowVideo src={cat.video} poster={cat.photo} alt={cat.photoAlt} />
        ) : (
          <Image
            src={cat.photo}
            alt={cat.photoAlt}
            fill
            sizes="(min-width: 1024px) 50vw, 100vw"
            className="object-cover"
          />
        )}
      </div>

      <div className="lg:px-4">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h3 className="flex items-baseline gap-3 text-[clamp(1.7rem,3vw,2.3rem)] tracking-tight text-ink">
            <span className="font-semibold text-orange">{cat.n}</span>
            <span className="font-normal">{cat.name}</span>
          </h3>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-mute">
            {[cat.veg && "Veg", cat.nonVeg && "Non-Veg"].filter(Boolean).join(" · ")}
          </p>
        </div>

        <p className="mt-4 max-w-[36rem] text-[15px] leading-relaxed text-ink-soft">{cat.body}</p>

        <p className="caps mt-7 text-[11px] tracking-[0.12em] text-ink">Signature recipes: a taste of the range</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {recipes.map((r) => (
            <li
              key={r.name}
              className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium text-white ${r.veg ? "bg-veg" : "bg-orange-700"}`}
            >
              <span className="sr-only">{r.veg ? "Vegetarian: " : "Non-vegetarian: "}</span>
              {r.name}
            </li>
          ))}
        </ul>

        <Link
          href={`/contact?topic=custom&range=${cat.slug}`}
          className="mt-6 inline-block text-[15px] font-medium text-orange-700 underline-offset-4 transition-colors hover:text-orange hover:underline"
        >
          Customise your recipe
          <span className="block text-[13px] font-normal text-ink-mute">(non-veg, veg)</span>
        </Link>
      </div>
    </article>
  );
}

export function RangeExplorer() {
  const [query, setQuery] = useState("");
  const [diet, setDiet] = useState<Diet>("all");

  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      RANGE.filter((c) => matches(c, q)).filter((c) =>
        diet === "all" ? true : diet === "veg" ? c.recipes.some((r) => r.veg) : c.recipes.some((r) => !r.veg),
      ),
    [q, diet],
  );

  return (
    <>
      {/* Circular category selector */}
      <nav aria-label="Categories" className="relative mt-12 sm:mt-16">
        <EdgeMark side="left" top="-10%" className="hidden sm:block" />
        <EdgeMark side="right" top="-10%" className="hidden sm:block" />
        <ul className="no-scrollbar mx-auto flex max-w-[1920px] snap-x overflow-x-auto pb-2 lg:justify-center" style={{ gap: fl(40, 16), paddingInline: fl(120, 20) }}>
          {RANGE.map((cat) => (
            <li key={cat.slug} className="snap-start shrink-0">
              <a href={`#${cat.slug}`} className="group flex flex-col items-center text-center" style={{ width: fl(170, 96), gap: fl(18, 10) }}>
                <span
                  className="grid place-items-center overflow-hidden rounded-full border border-ink/10 bg-white transition-[border-color,transform] duration-300 ease-smooth group-hover:-translate-y-1 group-hover:border-orange"
                  style={{ width: fl(150, 84), height: fl(150, 84), padding: fl(10, 6) }}
                >
                  <Image src={cat.thumb} alt="" width={300} height={300} className="h-full w-full object-contain" sizes="150px" />
                </span>
                <span className="caps leading-tight tracking-[0.08em] text-ink" style={{ fontSize: fl(16, 10) }}>{cat.label}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {/* Intro + search + diet */}
      <section className="relative mt-20 sm:mt-24">
        <EdgeMark side="left" top="0" className="hidden sm:block" />
        <div className="shell">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <h2 className="text-[clamp(1.8rem,3.4vw,2.6rem)] font-normal tracking-tight text-ink">
                Where Great Food Is Made
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">
                We work across world cuisines: Indian, Mughlai, Pan-Asian and street-food
                favourites, so kebabs, biryanis, samosas, gravies, momos and beverages all
                carry the same authentic taste, batch after batch.
              </p>
            </div>

            <form
              role="search"
              onSubmit={(e) => e.preventDefault()}
              className="flex flex-wrap items-center gap-3"
            >
              <label className="relative block">
                <span className="sr-only">Search the range</span>
                <svg
                  aria-hidden
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-mute"
                >
                  <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.6" />
                  <path d="m11 11 3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search"
                  className="h-11 w-56 rounded-full border border-ink/15 bg-white pl-10 pr-4 text-[15px] text-ink placeholder:text-ink-mute focus:border-orange focus:outline-none"
                />
              </label>

              <div role="group" aria-label="Diet" className="flex rounded-full border border-ink/15 bg-white p-1">
                {DIETS.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => setDiet(d.key)}
                    aria-pressed={diet === d.key}
                    className={`h-9 rounded-full px-4 text-[14px] font-medium transition-colors ${
                      diet === d.key ? "bg-orange-700 text-white" : "text-ink/70 hover:text-ink"
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </form>
          </div>

          <div className="mt-12 space-y-16 sm:mt-16 sm:space-y-24" aria-live="polite">
            {visible.length === 0 ? (
              <p className="rounded-2xl bg-cream-100 px-6 py-10 text-center text-ink-soft">
                Nothing in the range matches &ldquo;{query}&rdquo;. Try a dish name like momos
                or paratha, or{" "}
                <button type="button" onClick={() => { setQuery(""); setDiet("all"); }} className="font-medium text-orange underline underline-offset-4">
                  clear the filters
                </button>
                .
              </p>
            ) : (
              visible.map((cat, i) => <Row key={cat.slug} cat={cat} index={i} diet={diet} />)
            )}
          </div>
        </div>
      </section>
    </>
  );
}

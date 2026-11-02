"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { fl } from "@/lib/fluid";
import { RANGE, type RangeCategory } from "@/lib/range";

type Diet = "all" | "veg" | "non-veg";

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

// Pill chip for each recipe, matching the frames:
// - non-veg: solid orange with a small triangle marker to the left of the label
// - veg: solid green, no marker
function RecipeChip({ name, veg }: { name: string; veg: boolean }) {
  return (
    <li
      className={`inline-flex items-center rounded-full font-bold text-white leading-none ${veg ? "bg-veg" : "bg-orange"}`}
      style={{ paddingInline: fl(26, 14), height: fl(56, 36), fontSize: fl(22, 13), gap: fl(10, 6) }}
    >
      {!veg && (
        <span aria-hidden style={{ fontSize: fl(16, 10), lineHeight: 1 }}>▲</span>
      )}
      <span>
        <span className="sr-only">{veg ? "Vegetarian: " : "Non-vegetarian: "}</span>
        {name}
      </span>
    </li>
  );
}

function Row({ cat, index, diet }: { cat: RangeCategory; index: number; diet: Diet }) {
  const recipes = cat.recipes.filter((r) => diet === "all" || (diet === "veg" ? r.veg : !r.veg));
  const flip = index % 2 === 1;
  return (
    <article
      id={cat.slug}
      className={`grid scroll-mt-28 bg-white lg:grid-cols-2 ${flip ? "lg:[&>*:first-child]:order-2" : ""}`}
      style={{ minHeight: fl(640, 320) }}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-cream-100 lg:aspect-auto">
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

      <div className="flex flex-col justify-center" style={{ padding: fl(70, 28), gap: fl(28, 14) }}>
        <div className="flex flex-wrap items-baseline" style={{ gap: fl(26, 10) }}>
          <h3 className="flex items-baseline font-medium tracking-tight text-ink" style={{ fontSize: fl(56, 28), gap: fl(20, 10) }}>
            <span className="font-semibold">{cat.n}</span>
            <span>{cat.name}</span>
          </h3>
          <p className="font-semibold uppercase tracking-[0.14em] text-ink-mute" style={{ fontSize: fl(18, 11) }}>
            {[cat.veg && "Veg", cat.nonVeg && "Non-Veg"].filter(Boolean).join(".  ")}{cat.veg && cat.nonVeg ? "." : ""}
          </p>
        </div>

        <p className="max-w-[36rem] text-ink-soft" style={{ fontSize: fl(22, 14), lineHeight: 1.55 }}>
          {cat.body}
        </p>

        <div>
          <p className="font-bold uppercase tracking-[0.08em] text-ink" style={{ fontSize: fl(18, 11) }}>
            Signature Recipes <span className="font-normal">—</span> A Taste of the Range
          </p>
          <ul className="mt-4 flex flex-wrap" style={{ gap: fl(14, 8) }}>
            {recipes.map((r) => (
              <RecipeChip key={r.name} name={r.name} veg={r.veg} />
            ))}
          </ul>
        </div>

        <Link
          href={`/contact?topic=custom&range=${cat.slug}`}
          className="font-semibold text-orange hover:text-orange-700"
          style={{ fontSize: fl(22, 14) }}
        >
          Customise your recipe.
          <span className="mt-1 block font-normal text-ink-mute" style={{ fontSize: fl(16, 11) }}>
            (non-veg,&nbsp; veg)
          </span>
        </Link>
      </div>
    </article>
  );
}

const DIETS: { key: Diet; label: string }[] = [
  { key: "all", label: "All" },
  { key: "veg", label: "Vegetarian" },
  { key: "non-veg", label: "Non-Veg" },
];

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
      <nav aria-label="Categories" className="relative" style={{ marginTop: fl(40, 24) }}>
        <ul className="no-scrollbar mx-auto flex max-w-[1920px] snap-x overflow-x-auto pb-2 lg:justify-center" style={{ gap: fl(14, 10), paddingInline: fl(60, 16) }}>
          {RANGE.map((cat) => (
            <li key={cat.slug} className="snap-start shrink-0">
              <a href={`#${cat.slug}`} className="group flex flex-col items-center text-center" style={{ width: fl(210, 108), gap: fl(22, 10) }}>
                <span
                  className="relative grid place-items-center overflow-hidden rounded-full bg-white transition-transform duration-300 ease-smooth group-hover:-translate-y-1"
                  style={{ width: fl(200, 108), height: fl(200, 108), padding: fl(14, 7), boxShadow: "0 10px 24px rgba(60,40,20,0.14), 0 24px 40px rgba(60,40,20,0.10)" }}
                >
                  <Image src={cat.thumb} alt="" width={360} height={360} className="food-shadow h-full w-full object-contain" sizes="200px" />
                </span>
                <span className="font-bold uppercase leading-tight tracking-[0.08em] text-ink" style={{ fontSize: fl(20, 12) }}>{cat.label}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {/* Intro + search + diet */}
      <section className="relative" style={{ marginTop: fl(100, 48) }}>
        <div className="shell">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <h2 className="font-bold tracking-tight text-ink" style={{ fontSize: fl(60, 28), lineHeight: 1.05 }}>
                Where Great Food Is Made
              </h2>
              <p className="mt-4 text-ink-soft" style={{ fontSize: fl(22, 14), lineHeight: 1.5, maxWidth: fl(760, 520) }}>
                We work across world cuisines: Indian, Mughlai, Pan-Asian and street-food
                favourites, so kebabs, biryanis, samosas, gravies, momos and beverages all
                carry the same authentic taste, batch after batch.
              </p>
            </div>

            <form
              role="search"
              onSubmit={(e) => e.preventDefault()}
              className="flex flex-wrap items-center"
              style={{ gap: fl(14, 10) }}
            >
              <label className="relative block">
                <span className="sr-only">Search the range</span>
                <svg aria-hidden viewBox="0 0 16 16" fill="none" className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-ink-mute" style={{ width: fl(18, 14), height: fl(18, 14) }}>
                  <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.6" />
                  <path d="m11 11 3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search"
                  className="rounded-full border border-ink/20 bg-transparent text-ink placeholder:text-ink-mute focus:border-orange focus:outline-none"
                  style={{ height: fl(58, 40), width: fl(300, 190), paddingLeft: fl(50, 36), paddingRight: fl(24, 14), fontSize: fl(18, 14) }}
                />
              </label>

              <div role="group" aria-label="Diet" className="flex rounded-full border border-ink/20" style={{ padding: fl(4, 3) }}>
                {DIETS.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => setDiet(d.key)}
                    aria-pressed={diet === d.key}
                    className={`rounded-full font-semibold transition-colors ${
                      diet === d.key ? "bg-orange text-white" : "text-ink/70 hover:text-ink"
                    }`}
                    style={{ height: fl(50, 34), paddingInline: fl(26, 14), fontSize: fl(18, 13) }}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </form>
          </div>

          <div style={{ marginTop: fl(80, 40), display: "grid", gap: fl(40, 20) }} aria-live="polite">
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

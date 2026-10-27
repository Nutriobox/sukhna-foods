# Sukhna Foods website — technical handover (27 Oct 2026, updated same day)

Next.js 14 (App Router) · TypeScript · Tailwind · Framer Motion · GSAP ScrollTrigger · Lenis.
Project folder: `sukhna-foods/`. Not a git repository yet.

## 1. What was built

The site was rebuilt to the three supplied Figma mockups (homepage, products page, Our Story
timeline) and then completed into a full business site: Solutions, Why Sukhna, Contact (with a
working enquiry route), SEO plumbing and a production build.

Design system (`tailwind.config.ts`, `app/globals.css`):

| Token | Value | Use |
|---|---|---|
| cream | `#FBF7F3` | page background |
| orange | `#EB5A00` | large headings, brand field (Our Story) |
| orange-700 | `#C04600` | small orange text, buttons, chips (≥ 4.5:1 with white / on cream) |
| red | `#F60504` | the edge-square brand mark (`components/EdgeMark.tsx`) |
| ink | `#0A0908` | text; ink-soft `#4F4A45`, ink-mute `#6B645D` |
| veg | `#257332` | vegetarian recipe chips |

Type: Figtree 300–800 (everything), Archivo Black (poster caps), Kaushan Script (the single word
"Cooking"). Headings use `clamp()` scales; spacing follows Tailwind's 4/8 px scale with section
padding `py-20 sm:py-28`. Easing token `ease-smooth` = `cubic-bezier(0.16, 1, 0.3, 1)`.

## 2. Pages and components

| Route | Status | Notes |
|---|---|---|
| `/` | done | Hero → product shelf → Farm-to-Fork process → Our Story band → Why Sukhna (stats + capabilities + who we cook for) → Custom kitchen → "Want to step into the factory?" → footer |
| `/products` | done | "Explore what's cooking", circular category dial, search + All/Veg/Non-Veg filter, 8 category rows, Custom kitchen, CTA |
| `/solutions` | done | Who we serve, three formats (Frozen / Chiller / M.A.P.), process, Custom kitchen, CTA |
| `/why-sukhna` | done | Origin (NutrioBox), stats, capability accordion, process, CTA |
| `/our-story` | done | Pinned horizontal timeline 2021→2026 (vertical on phones / reduced motion), philosophy, CTA |
| `/contact` | done | Validated form, topic preselect via `?topic=brochure|custom|range|distribution`, contact details |
| `/api/contact` | done | POST; validation, honeypot, per-IP rate limit, Resend delivery |
| `/sitemap.xml`, `/robots.txt`, `/opengraph-image`, 404 | done | `app/sitemap.ts`, `app/robots.ts`, `app/opengraph-image.tsx`, `app/not-found.tsx` |

Content lives in `lib/data.ts` (nav, contact, audiences, capabilities, stats, process, about) and
`lib/range.ts` (featured products, range categories, timeline). Only facts verified on
sukhnafoods.com are used: the five Farm-to-Fork steps, FSSC 22000, 3M+ packs / 143 items /
25,000+ hours, frozen · chiller · M.A.P. formats, the NutrioBox origin. The three unattributed
testimonials that were in the old data file were removed, and no customer logos are shown.

Removed: the old pine-green components (Categories, Solutions, Approach, WhySukhna, Proof, Quote,
PackTransparency, ProductCatalogue, Loader, Marquee), `lib/products.ts`, and the "Retail" nav
pill (it had no real destination).

## 3. Motion and interaction

- Hero: GSAP timeline reveals the two headline lines (masked rise, 0.1 s stagger), then the
  sub-copy and the two CTAs. The 13 MB cooking video is only loaded on screens ≥ 768 px when
  motion is allowed; everyone else sees the poster, which is a prioritised `next/image`.
- Section entrances: one shared `Reveal` (rise + fade, 0.7 s, brand ease), applied to section
  heads and key blocks only.
- Product shelf: slow CSS marquee, pauses on hover and keyboard focus; under reduced motion it
  becomes a plain swipeable row.
- Our Story: GSAP ScrollTrigger pin + scrub horizontal scroll on ≥ 1024 px, progress bar along
  the bottom; vertical stack below that or with reduced motion.
- Capabilities accordion (hover/focus/click), nav underline, pill buttons with the chevron
  nudge, product-image lift on hover, count-up stats.
- `prefers-reduced-motion` disables Lenis, the hero timeline, reveals, the marquee and the pin
  (verified by emulation: static shelf shown, video not loaded, hero text visible).

## 4. Backend / integrations

No database. One API route, `app/api/contact/route.ts`:

- validates name/email/message server-side, trims and caps field lengths;
- drops submissions with the hidden `website` honeypot filled (returns 200 silently);
- rate-limits to 5 messages per IP per 10 minutes (in-memory, per instance);
- sends through Resend's REST API when `RESEND_API_KEY` and `CONTACT_TO_EMAIL` are set;
- returns **503** when they are not, and the form then shows the direct email and phone
  instead of pretending the message was sent.

Environment variables are listed in `.env.example`. None are committed. The sender address in
`CONTACT_FROM_EMAIL` must be on a domain verified in Resend.

## 5. Commands and results

```
npm run lint    → ✔ No ESLint warnings or errors (eslint + eslint-config-next added as devDeps)
npx tsc --noEmit → clean
npm run build   → ✓ Compiled, 15 static pages; /contact, /api/contact and /opengraph-image are dynamic
```

Route checks on the production server: all 6 pages, sitemap, robots, OG image, assets → 200;
unknown path → 404; 19 internal links crawled, none broken. Contact API: valid → 503 without
keys (expected), invalid → 422, honeypot → 200. Browser console: no errors on any page.

Responsive review (Playwright, Chromium): 1440 × 900 and 390 × 844 on every page, plus the
mobile menu and form error/success states. No horizontal overflow at 390 px.

## 6. Lighthouse 12 (headless Chromium, production build on localhost)

Mobile preset (throttled):

| Page | Perf | A11y | Best practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|
| / | 93 | 100 | 100 | 100 | 3.1 s | 0.009 | 40 ms |
| /products | 92 | 100 | 100 | 100 | 3.4 s | 0.003 | 10 ms |
| /solutions | 96 | 100 | 100 | 100 | 2.7 s | 0 | 0 ms |
| /why-sukhna | 94 | 100 | 100 | 100 | 3.0 s | 0 | 0 ms |
| /our-story | 96 | 100 | 100 | 100 | 2.7 s | 0.001 | 0 ms |
| /contact | 98 | 100 | 100 | 100 | 2.5 s | 0 | 0 ms |

Desktop preset, `/`: 100 / 100 / 100 / 100, LCP 0.7 s.

These are localhost numbers; real-world LCP depends on hosting and CDN. The remaining mobile LCP
cost is the hero poster on a throttled 4G profile.

## 6b. Mockup-exact pass (same day)

The homepage follows the team's full mockup section by section: hero → product
shelf → Our Story (pinned, scroll-driven horizontal timeline, same component as
`/our-story`) → "The Sukhna Foods Promise" chip rows with the detail bubble →
"Serving brands that Serve Millions" carousel → "Want to step into the factory?"
→ footer. The "Retail" pill is back in the nav (destination: `/retail`).

**Real assets in place:** `public/story/satvik.jpg` (portrait) and
`public/story/nutriobox.jpg` (storefront), both supplied by Satvik.

**Temporary stock (Pexels, free licence, listed in `public/CREDITS.md`):** the
hero (`public/hero/factory-line.jpg`), the eight Products-page factory photos
(`public/factory/team-*.jpg`) and the three testimonial portraits
(`public/people/1-3.jpg`). Replace at the same paths when Sukhna's own
photography arrives; then run `rm -rf .next/cache/images` before rebuilding so
the optimiser does not serve the old files.

**Still low-res crops from the mockup:** `public/story/clients.jpg` (Blinkit /
Goila card) and the three shelf tiles `public/shelf/*.jpg`. Paratha and Momo
tiles use the earlier cut-outs because they were cut off in the mockup.

Testimonial quotes are placeholders in `lib/range.ts` (`TESTIMONIALS`); only the
first attribution (Kairon, Apni Mandi) came from the mockup.

## 6c. Frame-exact sizing (same day)

Satvik supplied 1920×1080 frames of each homepage section. Every measured size
(button 347×82 / 354×102, product tiles 331×413, story photo 630px square with
a 560×130 caption pill, promise chips 84px tall, testimonial row 317|378|815|317
at 487px, footer columns at x=120/988/1412, 120px gutters) is now expressed with
`fl()` in `lib/fluid.ts`. The unit `--fs` (globals.css) is one frame pixel on the
current viewport, `min(100vw/1920, 100svh/1080)`, so sizes scale with both width
and height and a section fits the screen the way its frame does (a 1536×728
laptop viewport renders everything at 0.67×), capped at the frame size and
floored for phones. The red edge squares were removed from
the hero; the other sections keep them only where the frames show them (none on
the homepage). Promise chips alternate filled/outline as in the frame.

## 7. Still needed from Sukhna

1. **Satvik's portrait** for Our Story: replace the placeholder block in
   `components/StoryTimeline.tsx` (marked TODO).
2. **Confirm the 2024 client names** in `lib/range.ts` (read from a small mockup as Hyatt,
   Bistro by Blinkit, Biryani By Kilo, Goila) and the export clients (Pure Dash, Apni Mandi).
3. **Real factory photography.** `public/factory/*.jpg` are frames from the existing stock
   videos and are soft at large sizes. Same for the hero video if real footage exists.
4. **Brochure PDF.** "Request a brochure" currently opens the contact form with the topic
   preselected; swap to a direct file link once one exists.
5. **Resend account + env vars** so the form delivers (see §4).
6. **Instagram handle** (`CONTACT.instagram` in `lib/data.ts`; currently not shown).
7. **Product data check**: names, pack sizes and recipe lists in `lib/range.ts` were taken
   from the mockups; the 12-category, 143-item claims come from the live site.
8. Privacy / terms pages, if the company wants them in the footer (none were invented).

## 8. Deployment (Vercel, recommended for Next.js 14)

1. Push the folder to a Git repository.
2. Import it in Vercel; framework preset "Next.js" is detected automatically.
3. Add environment variables: `RESEND_API_KEY`, `CONTACT_TO_EMAIL`, `CONTACT_FROM_EMAIL`,
   `NEXT_PUBLIC_SITE_URL=https://www.sukhnafoods.com`.
4. Deploy; point `www.sukhnafoods.com` at Vercel (currently on Wix) and set the apex to redirect
   to `www`.
5. After the first deploy, check `/sitemap.xml`, `/opengraph-image` and send a test enquiry.

Any Node host works too: `npm ci && npm run build && npm run start -- -p 3000` behind a reverse
proxy. Node 18.17+ is required by Next 14.

## 9. Known limitations

- The contact rate limit is in-memory, so it resets per server instance / cold start.
- `/opengraph-image` renders on the Edge runtime at request time (Next 14 cannot prerender
  `ImageResponse` on the Node runtime at build).
- Category videos in `public/video/cat/` are no longer used on any page and can be deleted.
- Lighthouse "forced reflow" diagnostics come from Lenis/GSAP layout reads; they do not affect
  the scores above.

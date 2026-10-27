// Real Sukhna Foods content, sourced from sukhnafoods.com (re-verified 2026-10-27:
// stats, Farm-to-Fork steps, FSSC 22000, formats and the NutrioBox origin).
// Specs (pack counts, weights, shelf life) are representative placeholders
// flagged for the team to confirm — kept in one place for easy editing.

export type Category = {
  slug: string;
  name: string;
  image: string;
  blurb: string;
  perPack: string; // engineered spec: exactly what's in the pack
  format: "Frozen" | "Chiller" | "M.A.P.";
  span?: "tall" | "wide"; // bento sizing
};

export const CATEGORIES: Category[] = [
  { slug: "momos", name: "Momos", image: "/food/cat-momos.png", blurb: "Hand-pleated, steam-and-serve. Chicken, veg & cheese-corn.", perPack: "24 pcs", format: "Frozen", span: "tall" },
  { slug: "kebabs", name: "Kebabs", image: "/food/cat-kebabs.png", blurb: "Hara-bhara, shami & seekh. Grill or fry, plate in minutes.", perPack: "20 pcs", format: "Frozen" },
  { slug: "samosas", name: "Samosas", image: "/food/cat-samosas.png", blurb: "Flaky, evenly filled, fry-from-frozen consistency.", perPack: "30 pcs", format: "Frozen" },
  { slug: "spring-rolls", name: "Spring Rolls", image: "/food/cat-spring-rolls.png", blurb: "Crisp wrappers, uniform rolls, zero prep line time.", perPack: "24 pcs", format: "Frozen" },
  { slug: "patties", name: "Patties", image: "/food/cat-patties.png", blurb: "Aloo-tikki & veg patties calibrated for the griddle.", perPack: "20 pcs", format: "Frozen" },
  { slug: "gravies", name: "Ready Indian Gravies", image: "/food/cat-gravies.png", blurb: "Makhani, kadhai & korma bases. Consistent every batch.", perPack: "1 kg", format: "M.A.P.", span: "wide" },
  { slug: "nawabi-biryanis", name: "Nawabi Biryanis", image: "/food/cat-nawabi-biryanis.png", blurb: "Dum-cooked, layered, portioned. Heat, fluff, serve.", perPack: "2 kg", format: "Frozen" },
  { slug: "paranthas", name: "Stuffed Tawa Paranthas", image: "/food/cat-paranthas.png", blurb: "Aloo, paneer & mixed. Tawa-ready, no dough station.", perPack: "12 pcs", format: "Frozen" },
  { slug: "dips-chutneys", name: "Dips & Chutneys", image: "/food/cat-dips-chutneys.png", blurb: "Mint, tamarind & signature sauces in barrier packs.", perPack: "500 g", format: "Chiller" },
  { slug: "world-cuisine", name: "World Cuisine", image: "/food/cat-world-cuisine.png", blurb: "Soups, sauces & global plates engineered for Indian kitchens.", perPack: "1 kg", format: "M.A.P." },
  { slug: "ready-to-serve", name: "Ready-to-Serve Dishes", image: "/food/cat-ready-to-serve.png", blurb: "Restaurant mains, chef-finished, heat-and-plate.", perPack: "1 kg", format: "M.A.P." },
  { slug: "beverages", name: "Beverages", image: "/food/cat-beverages.png", blurb: "Cold-pressed & mixers, nitro-flushed for shelf life.", perPack: "6 × 250 ml", format: "Chiller" },
];

export type Audience = {
  title: string;
  promise: string;
};

export const AUDIENCES: Audience[] = [
  { title: "Hotels", promise: "Banquet-scale consistency without banquet-scale prep." },
  { title: "Restaurants & QSRs", promise: "Signature dishes, plated in minutes, every shift." },
  { title: "Cafés & Bakeries", promise: "Menu breadth across dayparts from a small kitchen." },
  { title: "Cloud Kitchens", promise: "Speed, consistency and range with a lean line." },
  { title: "Caterers & Institutions", promise: "Volume, standardisation and ease of execution." },
  { title: "Distributors", promise: "Commercial & retail packs with a partnership margin." },
  { title: "Private Label", promise: "Your recipe, our production. Built to your spec." },
];

export type Step = {
  n: string;
  title: string;
  body: string;
  tag: string;
};

export const APPROACH: Step[] = [
  { n: "01", title: "Sourcing", tag: "Farm-direct", body: "We work directly with farmers and cultivators for fresh, premium spices, vegetables and pulses." },
  { n: "02", title: "Sorting", tag: "100% purity", body: "Extrinsic materials are removed with high-precision equipment and a dedicated purity team." },
  { n: "03", title: "Production", tag: "Culinary R&D", body: "A leading team with culinary and research expertise delivers honest, great-tasting products." },
  { n: "04", title: "Packaging", tag: "M.A.P · Nitro · Blast", body: "M.A.P., nitrogen flushing, blast freezing and barrier films extend shelf life and hold the profile." },
  { n: "05", title: "Assurance", tag: "FSSC 22000", body: "Processed in FSSC 22000–certified units, every pack passes rigorous quality checks." },
];

export type Capability = {
  title: string;
  body: string;
};

export const CAPABILITIES: Capability[] = [
  { title: "Product breadth", body: "12 categories and hundreds of SKUs across frozen, chiller and M.A.P. formats." },
  { title: "Culinary expertise", body: "Chef-led recipe development rooted in the Indian diaspora’s real flavours." },
  { title: "Centralised production", body: "One kitchen’s worth of prep, delivered to every one of your outlets." },
  { title: "Quality systems", body: "FSSC 22000 processes and pack-level checks on every batch." },
  { title: "Freezing technology", body: "Blast freezing and barrier packaging that protect taste and texture." },
  { title: "Customisation", body: "Private-label and bespoke development, built to your specification." },
  { title: "Pan-India support", body: "Cold-chain reach and account support across the country." },
];

export const STATS = [
  { value: "3M+", label: "Packs delivered" },
  { value: "143", label: "Items to serve" },
  { value: "25,000+", label: "Hours of innovation" },
  { value: "FSSC 22000", label: "Certified units" },
];


export const CONTACT = {
  email: "contact@sukhnafoods.com",
  phone: "+91 8448198552",
  phoneHref: "+918448198552",
  address: "A-181, Sector 63, Noida, Uttar Pradesh 201301, India",
  instagram: "https://www.instagram.com/sukhnafoods/", // TODO confirm handle
  linkedin: "https://www.linkedin.com/company/sukhna-foods/",
};

export const NAV = [
  { label: "Products", href: "/products" },
  { label: "Solutions", href: "/solutions" },
  { label: "Why Sukhna", href: "/why-sukhna" },
  { label: "Our Story", href: "/our-story" },
  { label: "Contact Us", href: "/contact" },
];

// Verified on sukhnafoods.com ("About us").
export const ABOUT = {
  origin:
    "Sukhna Foods was born from NutrioBox, one of Delhi NCR's leading health-food café chains. What started as a way to keep one café's kitchen consistent became centralised food production for food chains and retailers.",
  formats: ["Frozen", "Chiller", "M.A.P."],
  strengths: ["Sourcing", "Product development", "Process innovation", "Packaging"],
};

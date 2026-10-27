// Content for the 2026 site: homepage shelf, the Products range page, the
// Sukhna Foods Promise chips, testimonials and the Our Story timeline.
// Transcribed from the team's mockups; items marked TODO are placeholders.
//
// IMAGE NOTE: files under /shelf, /story, /people and /factory/team-* were
// cropped out of the mockup PNGs (the only copies available) and upscaled.
// Replace them with the originals from the design team at the same paths.

export type Featured = {
  name: string;
  pack: string;
  image: string;
  tile?: boolean; // image is the whole tile (background included), not a cut-out
};

export const FEATURED: Featured[] = [
  { name: "Aloo Paratha", pack: "400g", image: "/food/cut/cut-paranthas.png" },
  { name: "Aloo Samosa", pack: "400g", image: "/shelf/aloo-samosa.jpg", tile: true },
  { name: "Paneer Biryani", pack: "400g", image: "/shelf/paneer-biryani.jpg", tile: true },
  { name: "Aloo Poori", pack: "250g", image: "/shelf/aloo-poori.jpg", tile: true },
  { name: "Momo", pack: "400g", image: "/food/cut/cut-momos.png" },
  { name: "Seekh Kebab", pack: "400g", image: "/food/cut/cut-kebabs.png" },
  { name: "Spring Roll", pack: "400g", image: "/food/cut/cut-spring-rolls.png" },
  { name: "Dal Makhani", pack: "1kg", image: "/food/cut/cut-gravies.png" },
];

export type Recipe = { name: string; veg: boolean };

export type RangeCategory = {
  slug: string;
  n: string;
  name: string;
  label: string; // short label under the circular selector
  thumb: string; // cut-out for the circular selector
  photo: string; // factory / process photo for the row (poster when a video is set)
  photoAlt: string;
  video?: string; // silent, looping clip shown instead of the photo
  veg: boolean;
  nonVeg: boolean;
  body: string;
  recipes: Recipe[];
};

export const RANGE: RangeCategory[] = [
  {
    slug: "kebabs",
    n: "01",
    name: "Kebabs",
    label: "Kebab",
    thumb: "/food/cut/cut-kebabs.png",
    photo: "/factory/team-kebabs.jpg",
    photoAlt: "Kebabs being shaped and packed on the Sukhna line",
    veg: true,
    nonVeg: true,
    body:
      "The kebab is where texture is everything: the grind, the bind, the bite. We build ours from clean-labelled mince and hand-blended masalas, then hand you the kebab at whatever stage your kitchen wants to take over.",
    recipes: [
      { name: "Galouti", veg: false },
      { name: "Reshmi Kebab", veg: false },
      { name: "Hara Bhara", veg: true },
      { name: "Dahi Ke Kebab", veg: true },
    ],
  },
  {
    slug: "biryanis",
    n: "02",
    name: "Biryanis",
    label: "Biryani",
    thumb: "/food/cut/cut-nawabi-biryanis.png",
    photo: "/video/range/biryanis-poster.jpg",
    photoAlt: "Biryani being portioned on the Sukhna line",
    video: "/video/range/biryanis.mp4",
    veg: true,
    nonVeg: true,
    body:
      "Biryani lives or dies on the rice. Ours is aged long-grain, par-cooked to the grain, layered with slow-cooked masala and sealed, so it finishes on dum in your kitchen exactly the way it would in ours.",
    recipes: [
      { name: "Hyderabadi Chicken", veg: false },
      { name: "Dindigul Chicken", veg: false },
      { name: "Butter Chicken Biryani", veg: false },
      { name: "Paneer Tikka Biryani", veg: true },
      { name: "Vegetable Biryani", veg: true },
    ],
  },
  {
    slug: "momos",
    n: "03",
    name: "Momos",
    label: "Momo",
    thumb: "/food/cut/cut-momos.png",
    photo: "/video/range/momos-poster.jpg",
    photoAlt: "Momos being made on the Sukhna line",
    video: "/video/range/momos.mp4",
    veg: true,
    nonVeg: true,
    body:
      "Good momos come down to the wrapper and the fold: thin enough to see the filling, sealed tight enough to hold the juice. We hand-fold, steam and freeze at peak, so they cook up soft and hot straight from frozen. Steamed, tandoori or tossed in chilli, your call on the finish.",
    recipes: [
      { name: "Chicken Steamed", veg: false },
      { name: "Chicken Tandoori", veg: false },
      { name: "Chilli Chicken Momo", veg: false },
      { name: "Veg Steamed", veg: true },
      { name: "Paneer Tandoori", veg: true },
      { name: "Veg Chilli Momo", veg: true },
    ],
  },
  {
    slug: "gravies",
    n: "04",
    name: "Gravies & Curries",
    label: "Gravy",
    thumb: "/food/cut/cut-gravies.png",
    photo: "/video/range/gravies-poster.jpg",
    photoAlt: "Gravies and curries being packed on the Sukhna line",
    video: "/video/range/gravies.mp4",
    veg: true,
    nonVeg: true,
    body:
      "The gravy is the mother of the meal: get the base right and everything on the plate follows. We cook our masalas slow and low until the oil rises and the flavour deepens, so the rulebook is already built in. Take them as a ready base for your own recipe, or fully cooked and ready to plate.",
    recipes: [
      { name: "Chicken Curry Base", veg: false },
      { name: "Butter Chicken Gravy", veg: false },
      { name: "Yellow Dal Tadka", veg: true },
      { name: "Kadhai Gravy", veg: true },
      { name: "Paneer Butter Masala", veg: true },
    ],
  },
  {
    slug: "samosas",
    n: "05",
    name: "Samosas",
    label: "Samosa",
    thumb: "/food/cut/cut-samosas.png",
    photo: "/video/range/samosas-poster.jpg",
    photoAlt: "Samosas being made on the Sukhna line",
    video: "/video/range/samosas.mp4",
    veg: true,
    nonVeg: true,
    body:
      "The samosa is all about the crunch: a flaky, blistered shell that shatters. We hand-fold ours around a properly spiced filling and freeze them raw, so your kitchen fries them fresh to that just-made snap. Cocktail size for platters, regular for the counter, jumbo for a meal on its own.",
    recipes: [
      { name: "Chicken Keema", veg: false },
      { name: "Chicken Tikka Samosa", veg: false },
      { name: "Punjabi Aloo", veg: true },
      { name: "Aloo Matar", veg: true },
      { name: "Corn & Cheese", veg: true },
      { name: "Paneer Samosa", veg: true },
      { name: "Noodles Samosa", veg: true },
    ],
  },
  {
    slug: "parathas",
    n: "06",
    name: "Parathas",
    label: "Paratha",
    thumb: "/food/cut/cut-paranthas.png",
    photo: "/video/range/parathas-poster.jpg",
    photoAlt: "Parathas being made on the Sukhna line",
    video: "/video/range/parathas.mp4",
    veg: true,
    nonVeg: true,
    body:
      "Made in pure desi ghee and packed with 50% extra filling, our parathas are frozen semi-cooked so your kitchen cooks them straight from frozen: hot, soft and flaky every time. Same size and weight in every pack, plain or stuffed, retail or bulk.",
    recipes: [
      { name: "Chicken Keema Paratha", veg: false },
      { name: "Laccha Paratha", veg: true },
      { name: "Aloo Paratha", veg: true },
      { name: "Paneer Paratha", veg: true },
      { name: "Pyaaz (Onion) Paratha", veg: true },
    ],
  },
  {
    slug: "world-cuisine",
    n: "07",
    name: "World Cuisine",
    label: "World Cuisine",
    thumb: "/food/cut/cut-world-cuisine.png",
    photo: "/video/range/world-cuisine-poster.jpg",
    photoAlt: "World cuisine prep on the Sukhna line",
    video: "/video/range/world-cuisine.mp4",
    veg: true,
    nonVeg: true,
    body:
      "Tastes have gone global, and so have we. Beyond our Indian range, we make the flavours your customers now ask for: Oriental, Pan-Asian, Continental and more, cooked with the same consistency and packed the same way. One supplier, many cuisines.",
    recipes: [
      { name: "Oriental: Manchurian, chilli, hakka", veg: true },
      { name: "Continental: pastas, gratins", veg: true },
      { name: "Mexican: wraps, loaded nachos", veg: true },
    ],
  },
  {
    slug: "beverages",
    n: "08",
    name: "Beverages",
    label: "Beverages",
    thumb: "/food/cut/cut-beverages.png",
    photo: "/factory/team-beverages.jpg",
    photoAlt: "Juice bottles being filled on the beverage line",
    veg: true,
    nonVeg: true,
    body:
      "Smoothies, cold-pressed juices, health shots and soups made from real ingredients: the juices are cold-pressed and the soups slow-simmered. We bottle them fresh, then freeze them ready to blend, pour or heat, so you're ready to sell straight off the shelf.",
    recipes: [
      { name: "Chicken Soup", veg: false },
      { name: "Veg / Sweetcorn Soup", veg: true },
      { name: "Health Shots", veg: true },
      { name: "Cold-Pressed Juices", veg: true },
    ],
  },
];

// "The Sukhna Foods Promise" chips. Bodies stick to what the live site states.
export type Promise = { key: string; label: string; body: string; thumb?: string };

export const PROMISE: Promise[] = [
  { key: "range", label: "Wide Range", thumb: "/food/cut/cut-samosas.png", body: "12 categories and hundreds of SKUs across frozen, chiller and M.A.P. formats, so one supplier can cover the whole menu." },
  { key: "culinary", label: "Culinary Expertise", body: "Chef-led recipe development rooted in real desi flavours, tested until every batch tastes like the original." },
  { key: "central", label: "Central Production", thumb: "/food/cut/cut-momos.png", body: "One kitchen's worth of prep, made once and delivered to every outlet. The newest site tastes exactly like the flagship." },
  { key: "custom", label: "Easy Customisation", body: "Private label or bespoke SKUs built to your spec: recipe, pack size, format and label." },
  { key: "quality", label: "Certified Quality", thumb: "/food/cut/cut-kebabs.png", body: "Made in FSSC 22000 certified units, with pack-level quality checks on every batch." },
  { key: "freezing", label: "Advanced Freezing", body: "IQF, MAP, nitro-flushing and blast freezing lock in freshness and product profile. Better texture, colour and taste reach you, batch after batch." },
  { key: "reach", label: "Nationwide Reach", thumb: "/food/cut/cut-nawabi-biryanis.png", body: "Cold-chain delivery and account support across India, from the Noida factory to your door." },
  { key: "shelf", label: "Longer Shelf-Life", body: "Barrier films, M.A.P. and nitro-flushing extend shelf life and hold the product profile in your freezer or chiller." },
];

// "Serving brands that Serve Millions". Only the first attribution came from
// the mockup; the quotes themselves have not been supplied yet.
export type Testimonial = { name: string; role: string; quote: string; photo: string; alt: string; placeholder?: boolean };

export const TESTIMONIALS: Testimonial[] = [
  { name: "Kairon", role: "Founder of Apni Mandi", quote: "Testimonial copy to come from Apni Mandi.", photo: "/people/2.jpg", alt: "Kairon, founder of Apni Mandi, standing in a blazer", placeholder: true }, // TODO quote
  { name: "Name to come", role: "Role, Company", quote: "Testimonial copy to come.", photo: "/people/1.jpg", alt: "A café owner seated at his counter", placeholder: true }, // TODO
  { name: "Name to come", role: "Role, Company", quote: "Testimonial copy to come.", photo: "/people/3.jpg", alt: "A restaurant owner standing in his dining room", placeholder: true }, // TODO
];

export type Milestone = {
  year: string;
  body: string;
  note?: string; // white sticky-note card
  highlight?: string; // yellow note card
  clientsImage?: string; // black client-logo card from the mockup
  image?: { src: string; alt: string }; // photo card
  sticker?: string; // small label sticker
  badge?: string; // rotating circular badge text
  closing?: string;
};

export const STORY_INTRO = {
  name: "Satvik Ahuja",
  role: "Founder & CEO, Sukhna Foods",
  statement: "A shutdown, a stubborn idea and a business worth building.",
  photo: "/story/satvik.jpg",
};

export const MILESTONES: Milestone[] = [
  {
    year: "2021",
    body:
      "Satvik was running a small café when COVID hit and the economics stopped making sense. Most people tried to survive it. He tried to rethink it, and landed on frozen food. No factory or a lab. Just a kitchen, one chef, and a lot of trays going in and out of a freezer.",
    sticker: "gut-friendly, seed-oil free, actually clean",
    image: { src: "/story/nutriobox.jpg", alt: "The NutrioBox café storefront" },
    note:
      "Great food, made to hold up batch after batch, kitchen after kitchen. Ready to serve, so businesses can get back to business.",
  },
  {
    year: "2022",
    body:
      "The experiment did more than keep one café alive. It solved his problem. It could solve it for every café, cloud kitchen and restaurant fighting the same battles on inventory, prep time, wastage, scale. That's the moment Sukhna stopped being a survival tactic and started becoming a company.",
    badge: "FEEL GOOD · GET IT DONE · ",
  },
  {
    year: "2023",
    body:
      "The idea had outgrown the café. It needed a factory, and Satvik had no manufacturing background and no blueprint. So he did what he'd done from the start: he figured it out. He studied the market, learned the processes, and brought in people who'd built lines before. Out of that came Sukhna's first factory in Noida.",
  },
  {
    year: "2024",
    body:
      "By 2024, Sukhna was supplying names that can't hand their kitchens to just anyone. Demanding clients, thousands of units, food that tastes identical every time. Meeting that bar made Sukhna a manufacturing partner these brands could build on.",
    clientsImage: "/story/clients.jpg",
    highlight: "One client became a few. A few became a pipeline.",
  },
  {
    year: "2025",
    body:
      "Sukhna signed its first client outside India: Pure Dash, Australia. Reaching another continent was a proud moment, and exporting meant meeting international standards. What began in a Noida factory was now good enough for the world.",
  },
  {
    year: "2026",
    body:
      "Sukhna shipped containers to Apni Mandi, USA. The map filled out: India, Australia, USA.",
    closing: "The story's still cooking.",
  },
];

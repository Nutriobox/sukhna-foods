import Image from "next/image";
import Link from "next/link";
import { FEATURED, type Featured } from "@/lib/range";
import { fl } from "@/lib/fluid";
import { PillButton } from "./PillButton";
import { Reveal } from "./Reveal";

// From the frame: 331×413 tiles (radius 28), 52px apart, 26px bold caps
// captions, heading 110px extrabold, 347×82 button. The hovered tile lifts
// and grows the way the raised Aloo Poori tile does in the frame.
function Card({ item, hidden = false }: { item: Featured; hidden?: boolean }) {
  return (
    <Link
      href="/products"
      tabIndex={hidden ? -1 : undefined}
      aria-hidden={hidden || undefined}
      className="group block shrink-0 snap-start transition-transform duration-500 ease-smooth hover:-translate-y-2 hover:scale-[1.12] focus-visible:scale-[1.12]"
      style={{ width: fl(331, 210) }}
    >
      <div
        className="relative overflow-hidden bg-cream-100 transition-shadow duration-500 group-hover:shadow-[0_30px_60px_rgba(60,40,20,0.22)]"
        style={{ aspectRatio: "331 / 413", borderRadius: fl(28, 16) }}
      >
        {/* Name hidden until hover, then it orbits behind the food (top-to-bottom spin) */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex flex-col overflow-hidden text-center opacity-0 transition-opacity duration-300 ease-smooth [transform-origin:center] group-hover:opacity-100 group-hover:[animation:spin-food_7s_linear_infinite] group-focus-visible:opacity-100 group-focus-visible:[animation:spin-food_7s_linear_infinite]"
          style={{
            justifyContent: "space-between",
            paddingBlock: fl(16, 10),
            paddingInline: fl(4, 3),
          }}
        >
          {(item.name.split(" ").length > 1 ? item.name.split(" ") : [item.name, item.name]).map((word, i) => (
            <span
              key={i}
              className="block w-full font-extrabold uppercase leading-[0.9] text-orange"
              style={{ fontSize: fl(90, 50), letterSpacing: "-0.03em" }}
            >
              {word}
            </span>
          ))}
        </div>

        {item.tile ? (
          <Image src={item.image} alt="" fill sizes="(min-width: 1024px) 331px, 240px" className="relative z-10 object-cover" />
        ) : (
          <div className="absolute inset-0 z-10 grid place-items-center" style={{ padding: fl(30, 16) }}>
            <Image src={item.image} alt="" width={600} height={600} className="food-shadow h-auto w-full object-contain" sizes="331px" />
          </div>
        )}
      </div>
      <p className="caps text-center text-ink" style={{ fontSize: fl(26, 14), lineHeight: 1.3, marginTop: fl(40, 16) }}>
        {item.name}
        <br />({item.pack})
      </p>
    </Link>
  );
}

export function KitchenToYours() {
  return (
    <section id="kitchen" style={{ paddingTop: fl(110, 56), paddingBottom: fl(100, 56) }} aria-labelledby="kitchen-title">
      <Reveal className="shell text-center">
        <h2 id="kitchen-title" className="font-extrabold text-orange" style={{ fontSize: fl(110, 40), lineHeight: 0.98, letterSpacing: "-0.03em" }}>
          From Our Kitchen
          <br />
          To Yours
        </h2>
        <div style={{ marginTop: fl(60, 24) }}>
          <PillButton href="/products">Our Products</PillButton>
        </div>
      </Reveal>

      <div className="group/strip relative" style={{ marginTop: fl(60, 32) }}>
        <div className="overflow-hidden motion-reduce:hidden" style={{ paddingBlock: fl(64, 32) }}>
          <div
            className="flex w-max animate-marquee group-focus-within/strip:[animation-play-state:paused] group-hover/strip:[animation-play-state:paused]"
            style={{ gap: fl(52, 24), paddingInline: fl(26, 12) }}
          >
            {FEATURED.map((item) => (
              <Card key={item.name} item={item} />
            ))}
            {FEATURED.map((item) => (
              <Card key={`${item.name}-dup`} item={item} hidden />
            ))}
          </div>
        </div>
        <div className="no-scrollbar hidden snap-x overflow-x-auto motion-reduce:flex" style={{ gap: fl(52, 24), paddingInline: fl(120, 20) }}>
          {FEATURED.map((item) => (
            <Card key={item.name} item={item} />
          ))}
        </div>
      </div>
    </section>
  );
}

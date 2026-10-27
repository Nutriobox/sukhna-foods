import Image from "next/image";
import Link from "next/link";
import { FEATURED, type Featured } from "@/lib/range";
import { PillButton } from "./PillButton";
import { Reveal } from "./Reveal";

function Card({ item, hidden = false }: { item: Featured; hidden?: boolean }) {
  const typo = item.variant === "type";
  return (
    <Link
      href="/products"
      tabIndex={hidden ? -1 : undefined}
      aria-hidden={hidden || undefined}
      className="group block w-[210px] shrink-0 snap-start sm:w-[240px]"
    >
      <div className="relative aspect-[5/6] overflow-hidden rounded-2xl bg-cream-100">
        {typo && (
          <div
            aria-hidden
            className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden font-black text-[58px] uppercase leading-[0.86] text-orange sm:text-[66px]"
          >
            {[...item.name.split(" "), ...item.name.split(" ")].map((w, i) => (
              <span key={i} className="whitespace-nowrap">
                {w}
              </span>
            ))}
          </div>
        )}
        <div className="absolute inset-0 grid place-items-center p-6">
          <Image
            src={item.image}
            alt=""
            width={600}
            height={600}
            className="food-shadow h-auto w-full max-w-[200px] object-contain transition-transform duration-500 ease-smooth group-hover:scale-[1.06] group-hover:-rotate-2 group-focus-visible:scale-[1.06]"
            sizes="240px"
          />
        </div>
      </div>
      <p className="caps mt-4 text-center text-[15px] leading-tight text-ink">
        {item.name}
        <br />({item.pack})
      </p>
    </Link>
  );
}

// "From our kitchen to yours": the range as a slow drifting shelf. The strip
// drifts on its own, pauses on hover or keyboard focus, and becomes a plain
// swipeable row under reduced motion.
export function KitchenToYours() {
  return (
    <section id="kitchen" className="pb-24 pt-24 sm:pb-32 sm:pt-32" aria-labelledby="kitchen-title">
      <Reveal className="shell text-center">
        <h2 id="kitchen-title" className="h-orange text-[clamp(2.2rem,5vw,3.4rem)] leading-[1.02]">
          From Our Kitchen
          <br />
          To Yours
        </h2>
        <div className="mt-7">
          <PillButton href="/products">Our Products</PillButton>
        </div>
      </Reveal>

      <div className="group/strip relative mt-14 sm:mt-16">
        {/* Drifting shelf (motion allowed) */}
        <div className="overflow-hidden motion-reduce:hidden">
          <div className="flex w-max gap-6 animate-marquee group-focus-within/strip:[animation-play-state:paused] group-hover/strip:[animation-play-state:paused] sm:gap-8">
            {FEATURED.map((item) => (
              <Card key={item.name} item={item} />
            ))}
            {FEATURED.map((item) => (
              <Card key={`${item.name}-dup`} item={item} hidden />
            ))}
          </div>
        </div>
        {/* Static, swipeable shelf (reduced motion) */}
        <div className="no-scrollbar hidden snap-x gap-6 overflow-x-auto px-5 motion-reduce:flex sm:gap-8 sm:px-8">
          {FEATURED.map((item) => (
            <Card key={item.name} item={item} />
          ))}
        </div>
      </div>
    </section>
  );
}

import Link from "next/link";
import { clsx } from "@/lib/clsx";

type Tone = "orange" | "outline" | "white" | "dark";

const tones: Record<Tone, { pill: string; circle: string }> = {
  orange: {
    pill: "bg-orange-700 text-white hover:bg-orange-600",
    circle: "bg-white text-orange-700",
  },
  outline: {
    pill: "border border-orange-700 text-orange-700 hover:bg-orange-700 hover:text-white",
    circle: "border border-current",
  },
  white: {
    pill: "bg-ink/55 text-white backdrop-blur-md border border-white/25 hover:bg-ink/75",
    circle: "border border-white/60",
  },
  dark: {
    pill: "bg-ink text-white hover:bg-black",
    circle: "bg-white text-ink",
  },
};

// The brand button: a pill with a circled chevron tucked into its right end.
export function PillButton({
  children,
  href,
  tone = "orange",
  size = "md",
  className,
}: {
  children: React.ReactNode;
  href: string;
  tone?: Tone;
  size?: "md" | "lg";
  className?: string;
}) {
  const t = tones[tone];
  const big = size === "lg";
  const cls = clsx(
    "group inline-flex items-center rounded-full font-semibold transition-[background-color,color,transform] duration-300 active:scale-[0.98]",
    big ? "gap-4 py-2 pl-7 pr-2 text-xl" : "gap-3 py-1.5 pl-5 pr-1.5 text-base",
    t.pill,
    className,
  );
  const inner = (
    <>
      <span>{children}</span>
      <span
        className={clsx(
          "grid shrink-0 place-items-center rounded-full transition-transform duration-300 ease-smooth group-hover:translate-x-0.5",
          big ? "h-11 w-11" : "h-9 w-9",
          t.circle,
        )}
        aria-hidden
      >
        <svg width={big ? 16 : 13} height={big ? 16 : 13} viewBox="0 0 16 16" fill="none">
          <path d="M5 2.5 10.5 8 5 13.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </>
  );
  if (href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("http")) {
    return (
      <a href={href} className={cls} target={href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer">
        {inner}
      </a>
    );
  }
  return (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  );
}

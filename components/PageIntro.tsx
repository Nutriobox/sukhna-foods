import { EdgeMark } from "./EdgeMark";

// Shared opening for inner pages: big orange heading left, one paragraph right.
export function PageIntro({
  title,
  children,
  id = "page-title",
}: {
  title: React.ReactNode;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section className="relative pt-32 sm:pt-40" aria-labelledby={id}>
      <EdgeMark side="right" top="30%" className="hidden sm:block" />
      <div className="shell grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:items-end lg:gap-16">
        <h1 id={id} className="h-orange text-[clamp(2.4rem,5.4vw,4.2rem)] leading-[1.0]">
          {title}
        </h1>
        <div className="max-w-[32rem] text-[15px] leading-relaxed text-ink-soft sm:text-base">{children}</div>
      </div>
    </section>
  );
}

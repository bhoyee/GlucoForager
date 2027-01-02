/* Full-width dark teal hero shared by the content pages (recipes, blog, carb checker, contact).
   Content lines up with the site header; `aside` fills an optional right-hand column. */

export default function PageHero({ eyebrow, title, children, aside, asideClassName = '', flush = false }) {
  // flush: the aside (e.g. a phone) sits on the bottom edge on large screens.
  const bottom = flush ? 'pb-12 md:pb-16 lg:pb-0' : 'pb-12 md:pb-16';
  const columns = aside ? `lg:grid-cols-[1.15fr_1fr] lg:gap-16 ${flush ? 'lg:items-end' : 'lg:items-center'}` : '';
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-[#0B3B3C] via-[#0F5552] to-[#1B7F74] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute -left-32 top-10 h-96 w-96 rounded-full bg-[#5FD1B8]/15 blur-3xl" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-40 right-0 h-[28rem] w-[28rem] rounded-full bg-[#D9F0B8]/10 blur-3xl"
      />
      <div className={`container relative mx-auto grid gap-10 px-4 pt-12 md:pt-16 ${bottom} ${columns}`}>
        <div className={flush ? 'lg:pb-16' : ''}>
          {eyebrow ? (
            <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#CFF3EA] ring-1 ring-white/15">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="max-w-3xl text-[2.4rem] font-bold leading-[1.04] tracking-[-0.035em] sm:text-[3.2rem] lg:text-[3.6rem]">
            {title}
          </h1>
          {children}
        </div>
        {aside ? <div className={asideClassName}>{aside}</div> : null}
      </div>
    </section>
  );
}

export function HeroTicks({ items }) {
  return (
    <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-white/85">
      {items.map((t) => (
        <li key={t} className="flex items-center gap-2">
          <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[#9FE3D3] text-[#0B3B3C]">
            <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
              <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          {t}
        </li>
      ))}
    </ul>
  );
}

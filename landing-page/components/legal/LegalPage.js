import Link from 'next/link';
import Header from '../Header';
import Footer from '../Footer';
import { Disclaimer } from '../home/parts';

/* Shared layout for the Terms and Privacy pages: title panel, plain-English summary,
   sticky contents list on desktop and numbered sections. */

export function P({ children }) {
  return <p className="text-[15px] leading-relaxed text-[#3D5255]">{children}</p>;
}

export function List({ items }) {
  return (
    <ul className="space-y-2 text-[15px] leading-relaxed text-[#3D5255]">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3">
          <span className="mt-[9px] h-1.5 w-1.5 flex-none rounded-full bg-[#1B7F74]" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function H3({ children }) {
  return <h3 className="pt-2 text-base font-bold text-[#0E2A2D]">{children}</h3>;
}

export function Note({ children }) {
  return <div className="rounded-2xl bg-[#F3F7F6] px-5 py-4 text-sm leading-relaxed text-[#3D5255]">{children}</div>;
}

export default function LegalPage({ title, updated, intro, summary, sections, related }) {
  return (
    <div className="min-h-screen bg-white text-[#0E2A2D]">
      <Header />
      <main className="pt-24">
        <div className="container mx-auto space-y-8 px-4">
          <section className="rounded-[32px] bg-[#E3F4EE] px-6 py-10 sm:px-10 md:px-14 md:py-14">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">Legal</p>
            <h1 className="mb-4 text-[2.4rem] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[3.2rem]">{title}</h1>
            <p className="max-w-2xl text-[17px] leading-relaxed text-[#4A5F62]">{intro}</p>
            <p className="mt-6 text-sm font-medium text-[#4A5F62]">Last updated: {updated}</p>
          </section>

          {summary ? (
            <section className="rounded-[28px] border border-[#E6ECEC] p-6 sm:p-8">
              <h2 className="mb-5 text-xl font-bold tracking-tight">The short version</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {summary.map((s) => (
                  <div key={s.title} className={`rounded-2xl p-5 ${s.tone}`}>
                    <p className="mb-1.5 font-bold">{s.title}</p>
                    <p className="text-sm leading-relaxed text-[#4A5F62]">{s.text}</p>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs text-[#4A5F62]">This summary is here to help. The full text below is what applies.</p>
            </section>
          ) : null}

          <div className="grid gap-10 pb-4 lg:grid-cols-[260px_1fr]">
            <nav aria-label="Contents" className="hidden lg:block">
              <div className="sticky top-28 rounded-2xl bg-[#F7FAF9] p-5">
                <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#4A5F62]">Contents</p>
                <ol className="space-y-1.5 text-sm">
                  {sections.map((s, i) => (
                    <li key={s.id}>
                      <a href={`#${s.id}`} className="flex gap-2 text-[#3D5255] hover:text-[#1B7F74]">
                        <span className="w-5 flex-none text-[#8AA0A3]">{i + 1}.</span>
                        <span>{s.title}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            </nav>

            <div className="min-w-0 max-w-3xl">
              {sections.map((s, i) => (
                <section key={s.id} id={s.id} className="scroll-mt-28 border-b border-[#EEF2F2] py-8 first:pt-0 last:border-0">
                  <h2 className="mb-4 flex gap-3 text-2xl font-bold tracking-tight">
                    <span className="text-[#1B7F74]">{i + 1}.</span>
                    <span>{s.title}</span>
                  </h2>
                  <div className="space-y-4">{s.body}</div>
                </section>
              ))}

              {related ? (
                <div className="mt-6 flex flex-wrap gap-3">
                  {related.map((r) => (
                    <Link
                      key={r.href}
                      href={r.href}
                      className="rounded-full border border-[#DDE5E5] px-4 py-2 text-sm font-semibold hover:border-[#1B7F74] hover:text-[#1B7F74]"
                    >
                      {r.label}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
        <Disclaimer />
      </main>
      <Footer />
    </div>
  );
}

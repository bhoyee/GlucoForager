'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import Header from '../Header';
import Footer from '../Footer';
import Contact from '../Contact';
import ScrollToTop from '../ScrollToTop';
import DownloadModal from '../DownloadModal';
import NewsletterPopup from '../NewsletterPopup';
import { faqs } from '../../lib/faqData';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.glucoforager.com').replace(/\/+$/, '');
const IOS_URL = process.env.NEXT_PUBLIC_IOS_APP_STORE_URL || 'https://apps.apple.com/us/app/glucoforager/id6758808427';
const ANDROID_URL = process.env.NEXT_PUBLIC_ANDROID_PLAY_STORE_URL || 'https://play.google.com/store/apps/details?id=com.glucoforager.app';

const INK = 'text-[#0E2A2D]';

/* ---------- small pieces ---------- */

function Phone({ src, alt, className = '', priority = false }) {
  return (
    <div className={`relative rounded-[2.4rem] bg-[#0E2A2D] p-[7px] shadow-[0_24px_50px_-18px_rgba(14,42,45,0.45)] ${className}`}>
      <div className="relative overflow-hidden rounded-[2rem] bg-white" style={{ aspectRatio: '585 / 1266' }}>
        <Image src={src} alt={alt} fill sizes="(max-width: 768px) 60vw, 300px" className="object-cover object-top" priority={priority} />
      </div>
    </div>
  );
}

function Sticker({ children, className = '' }) {
  return (
    <div
      className={`absolute rounded-2xl bg-white px-3.5 py-2.5 text-[13px] font-semibold leading-tight text-[#0E2A2D] shadow-lg ${className}`}
    >
      {children}
    </div>
  );
}

function StoreBadges({ dark = true }) {
  const base = dark ? 'bg-[#0E2A2D] text-white hover:bg-black' : 'bg-white text-[#0E2A2D] hover:bg-gray-50';
  return (
    <div className="flex flex-wrap gap-3">
      <a
        href={IOS_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-2.5 rounded-xl px-4 py-2.5 transition ${base}`}
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
          <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.02-1.5-2.62-1.7-3.19-1.72-1.36-.14-2.65.8-3.34.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.11 8.79.73 1.06 1.6 2.25 2.75 2.2 1.1-.04 1.52-.71 2.85-.71 1.33 0 1.71.71 2.88.69 1.19-.02 1.94-1.08 2.67-2.14.84-1.23 1.19-2.42 1.21-2.48-.03-.01-2.31-.89-2.33-3.55zM14.17 6.13c.61-.74 1.02-1.76.91-2.78-.88.04-1.94.58-2.57 1.32-.56.65-1.06 1.69-.93 2.69.98.08 1.98-.5 2.59-1.23z" />
        </svg>
        <span className="text-left leading-none">
          <span className="block text-[10px] opacity-80">Download on the</span>
          <span className="block text-[15px] font-semibold">App Store</span>
        </span>
      </a>
      <a
        href={ANDROID_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-2.5 rounded-xl px-4 py-2.5 transition ${base}`}
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
          <path fill="#34A853" d="M3.6 2.3 13.3 12l-9.7 9.7c-.35-.2-.6-.6-.6-1.1V3.4c0-.5.25-.9.6-1.1z" />
          <path fill="#FBBC04" d="m16.6 15.3-3.3-3.3 3.3-3.3 3.7 2.1c1 .6 1 1.9 0 2.4l-3.7 2.1z" />
          <path fill="#EA4335" d="M16.6 15.3 13.3 12l-9.7 9.7c.3.2.8.2 1.2 0l11.8-6.4z" />
          <path fill="#4285F4" d="M16.6 8.7 4.8 2.3c-.4-.2-.9-.2-1.2 0l9.7 9.7 3.3-3.3z" />
        </svg>
        <span className="text-left leading-none">
          <span className="block text-[10px] opacity-80">Get it on</span>
          <span className="block text-[15px] font-semibold">Google Play</span>
        </span>
      </a>
    </div>
  );
}

function Arrow() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path d="M7 4l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TextLink({ href, children, onClick }) {
  const cls = `inline-flex items-center gap-1.5 border-b-2 border-[#0E2A2D]/15 pb-0.5 text-sm font-semibold ${INK} hover:border-[#1B7F74] hover:text-[#1B7F74]`;
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {children} <Arrow />
      </button>
    );
  }
  return (
    <Link href={href} className={cls}>
      {children} <Arrow />
    </Link>
  );
}

function Check({ children }) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[#D6F0C2] text-[#2E7D32]">
        <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
          <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span>{children}</span>
    </li>
  );
}

/* A two-column feature: coloured panel with the phone on one side, copy on the other. */
function Feature({ id, tone, eyebrow, title, children, art, flip = false }) {
  return (
    <section id={id} className="grid items-center gap-6 md:grid-cols-2 md:gap-10">
      <div
        className={`relative flex min-h-[400px] items-center justify-center overflow-hidden rounded-[28px] px-6 py-10 sm:min-h-[500px] ${tone} ${flip ? 'md:order-2' : ''}`}
      >
        {art}
      </div>
      <div className={`px-1 sm:px-4 md:px-8 ${flip ? 'md:order-1' : ''}`}>
        <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">{eyebrow}</p>
        <h2 className={`mb-4 text-[2rem] font-bold leading-[1.08] tracking-[-0.025em] sm:text-[2.6rem] ${INK}`}>{title}</h2>
        <div className="space-y-4 text-[15px] leading-relaxed text-[#4A5F62]">{children}</div>
      </div>
    </section>
  );
}

/* ---------- content ---------- */

const REVIEWS = [
  {
    name: 'MaxSun7',
    title: 'Smarter Food Choices Made Easy',
    text: 'The food swap feature is my favorite. Finding lower-carb alternatives for my favorite snacks has been a breeze thanks to this app. It makes living with diabetes feel less restrictive.',
  },
  {
    name: 'Pat Honour 01',
    title: 'Essential for the Newly Diagnosed',
    text: 'I was lost after my diagnosis until I found GlucoForager. It provided the structure I needed to understand how to build a plate that wouldn’t cause a spike.',
  },
  {
    name: 'Emmanuelwinner',
    title: 'User-Friendly For All Ages',
    text: 'I recommended this to my grandmother, and she finds it very easy to navigate. Large buttons, clear text, and simple instructions make it accessible for everyone.',
  },
  {
    name: 'Naphbwehfa',
    title: 'Innovative and practical',
    text: 'Scanning your fridge to get a recipe is the kind of innovation I love. It solves the ‘what’s for dinner’ dilemma while keeping my health as the top priority.',
  },
  {
    name: 'Harforlahbey1',
    title: 'Great For Family Meals',
    text: 'I can cook one meal for the whole family now. The recipes are so good that my kids don’t even realize they’re eating a specialized ‘diabetes-friendly’ dinner.',
  },
  {
    name: 'Felixityty',
    title: 'Incredibly Intuitive and Helpful',
    text: 'I love how this app focuses on what I can eat rather than just what I can’t. It has made my dietary transition so much smoother.',
  },
];

const GUIDES = [
  {
    tone: 'bg-[#E4F1FB]',
    label: 'Can I eat this?',
    title: 'Food guides for diabetes',
    text: 'Plain answers on rice, fruit, bread, drinks and the foods people ask about most.',
    href: '/blog',
    cta: 'Read the guides',
  },
  {
    tone: 'bg-[#FDEBDD]',
    label: 'Cook tonight',
    title: 'Diabetes-friendly recipes',
    text: 'Breakfast, lunch, dinner and snacks, with the carbs worked out for every serving.',
    href: '/recipes',
    cta: 'Browse recipes',
  },
  {
    tone: 'bg-[#EEF6D5]',
    label: 'Free tool',
    title: 'Carb checker',
    text: 'Type a meal and get a carb estimate in seconds. No account needed.',
    href: '/carb-checker',
    cta: 'Check a meal',
  },
];

/* ---------- page ---------- */

export default function LandingV2({ latestPosts = [] }) {
  const [showDownload, setShowDownload] = useState(false);
  const openDownload = () => setShowDownload(true);
  const posts = (Array.isArray(latestPosts) ? latestPosts : []).slice(0, 3);

  return (
    <div className={`min-h-screen bg-white ${INK}`}>
      <NewsletterPopup />
      <Header onDownloadClick={openDownload} />

      <main className="pt-24">
        <div className="container mx-auto space-y-6 px-4 md:space-y-8">
          {/* HERO */}
          <section id="hero" className="relative overflow-hidden rounded-[32px] bg-[#E3F4EE] px-6 pb-0 pt-10 sm:px-10 md:px-14 md:pt-14">
            <div className="grid items-end gap-8 md:grid-cols-[1.1fr_1fr] md:items-start">
              <div className="pb-10 md:pb-16">
                <h1 className="mb-5 max-w-[540px] text-[2.5rem] font-bold leading-[1.03] tracking-[-0.035em] sm:text-[3.4rem] lg:text-[3.6rem]">
                  Know what a meal will do to your blood sugar.
                  <span className="text-[#1B7F74]"> Before you eat it.</span>
                </h1>
                <p className="mb-8 max-w-md text-[17px] leading-relaxed text-[#4A5F62]">
                  Snap your plate, scan a barcode or read a menu. GlucoForager gives you the carbs, a clear verdict and a better swap in
                  seconds.
                </p>
                <div className="flex flex-wrap items-center gap-6">
                  <StoreBadges />
                  <div className="hidden items-center gap-3 lg:flex">
                    <div className="rounded-xl bg-white p-1.5">
                      <QRCodeSVG value={`${SITE_URL}/download`} size={62} />
                    </div>
                    <p className="max-w-[9rem] text-xs leading-snug text-[#4A5F62]">
                      <span className="block font-semibold text-[#0E2A2D]">Scan to download</span>
                      Point your phone’s camera at the code.
                    </p>
                  </div>
                </div>
                <p className="mt-5 text-xs text-[#4A5F62]">Free download</p>
              </div>

              <div className="relative mx-auto h-[440px] w-full max-w-[460px] md:h-auto md:self-stretch">
                <Phone
                  src="/screenshots/app/home.webp"
                  alt="GlucoForager home screen showing carbs left and glucose on target"
                  priority
                  className="absolute left-1/2 top-0 w-[250px] -translate-x-1/2 sm:w-[300px]"
                />
                <Sticker className="left-0 top-[330px] hidden sm:block lg:-left-6">
                  <span className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#2E9E5B] text-white">✓</span>
                    Good choice
                  </span>
                  <span className="mt-0.5 block pl-8 text-[11px] font-medium text-[#4A5F62]">Looks gentle on blood sugar</span>
                </Sticker>
                <Sticker className="right-0 top-[150px] hidden sm:block lg:-right-4">
                  66 g carbs
                  <span className="block text-[11px] font-medium text-[#4A5F62]">left today</span>
                </Sticker>
              </div>
            </div>
          </section>

          <div id="features" className="space-y-6 pt-6 md:space-y-8">
            <Feature
              tone="bg-[#EEF6D5]"
              eyebrow="At the table"
              title="Snap your plate. Get the carbs."
              art={
                <>
                  <Phone
                    src="/screenshots/app/photo.webp"
                    alt="Photo scan result: grilled chicken rated a good choice with 12 g carbs"
                    className="w-[250px] rotate-[-3deg] sm:w-[285px]"
                  />
                  <Sticker className="right-6 top-10 rotate-[4deg] sm:right-12">
                    One photo.
                    <span className="block text-[#1B7F74]">A clear answer.</span>
                  </Sticker>
                </>
              }
            >
              <p>
                Take a picture of any meal and GlucoForager estimates the portion, the carbs and how it’s likely to affect your glucose over
                the next two hours.
              </p>
              <p>No weighing, no searching through food lists.</p>
              <TextLink onClick={openDownload}>Try photo scan</TextLink>
            </Feature>

            <Feature
              flip
              tone="bg-[#E4F1FB]"
              eyebrow="At the shop"
              title="Scan the barcode before it goes in the basket."
              art={
                <>
                  <Phone
                    src="/screenshots/app/barcode.webp"
                    alt="Barcode scan of digestive biscuits with a use caution warning"
                    className="w-[250px] rotate-[3deg] sm:w-[285px]"
                  />
                  <Sticker className="left-6 top-12 rotate-[-4deg] sm:left-12">Know before you buy.</Sticker>
                </>
              }
            >
              <p>
                Point your camera at a packet and see the carbs per 100 g, a simple verdict and the expected glucose curve. Good choice, go
                easy or use caution, at a glance.
              </p>
              <TextLink href="/features">See all features</TextLink>
            </Feature>

            <Feature
              tone="bg-[#FDEBDD]"
              eyebrow="Food swaps"
              title="Swap it. Don’t skip it."
              art={
                <>
                  <Phone
                    src="/screenshots/app/swaps.webp"
                    alt="Food swaps: white rice compared with lentils"
                    className="w-[250px] rotate-[-2deg] sm:w-[285px]"
                  />
                  <Sticker className="right-6 bottom-14 rotate-[3deg] sm:right-12">
                    71% gentler
                    <span className="block text-[11px] font-medium text-[#4A5F62]">lentils vs white rice</span>
                  </Sticker>
                </>
              }
            >
              <p>
                Love white rice, bread or pasta? Search any food and get lower-impact alternatives, with a side-by-side look at how each one
                is likely to affect you.
              </p>
              <p>Living with diabetes shouldn’t mean giving up the foods you enjoy.</p>
              <TextLink onClick={openDownload}>Find your swaps</TextLink>
            </Feature>

            {/* Day at a glance: checklist + CTA, like a mini product tour */}
            <Feature
              flip
              tone="bg-[#E3F4EE]"
              eyebrow="Your day at a glance"
              title="Track what matters. Nothing more."
              art={
                <>
                  <Phone
                    src="/screenshots/app/home.webp"
                    alt="Home screen with carbs ring, glucose on target and an insight card"
                    className="w-[250px] sm:w-[285px]"
                  />
                  <Sticker className="left-6 top-10 rotate-[-4deg] sm:left-12">
                    Small steps.
                    <span className="block">Every day.</span>
                  </Sticker>
                </>
              }
            >
              <p>
                Log meals with a photo, a barcode or a few words, and add glucose readings in a tap. Your home screen shows just what you
                need:
              </p>
              <ul className="space-y-2.5 text-[15px] text-[#0E2A2D]">
                <Check>Carbs left for today, against a goal set for your diagnosis</Check>
                <Check>Readings on target, with the foods that raised them</Check>
                <Check>A weekly recap so you can see your progress</Check>
              </ul>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={openDownload}
                  className="inline-flex items-center gap-2 rounded-full bg-[#1B7F74] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#156A61]"
                >
                  Start free <Arrow />
                </button>
              </div>
            </Feature>

            <Feature
              tone="bg-[#FBF3DC]"
              eyebrow="Eating out"
              title="Read the menu. Order with confidence."
              art={
                <>
                  <Phone
                    src="/screenshots/app/menu.webp"
                    alt="Menu scan showing best picks with estimated carbs"
                    className="w-[250px] rotate-[2deg] sm:w-[285px]"
                  />
                  <Sticker className="right-6 top-12 rotate-[4deg] sm:right-12">Best picks for you</Sticker>
                </>
              }
            >
              <p>
                Take a photo of a restaurant menu and GlucoForager picks the dishes that fit your carbs for the day, with simple tips like
                “roti instead of naan”.
              </p>
              <TextLink onClick={openDownload}>Try menu scan</TextLink>
            </Feature>

            <Feature
              flip
              tone="bg-[#EDE9FB]"
              eyebrow="GlucoGuide AI"
              title="Ask anything about food."
              art={
                <>
                  <Phone
                    src="/screenshots/app/guide.webp"
                    alt="GlucoGuide AI answering a food question"
                    className="w-[250px] rotate-[-3deg] sm:w-[285px]"
                  />
                  <Sticker className="left-6 bottom-14 rotate-[-3deg] sm:left-12">Can I have dessert?</Sticker>
                </>
              }
            >
              <p>
                Not sure about a snack, a drink or a takeaway? Ask GlucoGuide and get a practical, diabetes-aware answer that uses your
                profile and carb goal.
              </p>
              <p className="text-sm">Food and lifestyle support only, not medical advice.</p>
            </Feature>

            <Feature
              tone="bg-[#E4F1FB]"
              eyebrow="In the kitchen"
              title="Cook from what’s already in your fridge."
              art={
                <>
                  <Phone
                    src="/screenshots/app/recipes.webp"
                    alt="Recipes screen with scan my fridge and type ingredients"
                    className="w-[250px] rotate-[2deg] sm:w-[285px]"
                  />
                  <Sticker className="right-6 top-12 rotate-[3deg] sm:right-12">What’s for dinner?</Sticker>
                </>
              }
            >
              <p>
                Snap your fridge or type what you have and get diabetes-friendly recipes with the carbs worked out, plus a meal plan for the
                whole day and a shopping list.
              </p>
              <TextLink href="/recipes">Browse recipes</TextLink>
            </Feature>
          </div>

          {/* REVIEWS */}
          <section id="testimonials" className="pt-14">
            <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">From our users</p>
                <h2 className="text-[2rem] font-bold leading-[1.08] tracking-[-0.025em] sm:text-[2.6rem]">
                  What people say
                  <br />
                  it does for them.
                </h2>
              </div>
              <p className="max-w-xs text-sm text-[#4A5F62]">Reviews published on the App Store, shown as written.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {REVIEWS.map((r) => (
                <figure key={r.name} className="flex flex-col rounded-2xl border border-[#E6ECEC] bg-white p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E3F4EE] text-xs font-bold text-[#1B7F74]">
                        {r.name[0]}
                      </span>
                      <span className="text-sm font-semibold">{r.name}</span>
                    </div>
                    <span className="rounded-full bg-[#F2F5F5] px-2 py-0.5 text-[10px] font-semibold text-[#4A5F62]">App Store</span>
                  </div>
                  <div className="mb-2 text-sm tracking-widest text-[#F5A524]" aria-label="5 out of 5 stars">
                    ★★★★★
                  </div>
                  <p className="mb-1 text-sm font-semibold">{r.title}</p>
                  <blockquote className="text-sm leading-relaxed text-[#4A5F62]">{r.text}</blockquote>
                </figure>
              ))}
            </div>
            <div className="mt-5 flex gap-6 text-sm font-semibold">
              <a href={IOS_URL} target="_blank" rel="noopener noreferrer" className="hover:text-[#1B7F74]">
                More App Store reviews →
              </a>
              <a href={ANDROID_URL} target="_blank" rel="noopener noreferrer" className="hover:text-[#1B7F74]">
                Google Play →
              </a>
            </div>
          </section>

          {/* GUIDES */}
          <section id="blog" className="pt-14">
            <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">Free guides and tools</p>
                <h2 className="text-[2rem] font-bold leading-[1.08] tracking-[-0.025em] sm:text-[2.6rem]">
                  “Can I eat this?”
                  <br />
                  Start here.
                </h2>
              </div>
              <p className="max-w-xs text-sm text-[#4A5F62]">
                Useful reading before your next shop, meal out or doctor’s visit. No app needed.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {GUIDES.map((g) => (
                <Link
                  key={g.title}
                  href={g.href}
                  className={`group flex flex-col rounded-[24px] p-6 transition hover:-translate-y-0.5 ${g.tone}`}
                >
                  <p className="mb-6 text-[11px] font-bold uppercase tracking-[0.14em] text-[#4A5F62]">{g.label}</p>
                  <h3 className="mb-2 text-xl font-bold tracking-tight">{g.title}</h3>
                  <p className="mb-8 text-sm leading-relaxed text-[#4A5F62]">{g.text}</p>
                  <span className="mt-auto flex items-center justify-between border-t border-[#0E2A2D]/10 pt-4 text-sm font-semibold">
                    {g.cta}
                    <span className="transition group-hover:translate-x-1">
                      <Arrow />
                    </span>
                  </span>
                </Link>
              ))}
            </div>
            {posts.length ? (
              <div className="mt-6 rounded-[24px] border border-[#E6ECEC] p-6">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-semibold">Latest from the blog</p>
                  <Link href="/blog" className="text-sm font-semibold text-[#1B7F74]">
                    All articles →
                  </Link>
                </div>
                <ul className="divide-y divide-[#EEF2F2]">
                  {posts.map((p) => (
                    <li key={p.slug}>
                      <Link
                        href={`/blog/${p.slug}`}
                        className="flex items-center justify-between gap-4 py-3 text-[15px] hover:text-[#1B7F74]"
                      >
                        <span>{p.title}</span>
                        <Arrow />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          {/* FAQ */}
          <section id="faq" className="grid gap-8 pt-14 md:grid-cols-[1fr_1.6fr]">
            <div>
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1B7F74]">FAQs</p>
              <h2 className="text-[2rem] font-bold leading-[1.08] tracking-[-0.025em] sm:text-[2.6rem]">
                Good questions.
                <br />
                Straight answers.
              </h2>
              <p className="mt-4 text-sm text-[#4A5F62]">
                Something else?{' '}
                <a href="#contact" className="font-semibold text-[#1B7F74]">
                  Get in touch
                </a>
                .
              </p>
            </div>
            <div className="divide-y divide-[#E6ECEC] border-y border-[#E6ECEC]">
              {faqs.map((f) => (
                <details key={f.question} className="group py-1">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-[15px] font-semibold">
                    {f.question}
                    <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[#F2F5F5] text-lg leading-none transition group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <div className="pb-5 pr-10 text-sm leading-relaxed text-[#4A5F62]">
                    <p>{f.answer}</p>
                    {f.note ? <p className="mt-2 text-xs italic">{f.note}</p> : null}
                  </div>
                </details>
              ))}
            </div>
          </section>

          {/* CTA BAND */}
          <section className="!mt-16 overflow-hidden rounded-[32px] bg-[#D9F0B8] px-6 py-10 sm:px-12 sm:py-14">
            <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
              <div>
                <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#3F6B1F]">Your next meal starts here</p>
                <h2 className="text-[2.2rem] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[3rem]">
                  Know before
                  <br />
                  you eat.
                </h2>
              </div>
              <div className="flex flex-col items-start gap-3 md:items-end">
                <StoreBadges />
                <Link href="/pricing" className="text-sm font-semibold hover:underline">
                  What’s included in Premium? →
                </Link>
              </div>
            </div>
          </section>

          {/* CONTACT */}
          <section id="contact" className="rounded-[32px] bg-[#01404F] px-6 py-12 text-white sm:px-10">
            <div className="mx-auto max-w-4xl">
              <Contact />
            </div>
          </section>
        </div>

        <p className="container mx-auto px-4 pb-2 pt-8 text-center text-xs text-[#4A5F62]">
          GlucoForager gives food information and estimates to support everyday choices. It isn’t a medical device and doesn’t replace
          advice from your healthcare team.
        </p>
      </main>

      <Footer />
      <ScrollToTop />
      <DownloadModal open={showDownload} onClose={() => setShowDownload(false)} />
    </div>
  );
}

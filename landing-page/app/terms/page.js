import Link from 'next/link';
import LegalPage, { H3, List, Note, P } from '../../components/legal/LegalPage';

export const metadata = {
  title: 'Terms & Conditions',
  description: 'The terms for using GlucoForager, including what the free plan and Premium include, billing, cancelling and health safety.',
  alternates: { canonical: '/terms' },
};

const UPDATED = '1 January 2027';

function Plan({ tone, name, price, tagline, items, footnote }) {
  return (
    <div className={`flex flex-col rounded-[24px] p-6 ${tone}`}>
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#4A5F62]">{name}</p>
      <p className="mt-2 text-3xl font-bold tracking-tight">{price}</p>
      <p className="mb-5 mt-1 text-sm text-[#4A5F62]">{tagline}</p>
      <ul className="space-y-2.5 text-sm leading-relaxed text-[#0E2A2D]">
        {items.map((item) => (
          <li key={item} className="flex gap-2.5">
            <svg
              viewBox="0 0 20 20"
              className="mt-0.5 h-4 w-4 flex-none text-[#1B7F74]"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              aria-hidden="true"
            >
              <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{item}</span>
          </li>
        ))}
      </ul>
      {footnote ? <p className="mt-5 border-t border-[#0E2A2D]/10 pt-4 text-xs leading-relaxed text-[#4A5F62]">{footnote}</p> : null}
    </div>
  );
}

const sections = [
  {
    id: 'about',
    title: 'About these terms',
    body: (
      <>
        <P>
          These terms apply when you use the GlucoForager app, our website (glucoforager.com) and our emails (together, “GlucoForager”).
          “We”, “us” and “our” mean GlucoForager. By creating an account or using GlucoForager you agree to these terms. If you don’t agree,
          please don’t use it.
        </P>
        <P>You must be 18 or over to use GlucoForager.</P>
      </>
    ),
  },
  {
    id: 'service',
    title: 'What GlucoForager does',
    body: (
      <>
        <P>GlucoForager helps people living with diabetes make everyday food choices. Depending on your plan, you can:</P>
        <List
          items={[
            'Snap a photo of a meal, scan a barcode or read a restaurant menu to get estimated carbs and a simple verdict',
            'Find lower-impact food swaps and ask GlucoGuide AI food questions',
            'Get diabetes-friendly recipes from ingredients you have, and plan a day of meals',
            'Log meals and glucose readings, see your carbs left for the day, and get insights and a weekly recap',
          ]}
        />
        <P>Features may change over time as we improve the app.</P>
      </>
    ),
  },
  {
    id: 'health',
    title: 'Health and safety',
    body: (
      <>
        <Note>
          <strong className="text-[#7A4B00]">Please read this.</strong> GlucoForager gives food information and estimates. It is not a
          medical device and does not diagnose, treat or give medical advice.
        </Note>
        <List
          items={[
            'Carb counts, glucose impact curves, verdicts and AI answers are estimates. They can be wrong, and your own body may respond differently.',
            'Don’t change your medication, insulin dose or treatment plan based on GlucoForager. Talk to your doctor, nurse or dietitian first.',
            'Always check food labels and ingredients yourself, especially for allergies.',
            'If you feel unwell or think you have a very high or very low blood sugar, follow your care plan and get medical help. In an emergency call 999 (UK) or 911 (US).',
          ]}
        />
      </>
    ),
  },
  {
    id: 'account',
    title: 'Your account',
    body: (
      <>
        <List
          items={[
            'Give accurate information when you sign up, and keep your password safe.',
            'Your account is for you only. You’re responsible for what happens under it.',
            'Tell us straight away at hello@glucoforager.com if you think someone else has used your account.',
            'You can delete your account at any time in the app: Profile › Edit Personal Info › Delete account.',
          ]}
        />
      </>
    ),
  },
  {
    id: 'plans',
    title: 'Plans: Free and Premium',
    body: (
      <>
        <P>GlucoForager is free to download. You can use it on the free plan or upgrade to Premium.</P>
        <div className="grid gap-4 md:grid-cols-2">
          <Plan
            tone="bg-[#F3F7F6]"
            name="Free"
            price="£0 / $0"
            tagline="Start free, no card needed"
            items={[
              'Welcome week: new accounts get full Premium access for their first 7 days. No card needed, and it ends by itself with no charge.',
              'After that, free uses every week of the AI features: GlucoGuide questions, ingredient scans, recipe generations, food scans and food swap searches (currently 3 of each).',
              'Free uses reset every Monday (UTC). Unused uses don’t carry over.',
              'Features that don’t use AI, such as logging glucose readings, browsing recipes and your shopping list, aren’t limited.',
            ]}
            footnote="Your remaining free uses are always shown in the app."
          />
          <Plan
            tone="bg-[#E3F4EE]"
            name="Premium"
            price="Paid subscription"
            tagline="Monthly or yearly, as shown in the app"
            items={[
              'Everything in the free plan',
              'Much higher limits on all AI features, including photo and menu scans, GlucoGuide and food swaps',
              'Premium-only features, including the Daily Meal Planner',
              'Cancel any time in your App Store or Google Play settings',
            ]}
            footnote="Premium has fair-use limits to stop abuse and keep the service running well for everyone. Normal personal use won’t reach them."
          />
        </div>
        <P>
          We may change the free uses, the welcome week or what each plan includes. If a change reduces what you’ve already paid for, we’ll
          tell you in advance.
        </P>
      </>
    ),
  },
  {
    id: 'billing',
    title: 'Billing, renewal and cancelling',
    body: (
      <>
        <List
          items={[
            'Premium is bought through the Apple App Store or Google Play. The price, including any local taxes, is shown in the store before you confirm.',
            'Payment is taken by Apple or Google from your store account. We never see your card details.',
            'Subscriptions renew automatically at the end of each period unless you cancel at least 24 hours before it ends.',
            'Cancelling stops the next renewal. You keep Premium until the end of the period you’ve paid for.',
            'Deleting the app or your GlucoForager account does not cancel your subscription. Please cancel it in your store settings.',
            'If a price changes, Apple or Google will let you know before it applies, in line with their rules.',
          ]}
        />
        <H3>How to cancel</H3>
        <List
          items={[
            <>
              <strong>iPhone:</strong> Settings › your name › Subscriptions › GlucoForager › Cancel Subscription
            </>,
            <>
              <strong>Android:</strong> Google Play Store › your profile picture › Payments &amp; subscriptions › Subscriptions ›
              GlucoForager › Cancel
            </>,
          ]}
        />
        <H3>Refunds</H3>
        <P>
          Because payments go through Apple or Google, refunds are handled by them under their refund policies. You can request one at
          reportaproblem.apple.com (iPhone) or in your Google Play order history (Android). This doesn’t affect your legal rights as a
          consumer.
        </P>
      </>
    ),
  },
  {
    id: 'fair-use',
    title: 'Using GlucoForager fairly',
    body: (
      <>
        <P>Please don’t:</P>
        <List
          items={[
            'use GlucoForager for anything unlawful, harmful or misleading',
            'try to get around usage limits, for example with several accounts or automated tools',
            'copy, scrape, resell or reverse-engineer the app, our recipes or our content',
            'upload anything that isn’t yours to share, or anything offensive',
            'try to disrupt or break into our systems',
          ]}
        />
      </>
    ),
  },
  {
    id: 'ai',
    title: 'AI-generated content',
    body: (
      <>
        <P>
          Some answers, recipes, verdicts and estimates are produced by artificial intelligence. AI can make mistakes, including about
          ingredients, portions and carbs. Please use your own judgement and check anything important, especially allergens.
        </P>
      </>
    ),
  },
  {
    id: 'content',
    title: 'Your content and ours',
    body: (
      <>
        <P>
          You own what you put into GlucoForager, such as your logs and questions. You give us permission to use it only to run and improve
          GlucoForager for you. Food photos are used to work out what’s in them and aren’t kept once that’s done. See our{' '}
          <Link href="/privacy-policy" className="font-semibold text-[#1B7F74] underline">
            Privacy Policy
          </Link>{' '}
          for details.
        </P>
        <P>
          The app, website, recipes, text, designs and logo belong to GlucoForager or the people who license them to us. You can use them
          for your own personal use only.
        </P>
      </>
    ),
  },
  {
    id: 'availability',
    title: 'Availability and changes',
    body: (
      <P>
        We work hard to keep GlucoForager running, but we can’t promise it will always be available or free of errors. We may update, change
        or stop features. If we ever close GlucoForager for good, we’ll give you reasonable notice.
      </P>
    ),
  },
  {
    id: 'ending',
    title: 'Ending your use',
    body: (
      <P>
        You can stop using GlucoForager and delete your account at any time. We may suspend or close an account that breaks these terms or
        puts other people or our service at risk. Where it’s fair to do so, we’ll tell you first and explain why.
      </P>
    ),
  },
  {
    id: 'liability',
    title: 'Our responsibility to you',
    body: (
      <>
        <P>
          GlucoForager is provided for personal, non-commercial use. We aren’t responsible for losses that weren’t foreseeable, for business
          losses, or for decisions about your health or treatment made using estimates from the app.
        </P>
        <P>
          Nothing in these terms limits our liability for death or personal injury caused by our negligence, for fraud, or for anything else
          that can’t be limited by law. Your legal rights as a consumer are not affected.
        </P>
      </>
    ),
  },
  {
    id: 'law',
    title: 'Governing law',
    body: (
      <P>
        These terms are governed by the laws of England and Wales, and the courts of England and Wales can hear any dispute. If you live
        elsewhere in the UK or in another country, you may also have the right to bring a claim where you live and to rely on your local
        consumer laws.
      </P>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to these terms',
    body: (
      <P>
        We may update these terms from time to time. The date at the top shows when they last changed. If we make important changes, we’ll
        let you know in the app or by email before they apply.
      </P>
    ),
  },
  {
    id: 'contact',
    title: 'Contact us',
    body: (
      <P>
        Questions about these terms? Email{' '}
        <a href="mailto:hello@glucoforager.com" className="font-semibold text-[#1B7F74] underline">
          hello@glucoforager.com
        </a>
        .
      </P>
    ),
  },
];

const summary = [
  {
    tone: 'bg-[#FFF6DD]',
    title: 'Not medical advice',
    text: 'Carbs, verdicts and AI answers are estimates. Check with your healthcare team.',
  },
  { tone: 'bg-[#E3F4EE]', title: 'Free to start', text: 'A 7-day welcome week, then free AI uses every week. No card needed.' },
  { tone: 'bg-[#E4F1FB]', title: 'Premium', text: 'Billed by Apple or Google. Renews until you cancel in your store settings.' },
  { tone: 'bg-[#FDEBDD]', title: 'Your account', text: 'Delete it any time in the app. Deleting doesn’t cancel a subscription.' },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms & Conditions"
      updated={UPDATED}
      intro="The rules for using GlucoForager, written as plainly as we can, including what’s free, what Premium includes and how billing works."
      summary={summary}
      sections={sections}
      related={[
        { href: '/privacy-policy', label: 'Privacy Policy' },
        { href: '/cookie-policy', label: 'Cookie Policy' },
        { href: '/pricing', label: 'Pricing' },
      ]}
    />
  );
}

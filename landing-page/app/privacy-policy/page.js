import Link from 'next/link';
import LegalPage, { H3, List, Note, P } from '../../components/legal/LegalPage';

export const metadata = {
  title: 'Privacy Policy',
  description: 'What GlucoForager collects, why, who we share it with, how long we keep it and how to delete your account.',
  alternates: { canonical: '/privacy-policy' },
};

const UPDATED = '1 January 2027';

const PROVIDERS = [
  ['Oracle Cloud', 'Runs our servers and database', 'UK (London)'],
  ['Vercel', 'Hosts our website', 'US'],
  ['OpenAI', 'Reads food photos, barcodes and menus; GlucoGuide answers; recipes', 'US'],
  ['Google Gemini', 'Backup AI for the same features', 'US'],
  [
    'DeepSeek',
    'Backup for writing recipes. Gets the ingredients and food preferences for the recipe, never your name, email, photos or glucose readings',
    'China',
  ],
  ['Runware', 'Creates recipe pictures from the recipe text', 'US'],
  ['RevenueCat, Apple, Google', 'Manage Premium subscriptions (we never see card details)', 'US'],
  ['Resend', 'Sends account emails, such as sign-in and password emails', 'US'],
  ['Brevo', 'Sends newsletters and update emails', 'EU'],
  ['PostHog', 'App usage analytics, to see which features help', 'EU'],
  ['Expo, Google, Apple', 'Deliver push notifications to your phone', 'US'],
  ['Cloudflare', 'Stores recipe and food pictures (not your photos)', 'Global'],
];

function ProviderTable() {
  return (
    <div className="overflow-hidden rounded-2xl border border-[#E6ECEC]">
      <table className="w-full text-left text-sm">
        <thead className="bg-[#F3F7F6] text-[11px] uppercase tracking-[0.1em] text-[#4A5F62]">
          <tr>
            <th className="px-4 py-3 font-bold">Provider</th>
            <th className="px-4 py-3 font-bold">What they do for us</th>
            <th className="hidden px-4 py-3 font-bold sm:table-cell">Where</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EEF2F2] text-[#3D5255]">
          {PROVIDERS.map(([name, what, where]) => (
            <tr key={name} className="align-top">
              <td className="px-4 py-3 font-semibold text-[#0E2A2D]">{name}</td>
              <td className="px-4 py-3">
                {what}
                <span className="mt-1 block text-xs text-[#8AA0A3] sm:hidden">{where}</span>
              </td>
              <td className="hidden whitespace-nowrap px-4 py-3 sm:table-cell">{where}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const mail = (
  <a href="mailto:hello@glucoforager.com" className="font-semibold text-[#1B7F74] underline">
    hello@glucoforager.com
  </a>
);

const sections = [
  {
    id: 'who',
    title: 'Who we are',
    body: (
      <P>
        This policy explains how GlucoForager (“we”, “us”) handles your personal information when you use our app, our website
        (glucoforager.com) and our emails. If you have any questions, email {mail}.
      </P>
    ),
  },
  {
    id: 'collect',
    title: 'What we collect',
    body: (
      <>
        <H3>Your account</H3>
        <List
          items={['Email address and name', 'Your password, stored only in a scrambled (hashed) form', 'Your plan and subscription status']}
        />
        <H3>Health and food information you choose to give us</H3>
        <List
          items={[
            'Diabetes type, carb goal and glucose targets',
            'Dietary preferences, allergies and foods you want to avoid',
            'Meals you log, with estimated carbs, and glucose readings you enter',
            'Questions you ask GlucoGuide, recipes you save, favourites and your shopping list',
          ]}
        />
        <Note>
          This is sensitive health information. We use it only to run the app for you, with your explicit consent, and never for
          advertising.
        </Note>
        <H3>Photos</H3>
        <P>
          When you scan a meal, a fridge or a menu, the photo is sent securely to our AI provider to work out what’s in it. We don’t keep
          the photo once that’s done; we keep only the result, such as the food name and estimated carbs.
        </P>
        <H3>Your device and how you use the app</H3>
        <List
          items={[
            'Device type, operating system and app version',
            'Your push notification token, if you turn notifications on',
            'Which features you use and when, and crash or error reports',
            'Your approximate country (see “Country detection” below)',
            'Your answer to “How did you hear about us?”, if you give one',
          ]}
        />
        <H3>Emails</H3>
        <P>
          For our newsletters and update emails, we record whether each email was delivered, opened and clicked, so we can send more of what
          people find useful. You can unsubscribe with the link in any of those emails.
        </P>
        <H3>Our website</H3>
        <List
          items={[
            'If you use the free carb checker, the meal you type, and a scrambled version of your IP address used only to apply the daily limit',
            'Messages you send through the contact form, and your email if you sign up to the newsletter',
          ]}
        />
        <H3>Country detection</H3>
        <P>
          To show nutrition labels in your country’s format and suggest foods that are common where you live, we work out your approximate
          country from your IP address and your phone’s region setting.
        </P>
        <List
          items={[
            'We store only the two-letter country code (at most one a day, kept for 30 days), never your IP address.',
            'The lookup runs on our own servers. Your IP address isn’t sent to anyone else for this.',
            'A country you choose yourself in Profile › Food Preferences always takes priority.',
          ]}
        />
        <p className="text-xs text-[#8AA0A3]">
          IP geolocation by{' '}
          <a href="https://db-ip.com" className="underline" target="_blank" rel="noopener noreferrer">
            DB-IP
          </a>
          , licensed under{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/" className="underline" target="_blank" rel="noopener noreferrer">
            CC BY 4.0
          </a>
          .
        </p>
      </>
    ),
  },
  {
    id: 'use',
    title: 'How we use it',
    body: (
      <>
        <List
          items={[
            <>
              <strong>To run the app</strong> — your account, scans, logs, recipes, insights and weekly recap (our contract with you; your
              explicit consent for health information).
            </>,
            <>
              <strong>To send notifications and emails</strong> — meal reminders, your weekly recap, account emails and, if you haven’t
              opted out, updates and tips (your consent or our legitimate interest; you can switch these off).
            </>,
            <>
              <strong>To improve GlucoForager</strong> — understanding which features help, fixing bugs and improving accuracy (our
              legitimate interest).
            </>,
            <>
              <strong>To keep things safe</strong> — preventing abuse, fraud and misuse of free uses (our legitimate interest).
            </>,
            <>
              <strong>To meet legal duties</strong> — such as tax records for subscriptions (legal obligation).
            </>,
          ]}
        />
        <P>We don’t sell your personal information, we don’t show adverts, and we don’t use your health information for marketing.</P>
      </>
    ),
  },
  {
    id: 'ai',
    title: 'AI processing',
    body: (
      <P>
        Photo scans, menu scans, GlucoGuide, food swaps and recipe ideas are powered by AI providers (listed below). They receive only
        what’s needed for the task, such as the photo or question, plus relevant preferences like your diabetes type or carb goal. They
        process it only to give us the answer.
      </P>
    ),
  },
  {
    id: 'sharing',
    title: 'Who we share it with',
    body: (
      <>
        <P>We share information only with companies that help us run GlucoForager, and only what each one needs:</P>
        <ProviderTable />
        <P>We may also share information if the law requires it, or to protect the safety of our users or others.</P>
      </>
    ),
  },
  {
    id: 'choices',
    title: 'Notifications and emails',
    body: (
      <List
        items={[
          'Push notifications: turn them on or off in the app or in your phone’s settings.',
          'Newsletters and update emails: use the unsubscribe link in any of them.',
          'We’ll still send important account emails, such as password resets.',
        ]}
      />
    ),
  },
  {
    id: 'retention',
    title: 'How long we keep it',
    body: (
      <List
        items={[
          'Your account and logs: for as long as you have an account.',
          'When you delete your account, we delete your personal information within 30 days, except anything we must keep by law (for example, tax records).',
          'Food photos: not kept after they’ve been processed.',
          'Country codes: 30 days.',
        ]}
      />
    ),
  },
  {
    id: 'transfers',
    title: 'International transfers',
    body: (
      <P>
        Some providers are outside the UK and EU, mainly in the US, and one backup recipe provider (DeepSeek) is in China. Where your
        information leaves the UK or EU, we rely on the legal safeguards available for that transfer, such as standard contractual clauses,
        and we send only what’s needed. DeepSeek receives only the ingredients and food preferences needed to write a recipe.
      </P>
    ),
  },
  {
    id: 'security',
    title: 'Keeping it safe',
    body: (
      <P>
        Information is encrypted in transit, passwords are hashed, and access to our systems is limited to the people who need it. No system
        is perfectly secure, but we work hard to protect your information and will tell you if a breach affects you.
      </P>
    ),
  },
  {
    id: 'rights',
    title: 'Your rights (UK and EU)',
    body: (
      <>
        <P>Under the UK GDPR and EU GDPR you can ask us to:</P>
        <List
          items={[
            'give you a copy of your information',
            'correct anything that’s wrong',
            'delete your information',
            'limit or object to how we use it',
            'send your information to you or another service',
            'withdraw your consent for health information at any time (this may stop some features working)',
          ]}
        />
        <P>
          Email {mail} and we’ll reply within one month. If you’re unhappy with our answer, you can complain to the Information
          Commissioner’s Office (ico.org.uk) in the UK, or your local data protection authority in the EU.
        </P>
      </>
    ),
  },
  {
    id: 'us',
    title: 'Your rights (US)',
    body: (
      <>
        <H3>California (CCPA/CPRA)</H3>
        <P>
          You can ask to know, delete or correct the personal information we hold about you. We don’t sell or share your personal
          information for advertising, and we use your health information only to provide the app. We won’t treat you differently for using
          your rights.
        </P>
        <H3>Washington (My Health My Data Act) and other states</H3>
        <P>
          Your diabetes information is consumer health data. We collect and use it only to provide GlucoForager, we don’t sell it, and we
          don’t use it for geofenced advertising. You can withdraw consent or ask us to delete it at any time.
        </P>
        <P>To use any of these rights, email {mail}.</P>
      </>
    ),
  },
  {
    id: 'delete',
    title: 'Deleting your account',
    body: (
      <>
        <P>
          In the app, go to <strong>Profile › Edit Personal Info › Delete account</strong>. You can also email {mail} with the subject
          “Delete my account” from the email address on your account.
        </P>
        <P>
          Deleting your account doesn’t cancel a Premium subscription. Please cancel it in your App Store or Google Play settings (see our{' '}
          <Link href="/terms#billing" className="font-semibold text-[#1B7F74] underline">
            Terms
          </Link>
          ).
        </P>
      </>
    ),
  },
  {
    id: 'children',
    title: 'Children',
    body: (
      <P>
        GlucoForager is for adults aged 18 and over. We don’t knowingly collect information from children. If you think a child has given us
        information, contact us and we’ll delete it.
      </P>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: (
      <P>
        We may update this policy. The date at the top shows when it last changed. If we make important changes, we’ll tell you in the app
        or by email.
      </P>
    ),
  },
  {
    id: 'contact',
    title: 'Contact us',
    body: <P>Questions or requests about your privacy? Email {mail}.</P>,
  },
];

const summary = [
  { tone: 'bg-[#E3F4EE]', title: 'Never sold', text: 'We don’t sell your information and there are no adverts in the app.' },
  { tone: 'bg-[#FFF6DD]', title: 'Health info', text: 'Used only to run the app for you, with your consent.' },
  { tone: 'bg-[#E4F1FB]', title: 'Photos', text: 'Analysed to find the food, then not kept.' },
  { tone: 'bg-[#FDEBDD]', title: 'You’re in control', text: 'Delete your account in the app any time, or ask us for a copy.' },
];

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated={UPDATED}
      intro="What we collect, why we need it, who helps us run GlucoForager and the choices you have. In plain English."
      summary={summary}
      sections={sections}
      related={[
        { href: '/terms', label: 'Terms & Conditions' },
        { href: '/cookie-policy', label: 'Cookie Policy' },
      ]}
    />
  );
}

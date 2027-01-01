import ContactPage from '../../components/contact/ContactPage';

export const metadata = {
  title: 'Contact us',
  description:
    'Get help with GlucoForager, your account or Premium, or talk to us about partnerships and press. We usually reply within 24 hours.',
  alternates: { canonical: '/contact' },
};

export default function Page() {
  return <ContactPage />;
}

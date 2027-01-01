import DownloadV2 from '../../components/home/DownloadV2';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.glucoforager.com').replace(/\/+$/, '');

export const metadata = {
  title: 'Download',
  description:
    'Download GlucoForager free on iPhone and Android. Snap a meal, scan a barcode or read a menu and know the carbs before you eat.',
  alternates: { canonical: '/download' },
  openGraph: {
    title: 'Download GlucoForager',
    description: 'Get the app on Android and iOS to decide what to eat with diabetes without guessing.',
    url: `${SITE_URL}/download`,
    type: 'website',
  },
  robots: { index: true, follow: true },
};

export default function DownloadPage() {
  return <DownloadV2 />;
}

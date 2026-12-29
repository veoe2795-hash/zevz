import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono, Noto_Sans_Devanagari } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
});

const notoSansDevanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-devanagari',
  preload: false,
});

export const metadata: Metadata = {
  title: 'ZEVA AI — Living Personal Assistant',
  description:
    'An expressive animated Hindi, Hinglish, Gujarati, and English voice AI companion paired with a secure Windows desktop companion.',
  openGraph: {
    title: 'ZEVA AI — Living Personal Assistant',
    description:
      'An expressive animated Hindi, Hinglish, Gujarati, and English voice AI companion paired with a secure Windows desktop companion.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ZEVA AI — Living Personal Assistant',
    description:
      'An expressive animated Hindi, Hinglish, Gujarati, and English voice AI companion paired with a secure Windows desktop companion.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable} ${notoSansDevanagari.variable}`}
    >
      <body
        suppressHydrationWarning
        className="font-sans antialiased bg-[#040712] text-[#F1F5FF] min-h-screen selection:bg-cyan-500/30 selection:text-white"
      >
        {children}
      </body>
    </html>
  );
}

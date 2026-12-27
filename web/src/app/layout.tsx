import type { Metadata } from "next";
import { Rethink_Sans, Zilla_Slab } from "next/font/google";
import { Presses } from "@/components/ui/Presses";
import "./globals.css";

// `subsets` is only what is preloaded. Letters outside it, for example in a name, load when they are needed.
const rethink = Rethink_Sans({
  variable: "--font-rethink",
  subsets: ["latin"],
});

const zilla = Zilla_Slab({
  variable: "--font-zilla",
  subsets: ["latin"],
  weight: "600",
});

const ABOUT = 'Sign a story in ASL. AI drafts the English in pencil, and the student writes it in ink. Then the family opens the book.';

export const metadata: Metadata = {
  title: { default: 'SignStory', template: '%s · SignStory' },
  description: ABOUT,
  openGraph: { siteName: 'SignStory', type: 'website', title: 'Sign a story. Get a book.', description: ABOUT },
  twitter: { card: 'summary_large_image' },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${rethink.variable} ${zilla.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <Presses />
      </body>
    </html>
  );
}

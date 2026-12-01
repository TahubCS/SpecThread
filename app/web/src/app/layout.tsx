import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { displayAppearance } from "@/lib/preference-data";
import { MotionPreference } from "@/components/motion-preference";
import { AppFrame } from "@/components/app-frame";
import "./globals.css";
import "./app-shell.css";
import "./landing.css";
import "./public-pages.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "SpecThread", template: "%s | SpecThread" },
  description: "Trace requirements to implementation evidence and human review.",
};

/** Wraps pages in the shared app frame with global fonts and a skip-to-content link. */
export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { theme, reduceMotion, textSize, underlineLinks } = await displayAppearance();
  return (
    <html
      lang="en"
      data-theme={theme}
      data-motion={reduceMotion}
      data-text-size={textSize}
      data-underline-links={underlineLinks || undefined}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <a className="skip-link" href="#main-content">Skip to content</a>
        <MotionPreference value={reduceMotion}><AppFrame>{children}</AppFrame></MotionPreference>
      </body>
    </html>
  );
}

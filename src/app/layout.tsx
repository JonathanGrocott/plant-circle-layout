import type { Metadata } from "next";
import { Noto_Sans, Noto_Serif } from "next/font/google";
import { AppSessionProvider } from "@/components/session-provider";
import { PWARegister } from "@/components/pwa-register";
import "./globals.css";

const notoSans = Noto_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin"],
});

const notoSerif = Noto_Serif({
  variable: "--font-noto-serif",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Plant Circle Spatial",
  description: "Floor-plan annotation and care operations for plant design teams.",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${notoSans.variable} ${notoSerif.variable}`}>
      <body className="min-h-screen text-slate-900">
        <AppSessionProvider>
          <PWARegister />
          {children}
        </AppSessionProvider>
      </body>
    </html>
  );
}

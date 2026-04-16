import type { Metadata } from "next";
import { AppSessionProvider } from "@/components/session-provider";
import { PWARegister } from "@/components/pwa-register";
import "./globals.css";

export const metadata: Metadata = {
  title: "Plant Circle Layouts",
  description: "Floor-plan annotation and care operations for plant design teams.",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen text-slate-900">
        <AppSessionProvider>
          <PWARegister />
          {children}
        </AppSessionProvider>
      </body>
    </html>
  );
}

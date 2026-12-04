import type { Metadata } from "next";
import "./globals.css";
import "./pattern-review.css";
import "./clean-ui.css";

export const metadata: Metadata = {
  title: "Nifty Lens · Candle Research",
  description: "Explainable NIFTY 50 price action, chronological forecast validation and paper trading.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}

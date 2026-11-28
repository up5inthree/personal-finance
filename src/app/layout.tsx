import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Together · Household finances",
  description: "A clearer picture of your household finances.",
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

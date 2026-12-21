import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pageflow — Read with intention",
  description: "Build a steady reading rhythm and reach your learning goals.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}

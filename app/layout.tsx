import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dry Run — Vantage Arm Simulator",
  description: "Browser-based simulation & control suite for the Vantage 6-DOF stylus arm",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

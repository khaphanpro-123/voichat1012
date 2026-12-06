import type React from "react";
import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Analytics } from "@vercel/analytics/next";
import { ThemeProvider } from "@/components/theme-provider";
import { Suspense } from "react";
import "./globals.css";
import Providers from "./providers";
import { GlobalErrorBoundary } from "@/components/GlobalErrorBoundary";
import { GlobalErrorHandler } from "@/components/GlobalErrorHandler";
import MiniVideoPlayer from "@/components/MiniVideoPlayer";
import MiniVoicePlayer from "@/components/MiniVoicePlayer";

export const metadata: Metadata = {
  title: "VietTalk - Học tiếng Anh hiệu quả",
  description:
    "Không gian học tiếng Anh dành cho người Việt: luyện tập, ôn từ vựng và theo dõi tiến độ.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body
        className={`font-sans antialiased ${GeistSans.variable} ${GeistMono.variable}`}
      >
        <GlobalErrorBoundary>
          <GlobalErrorHandler />
          <Suspense fallback={null}>
            <Providers>
              <ThemeProvider
                attribute="class"
                defaultTheme="light"
                enableSystem
                disableTransitionOnChange
              >
                {children}
                <MiniVideoPlayer />
                <MiniVoicePlayer />
              </ThemeProvider>
            </Providers>
          </Suspense>
        </GlobalErrorBoundary>
        <Analytics />
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";
import Navbar from "@/components/Navbar";

export const metadata: Metadata = {
  title: "CINELOG · 익명 OTT 리뷰",
  description: "회원가입 없이 OTT 작품에 대한 솔직한 리뷰를 남기고, 리뷰 감성 분석으로 작품의 실제 평가를 확인하세요.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body>
        <Navbar />
        {children}
      </body>
    </html>
  );
}

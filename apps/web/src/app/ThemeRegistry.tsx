"use client";

import React, { useEffect } from "react";
import { ConfigProvider } from "antd";
import viVN from "antd/locale/vi_VN";
import { SessionProvider } from "next-auth/react";
import { schoolTheme } from "@/lib/school-theme";
import DiplomaAssistant from "@/components/DiplomaAssistant";
import BackToTop from "@/components/BackToTop";
import { purgeStoredPasswords } from "@/lib/remember-login";

export default function ThemeRegistry({
  children,
}: {
  children: React.ReactNode;
}) {
  // Signed-in users may not revisit the login page, so clean up everywhere.
  useEffect(purgeStoredPasswords, []);
  return (
    <SessionProvider>
      <ConfigProvider locale={viVN} theme={schoolTheme}>
        {children}
        <BackToTop />
        <DiplomaAssistant />
      </ConfigProvider>
    </SessionProvider>
  );
}

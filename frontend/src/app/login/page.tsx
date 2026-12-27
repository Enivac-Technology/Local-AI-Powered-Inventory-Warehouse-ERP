"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { api, getStoredToken } from "@/lib/api";
import { LoginView } from "@/components/LoginView";

export default function LoginPage() {
  const router = useRouter();

  useEffect(() => {
    if (getStoredToken()) {
      api
        .getMe()
        .then((me) => {
          if (me) router.replace("/");
        })
        .catch(() => {});
    }
  }, [router]);

  return <LoginView onSuccess={() => router.replace("/")} />;
}

"use client";

import { usePathname } from "next/navigation";
import { Suspense, useEffect } from "react";
import { toast } from "sonner";

import { Toaster } from "@/components/ui/sonner";
import {
  clearQueuedToastCookie,
  readQueuedToast,
} from "@/lib/toast-cookie";

// The root layout keeps this mounted across a client redirect, so the queued
// toast has to be read again when the path changes. A full document load still
// reads it on the first mount.
const QueuedToasts = () => {
  const pathname = usePathname();

  useEffect(() => {
    const queued = readQueuedToast(document.cookie);

    if (!queued) {
      return;
    }

    clearQueuedToastCookie();

    if (queued.untilClosed) {
      toast(queued.message, { duration: Infinity });
      return;
    }

    toast(queued.message);
  }, [pathname]);

  return null;
};

const AppToaster = () => {
  return (
    <>
      <Suspense fallback={null}>
        <QueuedToasts />
      </Suspense>
      <Toaster closeButton duration={4000} position="top-center" />
    </>
  );
};

export { AppToaster };

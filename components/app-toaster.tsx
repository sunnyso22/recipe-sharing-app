"use client";

import { useEffect } from "react";
import { toast } from "sonner";

import { Toaster } from "@/components/ui/sonner";
import {
  clearQueuedToastCookie,
  readQueuedToast,
} from "@/lib/toast-cookie";

const AppToaster = () => {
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
  }, []);

  return <Toaster closeButton duration={4000} position="top-center" />;
};

export { AppToaster };

"use client";

import { useEffect } from "react";
import { clearDraft } from "@/lib/request-draft";

/** Rendered on a task page: once a task exists, the pre-sign-in draft has served its purpose. */
export function ClearDraftOnMount() {
  useEffect(() => {
    clearDraft();
  }, []);
  return null;
}

"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Logo } from "@/components/brand/logo";

/** Mobile top bar with a slide-in drawer holding the (server-rendered) sidebar. */
/** `actions`: server-rendered controls shown next to the menu button (e.g. the notifications bell). */
export function MobileNav({
  children,
  actions,
}: {
  children: ReactNode;
  actions?: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="lg:hidden">
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-paper/90 px-4 backdrop-blur">
        <Link href="/app" aria-label="New task">
          <Logo />
        </Link>
        <div className="flex items-center gap-1">
          {actions}
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            aria-expanded={open}
            aria-controls="workspace-drawer"
            className="inline-flex size-10 items-center justify-center rounded-full hover:bg-surface-muted"
          >
            <Menu className="size-5" aria-hidden />
          </button>
        </div>
      </div>
      {open ? (
        <div
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
        >
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-ink/30"
            onClick={() => setOpen(false)}
          />
          <div
            id="workspace-drawer"
            className="absolute inset-y-0 left-0 flex w-[84%] max-w-80 flex-col bg-paper shadow-[var(--shadow-lift)]"
          >
            <div className="flex h-14 items-center justify-between border-b border-line px-4">
              <Logo />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="inline-flex size-10 items-center justify-center rounded-full hover:bg-surface-muted"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            {/* Close the drawer when any link inside it is followed. */}
            <div
              className="min-h-0 flex-1"
              onClickCapture={(e) => {
                if ((e.target as HTMLElement).closest("a")) setOpen(false);
              }}
            >
              {children}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

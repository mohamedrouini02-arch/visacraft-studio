"use client";

import React, { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

declare global {
  interface Navigator {
    standalone?: boolean;
  }
}

export function PwaInstallControl() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    if (standalone) {
      setIsInstalled(true);
    }

    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/i.test(ua);
    const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
    if (isIos && !isOtherIosBrowser && !standalone) {
      setIsIosSafari(true);
    }

    if ("serviceWorker" in window.navigator) {
      window.navigator.serviceWorker.register("/sw.js").catch(() => {
        // SW registration errors should not disrupt app usage
      });
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowIosGuide(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const canPrompt = Boolean(deferredPrompt);
  if (!canPrompt && !isIosSafari) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }

    if (isIosSafari) {
      setShowIosGuide((v) => !v);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition whitespace-nowrap"
        title="Install VisaCraft on this device"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install</span>
      </button>

      {showIosGuide && (
        <div className="fixed inset-x-3 bottom-20 z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:bottom-auto sm:mt-2 sm:w-72 rounded-lg bg-white border border-stone-200 shadow-xl p-3.5 text-xs text-zinc-700">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="font-semibold text-zinc-900">Install VisaCraft on iOS</span>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="p-0.5 text-zinc-400 hover:text-zinc-900"
              aria-label="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <ol className="space-y-1 text-[11px] leading-relaxed text-zinc-600 list-decimal list-inside">
            <li>
              Tap the Safari <Share className="w-3 h-3 inline text-zinc-800 mx-0.5" />{" "}
              <strong>Share</strong> button.
            </li>
            <li>
              Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}

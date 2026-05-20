"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";

export function QRCodeDisplay({ value, filename = "stealthpay-qr.png" }: { value: string; filename?: string }) {
  const [dataUrl, setDataUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);

    QRCode.toDataURL(value, {
      margin: 2,
      width: 320,
      color: {
        dark: "#09090b",
        light: "#ffffff"
      }
    })
      .then((nextDataUrl) => {
        if (active) {
          setDataUrl(nextDataUrl);
        }
      })
      .catch(() => {
        if (active) {
          setError("Could not generate this QR code.");
        }
      });

    return () => {
      active = false;
    };
  }, [value]);

  if (error) {
    return <Callout kind="error">{error}</Callout>;
  }

  return (
    <div className="space-y-3">
      <div className="flex aspect-square w-full max-w-80 items-center justify-center rounded-lg border bg-white p-4">
        {dataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={dataUrl} alt="QR code for this Stealthpay payment page" className="h-full w-full" />
        ) : (
          <div className="h-full w-full animate-pulse rounded-md bg-muted" />
        )}
      </div>
      {dataUrl ? (
        <a
          href={dataUrl}
          download={filename}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Download QR
        </a>
      ) : (
        <Button type="button" variant="outline" loading>
          Building QR
        </Button>
      )}
    </div>
  );
}

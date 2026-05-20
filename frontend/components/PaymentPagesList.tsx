"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, ExternalLink, Link2, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { encodeCreatorPage } from "@/lib/page-codec";
import type { CreatorPage } from "@/lib/types";
import { copyToClipboard, getErrorMessage } from "@/lib/utils";

const PAGE_STORAGE_PREFIX = "stealthpay:page:";

function readLocalPages(): CreatorPage[] {
  if (typeof window === "undefined") return [];
  const pages: CreatorPage[] = [];

  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key?.startsWith(PAGE_STORAGE_PREFIX)) continue;

    try {
      const page = JSON.parse(window.localStorage.getItem(key) ?? "") as CreatorPage;
      if (page.slug && page.owner_pubkey && page.display_name) {
        pages.push(page);
      }
    } catch {
      window.localStorage.removeItem(key);
    }
  }

  return pages;
}

function mergePages(...groups: CreatorPage[][]) {
  const pagesByKey = new Map<string, CreatorPage>();
  for (const group of groups) {
    for (const page of group) {
      pagesByKey.set(`${page.owner_pubkey}:${page.slug}`, page);
    }
  }
  return Array.from(pagesByKey.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function timeAgo(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return "just now";
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function PaymentPagesList({ ownerAddress }: { ownerAddress: string | null }) {
  const [pages, setPages] = useState<CreatorPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const origin = useMemo(() => {
    if (typeof window === "undefined") return "";
    return window.location.origin;
  }, []);

  const getPageUrl = useCallback(
    (page: CreatorPage) => `${origin}/p/${page.slug}?page=${encodeCreatorPage(page)}`,
    [origin]
  );

  const refreshPages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const localPages = readLocalPages();
      let serverPages: CreatorPage[] = [];

      if (ownerAddress) {
        const response = await fetch(`/api/pages?owner_pubkey=${encodeURIComponent(ownerAddress)}`);
        const body = (await response.json()) as { pages?: CreatorPage[]; error?: string };
        if (!response.ok) {
          throw new Error(body.error ?? "Could not load saved payment pages.");
        }
        serverPages = body.pages ?? [];
      }

      setPages(mergePages(localPages, serverPages));
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [ownerAddress]);

  useEffect(() => {
    void refreshPages();
  }, [refreshPages]);

  async function copyLink(page: CreatorPage) {
    const url = getPageUrl(page);
    await copyToClipboard(url);
    setCopiedSlug(page.slug);
    window.setTimeout(() => setCopiedSlug(null), 1600);
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Payment pages</CardTitle>
            <CardDescription>Share, copy, or reopen pages you created.</CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={loading}
            leftIcon={<RefreshCcw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void refreshPages()}
          >
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {error ? (
          <Callout kind="error" title="Could not load pages">
            {error}
          </Callout>
        ) : null}

        {loading && pages.length === 0 ? (
          <div className="space-y-2">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : pages.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-8 text-center">
            <Link2 className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium">No payment pages yet</p>
            <p className="max-w-sm text-xs leading-5 text-muted-foreground">
              Use the form above to create your first one.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Name</th>
                  <th className="py-2 pr-4 font-medium">Slug</th>
                  <th className="py-2 pr-4 font-medium">Created</th>
                  <th className="py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pages.map((page) => {
                  const url = getPageUrl(page);
                  return (
                    <tr
                      key={`${page.owner_pubkey}:${page.slug}`}
                      className="border-b last:border-0"
                    >
                      <td className="py-3 pr-4 font-medium">{page.display_name}</td>
                      <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">
                        /p/{page.slug}
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {timeAgo(page.created_at)}
                      </td>
                      <td className="py-3">
                        <div className="flex justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Copy link to ${page.display_name}`}
                            onClick={() => void copyLink(page)}
                          >
                            {copiedSlug === page.slug ? (
                              <Check className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Copy className="h-4 w-4" aria-hidden="true" />
                            )}
                          </Button>
                          <a
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Open ${page.display_name} in new tab`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                          >
                            <ExternalLink className="h-4 w-4" aria-hidden="true" />
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

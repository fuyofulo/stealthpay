import type { HTMLAttributes, ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";

type CalloutKind = "info" | "success" | "error";

const icons: Record<CalloutKind, ReactNode> = {
  info: <Info className="h-4 w-4" aria-hidden="true" />,
  success: <CheckCircle2 className="h-4 w-4" aria-hidden="true" />,
  error: <AlertCircle className="h-4 w-4" aria-hidden="true" />
};

const styles: Record<CalloutKind, string> = {
  info: "border-border bg-muted/60 text-foreground",
  success: "border-emerald-600/20 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100",
  error: "border-destructive/30 bg-destructive/10 text-destructive"
};

type CalloutProps = HTMLAttributes<HTMLDivElement> & {
  kind?: CalloutKind;
  title?: string;
};

export function Callout({ kind = "info", title, className, children, ...props }: CalloutProps) {
  return (
    <div
      className={cn("rounded-lg border p-4 text-sm", styles[kind], className)}
      role={kind === "error" ? "alert" : "status"}
      {...props}
    >
      <div className="flex gap-3">
        <div className="mt-0.5 shrink-0">{icons[kind]}</div>
        <div className="space-y-1">
          {title ? <p className="font-medium">{title}</p> : null}
          <div className="whitespace-pre-line break-words text-muted-foreground [&_a]:underline">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { Check, Circle, Loader2 } from "lucide-react";

export const REGISTRATION_STEPS = [
  { id: "init", label: "Open account", cost: "$0.25 rent" },
  { id: "x25519", label: "Register key", cost: "fee only" },
  { id: "anon", label: "Activate MPC", cost: "$0.51 temporary" },
  { id: "rent", label: "Reclaim rent", cost: "+$0.50 refund" }
] as const;

export type RegistrationStepId = typeof REGISTRATION_STEPS[number]["id"];

export const ALL_REGISTRATION_STEPS = new Set<RegistrationStepId>(
  REGISTRATION_STEPS.map((s) => s.id)
);

export function RegistrationChecklist({
  current,
  completed
}: {
  current: RegistrationStepId | null;
  completed: Set<RegistrationStepId>;
}) {
  return (
    <ol className="space-y-1.5 rounded-md border bg-muted/30 p-3">
      {REGISTRATION_STEPS.map((step) => {
        const isDone = completed.has(step.id);
        const isActive = current === step.id;
        return (
          <li key={step.id} className="flex items-center gap-3 text-sm">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center">
              {isDone ? (
                <Check className="h-4 w-4 text-primary" aria-hidden="true" />
              ) : isActive ? (
                <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
              ) : (
                <Circle className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
              )}
            </span>
            <span
              className={
                isDone
                  ? "text-foreground"
                  : isActive
                    ? "font-medium text-foreground"
                    : "text-muted-foreground"
              }
            >
              {step.label}
            </span>
            <span className="ml-auto font-mono text-xs text-muted-foreground">{step.cost}</span>
          </li>
        );
      })}
    </ol>
  );
}

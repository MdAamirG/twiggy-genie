"use client";

import { Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { type ApiError, callApi } from "@/lib/api";

/** Opens a group order from this restaurant (D121). */
export function StartGroup({ restaurant_id }: { restaurant_id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function start() {
    setBusy(true);
    setError(undefined);
    try {
      const { group_id } = await callApi<{ group_id: string }>("POST", "/api/groups", { restaurant_id });
      router.push(`/group/${group_id}`);
    } catch (thrown) {
      setError((thrown as ApiError).message);
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
      <Button variant="outline" disabled={busy} focusableWhenDisabled onClick={() => void start()}>
        <Users aria-hidden="true" className="size-5" /> Order with friends
      </Button>
      <p className="text-muted-foreground">Share a link, and everyone adds their own dishes.</p>
      <FieldError>{error}</FieldError>
    </div>
  );
}

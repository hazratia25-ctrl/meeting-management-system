"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Refreshes the current view after relevant database mutations.
 * A short debounce coalesces cascaded trigger events into one read.
 * Supabase RLS remains the source of truth for which events reach the client.
 */
export function useRealtimeRefresh(
  tables: readonly string[],
  refresh: () => void | Promise<void>,
) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const tableKey = tables.join(",");

  useEffect(() => {
    const supabase = createClient();
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let active = true;

    const runRefresh = () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => {
        if (active) void refreshRef.current();
      }, 140);
    };

    let channel = supabase.channel("live-view:" + tableKey);
    for (const table of tables) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        runRefresh,
      );
    }

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") return;
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        // A foreground refresh is also wired below; no aggressive retry loop.
        runRefresh();
      }
    });

    const onFocus = () => runRefresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") runRefresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      if (debounce) clearTimeout(debounce);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  // tableKey intentionally captures the stable table list as a primitive.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableKey]);
}

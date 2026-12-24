"use client";
import { useEffect, useState } from "react";

// One request shared by every row on the page.
let request: Promise<Record<string, boolean>> | undefined;
export const loadLive = () =>
  (request ??= fetch("/v1/models")
    .then((r) => r.json())
    .then(({ data }) => Object.fromEntries(data.map((m: { id: string; live: boolean }) => [m.id, m.live])))
    .catch((): Record<string, boolean> => ({})));

export function LiveStatus({ id }: { id: string }) {
  const [live, setLive] = useState<boolean>();
  useEffect(() => void loadLive().then((all) => setLive(Boolean(all[id]))), [id]);
  return <span className="live" data-live={live}>{live === undefined ? "Checking" : live ? "Running" : "Not running"}</span>;
}

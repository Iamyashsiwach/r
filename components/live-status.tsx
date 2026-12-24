"use client";
import { useEffect, useState } from "react";

// One request shared by every row on the page.
let request: Promise<Record<string, boolean>> | undefined;
const load = () =>
  (request ??= fetch("/v1/models")
    .then((r) => r.json())
    .then(({ data }) => Object.fromEntries(data.map((m: { id: string; live: boolean }) => [m.id, m.live])))
    .catch((): Record<string, boolean> => ({})));

export function LiveStatus({ id }: { id: string }) {
  const [live, setLive] = useState<boolean>();
  useEffect(() => void load().then((all) => setLive(Boolean(all[id]))), [id]);
  return <span className="live" data-live={live}>{live === undefined ? "Checking" : live ? "Live" : "Offline"}</span>;
}

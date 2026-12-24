import type { Metadata } from "next";
import { MODELS } from "@/lib/models";
import { liveModels } from "@/lib/servers";
import { Playground } from "./playground";

export const metadata: Metadata = { title: "Playground" };

export default async function Page() {
  const live = await liveModels();
  return <Playground models={MODELS.filter((m) => m.kind === "chat" && live.has(m.id)).map((m) => m.id)} />;
}

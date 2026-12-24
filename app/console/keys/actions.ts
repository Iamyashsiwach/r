"use server";
import { revalidatePath } from "next/cache";
import { createKey, revokeKey } from "@/lib/db";
import { requireUser } from "@/lib/session";

export type Created = { key?: string; error?: string };

export async function create(_: Created, form: FormData): Promise<Created> {
  const user = await requireUser();
  const name = String(form.get("name") ?? "").trim();
  if (!name || name.length > 60) return { error: "Give the key a name of up to 60 characters." };
  const key = await createKey(user.id, name);
  revalidatePath("/console/keys");
  return { key };
}

export async function revoke(id: string) {
  const user = await requireUser();
  await revokeKey(user.id, id);
  revalidatePath("/console/keys");
}

import type { Metadata } from "next";
import { listKeys } from "@/lib/db";
import { SITE } from "@/lib/snippets";
import { requireUser } from "@/lib/session";
import { NewKey, RevokeKey } from "./keys";

export const metadata: Metadata = { title: "Keys" };

const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default async function Keys() {
  const user = await requireUser();
  const keys = await listKeys(user.id);
  return (
    <main className="page">
      <h1>API keys</h1>
      <p className="muted">One key works for both the API and the MCP server. Use a separate key for each app, so you can revoke one without breaking the rest.</p>
      <NewKey site={SITE} />
      {keys.length > 0 && (
        <table className="keys">
          <thead><tr><th>Name</th><th>Starts with</th><th>Created</th><th>Last used</th><th><span className="sr">Actions</span></th></tr></thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k.id}>
                <td>{k.name}</td>
                <td><code>{k.prefix}</code></td>
                <td>{date.format(new Date(k.created_at))}</td>
                <td>{k.last_used_at ? date.format(new Date(k.last_used_at)) : "Never"}</td>
                <td><RevokeKey id={k.id} name={k.name} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}

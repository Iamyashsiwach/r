"use client";
import { useActionState, useState, useTransition } from "react";
import { Code, CopyButton } from "@/components/code";
import { apiSnippets, mcpSnippets } from "@/lib/snippets";
import { create, revoke } from "./actions";

export function NewKey({ site }: { site: string }) {
  const [state, action, pending] = useActionState(create, {});
  return (
    <>
      <form action={action} className="new-key">
        <input className="field" name="name" aria-label="Key name" placeholder="What is it for? For example, my notes app" maxLength={60} required />
        <button className="button" disabled={pending}>Create key</button>
      </form>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      {state.key && (
        <section className="fresh" aria-label="Your new key">
          <h2>Copy your key now</h2>
          <p className="muted">We only keep a hash of it, so this is the one time it can be shown.</p>
          <div className="secret"><code>{state.key}</code><CopyButton text={state.key} className="button small" label="Copy key" /></div>
          <div className="pair">
            <div><h3>Call the API</h3><Code tabs={apiSnippets(site, state.key)} /></div>
            <div><h3>Connect the MCP server</h3><Code tabs={mcpSnippets(site, state.key)} /></div>
          </div>
        </section>
      )}
    </>
  );
}

export function RevokeKey({ id, name }: { id: string; name: string }) {
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  if (!sure) return <button className="button quiet small" aria-label={`Revoke ${name}`} onClick={() => setSure(true)}>Revoke</button>;
  return (
    <span className="confirm">
      <button className="button small danger" autoFocus disabled={pending} onClick={() => start(() => revoke(id))}>Revoke for good</button>
      <button className="button quiet small" disabled={pending} onClick={() => setSure(false)}>Keep</button>
    </span>
  );
}

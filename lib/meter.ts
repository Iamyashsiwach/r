import { AsyncLocalStorage } from "node:async_hooks";
import { ReadableStream as NodeReadableStream } from "node:stream/web";

/**
 * A response body from a generator. The reader leaving runs the generator's `finally`.
 * Next reads bodies outside the request, where after() throws, so each step is run back inside it.
 */
export function toBody(chunks: AsyncIterable<Uint8Array>) {
  const inRequest = AsyncLocalStorage.snapshot();
  const steps = chunks[Symbol.asyncIterator]();
  const bound = { next: () => inRequest(() => steps.next()), return: () => inRequest(async () => (await steps.return?.()) ?? { done: true as const, value: undefined }) };
  return NodeReadableStream.from({ [Symbol.asyncIterator]: () => bound }) as unknown as ReadableStream<Uint8Array<ArrayBuffer>>;
}

export type Metered = {
  status: "ok" | "error" | "cancelled";
  usage?: { prompt_tokens: number; completion_tokens: number };
  pieces: number;
  firstTokenAt?: number;
};

/**
 * Passes a chat completion stream through while counting it. `done` runs exactly once, whether
 * the stream finishes, breaks, or the reader walks away.
 */
export async function* meter(
  upstream: ReadableStream<Uint8Array>,
  { keepUsage, done }: { keepUsage: boolean; done: (result: Metered) => Promise<void> },
): AsyncGenerator<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const result: Metered = { status: "cancelled", pieces: 0 };
  let buffer = "";
  try {
    for await (const chunk of upstream) {
      buffer += decoder.decode(chunk, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop()!; // may be half an event: wait for the rest
      for (const event of events) {
        const data = event.startsWith("data: {") ? JSON.parse(event.slice(6)) : null;
        const delta = data?.choices?.[0]?.delta;
        if (delta?.content || delta?.reasoning || delta?.tool_calls) {
          result.firstTokenAt ??= Date.now();
          result.pieces++;
        }
        if (data?.usage) result.usage = data.usage;
        // The usage-only event has no choices, which trips clients that didn't ask for it.
        if (data?.usage && !data.choices?.length && !keepUsage) continue;
        yield encoder.encode(`${event}\n\n`);
      }
    }
    result.status = result.usage ? "ok" : "error";
  } catch (error) {
    result.status = "error";
    throw error; // the client must see a broken stream, not a clean but cut-off answer
  } finally {
    await done(result);
  }
}

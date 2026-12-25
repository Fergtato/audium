/* One way out of the server: JSON over http, with a time limit and no redirects (a redirect could carry Lidarr's key to another host). */
export interface OutboundResponse { status: number; json: <T>() => T }

export async function outbound(url: string, headers: Record<string, string>, o: { method?: string; body?: string; timeoutMs?: number; signal?: AbortSignal } = {}): Promise<OutboundResponse> {
  let r: Response, text: string;
  try {
    r = await fetch(url, { method: o.method ?? "GET", headers, body: o.body, redirect: "manual", signal: o.signal ?? AbortSignal.timeout(o.timeoutMs ?? 15_000) });
    text = await r.text();
  } catch (e) {
    const cause = (e as { cause?: NodeJS.ErrnoException }).cause; // fetch wraps the useful error (ECONNREFUSED, ENOTFOUND…)
    throw Object.assign(new Error(cause?.message || (e as Error).message || "failed"), { code: cause?.code });
  }
  return { status: r.status, json: <T,>() => JSON.parse(text) as T };
}

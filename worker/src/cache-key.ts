/** Keep search text and coordinates out of Cache API request URLs.
 * The digest separates responses. It does not make the cached content anonymous.
 */
export async function cacheKeyFor(url: URL): Promise<Request> {
  const key = new URL(url);
  if (key.search) {
    const bytes = new TextEncoder().encode(key.search);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const id = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    key.search = "?variant=" + id;
  }
  return new Request(key, { method: "GET" });
}

// Wrap the same stream without changing the headers of the internal cache entry.
export function clientResponse(source: Response): Response {
  const response = new Response(source.body, source);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

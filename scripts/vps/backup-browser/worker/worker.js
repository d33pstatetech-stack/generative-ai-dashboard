/* Stable public front door for the backup browser.
 *
 * Cloudflare cannot host a DuckDNS hostname on this account (partial zone
 * signup and SaaS custom hostnames are both unavailable), so this Worker on
 * backup-browser.d33pstatetech.workers.dev proxies to the ephemeral
 * trycloudflare.com URL of the browser running on the Oracle VPS.
 *
 * The VPS posts its current upstream URL to the setter worker on a 2-minute
 * cron (authenticated with a shared token stored as a Worker secret). The
 * setter only writes to KV when the URL actually changed, so the heartbeat
 * costs ~zero KV writes (free tier: 1,000 writes/day; the old unconditional
 * PUT burned 720/day and triggered the 50% usage alert).
 * Cloudflare Access protects the public hostname; the upstream Basic Auth
 * credentials are stored as Worker secrets and added on every request.
 */

const SET_PATH = '/__set_upstream';

// In-memory upstream cache (per isolate, 60s TTL). Media browsing fires
// dozens of asset requests per page view and each one used to cost a KV
// read (free tier: 100,000/day; Dec 5 saw ~40k). The tunnel URL changes at
// most when cloudflared restarts, so a 60s stale window is harmless.
let cachedUpstream = null;
let cachedAt = 0;
const UPSTREAM_TTL_MS = 60_000;

async function readUpstream(env) {
  if (cachedUpstream && Date.now() - cachedAt < UPSTREAM_TTL_MS) {
    return cachedUpstream;
  }
  const url = (await env.UPSTREAM.get('url')) || null;
  if (url) {
    cachedUpstream = url;
    cachedAt = Date.now();
  }
  return url;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === SET_PATH) {
      const token = request.headers.get('X-Set-Token') || '';
      if (!env.SET_TOKEN || token !== env.SET_TOKEN) {
        return new Response('Forbidden', { status: 403 });
      }
      const upstream = url.searchParams.get('url') || '';
      if (!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com\/?$/.test(upstream)) {
        return new Response('Invalid upstream', { status: 400 });
      }
      // Same conditional-write rule as the setter worker: never burn a KV
      // write when the URL hasn't changed.
      const current = (await env.UPSTREAM.get('url')) || null;
      if (current === upstream) {
        return new Response('unchanged', { status: 200 });
      }
      await env.UPSTREAM.put('url', upstream);
      cachedUpstream = upstream;
      cachedAt = Date.now();
      return new Response('OK', { status: 200 });
    }

    const upstream = await readUpstream(env);
    if (!upstream) {
      return new Response('Upstream not configured', { status: 503 });
    }

    const target = new URL(request.url);
    target.host = new URL(upstream).host;
    target.protocol = 'https:';

    const headers = new Headers(request.headers);
    if (env.AUTH_USER && env.AUTH_PASS) {
      const basic = btoa(`${env.AUTH_USER}:${env.AUTH_PASS}`);
      headers.set('Authorization', `Basic ${basic}`);
    }
    // Hop-by-hop headers must not be forwarded.
    for (const h of ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'host']) {
      headers.delete(h);
    }

    try {
      const res = await fetch(target.toString(), {
        method: request.method,
        headers,
        body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
        redirect: 'manual',
      });
      const outHeaders = new Headers(res.headers);
      for (const h of ['content-encoding', 'transfer-encoding', 'connection']) {
        outHeaders.delete(h);
      }
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: outHeaders });
    } catch (e) {
      return new Response(`Upstream error: ${e.message}`, { status: 502 });
    }
  },
};

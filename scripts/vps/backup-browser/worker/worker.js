/* Stable public front door for the backup browser.
 *
 * Cloudflare cannot host a DuckDNS hostname on this account (partial zone
 * signup and SaaS custom hostnames are both unavailable), so this Worker on
 * backup-browser.d33pstatetech.workers.dev proxies to the ephemeral
 * trycloudflare.com URL of the browser running on the Oracle VPS.
 *
 * The VPS posts its current upstream URL to /__set_upstream once a minute
 * (cron), authenticated with a shared token stored as a Worker secret.
 * Cloudflare Access protects the public hostname; the upstream Basic Auth
 * credentials are stored as Worker secrets and added on every request.
 */

const SET_PATH = '/__set_upstream';

async function readUpstream(env) {
  return (await env.UPSTREAM.get('url')) || null;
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
      await env.UPSTREAM.put('url', upstream);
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

/* Internal-only endpoint: publish the current quick-tunnel URL into KV.
 * No Access app protects this worker; it is authenticated with SET_TOKEN.
 *
 * KV writes are the scarce resource here (free tier: 1,000/day, and the
 * 2-minute VPS heartbeat alone burned 720/day). So this endpoint only
 * writes when the URL actually changed — repeat heartbeats cost one KV
 * read (limit: 100,000/day) and zero writes.
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const token = request.headers.get('X-Set-Token') || '';
    if (!env.SET_TOKEN || token !== env.SET_TOKEN) {
      return new Response('Forbidden', { status: 403 });
    }
    const upstream = url.searchParams.get('url') || '';
    if (!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com\/?$/.test(upstream)) {
      return new Response('Invalid upstream', { status: 400 });
    }
    const current = (await env.UPSTREAM.get('url')) || null;
    if (current === upstream) {
      return new Response('unchanged', { status: 200 });
    }
    await env.UPSTREAM.put('url', upstream);
    return new Response('OK', { status: 200 });
  },
};

/* Internal-only endpoint: publish the current quick-tunnel URL into KV.
 * No Access app protects this worker; it is authenticated with SET_TOKEN.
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
    await env.UPSTREAM.put('url', upstream);
    return new Response('OK', { status: 200 });
  },
};

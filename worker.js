const ALLOWED_ORIGIN = 'https://savelife.rcstechworld.in';

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const headers = corsHeaders(origin);

    if (origin !== ALLOWED_ORIGIN) {
      return new Response(JSON.stringify({ success: false, error: 'Origin not allowed.' }), {
        status: 403,
        headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' }
      });
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ success: false, error: 'Method not allowed.' }), {
        status: 405,
        headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' }
      });
    }

    if (!env.APPS_SCRIPT_URL) {
      return new Response(JSON.stringify({ success: false, error: 'Worker is missing APPS_SCRIPT_URL configuration.' }), {
        status: 500,
        headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' }
      });
    }

    try {
      const body = await request.text();
      const upstream = await fetch(env.APPS_SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body,
        redirect: 'follow'
      });

      const responseText = await upstream.text();
      return new Response(responseText, {
        status: 200,
        headers: {
          ...headers,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        }
      });
    } catch (error) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Could not reach the Google Apps Script service. Check its Web App deployment.'
      }), {
        status: 502,
        headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' }
      });
    }
  }
};

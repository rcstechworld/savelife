
const ALLOWED_ORIGIN = 'https://savelife.rcstechworld.in';

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin':
      origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function jsonResponse(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...headers,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const headers = corsHeaders(origin);

    if (origin !== ALLOWED_ORIGIN) {
      return jsonResponse(
        { success: false, error: 'Origin not allowed.' },
        403,
        headers
      );
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== 'POST') {
      return jsonResponse(
        { success: false, error: 'Method not allowed.' },
        405,
        headers
      );
    }

    if (!env.APPS_SCRIPT_URL) {
      return jsonResponse(
        { success: false, error: 'APPS_SCRIPT_URL is missing in Worker settings.' },
        500,
        headers
      );
    }

    try {
      const body = await request.text();

      const upstream = await fetch(env.APPS_SCRIPT_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        body,
        redirect: 'follow'
      });

      const responseText = await upstream.text();

      let result;

      try {
        result = JSON.parse(responseText);
      } catch {
        console.error('Apps Script returned non-JSON response:', responseText.slice(0, 500));

        return jsonResponse(
          {
            success: false,
            error: 'Apps Script returned an invalid response. Check Web App deployment.'
          },
          502,
          headers
        );
      }

      if (!upstream.ok) {
        return jsonResponse(
          {
            success: false,
            error: result.error || `Apps Script HTTP error: ${upstream.status}`
          },
          502,
          headers
        );
      }

      return jsonResponse(result, 200, headers);

    } catch (error) {
      console.error('SaveLife Worker error:', error);

      return jsonResponse(
        {
          success: false,
          error: 'Could not connect to Google Apps Script. Check deployment and Worker configuration.'
        },
        502,
        headers
      );
    }
  }
};

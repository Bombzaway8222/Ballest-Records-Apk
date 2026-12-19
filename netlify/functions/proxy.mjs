const BASE_URL = 'https://ballestrecords.com';

export const handler = async (event) => {
  const rawPath = event.queryStringParameters?.path || '/';

  // Only allow relative paths on ballestrecords.com (prevent open proxy / SSRF)
  if (!rawPath.startsWith('/') || rawPath.startsWith('//') || rawPath.includes('://')) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Invalid upstream path' }),
    };
  }

  try {
    const upstream = await fetch(`${BASE_URL}${rawPath}`, {
      headers: {
        'User-Agent': 'BallestRecordsReader/1.0 (+https://ballestrecords.com/)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });

    const text = await upstream.text();
    return {
      statusCode: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'text/html; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=180',
      },
      body: text,
    };
  } catch (err) {
    return {
      statusCode: 502,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
      body: JSON.stringify({
        error: err instanceof Error ? err.message : 'Upstream fetch failed',
      }),
    };
  }
};

export const config = {
  rateLimit: {windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain']},
};

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const reply = (status, data = {}) => Response.json(data, {
  status, headers:{'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer'},
});

function httpsSite(value) {
  if (typeof value !== 'string' || value.length > 500) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export default async function briefingStatus(request) {
  const method = request.method;
  if (!['POST','PATCH','DELETE'].includes(method)) return reply(405);
  if (!request.body || !request.headers.get('content-type')?.startsWith('application/json')) return reply(415);
  let data;
  try {
    const decoder = new TextDecoder();
    let body = '';
    let length = 0;
    for await (const chunk of request.body) {
      length += chunk.byteLength;
      if (length > 2048) return reply(413);
      body += decoder.decode(chunk, {stream:true});
    }
    data = JSON.parse(body + decoder.decode());
    if (!data || typeof data !== 'object') return reply(400);
  } catch {
    return reply(400);
  }
  try {
    const {deleteBriefing, getBriefingStatus, updateBriefingStatus, verifyAdminToken} = await import('../../functions/index.mjs');
    if (method === 'POST') {
      if (typeof data.token !== 'string' || !tokenPattern.test(data.token)) return reply(404);
      const status = await getBriefingStatus(data.token, data.includeBriefing === true);
      return status ? reply(200, status) : reply(404);
    }
    const bearer = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!bearer) return reply(401);
    const auth = await verifyAdminToken(bearer).catch(() => null);
    if (!auth) return reply(401);
    const {id, status} = data;
    if (typeof id !== 'string' || !/^[A-Za-z0-9]{20}$/.test(id)) return reply(400);
    if (method === 'DELETE') {
      const result = await deleteBriefing(auth.uid, id);
      if (result?.forbidden) return reply(403);
      return result ? reply(200, result) : reply(404);
    }
    const siteUrl = status === 'ready' ? httpsSite(data.siteUrl) : '';
    if (!['received','building','ready'].includes(status)
        || (status === 'ready' && !siteUrl)) return reply(400);
    const updated = await updateBriefingStatus(auth.uid, id, status, siteUrl);
    if (updated?.forbidden) return reply(403);
    return updated ? reply(200, updated) : reply(404);
  } catch (error) {
    console.error('Falha no acompanhamento', error.code ?? error.name);
    return reply(503);
  }
}

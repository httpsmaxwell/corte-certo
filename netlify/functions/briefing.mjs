export const config = {
  path: '/.netlify/functions/briefing',
  rateLimit: { windowLimit: 8, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

function normalize(input) {
  const invalid = () => { throw new TypeError('Dados inválidos'); };
  const text = (value, max) => typeof value === 'string' && value.length <= max ? value.trim() : invalid();
  const list = (value, max) => Array.isArray(value) && value.length <= max ? value : invalid();
  const time = (value) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : invalid();
  const shopName = text(input.shopName, 60);
  const whatsapp = text(input.whatsapp, 11);
  const mapsLink = text(input.mapsLink, 500);
  if (!shopName || !/^\d{10,11}$/.test(whatsapp) || (mapsLink && !/^https?:\/\/\S+$/i.test(mapsLink))) invalid();
  const hours = list(input.hours, 7).map(({day,open,close}) => {
    if (!['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].includes(day) || time(open) >= time(close)) invalid();
    return {day,open,close};
  });
  if (!hours.length || new Set(hours.map(({day}) => day)).size !== hours.length) invalid();
  const services = list(input.services, 30).map(({name,price,duration}) => {
    name = text(name, 100);
    if (!name || price === '' || duration === '' || !Number.isFinite(Number(price)) || Number(price) < 0
        || !Number.isInteger(Number(duration)) || Number(duration) < 5 || Number(duration) > 1440) invalid();
    return {name,price:Number(price),duration:Number(duration)};
  });
  if (!services.length) invalid();
  const lunch = input.lunch === null ? null : {start:time(input.lunch.start),end:time(input.lunch.end)};
  if (lunch && lunch.start >= lunch.end) invalid();
  return {
    shopName, whatsapp, mapsLink, services, hours, lunch,
    slogan:text(input.slogan,80), theme:text(input.theme,30), ownerName:text(input.ownerName,40),
    instagram:text(input.instagram,100), address:text(input.address,300), approval:text(input.approval,30),
    preferredSlug:text(input.preferredSlug,100), barbers:text(input.barbers,500), extras:text(input.extras,3000),
    amenities:list(input.amenities,20).map((item) => text(item,80)),
    hasLogo:input.hasLogo === true, photoCount:Number.isInteger(input.photoCount) && input.photoCount >= 0 && input.photoCount <= 4 ? input.photoCount : 0,
  };
}

export default async function briefing(request) {
  if (request.method !== 'POST') return new Response(null, {status:405, headers:{Allow:'POST'}});
  if (!request.body || !request.headers.get('content-type')?.startsWith('application/json')) {
    return new Response(null, {status:415});
  }
  let data;
  try {
    const decoder = new TextDecoder();
    let length = 0;
    let body = '';
    for await (const chunk of request.body) {
      length += chunk.byteLength;
      if (length > 16000) return new Response(null, {status:413});
      body += decoder.decode(chunk, {stream:true});
    }
    data = normalize(JSON.parse(body + decoder.decode()));
  } catch {
    return new Response(null, {status:400});
  }
  try {
    const {createBriefing} = await import('../../functions/index.mjs');
    const token = await createBriefing(data);
    return Response.json({token}, {status:201, headers:{'Cache-Control':'no-store'}});
  } catch (error) {
    console.error('Falha ao guardar cadastro', error.code ?? error.name);
    return new Response(null, {status:503});
  }
}

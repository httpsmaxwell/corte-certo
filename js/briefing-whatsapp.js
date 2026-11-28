export const corteCertoPhone = '5592995252646';

export function whatsappLink(phone, {greeting, details = [], links = [], closing}) {
  const block = ([title, rows]) => {
    const lines = rows
      .filter(([, value]) => typeof value === 'string' && value.trim())
      .map(([label, value]) => `${label}: ${value.trim()}`);
    return lines.length ? [title && `*${title}*`, ...lines].filter(Boolean).join('\n') : '';
  };
  const message = [greeting, ...details.map(block), block(['', links]), closing]
    .filter(Boolean).join('\n\n');
  const text = message.replace(/[\uD800-\uDFFF]/gu, '\uFFFD');
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

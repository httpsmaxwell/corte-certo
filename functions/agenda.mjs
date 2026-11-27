export const TIME_ZONE = 'America/Manaus';
const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const localDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

function record(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function dateEpoch(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const epoch = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(epoch) && new Date(epoch).toISOString().slice(0, 10) === value
    ? epoch : NaN;
}

function minuteOfDay(value) {
  if (value === '24:00') return 1440;
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

function intervals(value) {
  requireValid(Array.isArray(value) && value.length <= 24, 'Informe até 24 períodos por dia.');
  const sorted = value.map((interval) => {
    requireValid(Array.isArray(interval) && interval.length === 2, 'Informe início e fim de cada período.');
    requireValid(minuteOfDay(interval[0]) < minuteOfDay(interval[1]), 'Período inválido. Use HH:MM e início anterior ao fim.');
    return [...interval];
  }).sort((a, b) => minuteOfDay(a[0]) - minuteOfDay(b[0]));
  for (let i = 1; i < sorted.length; i += 1) {
    requireValid(minuteOfDay(sorted[i - 1][1]) <= minuteOfDay(sorted[i][0]), 'Os períodos do dia se sobrepõem.');
  }
  return sorted;
}

function identity(item, seen) {
  requireValid(record(item) && typeof item.id === 'string' && /^[\w-]{1,80}$/.test(item.id) && item.id !== 'any', 'Identificador inválido.');
  requireValid(!seen.has(item.id), 'Há identificadores repetidos na agenda.');
  requireValid(typeof item.name === 'string' && item.name.trim() && item.name.trim().length <= 120, 'Informe um nome de até 120 caracteres.');
  seen.add(item.id);
  return { id: item.id, name: item.name.trim() };
}

export function normalizeAgenda(value) {
  requireValid(record(value), 'Informe a configuração da agenda.');
  requireValid(value.timezone === undefined || value.timezone === TIME_ZONE, 'A agenda usa o fuso de Manaus.');
  const stepMinutes = value.stepMinutes ?? 15;
  const capacity = value.capacity ?? 1;
  requireValid(Number.isInteger(capacity) && capacity >= 1 && capacity <= 20, 'Escolha de 1 a 20 atendimentos simultâneos.');
  requireValid(Number.isInteger(stepMinutes) && stepMinutes >= 5 && stepMinutes <= 120, 'Use um intervalo de 5 a 120 minutos entre horários.');
  requireValid(Array.isArray(value.services) && value.services.length <= 50, 'Informe até 50 serviços.');
  requireValid(Array.isArray(value.barbers) && value.barbers.length <= 30, 'Informe até 30 profissionais.');

  const serviceIds = new Set();
  const barberIds = new Set();
  const services = value.services.map((service) => {
    const entry = identity(service, serviceIds);
    requireValid(Number.isInteger(service.duration) && service.duration >= 5 && service.duration <= 480, 'Informe uma duração de 5 a 480 minutos.');
    return { ...entry, duration: service.duration };
  });
  const barbers = value.barbers.map((barber) => {
    const entry = identity(barber, barberIds);
    requireValid(Array.isArray(barber.serviceIds) && barber.serviceIds.length <= serviceIds.size
      && new Set(barber.serviceIds).size === barber.serviceIds.length
      && barber.serviceIds.every((id) => serviceIds.has(id)), 'Associe apenas serviços cadastrados ao profissional.');
    const weekly = barber.weekly ?? {};
    const exceptions = barber.exceptions ?? {};
    requireValid(record(weekly) && Object.keys(weekly).every((day) => /^[0-6]$/.test(day)), 'Use os dias da semana de 0 (domingo) a 6 (sábado).');
    requireValid(record(exceptions) && Object.keys(exceptions).length <= 366
      && Object.keys(exceptions).every((date) => Number.isFinite(dateEpoch(date))), 'Use datas válidas no formato AAAA-MM-DD nas exceções.');
    return {
      ...entry,
      serviceIds: [...barber.serviceIds],
      weekly: Object.fromEntries(Object.entries(weekly).map(([day, periods]) => [day, intervals(periods)])),
      exceptions: Object.fromEntries(Object.entries(exceptions).map(([day, periods]) => [day, intervals(periods)])),
    };
  });
  return { timezone: TIME_ZONE, stepMinutes, capacity, services, barbers };
}

export function hasCapacity(start, end, bookings, capacity = 1) {
  const events = [];
  for (const booking of bookings) {
    if (!overlaps(start, end, booking.start, booking.end)) continue;
    events.push([Math.max(start, booking.start), 1], [Math.min(end, booking.end), -1]);
  }
  events.sort(([at, change], [other, otherChange]) => at - other || change - otherChange);
  let occupied = 0;
  for (const [, change] of events) {
    occupied += change;
    if (occupied >= capacity) return false;
  }
  return true;
}

export function overlaps(start, end, otherStart, otherEnd) {
  return start < otherEnd && otherStart < end;
}

export function todayInManaus(now = Date.now()) {
  const parts = Object.fromEntries(localDate.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function listSlots(agenda, { date, serviceId, barberId, bookings = [], now = Date.now() }) {
  const day = dateEpoch(date);
  const service = agenda.services.find(({ id }) => id === serviceId);
  if (!Number.isFinite(day) || !service) return [];
  const today = dateEpoch(todayInManaus(now));
  if (day < today || day > today + 90 * DAY) return [];

  // The scheduling horizon covers modern dates, when Manaus uses UTC−04:00.
  const midnight = day + 240 * MINUTE;
  const weekday = new Date(day).getUTCDay();
  const slots = [];
  for (const barber of agenda.barbers) {
    if (!barber.serviceIds.includes(serviceId) || (barberId && barberId !== 'any' && barber.id !== barberId)) continue;
    const reserved = bookings.filter((booking) => booking.barberId === barber.id);
    const hours = barber.exceptions[date] ?? barber.weekly[weekday] ?? [];
    for (const [open, close] of hours) {
      const lastStart = minuteOfDay(close) - service.duration;
      for (let minute = minuteOfDay(open); minute <= lastStart; minute += agenda.stepMinutes) {
        const start = midnight + minute * MINUTE;
        const end = start + service.duration * MINUTE;
        if (start <= now || reserved.some((booking) => overlaps(start, end, booking.start, booking.end))) continue;
        const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
        slots.push({ barberId: barber.id, time, start, end });
      }
    }
  }
  return slots.sort((a, b) => a.start - b.start || a.barberId.localeCompare(b.barberId));
}

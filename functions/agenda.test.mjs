import assert from 'node:assert/strict';
import test from 'node:test';
import { listSlots, normalizeAgenda, todayInManaus } from './agenda.mjs';

const now = Date.parse('2026-11-26T12:00:00Z');
const date = '2026-11-26';
const serviceId = 'corte';
const settings = {
  services: [{ id: serviceId, name: 'Corte', duration: 45 }],
  barbers: [
    { id: 'ana', name: 'Ana', serviceIds: [serviceId], weekly: {
      4: [['09:00', '10:00'], ['11:00', '12:00']],
    } },
    { id: 'bia', name: 'Bia', serviceIds: [serviceId], weekly: {
      4: [['09:00', '09:45']],
    }, exceptions: { '2026-11-26': [] } },
  ],
};

test('respeita as pausas, duração e folga por exceção', () => {
  const slots = listSlots(normalizeAgenda(settings), { date, serviceId, now });
  assert.deepEqual(slots.map(({ time }) => time), ['09:00', '09:15', '11:00', '11:15']);
  assert.ok(slots.every(({ barberId }) => barberId === 'ana'));
  assert.equal(slots[0].start, Date.parse('2026-11-26T13:00:00Z'));
});

test('intervalo reservado remove sobreposições pelo profissional e permite o horário adjacente', () => {
  const agenda = normalizeAgenda(settings);
  const slots = listSlots(agenda, { date, serviceId, now, bookings: [
    { barberId: 'ana', start: Date.parse('2026-11-26T13:45:00Z'), end: Date.parse('2026-11-26T15:00:00Z') },
    { barberId: 'bia', start: Date.parse('2026-11-26T15:00:00Z'), end: Date.parse('2026-11-26T16:00:00Z') },
  ] });
  assert.deepEqual(slots.map(({ time }) => time), ['09:00', '11:00', '11:15']);
});

test('valida duração, referências e datas impossíveis', () => {
  assert.throws(() => normalizeAgenda({ ...settings, services: [{ ...settings.services[0], duration: 0 }] }));
  assert.throws(() => normalizeAgenda({ ...settings, services: [] }));
  assert.throws(() => normalizeAgenda({ ...settings, barbers: [
    { ...settings.barbers[0], exceptions: { '2026-02-30': [] } },
  ] }));
});

test('calcula o dia em Manaus e rejeita horários passados e datas inválidas', () => {
  assert.equal(todayInManaus(Date.parse('2026-11-26T03:59:59Z')), '2026-11-25');
  const agenda = normalizeAgenda(settings);
  const slots = listSlots(agenda, { date, serviceId, now: Date.parse('2026-11-26T13:00:00Z') });
  assert.deepEqual(slots.map(({ time }) => time), ['09:15', '11:00', '11:15']);
  assert.deepEqual(listSlots(agenda, { date: '2026-02-30', serviceId, now }), []);
});

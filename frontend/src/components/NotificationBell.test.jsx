// Campana de notificaciones: sin canal en vivo (Vercel) consulta cada pocos segundos y avisa a las demás pantallas.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { usuarioFijo } = vi.hoisted(() => ({ usuarioFijo: { id: 1 } }));

vi.mock('../api/axios', () => ({ default: { get: vi.fn(), put: vi.fn(), delete: vi.fn(), defaults: { baseURL: '/api' } } }));
vi.mock('../api/session', () => ({ getToken: () => 'token-de-prueba' }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ usuario: usuarioFijo }) }));
vi.mock('../utils/log', () => ({ logError: vi.fn() }));
import api from '../api/axios';
import NotificationBell from './NotificationBell';

const notificacion = (id) => ({ id, mensaje: `Aviso ${id}`, leida: 0, tipo: 'solicitud', creado_en: new Date().toISOString() });

const avanzar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('NotificationBell sin avisos en vivo', () => {
  let nuevas;
  const alNueva = () => { nuevas += 1; };

  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    nuevas = 0;
    window.addEventListener('notificacion_nueva', alNueva);
    api.get.mockReset();
    // El servidor de Vercel responde 503 al canal en vivo.
    globalThis.fetch = vi.fn().mockResolvedValue({ status: 503, ok: false, body: null });
  });

  afterEach(() => {
    window.removeEventListener('notificacion_nueva', alNueva);
    vi.useRealTimers();
  });

  const montar = () => render(<MemoryRouter><NotificationBell /></MemoryRouter>);

  it('avisa a las demás pantallas cuando la consulta periódica trae una notificación nueva', async () => {
    api.get.mockResolvedValueOnce({ data: [notificacion(1)] });
    api.get.mockResolvedValue({ data: [notificacion(2), notificacion(1)] });
    montar();
    await avanzar(0);
    expect(nuevas).toBe(0); // la primera carga no cuenta como "nueva"
    await avanzar(10000);
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(nuevas).toBe(1);
  });

  it('no avisa si la lista no cambió', async () => {
    api.get.mockResolvedValue({ data: [notificacion(1)] });
    montar();
    await avanzar(0);
    await avanzar(30000);
    expect(api.get.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(nuevas).toBe(0);
  });

  it('no reintenta el canal en vivo cuando el servidor lo tiene apagado (503)', async () => {
    api.get.mockResolvedValue({ data: [] });
    montar();
    await avanzar(0);
    await avanzar(120000);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });
});

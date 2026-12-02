// Captcha "No soy un robot" (reCAPTCHA v2): dibuja la casilla con la clave del sitio y entrega la constancia.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import Captcha from './Captcha';
import { captchaActivo } from '../utils/captcha';

describe('Captcha', () => {
  beforeEach(() => {
    window.grecaptcha = { ready: (cb) => cb(), render: vi.fn(() => 7), reset: vi.fn() };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete window.grecaptcha;
  });

  it('sin clave del sitio no dibuja nada (desarrollo y pruebas)', async () => {
    vi.stubEnv('VITE_RECAPTCHA_SITE_KEY', '');
    const { container } = render(<Captcha onChange={() => {}} />);
    expect(captchaActivo()).toBe(false);
    expect(container.firstChild).toBeNull();
    expect(window.grecaptcha.render).not.toHaveBeenCalled();
  });

  it('con clave del sitio dibuja la casilla y entrega la constancia al resolverla', async () => {
    vi.stubEnv('VITE_RECAPTCHA_SITE_KEY', 'clave-del-sitio-de-prueba');
    const alCambiar = vi.fn();
    render(<Captcha onChange={alCambiar} />);
    await waitFor(() => expect(window.grecaptcha.render).toHaveBeenCalledTimes(1));
    const opciones = window.grecaptcha.render.mock.calls[0][1];
    expect(opciones.sitekey).toBe('clave-del-sitio-de-prueba');

    opciones.callback('constancia-de-google');
    expect(alCambiar).toHaveBeenLastCalledWith('constancia-de-google');

    // Si la constancia vence o falla, el formulario vuelve a exigir la casilla.
    opciones['expired-callback']();
    expect(alCambiar).toHaveBeenLastCalledWith('');
    opciones['error-callback']();
    expect(alCambiar).toHaveBeenLastCalledWith('');
  });
});

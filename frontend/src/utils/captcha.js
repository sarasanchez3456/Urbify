// Clave del SITIO de Google reCAPTCHA v2 (pública). Viene de VITE_RECAPTCHA_SITE_KEY (ver frontend/.env.production).
// Se lee al usarla, no al cargar el módulo, para que las pruebas puedan cambiarla. Sin clave no se pide el captcha.
export const claveCaptcha = () => import.meta.env.VITE_RECAPTCHA_SITE_KEY || '';
export const captchaActivo = () => Boolean(claveCaptcha());

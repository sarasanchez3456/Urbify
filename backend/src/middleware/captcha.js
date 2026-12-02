// Captcha "No soy un robot" (Google reCAPTCHA v2) para los formularios de registro e inicio de sesión. La página manda la constancia que le dio Google en el campo `captcha` del cuerpo y aquí se le pregunta a
// Google si es válida, usando la clave secreta (RECAPTCHA_SECRET_KEY, solo en el servidor).
//
// - Sin RECAPTCHA_SECRET_KEY el captcha queda desactivado (desarrollo local y pruebas automáticas).
// - La comprobación se hace aquí y no solo en la página: quien llama a la API directamente se salta cualquier cuadro.
// - Si Google no responde, se rechaza (503) en vez de dejar pasar: es más seguro que abrir la puerta por un fallo.
const config = require('../config/env');

const URL_VERIFICACION = 'https://www.google.com/recaptcha/api/siteverify';
const TIEMPO_MAXIMO_MS = 5000;

function crearVerificadorCaptcha({ secreto, enviar, tiempoMaximoMs = TIEMPO_MAXIMO_MS } = {}) {
  return async (req, res, next) => {
    if (!secreto) return next();

    const constancia = req.body && req.body.captcha;
    if (typeof constancia !== 'string' || constancia.trim() === '') {
      return res.status(400).json({ error: 'Confirma que no eres un robot' });
    }

    try {
      const peticion = enviar || globalThis.fetch;
      const respuesta = await peticion(URL_VERIFICACION, {
        method: 'POST',
        body: new URLSearchParams({ secret: secreto, response: constancia }),
        signal: globalThis.AbortSignal.timeout(tiempoMaximoMs),
      });
      const datos = await respuesta.json();
      if (!datos || datos.success !== true) {
        return res.status(400).json({ error: 'La verificación "No soy un robot" falló o venció. Inténtalo de nuevo' });
      }
      // La constancia ya cumplió su función: no debe llegar a los controladores.
      delete req.body.captcha;
      return next();
    } catch (err) {
      console.error('No se pudo comprobar el captcha:', err.message);
      return res.status(503).json({ error: 'No pudimos comprobar la verificación "No soy un robot". Inténtalo de nuevo en un momento' });
    }
  };
}

module.exports = {
  verificarCaptcha: crearVerificadorCaptcha({ secreto: config.recaptchaSecret }),
  crearVerificadorCaptcha,
};

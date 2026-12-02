import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { claveCaptcha, captchaActivo } from '../utils/captcha';

// Captcha "No soy un robot" (Google reCAPTCHA v2) para el registro y el inicio de sesión.
// La clave del SITIO es pública (VITE_RECAPTCHA_SITE_KEY, ver .env.production). Sin ella no se dibuja nada y los
// formularios funcionan como antes (desarrollo local y pruebas). La clave SECRETA vive solo en la API.
//
// Se carga el script de Google a mano en vez de usar una librería: así no se agrega ninguna dependencia nueva.

const URL_SCRIPT = 'https://www.google.com/recaptcha/api.js?render=explicit&hl=es-419';
let promesaScript = null;

function cargarScript() {
  if (window.grecaptcha && window.grecaptcha.render) return Promise.resolve(window.grecaptcha);
  if (!promesaScript) {
    promesaScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = URL_SCRIPT;
      script.async = true;
      script.defer = true;
      script.onload = () => window.grecaptcha.ready(() => resolve(window.grecaptcha));
      script.onerror = () => { promesaScript = null; reject(new Error('No se pudo cargar el captcha')); };
      document.head.appendChild(script);
    });
  }
  return promesaScript;
}

// `onChange(constancia)` recibe la constancia de Google al resolver el desafío, y '' cuando vence o falla.
// Por ref expone `reiniciar()`: cada constancia sirve una sola vez, así que hay que pedir otra tras cada envío.
const Captcha = forwardRef(function Captcha({ onChange }, ref) {
  const contenedor = useRef(null);
  const idWidget = useRef(null);
  const alCambiar = useRef(onChange);
  const [fallo, setFallo] = useState(false);

  useEffect(() => { alCambiar.current = onChange; }, [onChange]);

  useImperativeHandle(ref, () => ({
    reiniciar() {
      if (idWidget.current !== null && window.grecaptcha) window.grecaptcha.reset(idWidget.current);
      if (alCambiar.current) alCambiar.current('');
    },
  }), []);

  useEffect(() => {
    if (!captchaActivo()) return undefined;
    let cancelado = false;
    cargarScript()
      .then((grecaptcha) => {
        if (cancelado || !contenedor.current || idWidget.current !== null) return;
        idWidget.current = grecaptcha.render(contenedor.current, {
          sitekey: claveCaptcha(),
          callback: (constancia) => alCambiar.current && alCambiar.current(constancia),
          'expired-callback': () => alCambiar.current && alCambiar.current(''),
          'error-callback': () => alCambiar.current && alCambiar.current(''),
        });
      })
      .catch(() => { if (!cancelado) setFallo(true); });
    return () => { cancelado = true; };
  }, []);

  if (!captchaActivo()) return null;
  return (
    <div className="auth-captcha">
      <div ref={contenedor} />
      {fallo && (
        <p className="auth-captcha-error" role="alert">
          No pudimos cargar la verificación &quot;No soy un robot&quot;. Revisa tu conexión y recarga la página.
        </p>
      )}
    </div>
  );
});

export default Captcha;

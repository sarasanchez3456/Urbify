// Captcha "No soy un robot" (reCAPTCHA v2): el middleware pregunta a Google y rechaza lo que no sea válido.
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'secreto-de-pruebas-unitarias-con-32-caracteres-o-mas';
const { crearVerificadorCaptcha } = require('../../src/middleware/captcha');

// Ejecuta el middleware con una petición y respuesta falsas y devuelve qué pasó.
async function ejecutar(verificador, body) {
  const resultado = { siguio: false, estado: null, cuerpo: null };
  const req = { body };
  const res = {
    status(codigo) { resultado.estado = codigo; return this; },
    json(cuerpo) { resultado.cuerpo = cuerpo; return this; },
  };
  await verificador(req, res, () => { resultado.siguio = true; });
  return { ...resultado, req };
}

const respuestaDeGoogle = (datos) => async () => ({ json: async () => datos });

test('captcha: sin clave secreta queda desactivado y deja pasar', async () => {
  const verificador = crearVerificadorCaptcha({ secreto: '', enviar: async () => { throw new Error('no debe llamar a Google'); } });
  const r = await ejecutar(verificador, { correo: 'a@b.co' });
  assert.equal(r.siguio, true);
});

test('captcha: con clave secreta y sin constancia responde 400', async () => {
  const verificador = crearVerificadorCaptcha({ secreto: 'secreta', enviar: async () => { throw new Error('no debe llamar a Google'); } });
  for (const body of [{}, { captcha: '' }, { captcha: '   ' }, { captcha: 123 }, { captcha: null }]) {
    const r = await ejecutar(verificador, body);
    assert.equal(r.siguio, false);
    assert.equal(r.estado, 400);
    assert.match(r.cuerpo.error, /no eres un robot/i);
  }
});

test('captcha: constancia válida pasa y se quita del cuerpo', async () => {
  let llamada = null;
  const enviar = async (url, opciones) => { llamada = { url, opciones }; return { json: async () => ({ success: true }) }; };
  const verificador = crearVerificadorCaptcha({ secreto: 'secreta', enviar });
  const r = await ejecutar(verificador, { correo: 'a@b.co', captcha: 'constancia-buena' });
  assert.equal(r.siguio, true);
  assert.equal(r.req.body.captcha, undefined, 'la constancia no debe llegar al controlador');
  assert.equal(r.req.body.correo, 'a@b.co');
  assert.equal(llamada.url, 'https://www.google.com/recaptcha/api/siteverify');
  assert.equal(llamada.opciones.method, 'POST');
  assert.equal(llamada.opciones.body.get('secret'), 'secreta');
  assert.equal(llamada.opciones.body.get('response'), 'constancia-buena');
});

test('captcha: constancia rechazada por Google responde 400', async () => {
  const verificador = crearVerificadorCaptcha({ secreto: 'secreta', enviar: respuestaDeGoogle({ success: false, 'error-codes': ['timeout-or-duplicate'] }) });
  const r = await ejecutar(verificador, { captcha: 'vencida' });
  assert.equal(r.siguio, false);
  assert.equal(r.estado, 400);
  assert.match(r.cuerpo.error, /falló o venció/i);
});

test('captcha: si Google no responde se rechaza con 503 (no se deja pasar)', async () => {
  const silencio = console.error;
  console.error = () => {};
  try {
    const verificador = crearVerificadorCaptcha({ secreto: 'secreta', enviar: async () => { throw new Error('sin red'); } });
    const r = await ejecutar(verificador, { captcha: 'cualquiera' });
    assert.equal(r.siguio, false);
    assert.equal(r.estado, 503);
  } finally {
    console.error = silencio;
  }
});

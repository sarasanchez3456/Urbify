const router = require('express').Router();
const authController = require('../controllers/auth.controller');
const { authenticate, authorize } = require('../middleware/auth');
const {
  registroLimiter, loginLimiters, olvidoLimiters, restablecerLimiters, limitadoresVerificacion, limitadoresEnvioCodigo,
  cambioModoLimiter, serProveedorLimiter, eliminarCuentaLimiter,
} = require('../middleware/rateLimit');
const { validarBody, idParams } = require('../middleware/validate');
const { verificarCaptcha } = require('../middleware/captcha');

idParams(router, 'id');

// El captcha va después de los límites de peticiones (para no consultar a Google por peticiones ya bloqueadas) y antes
// de la validación y del controlador.
router.post('/registro', registroLimiter, ...limitadoresEnvioCodigo, verificarCaptcha, validarBody('registro'), authController.registrar);
router.post('/verificar-correo', ...limitadoresVerificacion, validarBody('verificarCorreo'), authController.verificarCorreo);
router.post('/reenviar-codigo', ...limitadoresEnvioCodigo, validarBody('reenviarCodigo'), authController.reenviarCodigo);
router.post('/login', ...loginLimiters, verificarCaptcha, validarBody('login'), authController.login);
router.post('/logout', authenticate, authController.logout);
router.post('/olvido-contrasena', ...olvidoLimiters, validarBody('olvidoContrasena'), authController.olvidoContrasena);
router.post('/restablecer-contrasena', ...restablecerLimiters, validarBody('restablecerContrasena'), authController.restablecerContrasena);
router.post('/ser-proveedor', authenticate, serProveedorLimiter, validarBody('serProveedor'), authController.serProveedor);
router.post('/cambiar-modo', authenticate, cambioModoLimiter, validarBody('cambiarModo'), authController.cambiarModo);
router.get('/perfil', authenticate, authController.perfil);
router.put('/perfil', authenticate, validarBody('perfil'), authController.actualizarPerfil);
router.delete('/perfil', authenticate, eliminarCuentaLimiter, validarBody('eliminarCuenta'), authController.eliminarMiCuenta);
router.get('/', authenticate, authorize('admin'), authController.listarUsuarios);
router.get('/:id', authenticate, authorize('admin'), authController.usuarioPorId);
router.delete('/:id', authenticate, authorize('admin'), authController.eliminarUsuario);

module.exports = router;

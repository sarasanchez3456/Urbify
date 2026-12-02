import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  User, Lock, Mail, Phone, MapPin, Wrench, ArrowRight, LogIn, UserPlus,
  Zap, Shield, Star, ChevronRight,
} from 'lucide-react';
import RecuperarContrasena from '../components/RecuperarContrasena';
import VerificarCorreo from '../components/VerificarCorreo';
import CampoDireccion from '../components/CampoDireccion';
import Captcha from '../components/Captcha';
import { captchaActivo } from '../utils/captcha';
import './Auth.css';

export default function Auth() {
  const location = useLocation();
  const navigate = useNavigate();
  const { login, registrar, usuario } = useAuth();

  // Con la sesión iniciada (también si se inicia en otra pestaña) no tiene sentido mostrar el formulario.
  useEffect(() => {
    if (usuario) navigate(usuario.rol === 'admin' ? '/admin' : '/dashboard', { replace: true });
  }, [usuario, navigate]);

  const isRegisterPath = location.pathname === '/registro';
  const [isRegister, setIsRegister] = useState(isRegisterPath);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [bloqueado, setBloqueado] = useState(false);
  const [minutosRestantes, setMinutosRestantes] = useState(0);
  // Texto del 429 tal como lo envía la API: distingue "desde esta red" de "esta cuenta".
  const [mensajeBloqueo, setMensajeBloqueo] = useState('');
  const [recuperando, setRecuperando] = useState(false); // true = se muestra "¿Olvidaste tu contraseña?"
  // { correo, desdeLogin }: se muestra la pantalla del código de verificación. `desdeLogin` = la cuenta ya existía sin
  // verificar (se pide un código nuevo al abrir); si no, el código ya se envió al registrarse.
  const [verificacion, setVerificacion] = useState(null);
  const bloqueadoRef = useRef();

  const [loginCorreo, setLoginCorreo] = useState('');
  const [loginContrasena, setLoginContrasena] = useState('');

  // Captcha "No soy un robot": constancia de Google de cada formulario. Cada una sirve una sola vez, así que el cuadro
  // se reinicia tras cada envío. Sin clave del sitio configurada no se pide (captchaActivo() es false).
  const [captchaLogin, setCaptchaLogin] = useState('');
  const [captchaRegistro, setCaptchaRegistro] = useState('');
  const captchaLoginRef = useRef(null);
  const captchaRegistroRef = useRef(null);

  const [regForm, setRegForm] = useState({
    nombre: '',
    apellido: '',
    correo: '',
    contrasena: '',
    telefono: '',
    direccion: '',
    rol: 'cliente',
    oficio: '',
  });

  useEffect(() => {
    setIsRegister(isRegisterPath);
    setError('');
    setBloqueado(false);
    setRecuperando(false);
    setVerificacion(null);
  }, [isRegisterPath]);

  useEffect(() => {
    if (!bloqueado || minutosRestantes <= 0) return;
    bloqueadoRef.current = setInterval(() => {
      setMinutosRestantes((prev) => {
        if (prev <= 1) {
          clearInterval(bloqueadoRef.current);
          setBloqueado(false);
          return 0;
        }
        return prev - 1;
      });
    }, 60000);
    return () => clearInterval(bloqueadoRef.current);
  }, [bloqueado, minutosRestantes]);

  const handleToggle = () => {
    const next = !isRegister;
    setIsRegister(next);
    setError('');
    setBloqueado(false);
    setRecuperando(false);
    navigate(next ? '/registro' : '/login', { replace: true });
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setBloqueado(false);
    if (captchaActivo() && !captchaLogin) {
      setError('Confirma que no eres un robot marcando la casilla.');
      return;
    }
    setCargando(true);
    try {
      const user = captchaActivo()
        ? await login(loginCorreo, loginContrasena, captchaLogin)
        : await login(loginCorreo, loginContrasena);
      navigate(user.rol === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      const data = err.response?.data;
      // Contraseña correcta pero el correo nunca se verificó: se pasa a la pantalla del código.
      if (err.response?.status === 403 && data?.codigo === 'correo_no_verificado') {
        setVerificacion({ correo: data.correo || loginCorreo.trim(), desdeLogin: true });
        return;
      }
      if (data?.bloqueado) {
        setBloqueado(true);
        setMensajeBloqueo(data.error || '');
        setMinutosRestantes(data.minutos_restantes || 15);
      }
      setError(data?.error || 'Error al iniciar sesión');
    } finally {
      captchaLoginRef.current?.reiniciar();
      setCargando(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    if (regForm.rol === 'proveedor' && (!regForm.direccion.trim() || regForm.latitud == null)) {
      setError('Como profesional debes escribir tu dirección (calle, barrio y ciudad) y elegirla de la lista, para que los clientes cercanos te encuentren en el mapa.');
      return;
    }
    if (captchaActivo() && !captchaRegistro) {
      setError('Confirma que no eres un robot marcando la casilla.');
      return;
    }
    setCargando(true);
    try {
      const datos = await registrar(captchaActivo() ? { ...regForm, captcha: captchaRegistro } : regForm);
      // No hay sesión todavía: se pide el código que llegó al correo.
      setVerificacion({ correo: datos.correo || regForm.correo.trim().toLowerCase(), desdeLogin: false });
    } catch (err) {
      setError(err.response?.data?.error || 'Error al registrarse');
    } finally {
      captchaRegistroRef.current?.reiniciar();
      setCargando(false);
    }
  };

  const handleRegChange = (e) => {
    setRegForm({ ...regForm, [e.target.name]: e.target.value });
  };

  return (
    <div className="auth-page">
      <div className="auth-container">

        {/* ── LEFT PANEL (decorative) ── */}
        <div className="auth-panel-left">
          <div className="auth-panel-bg" />
          <div className="auth-panel-content">
            <div className="auth-brand" onClick={() => navigate('/')}>URBIFY</div>
            <div className="auth-panel-body">
              <h1 className="auth-panel-title">
                {isRegister ? 'Únete a la comunidad' : 'Bienvenido de nuevo'}
              </h1>
              <p className="auth-panel-desc">
                {isRegister
                  ? 'Miles de profesionales y clientes ya confían en Urbify para conectar servicios urbanos.'
                  : 'Tu hogar merece lo mejor. Accede y encuentra profesionales calificados cerca de ti.'}
              </p>
              <div className="auth-features">
                <div className="auth-feature">
                  <div className="auth-feature-icon"><Shield size={18} /></div>
                  <div>
                    <span className="auth-feature-title">Profesionales calificados</span>
                    <span className="auth-feature-desc">Calificaciones reales de otros clientes</span>
                  </div>
                </div>
                <div className="auth-feature">
                  <div className="auth-feature-icon"><Zap size={18} /></div>
                  <div>
                    <span className="auth-feature-title">Respuesta inmediata</span>
                    <span className="auth-feature-desc">Solicita y agenda en minutos</span>
                  </div>
                </div>
                <div className="auth-feature">
                  <div className="auth-feature-icon"><Star size={18} /></div>
                  <div>
                    <span className="auth-feature-title">Calificaciones reales</span>
                    <span className="auth-feature-desc">Reseñas de la comunidad Urbify</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="auth-panel-footer">
              © 2026 Urbify · Servicios Urbanos
            </div>
          </div>
        </div>

        {/* ── RIGHT PANEL (form) ── */}
        <div className="auth-panel-right">
          <div className="auth-form-wrapper">

            {!recuperando && !verificacion && (
            <>
            {/* Tab switch */}
            <div className="auth-tab-bar">
              <button
                type="button"
                className={`auth-tab ${!isRegister ? 'active' : ''}`}
                onClick={() => isRegister && handleToggle()}
              >
                <LogIn size={16} />
                Iniciar Sesión
              </button>
              <button
                type="button"
                className={`auth-tab ${isRegister ? 'active' : ''}`}
                onClick={() => !isRegister && handleToggle()}
              >
                <UserPlus size={16} />
                Registrarse
              </button>
            </div>

            {/* Header */}
            <div className="auth-form-header">
              <h2>{isRegister ? 'Crear Cuenta' : 'Iniciar Sesión'}</h2>
              <p>{isRegister ? 'Completa tus datos para comenzar' : 'Ingresa con tu correo y contraseña'}</p>
            </div>

            {/* Error / blocked */}
            {bloqueado && !isRegister ? (
              <div className="auth-alert auth-alert-blocked">
                <svg aria-hidden="true" fill="currentColor" viewBox="0 0 20 20" className="auth-alert-icon">
                  <path clipRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" fillRule="evenodd" />
                </svg>
                <div>
                  <strong>{mensajeBloqueo || 'Demasiados intentos'}</strong>
                  <span>Puedes volver a intentarlo en {minutosRestantes} minuto{minutosRestantes !== 1 ? 's' : ''}</span>
                </div>
              </div>
            ) : error ? (
              <div className="auth-alert auth-alert-error">
                <span>{error}</span>
              </div>
            ) : null}
            </>
            )}

            {/* ── LOGIN FORM ── */}
            {!recuperando && !verificacion && !isRegister && (
              <form onSubmit={handleLogin} className="auth-form">
                <div className="auth-field">
                  <label htmlFor="login_email"><Mail size={14} /> Correo electrónico</label>
                  <input
                    id="login_email"
                    type="email"
                    placeholder="tu@correo.com"
                    value={loginCorreo}
                    onChange={(e) => setLoginCorreo(e.target.value)}
                    required
                  />
                </div>

                <div className="auth-field">
                  <label htmlFor="login_password"><Lock size={14} /> Contraseña</label>
                  <input
                    id="login_password"
                    type="password"
                    placeholder="••••••••"
                    value={loginContrasena}
                    onChange={(e) => setLoginContrasena(e.target.value)}
                    required
                  />
                </div>

                <p className="auth-forgot">
                  <button
                    type="button"
                    className="auth-link"
                    onClick={() => { setError(''); setBloqueado(false); setRecuperando(true); }}
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                </p>

                <Captcha ref={captchaLoginRef} onChange={setCaptchaLogin} />

                <button className="auth-submit" type="submit" disabled={cargando}>
                  {cargando ? 'Entrando...' : 'Iniciar Sesión'}
                  <ArrowRight size={16} />
                </button>

                <p className="auth-switch">
                  ¿No tienes cuenta?{' '}
                  <span onClick={handleToggle}>Regístrate aquí</span>
                </p>
              </form>
            )}

            {/* ── REGISTER FORM ── */}
            {!recuperando && !verificacion && isRegister && (
              <form onSubmit={handleRegister} className="auth-form">
                <div className="auth-row">
                  <div className="auth-field">
                    <label htmlFor="reg_nombre"><User size={14} /> Nombre</label>
                    <input
                      id="reg_nombre"
                      name="nombre"
                      placeholder="Juan"
                      value={regForm.nombre}
                      onChange={handleRegChange}
                      required
                    />
                  </div>
                  <div className="auth-field">
                    <label htmlFor="reg_apellido"><User size={14} /> Apellido</label>
                    <input
                      id="reg_apellido"
                      name="apellido"
                      placeholder="Pérez"
                      value={regForm.apellido}
                      onChange={handleRegChange}
                      required
                    />
                  </div>
                </div>

                <div className="auth-field">
                  <label htmlFor="reg_email"><Mail size={14} /> Correo electrónico</label>
                  <input
                    id="reg_email"
                    type="email"
                    name="correo"
                    placeholder="tu@correo.com"
                    value={regForm.correo}
                    onChange={handleRegChange}
                    required
                  />
                </div>

                <div className="auth-field">
                  <label htmlFor="reg_password"><Lock size={14} /> Contraseña</label>
                  <input
                    id="reg_password"
                    type="password"
                    name="contrasena"
                    placeholder="Entre 8 y 72 caracteres"
                    minLength={8}
                    maxLength={72}
                    value={regForm.contrasena}
                    onChange={handleRegChange}
                    required
                  />
                </div>

                <div className="auth-row">
                  <div className="auth-field">
                    <label htmlFor="reg_phone"><Phone size={14} /> Teléfono</label>
                    <input
                      id="reg_phone"
                      name="telefono"
                      type="tel"
                      inputMode="tel"
                      maxLength={20}
                      placeholder="300 123 4567"
                      value={regForm.telefono}
                      onChange={(e) => setRegForm({ ...regForm, telefono: e.target.value.replace(/[^\d\s+]/g, '') })}
                    />
                  </div>
                  <div className="auth-field">
                    <label htmlFor="reg_address"><MapPin size={14} /> Dirección</label>
                    <CampoDireccion
                      id="reg_address"
                      value={regForm.direccion}
                      onTexto={(t) => setRegForm((f) => ({ ...f, direccion: t }))}
                      onUbicacion={(u) => setRegForm((f) => ({ ...f, latitud: u ? u.lat : undefined, longitud: u ? u.lng : undefined }))}
                      lat={regForm.latitud}
                      lng={regForm.longitud}
                      requerida={regForm.rol === 'proveedor'}
                    />
                  </div>
                </div>

                <div className="auth-field">
                  <label>Tipo de cuenta</label>
                  <div className="auth-role-options">
                    <button
                      type="button"
                      className={`auth-role-btn ${regForm.rol === 'cliente' ? 'active' : ''}`}
                      onClick={() => setRegForm({ ...regForm, rol: 'cliente', oficio: '' })}
                    >
                      <User size={16} />
                      Cliente
                    </button>
                    <button
                      type="button"
                      className={`auth-role-btn ${regForm.rol === 'proveedor' ? 'active' : ''}`}
                      onClick={() => setRegForm({ ...regForm, rol: 'proveedor' })}
                    >
                      <Wrench size={16} />
                      Proveedor
                    </button>
                  </div>
                </div>

                {regForm.rol === 'proveedor' && (
                  <div className="auth-field">
                    <label htmlFor="reg_oficio"><Wrench size={14} /> Oficio</label>
                    <input
                      id="reg_oficio"
                      name="oficio"
                      placeholder="Ej: Electricista, Plomero..."
                      value={regForm.oficio}
                      onChange={handleRegChange}
                      required
                    />
                  </div>
                )}

                <Captcha ref={captchaRegistroRef} onChange={setCaptchaRegistro} />

                <button className="auth-submit" type="submit" disabled={cargando}>
                  {cargando ? 'Registrando...' : 'Crear Cuenta'}
                  <ArrowRight size={16} />
                </button>

                <p className="auth-switch">
                  ¿Ya tienes cuenta?{' '}
                  <span onClick={handleToggle}>Inicia Sesión</span>
                </p>
              </form>
            )}

            {/* ── VERIFICAR CORREO (código) ── */}
            {verificacion && (
              <VerificarCorreo
                correo={verificacion.correo}
                enviarAlAbrir={verificacion.desdeLogin}
                onVolver={() => setVerificacion(null)}
                onVerificado={(user) => navigate(user.rol === 'admin' ? '/admin' : '/dashboard')}
              />
            )}

            {/* ── RECUPERAR CONTRASEÑA ── */}
            {recuperando && !verificacion && (
              <RecuperarContrasena
                correoInicial={loginCorreo}
                onVolver={() => setRecuperando(false)}
                onTerminar={(correo) => {
                  setLoginCorreo(correo);
                  setLoginContrasena('');
                  setError('');
                  setRecuperando(false);
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

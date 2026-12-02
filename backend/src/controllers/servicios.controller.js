const { query } = require('../config/db');
const { veContactoExacto, protegerContacto, protegerLista } = require('../utils/privacidad');
const { SQL_AUTOR_RESENA } = require('../utils/eliminarCuenta');

exports.crearServicio = async (req, res, next) => {
  try {
    if (req.usuarioRol !== 'proveedor') {
      return res.status(403).json({ error: 'Solo los proveedores pueden crear servicios' });
    }

    const { categoria_id, titulo, descripcion, tarifa, tipo_tarifa } = req.body;

    if (!categoria_id || !titulo) {
      return res.status(400).json({ error: 'categoria_id y titulo son requeridos' });
    }
    if (tipo_tarifa && !['hora', 'fijo'].includes(tipo_tarifa)) {
      return res.status(400).json({ error: "tipo_tarifa debe ser 'hora' o 'fijo'" });
    }
    // La app móvil omite la tarifa cuando está vacía: se guarda como 0.
    const tarifaFinal = tarifa ?? 0;
    if (!Number.isFinite(Number(tarifaFinal)) || Number(tarifaFinal) < 0) {
      return res.status(400).json({ error: 'tarifa debe ser un número mayor o igual a 0' });
    }
    const [categoria] = await query('SELECT id FROM categorias WHERE id = ?', [categoria_id]);
    if (categoria.length === 0) {
      return res.status(404).json({ error: 'Categoría no encontrada' });
    }

    const [result] = await query(
      `INSERT INTO servicios (proveedor_id, categoria_id, titulo, descripcion, tarifa, tipo_tarifa)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [req.usuarioId, categoria_id, titulo, descripcion ?? null, tarifaFinal, tipo_tarifa || 'hora']
    );

    res.status(201).json({
      mensaje: 'Servicio creado exitosamente',
      servicio: { id: result.insertId, proveedor_id: req.usuarioId, categoria_id, titulo, descripcion, tarifa },
    });
  } catch (err) {
    return next(err);
  }
};

exports.misServicios = async (req, res, next) => {
  try {
    const [servicios] = await query(
      `SELECT s.*, c.nombre AS categoria_nombre
       FROM servicios s
       JOIN categorias c ON s.categoria_id = c.id
       WHERE s.proveedor_id = ?
       ORDER BY s.fecha_creacion DESC`,
      [req.usuarioId]
    );
    res.json(servicios);
  } catch (err) {
    return next(err);
  }
};

exports.serviciosPorCategoria = async (req, res, next) => {
  try {
    const { categoria_id } = req.params;
    const [servicios] = await query(
      `SELECT s.*, c.nombre AS categoria_nombre,
       u.id AS proveedor_id, u.nombre, u.apellido, u.foto_url, u.direccion, u.latitud, u.longitud,
       COALESCE(cal_stats.promedio, 0) AS calificacion_promedio,
       COALESCE(cal_stats.total, 0) AS total_calificaciones
       FROM servicios s
       JOIN categorias c ON s.categoria_id = c.id
       JOIN usuarios u ON s.proveedor_id = u.id
       LEFT JOIN (
         SELECT cal.proveedor_id, AVG(cal.puntuacion) AS promedio, COUNT(cal.id) AS total
         FROM calificaciones cal WHERE cal.oculta = 0
         GROUP BY cal.proveedor_id
       ) cal_stats ON cal_stats.proveedor_id = u.id
       WHERE s.categoria_id = ? AND s.disponible = 1 AND u.activo = 1
       ORDER BY s.fecha_creacion DESC`,
      [categoria_id]
    );
    res.json(protegerLista(servicios, veContactoExacto(req)));
  } catch (err) {
    return next(err);
  }
};

// Palabras que no ayudan a buscar.
const PALABRAS_VACIAS = new Set(['del', 'las', 'los', 'una', 'uno', 'unos', 'unas', 'por', 'para', 'con', 'sin', 'que', 'mis', 'mas', 'más', 'necesito', 'quiero', 'busco', 'tengo', 'hay', 'est', 'esta', 'está']);

exports.buscarServicios = async (req, res, next) => {
  try {
    const { q, categoria_id, disponible } = req.query;

    let sql = `SELECT s.*, c.nombre AS categoria_nombre,
               u.id AS proveedor_id, u.nombre, u.apellido, u.foto_url, u.direccion, u.latitud, u.longitud,
               COALESCE(cal_stats.promedio, 0) AS calificacion_promedio,
               COALESCE(cal_stats.total, 0) AS total_calificaciones
               FROM servicios s
               JOIN categorias c ON s.categoria_id = c.id
               JOIN usuarios u ON s.proveedor_id = u.id
               LEFT JOIN (
                 SELECT cal.proveedor_id, AVG(cal.puntuacion) AS promedio, COUNT(cal.id) AS total
                 FROM calificaciones cal WHERE cal.oculta = 0
                 GROUP BY cal.proveedor_id
               ) cal_stats ON cal_stats.proveedor_id = u.id
               WHERE u.activo = 1`;
    const params = [];
    let ordenParams = []; // parámetros del ORDER BY (van después de los del WHERE)

    // La búsqueda funciona por palabras ("fuga en el baño" encuentra "Reparación de fugas y grifería"): un servicio
    // aparece si alguna palabra significativa está en su título, descripción, categoría o nombre del profesional (y en su dirección o barrio, solo para clientes), y los que coinciden con
    // más palabras salen primero. La comparación ignora mayúsculas y tildes (collation de la base).
    let orden = 's.fecha_creacion DESC';
    if (q) {
      const palabras = [...new Set(
        q.toLowerCase().split(/[^\p{L}\p{N}]+/u)
          .filter((p) => p.length >= 3 && !PALABRAS_VACIAS.has(p))
          // Raíz de la palabra: "fugas" encuentra "fuga" y "plomero" o "pintor" encuentran las categorías "Plomería" y "Pintura".
          .map((p) => (p.length >= 6 ? p.slice(0, 4) : p.length > 4 && p.endsWith('s') ? p.slice(0, -1) : p))
      )].slice(0, 6);
      // Si todas eran palabras vacías ("el de la") se busca la frase completa.
      const terminos = palabras.length > 0 ? palabras : [q.trim()];
      // También se busca por el nombre del profesional. La dirección/barrio del perfil solo cuenta para clientes y
      // admin: si no, una búsqueda anónima serviría para descubrir dónde vive alguien (la dirección es dato de contacto).
      const buscaEnDireccion = veContactoExacto(req);
      const coincide = terminos.map(() => (
        `(s.titulo LIKE ? OR s.descripcion LIKE ? OR c.nombre LIKE ? OR u.nombre LIKE ? OR u.apellido LIKE ?${buscaEnDireccion ? ' OR u.direccion LIKE ?' : ''})`
      ));
      const patrones = terminos.flatMap((t) => {
        const p = `%${t.replace(/[%_\\]/g, '\\$&')}%`;
        return Array(buscaEnDireccion ? 6 : 5).fill(p);
      });
      sql += ` AND (${coincide.join(' OR ')})`;
      params.push(...patrones);
      orden = `(${coincide.map((c) => `(${c})`).join(' + ')}) DESC, s.fecha_creacion DESC`;
      ordenParams = patrones;
    }
    if (categoria_id) {
      sql += ` AND s.categoria_id = ?`;
      params.push(categoria_id);
    }
    if (disponible !== undefined) {
      const dispNum = Number(disponible);
      if (!Number.isInteger(dispNum) || (dispNum !== 0 && dispNum !== 1)) {
        return res.status(400).json({ error: 'disponible debe ser 0 o 1' });
      }
      sql += ` AND s.disponible = ?`;
      params.push(dispNum);
    }

    sql += ` ORDER BY ${orden}`;

    const [servicios] = await query(sql, [...params, ...ordenParams]);
    res.json(protegerLista(servicios, veContactoExacto(req)));
  } catch (err) {
    return next(err);
  }
};

exports.destacados = async (req, res, next) => {
  try {
    const [servicios] = await query(
      `SELECT s.id, s.titulo, s.descripcion, s.tarifa, s.tipo_tarifa,
       c.nombre AS categoria_nombre,
       u.id AS proveedor_id, u.nombre, u.apellido, u.foto_url,
       COALESCE(cal_stats.promedio, 0) AS calificacion_promedio,
       COALESCE(cal_stats.total, 0) AS total_calificaciones
       FROM servicios s
       JOIN categorias c ON s.categoria_id = c.id
       JOIN usuarios u ON s.proveedor_id = u.id
       LEFT JOIN (
         SELECT cal.proveedor_id, AVG(cal.puntuacion) AS promedio, COUNT(cal.id) AS total
         FROM calificaciones cal WHERE cal.oculta = 0
         GROUP BY cal.proveedor_id
       ) cal_stats ON cal_stats.proveedor_id = u.id
       WHERE s.disponible = 1 AND u.activo = 1
       ORDER BY calificacion_promedio DESC, total_calificaciones DESC
       LIMIT 3`
    );
    res.json(servicios);
  } catch (err) {
    return next(err);
  }
};

exports.actualizarServicio = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { titulo, descripcion, tarifa, tipo_tarifa, disponible } = req.body;

    if (tipo_tarifa !== undefined && tipo_tarifa !== null && !['hora', 'fijo'].includes(tipo_tarifa)) {
      return res.status(400).json({ error: "tipo_tarifa debe ser 'hora' o 'fijo'" });
    }
    if (tarifa !== undefined && tarifa !== null && (!Number.isFinite(Number(tarifa)) || Number(tarifa) < 0)) {
      return res.status(400).json({ error: 'tarifa debe ser un número mayor o igual a 0' });
    }

    const [servicio] = await query('SELECT proveedor_id FROM servicios WHERE id = ?', [id]);
    if (servicio.length === 0) {
      return res.status(404).json({ error: 'Servicio no encontrado' });
    }
    if (servicio[0].proveedor_id !== req.usuarioId) {
      return res.status(403).json({ error: 'No autorizado para modificar este servicio' });
    }

    await query(
      `UPDATE servicios SET titulo = COALESCE(?, titulo), descripcion = COALESCE(?, descripcion),
       tarifa = COALESCE(?, tarifa), tipo_tarifa = COALESCE(?, tipo_tarifa),
       disponible = COALESCE(?, disponible)
       WHERE id = ?`,
      [titulo, descripcion, tarifa, tipo_tarifa, disponible, id]
    );

    res.json({ mensaje: 'Servicio actualizado exitosamente' });
  } catch (err) {
    return next(err);
  }
};

exports.eliminarServicio = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [servicio] = await query('SELECT proveedor_id FROM servicios WHERE id = ?', [id]);
    if (servicio.length === 0) {
      return res.status(404).json({ error: 'Servicio no encontrado' });
    }
    if (servicio[0].proveedor_id !== req.usuarioId) {
      return res.status(403).json({ error: 'No autorizado para eliminar este servicio' });
    }

    const [resenas] = await query(
      `SELECT cal.id FROM calificaciones cal
       JOIN solicitudes sol ON sol.id = cal.solicitud_id
       WHERE sol.servicio_id = ? LIMIT 1`,
      [id]
    );
    if (resenas.length > 0) {
      return res.status(409).json({ error: 'No se puede eliminar este servicio porque ya recibió una reseña.' });
    }

    await query('DELETE FROM servicios WHERE id = ?', [id]);
    res.json({ mensaje: 'Servicio eliminado exitosamente' });
  } catch (err) {
    console.error('Error al eliminar servicio:', err);
    // Clave foránea: cualquier solicitud (con o sin reseña) referencia al servicio.
    if (err.errno === 1451 || err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({ error: 'No se puede eliminar el servicio porque tiene solicitudes asociadas. Márcalo como no disponible en su lugar.' });
    }
    return next(err);
  }
};

exports.detalleServicio = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [servicios] = await query(
      `SELECT s.*, c.nombre AS categoria_nombre,
       u.id AS proveedor_id, u.nombre, u.apellido, u.foto_url, u.direccion, u.telefono, u.latitud, u.longitud,
       COALESCE(cal_stats.promedio, 0) AS calificacion_promedio,
       COALESCE(cal_stats.total, 0) AS total_calificaciones
       FROM servicios s
       JOIN categorias c ON s.categoria_id = c.id
       JOIN usuarios u ON s.proveedor_id = u.id
       LEFT JOIN (
         SELECT cal.proveedor_id, AVG(cal.puntuacion) AS promedio, COUNT(cal.id) AS total
         FROM calificaciones cal WHERE cal.oculta = 0
         GROUP BY cal.proveedor_id
       ) cal_stats ON cal_stats.proveedor_id = u.id
       WHERE s.id = ?`,
      [id]
    );

    if (servicios.length === 0) {
      return res.status(404).json({ error: 'Servicio no encontrado' });
    }

    let comentarios = [];
    try {
      const [result] = await query(
        `SELECT cal.id, cal.puntuacion, cal.fecha_creacion,
         ${SQL_AUTOR_RESENA('u', 'cal')}
         FROM calificaciones cal
         JOIN usuarios u ON cal.cliente_id = u.id
         WHERE cal.proveedor_id = ? AND cal.oculta = 0
         ORDER BY cal.fecha_creacion DESC
         LIMIT 10`,
        [servicios[0].proveedor_id]
      );
      comentarios = result;
    } catch (err2) {
      console.error('Error al obtener comentarios:', err2);
    }

    res.json({ ...protegerContacto(servicios[0], veContactoExacto(req)), comentarios });
  } catch (err) {
    return next(err);
  }
};

const db = require('../../../config/database');
const AppError = require('../../shared/errors/AppError');
const AuditoriaService = require('./auditoria.service');
const { normalizeText, normalizeEmail } = require('../utils/string.util');

class AlumnoService {
    async getAllAlumnos() {
        const [rows] = await db.query(`
            SELECT a.*, 
                   (SELECT CONCAT(
                       c.anio, '°', COALESCE(c.division, ''),
                       IF(c.especialidad IS NOT NULL AND c.especialidad != '', CONCAT(' ', c.especialidad), ''),
                       IF(c.modalidad IS NOT NULL AND c.modalidad != '', CONCAT(' - ', c.modalidad), ''),
                       IF(c.turno IS NOT NULL AND c.turno != '', CONCAT(' (', UPPER(c.turno), ')'), ''),
                       CONCAT(' [', i.anio_lectivo, ']')
                    )
                    FROM inscripciones i
                    JOIN cursos c ON i.curso_id = c.id
                    WHERE i.alumno_id = a.id
                    ORDER BY i.anio_lectivo DESC LIMIT 1) as curso_actual
            FROM alumnos a
            WHERE a.deleted_at IS NULL
            ORDER BY a.apellido ASC, a.nombre ASC
        `);
        return rows;
    }

    async getAlumnoById(id) {
        const [alumnos] = await db.query("SELECT * FROM alumnos WHERE id = ? AND deleted_at IS NULL", [id]);
        if (alumnos.length === 0) {
            throw new AppError('Alumno no encontrado', 404);
        }
        const alumno = alumnos[0];

        // Obtener familiares
        const [familiares] = await db.query("SELECT * FROM familiares WHERE alumno_id = ?", [id]);
        alumno.familiares = familiares;

        // Obtener historial de inscripciones
        const [inscripciones] = await db.query(`
            SELECT i.*, c.anio, c.division, c.turno, c.modalidad, c.especialidad
            FROM inscripciones i
            JOIN cursos c ON i.curso_id = c.id
            WHERE i.alumno_id = ?
            ORDER BY i.anio_lectivo DESC
        `, [id]);
        alumno.inscripciones = inscripciones;

        // Obtener materias adeudadas
        const [materias] = await db.query(`
            SELECT ma.*, m.nombre as materia_nombre,
                   (SELECT COUNT(*) FROM materia_adeudada_examenes me WHERE me.materia_adeudada_id = ma.id) as total_examenes,
                   (SELECT me.nota FROM materia_adeudada_examenes me WHERE me.materia_adeudada_id = ma.id ORDER BY me.fecha_examen DESC, me.id DESC LIMIT 1) as ultima_nota,
                   (SELECT me.fecha_examen FROM materia_adeudada_examenes me WHERE me.materia_adeudada_id = ma.id ORDER BY me.fecha_examen DESC, me.id DESC LIMIT 1) as ultima_fecha_examen,
                   (SELECT me.libro FROM materia_adeudada_examenes me WHERE me.materia_adeudada_id = ma.id ORDER BY me.fecha_examen DESC, me.id DESC LIMIT 1) as ultimo_libro,
                   (SELECT me.folio FROM materia_adeudada_examenes me WHERE me.materia_adeudada_id = ma.id ORDER BY me.fecha_examen DESC, me.id DESC LIMIT 1) as ultimo_folio
            FROM materias_adeudadas ma
            JOIN materias m ON ma.materia_id = m.id
            WHERE ma.alumno_id = ?
            ORDER BY ma.created_at DESC
        `, [id]);
        alumno.materias_adeudadas = materias;

        return alumno;
    }

    async createAlumno(data, userId) {
        const connection = await db.getConnection();
        await connection.beginTransaction();

        try {
            // Verificar DNI
            const [existing] = await connection.query("SELECT id FROM alumnos WHERE dni = ?", [data.dni]);
            if (existing.length > 0) {
                throw new AppError('Ya existe un alumno con ese DNI', 400);
            }

            const apellido = normalizeText(data.apellido);
            const nombre = normalizeText(data.nombre);
            const email = normalizeEmail(data.email);
            const direccion = data.direccion ? normalizeText(data.direccion) : null;
            const fechaNac = data.fecha_nacimiento ? String(data.fecha_nacimiento).trim() || null : null;

            // Insertar alumno
            const [result] = await connection.query(
                `INSERT INTO alumnos (apellido, nombre, dni, fecha_nacimiento, direccion, email, created_at, updated_at) 
                 VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                [apellido, nombre, data.dni, fechaNac, direccion, email || null]
            );
            const alumnoId = result.insertId;

            // Insertar familiares si vienen especificados
            const listaFamiliares = Array.isArray(data.familiares)
                ? data.familiares
                : (data.familiar && data.familiar.nombre && data.familiar.apellido ? [data.familiar] : []);

            await this._insertFamiliares(connection, alumnoId, listaFamiliares);

            // Registrar movimiento inicial
            await connection.query(
                `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                 VALUES (?, 'alta', CURDATE(), ?, ?)`,
                [alumnoId, JSON.stringify({ detalle: 'Alta de alumno en el sistema' }), userId]
            );

            await connection.commit();
            await AuditoriaService.registrar(userId, 'CREATE', 'ALUMNOS', alumnoId, { dni: data.dni, apellido });
            return alumnoId;
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    async updateAlumno(id, data, userId) {
        const connection = await db.getConnection();
        await connection.beginTransaction();

        try {
            const [existing] = await connection.query("SELECT id FROM alumnos WHERE dni = ? AND id <> ?", [data.dni, id]);
            if (existing.length > 0) {
                throw new AppError('Otro alumno ya posee ese DNI', 400);
            }

            const apellido = normalizeText(data.apellido);
            const nombre = normalizeText(data.nombre);
            const email = normalizeEmail(data.email);
            const direccion = data.direccion ? normalizeText(data.direccion) : null;
            const fechaNac = data.fecha_nacimiento ? String(data.fecha_nacimiento).trim() || null : null;

            await connection.query(
                `UPDATE alumnos 
                 SET apellido = ?, nombre = ?, dni = ?, fecha_nacimiento = ?, direccion = ?, email = ?, updated_at = NOW() 
                 WHERE id = ?`,
                [apellido, nombre, data.dni, fechaNac, direccion, email || null, id]
            );

            // Si se pasa la lista de familiares, sincronizarla
            if (Array.isArray(data.familiares)) {
                await connection.query("DELETE FROM familiares WHERE alumno_id = ?", [id]);
                await this._insertFamiliares(connection, id, data.familiares);
            }

            await connection.commit();
            await AuditoriaService.registrar(userId, 'UPDATE', 'ALUMNOS', id, { dni: data.dni });
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    async _insertFamiliares(connection, alumnoId, listaFamiliares) {
        for (const fam of listaFamiliares) {
            if (fam.nombre && fam.apellido) {
                const famDni = fam.dni ? String(fam.dni).trim() : null;
                await connection.query(
                    `INSERT INTO familiares (nombre, apellido, dni, telefono, email, parentesco, alumno_id, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                    [
                        normalizeText(fam.nombre),
                        normalizeText(fam.apellido),
                        famDni || null,
                        fam.telefono || null,
                        normalizeEmail(fam.email) || null,
                        normalizeText(fam.parentesco) || null,
                        alumnoId
                    ]
                );
            }
        }
    }

    async deleteAlumno(id, userId) {
        const [alumnos] = await db.query("SELECT id, dni FROM alumnos WHERE id = ? AND deleted_at IS NULL", [id]);
        if (alumnos.length === 0) {throw new AppError('Alumno no encontrado', 404);}

        await db.query("UPDATE alumnos SET deleted_at = NOW() WHERE id = ?", [id]);
        await AuditoriaService.registrar(userId, 'DELETE', 'ALUMNOS', id, { dni: alumnos[0].dni });
    }

    async matricularAlumno(data, userId) {
        const connection = await db.getConnection();
        await connection.beginTransaction();

        try {
            const { alumno_id, curso_id, anio_lectivo } = data;

            // Verificar curso destino y regla B.E.C vs T.C.A/AUX
            const [destinoCursos] = await connection.query(
                "SELECT id, modalidad, CONCAT(anio, '°', COALESCE(division, '')) as nombre FROM cursos WHERE id = ? AND deleted_at IS NULL",
                [curso_id]
            );
            if (destinoCursos.length === 0) {
                throw new AppError('Curso no encontrado', 404);
            }
            const cursoDestino = destinoCursos[0];

            const [inscritos] = await connection.query(
                `SELECT i.id, i.curso_id, c.modalidad
                 FROM inscripciones i
                 JOIN cursos c ON i.curso_id = c.id
                 WHERE i.alumno_id = ? AND i.anio_lectivo = ?`,
                [alumno_id, anio_lectivo]
            );
            if (inscritos.some(i => Number(i.curso_id) === Number(curso_id))) {
                throw new AppError(`El alumno ya se encuentra matriculado en ese curso para el ciclo lectivo ${anio_lectivo}`, 400);
            }
            const normMod = (m) => String(m || '').toUpperCase().replace(/[^A-Z]/g, '');
            if (normMod(cursoDestino.modalidad) === 'BEC' && inscritos.some(i => normMod(i.modalidad) === 'BEC')) {
                throw new AppError(`El alumno ya se encuentra matriculado en un curso de B.E.C para el ciclo lectivo ${anio_lectivo}`, 400);
            }

            // Insertar inscripción
            const [result] = await connection.query(
                `INSERT INTO inscripciones (alumno_id, curso_id, anio_lectivo, created_at, updated_at) 
                 VALUES (?, ?, ?, NOW(), NOW())`,
                [alumno_id, curso_id, anio_lectivo]
            );
            const inscripcionId = result.insertId;
            const cursoNombre = cursoDestino.nombre || 'Desconocido';

            // Guardar movimiento
            await connection.query(
                `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                 VALUES (?, 'matriculacion', CURDATE(), ?, ?)`,
                [alumno_id, JSON.stringify({ curso_id, curso_nombre: cursoNombre, anio_lectivo }), userId]
            );

            await connection.commit();
            await AuditoriaService.registrar(userId, 'MATRICULAR', 'ALUMNOS', alumno_id, { curso_id, anio_lectivo });
            return inscripcionId;
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    async trasladarAlumno(data, userId) {
        const connection = await db.getConnection();
        await connection.beginTransaction();

        try {
            const tipo = data.tipo || 'cambio_curso';
            const { alumno_id, curso_origen_id, curso_destino_id, anio_lectivo } = data;

            const [origenRows] = curso_origen_id
                ? await connection.query("SELECT id, modalidad, CONCAT(anio, '°', COALESCE(division, '')) as nombre FROM cursos WHERE id = ?", [curso_origen_id])
                : [[]];
            const cursoOrigenNombre = origenRows.length > 0 ? origenRows[0].nombre : 'Ninguno';

            if (tipo === 'pase_institucion') {
                if (curso_origen_id) {
                    await connection.query(
                        "DELETE FROM inscripciones WHERE alumno_id = ? AND curso_id = ? AND anio_lectivo = ?",
                        [alumno_id, curso_origen_id, anio_lectivo]
                    );
                }
                const institucion = normalizeText(data.institucion_destino);
                const observaciones = data.observaciones ? data.observaciones.trim() : null;
                await connection.query(
                    `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                     VALUES (?, 'pase_institucion', ?, ?, ?)`,
                    [
                        alumno_id,
                        data.fecha_movimiento,
                        JSON.stringify({
                            curso_origen_id: curso_origen_id || null,
                            curso_origen_nombre: cursoOrigenNombre,
                            anio_lectivo,
                            institucion_destino: institucion,
                            fecha_pase: data.fecha_movimiento,
                            observaciones
                        }),
                        userId
                    ]
                );
                await connection.commit();
                await AuditoriaService.registrar(userId, 'PASE_INSTITUCION', 'ALUMNOS', alumno_id, {
                    curso_origen_id,
                    anio_lectivo,
                    institucion_destino: institucion,
                    fecha_pase: data.fecha_movimiento
                });
                return;
            }

            if (tipo === 'baja') {
                if (curso_origen_id) {
                    await connection.query(
                        "DELETE FROM inscripciones WHERE alumno_id = ? AND curso_id = ? AND anio_lectivo = ?",
                        [alumno_id, curso_origen_id, anio_lectivo]
                    );
                }
                const observaciones = data.observaciones.trim();
                const fechaBaja = data.fecha_movimiento || null;
                if (fechaBaja) {
                    await connection.query(
                        `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                         VALUES (?, 'baja_inscripcion', ?, ?, ?)`,
                        [
                            alumno_id,
                            fechaBaja,
                            JSON.stringify({
                                curso_id: curso_origen_id || null,
                                curso_nombre: cursoOrigenNombre,
                                anio_lectivo,
                                observaciones,
                                fecha_baja: fechaBaja
                            }),
                            userId
                        ]
                    );
                } else {
                    await connection.query(
                        `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                         VALUES (?, 'baja_inscripcion', CURDATE(), ?, ?)`,
                        [
                            alumno_id,
                            JSON.stringify({
                                curso_id: curso_origen_id || null,
                                curso_nombre: cursoOrigenNombre,
                                anio_lectivo,
                                observaciones
                            }),
                            userId
                        ]
                    );
                }
                await connection.commit();
                await AuditoriaService.registrar(userId, 'BAJA_MATRICULA', 'ALUMNOS', alumno_id, {
                    curso_id: curso_origen_id || null,
                    anio_lectivo,
                    observaciones
                });
                return;
            }

            // Cambio de curso interno
            const [destinoRows] = await connection.query(
                "SELECT id, modalidad, CONCAT(anio, '°', COALESCE(division, '')) as nombre FROM cursos WHERE id = ? AND deleted_at IS NULL",
                [curso_destino_id]
            );
            if (destinoRows.length === 0) {
                throw new AppError('Curso de destino no encontrado', 404);
            }
            const cursoDestino = destinoRows[0];
            const cursoDestinoNombre = cursoDestino.nombre || 'Desconocido';

            const [inscritos] = await connection.query(
                `SELECT i.id, i.curso_id, c.modalidad
                 FROM inscripciones i
                 JOIN cursos c ON i.curso_id = c.id
                 WHERE i.alumno_id = ? AND i.anio_lectivo = ?`,
                [alumno_id, anio_lectivo]
            );
            const normMod = (m) => String(m || '').toUpperCase().replace(/[^A-Z]/g, '');
            const otrosInscritos = inscritos.filter(i => !curso_origen_id || Number(i.curso_id) !== Number(curso_origen_id));
            if (otrosInscritos.some(i => Number(i.curso_id) === Number(curso_destino_id))) {
                throw new AppError(`El alumno ya se encuentra matriculado en el curso de destino para el ciclo ${anio_lectivo}`, 400);
            }
            if (normMod(cursoDestino.modalidad) === 'BEC' && otrosInscritos.some(i => normMod(i.modalidad) === 'BEC')) {
                throw new AppError(`El alumno ya posee otra inscripción en B.E.C para el ciclo lectivo ${anio_lectivo}`, 400);
            }

            if (curso_origen_id) {
                await connection.query(
                    "UPDATE inscripciones SET curso_id = ?, updated_at = NOW() WHERE alumno_id = ? AND anio_lectivo = ? AND curso_id = ?",
                    [curso_destino_id, alumno_id, anio_lectivo, curso_origen_id]
                );
            } else {
                await connection.query(
                    `INSERT INTO inscripciones (alumno_id, curso_id, anio_lectivo, created_at, updated_at) 
                     VALUES (?, ?, ?, NOW(), NOW())`,
                    [alumno_id, curso_destino_id, anio_lectivo]
                );
            }

            await connection.query(
                `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                 VALUES (?, 'pase_curso', CURDATE(), ?, ?)`,
                [alumno_id, JSON.stringify({ curso_origen_id, curso_origen_nombre: cursoOrigenNombre, curso_destino_id, curso_destino_nombre: cursoDestinoNombre, anio_lectivo }), userId]
            );

            await connection.commit();
            await AuditoriaService.registrar(userId, 'TRASLADO_CURSO', 'ALUMNOS', alumno_id, { curso_origen_id, curso_destino_id, anio_lectivo });
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    async desinscribirAlumno(alumnoId, cursoId, anioLectivo, userId) {
        const connection = await db.getConnection();
        await connection.beginTransaction();

        try {
            const [cursos] = await connection.query("SELECT CONCAT(anio, '°', COALESCE(division, '')) as nombre FROM cursos WHERE id = ?", [cursoId]);
            const cursoNombre = cursos.length > 0 ? cursos[0].nombre : 'Desconocido';

            await connection.query(
                "DELETE FROM inscripciones WHERE alumno_id = ? AND curso_id = ? AND anio_lectivo = ?",
                [alumnoId, cursoId, anioLectivo]
            );

            await connection.query(
                `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                 VALUES (?, 'baja_inscripcion', CURDATE(), ?, ?)`,
                [alumnoId, JSON.stringify({ curso_id: cursoId, curso_nombre: cursoNombre, anio_lectivo: anioLectivo }), userId]
            );

            await connection.commit();
            await AuditoriaService.registrar(userId, 'BAJA_MATRICULA', 'ALUMNOS', alumnoId, { curso_id: cursoId, anio_lectivo: anioLectivo });
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    async getMovimientos(alumnoId) {
        const [rows] = await db.query(`
            SELECT am.*, u.nombre as usuario_nombre
            FROM alumno_movimientos am
            LEFT JOIN usuarios u ON am.usuario_id = u.id
            WHERE am.alumno_id = ?
            ORDER BY am.created_at DESC
        `, [alumnoId]);
        return rows;
    }

    async getAlumnosPorCurso(cursoId, anioLectivo) {
        const [rows] = await db.query(`
            SELECT a.id, a.apellido, a.nombre, a.dni, a.email, a.fecha_nacimiento, i.anio_lectivo
            FROM inscripciones i
            JOIN alumnos a ON i.alumno_id = a.id
            WHERE i.curso_id = ? AND i.anio_lectivo = ? AND a.deleted_at IS NULL
            ORDER BY a.apellido ASC, a.nombre ASC
        `, [cursoId, anioLectivo]);
        return rows;
    }

    // --- Materias Adeudadas ---
    async getMateriasAdeudadas(alumnoId) {
        const [rows] = await db.query(`
            SELECT ma.*, m.nombre as materia_nombre,
                   (SELECT COUNT(*) FROM materia_adeudada_examenes me WHERE me.materia_adeudada_id = ma.id) as total_examenes,
                   (SELECT me.nota FROM materia_adeudada_examenes me WHERE me.materia_adeudada_id = ma.id ORDER BY me.fecha_examen DESC, me.id DESC LIMIT 1) as ultima_nota,
                   (SELECT me.fecha_examen FROM materia_adeudada_examenes me WHERE me.materia_adeudada_id = ma.id ORDER BY me.fecha_examen DESC, me.id DESC LIMIT 1) as ultima_fecha_examen,
                   (SELECT me.libro FROM materia_adeudada_examenes me WHERE me.materia_adeudada_id = ma.id ORDER BY me.fecha_examen DESC, me.id DESC LIMIT 1) as ultimo_libro,
                   (SELECT me.folio FROM materia_adeudada_examenes me WHERE me.materia_adeudada_id = ma.id ORDER BY me.fecha_examen DESC, me.id DESC LIMIT 1) as ultimo_folio
            FROM materias_adeudadas ma
            JOIN materias m ON ma.materia_id = m.id
            WHERE ma.alumno_id = ?
            ORDER BY ma.created_at DESC
        `, [alumnoId]);
        return rows;
    }

    async createMateriaAdeudada(data, userId) {
        const [existing] = await db.query(
            "SELECT id FROM materias_adeudadas WHERE alumno_id = ? AND materia_id = ? AND estado = 'pendiente'",
            [data.alumno_id, data.materia_id]
        );
        if (existing.length > 0) {
            throw new AppError('El alumno ya tiene esta materia adeudada registrada como pendiente', 400);
        }

        const [result] = await db.query(
            `INSERT INTO materias_adeudadas (alumno_id, materia_id, anio_materia, ciclo_lectivo, estado, created_at, updated_at) 
             VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
            [data.alumno_id, data.materia_id, data.anio_materia || null, data.ciclo_lectivo || null, data.estado || 'pendiente']
        );

        await AuditoriaService.registrar(userId, 'CREATE_MATERIA_ADEUDADA', 'ALUMNOS', data.alumno_id, {
            materia_id: data.materia_id,
            anio_materia: data.anio_materia,
            ciclo_lectivo: data.ciclo_lectivo
        });
        return result.insertId;
    }

    async updateMateriaAdeudada(id, estado, userId) {
        const [rows] = await db.query("SELECT alumno_id, materia_id FROM materias_adeudadas WHERE id = ?", [id]);
        if (rows.length === 0) {throw new AppError('Registro no encontrado', 404);}

        await db.query(
            "UPDATE materias_adeudadas SET estado = ?, updated_at = NOW() WHERE id = ?",
            [estado, id]
        );

        await AuditoriaService.registrar(userId, 'UPDATE_MATERIA_ADEUDADA', 'ALUMNOS', rows[0].alumno_id, { materia_id: rows[0].materia_id, nuevo_estado: estado });
    }

    async deleteMateriaAdeudada(id, userId) {
        const [rows] = await db.query("SELECT alumno_id, materia_id FROM materias_adeudadas WHERE id = ?", [id]);
        if (rows.length === 0) {throw new AppError('Registro no encontrado', 404);}

        await db.query("DELETE FROM materias_adeudadas WHERE id = ?", [id]);
        await AuditoriaService.registrar(userId, 'DELETE_MATERIA_ADEUDADA', 'ALUMNOS', rows[0].alumno_id, { materia_id: rows[0].materia_id });
    }

    // --- Historial de Exámenes de Materias Adeudadas ---
    async getExamenesMateriaAdeudada(materiaAdeudadaId) {
        const [rows] = await db.query(
            "SELECT * FROM materia_adeudada_examenes WHERE materia_adeudada_id = ? ORDER BY fecha_examen DESC, id DESC",
            [materiaAdeudadaId]
        );
        return rows;
    }

    async registrarExamenMateriaAdeudada(materiaAdeudadaId, data, userId) {
        const [rows] = await db.query(
            `SELECT ma.*, m.nombre as materia_nombre 
             FROM materias_adeudadas ma 
             JOIN materias m ON ma.materia_id = m.id 
             WHERE ma.id = ?`,
            [materiaAdeudadaId]
        );
        if (rows.length === 0) {throw new AppError('Materia adeudada no encontrada', 404);}

        const materiaAdeudada = rows[0];
        const nota = parseFloat(data.nota);

        const [result] = await db.query(
            `INSERT INTO materia_adeudada_examenes (materia_adeudada_id, fecha_examen, nota, libro, folio, observaciones, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [materiaAdeudadaId, data.fecha_examen, nota, data.libro || null, data.folio || null, data.observaciones || null]
        );

        // Si la nota es 6 o más, el estado de la materia pasa a 'aprobada'
        const nuevoEstado = nota >= 6 ? 'aprobada' : 'pendiente';
        await db.query(
            "UPDATE materias_adeudadas SET estado = ?, updated_at = NOW() WHERE id = ?",
            [nuevoEstado, materiaAdeudadaId]
        );

        await AuditoriaService.registrar(userId, 'REGISTRAR_EXAMEN_PREVIA', 'ALUMNOS', materiaAdeudada.alumno_id, {
            materia_adeudada_id: materiaAdeudadaId,
            materia: materiaAdeudada.materia_nombre,
            nota,
            libro: data.libro,
            folio: data.folio,
            fecha_examen: data.fecha_examen,
            estado_resultante: nuevoEstado
        });

        return {
            id: result.insertId,
            nuevoEstado
        };
    }

    async deleteExamenMateriaAdeudada(examenId, userId) {
        const [examenes] = await db.query(
            "SELECT * FROM materia_adeudada_examenes WHERE id = ?",
            [examenId]
        );
        if (examenes.length === 0) {throw new AppError('Registro de examen no encontrado', 404);}

        const examen = examenes[0];
        const [adeudadas] = await db.query(
            "SELECT * FROM materias_adeudadas WHERE id = ?",
            [examen.materia_adeudada_id]
        );

        await db.query("DELETE FROM materia_adeudada_examenes WHERE id = ?", [examenId]);

        // Si la materia adeudada existe, recalcular si tiene algún otro examen con nota >= 6
        if (adeudadas.length > 0) {
            const [aprobados] = await db.query(
                "SELECT id FROM materia_adeudada_examenes WHERE materia_adeudada_id = ? AND nota >= 6",
                [examen.materia_adeudada_id]
            );
            const nuevoEstado = aprobados.length > 0 ? 'aprobada' : 'pendiente';
            await db.query(
                "UPDATE materias_adeudadas SET estado = ?, updated_at = NOW() WHERE id = ?",
                [nuevoEstado, examen.materia_adeudada_id]
            );

            await AuditoriaService.registrar(userId, 'DELETE_EXAMEN_PREVIA', 'ALUMNOS', adeudadas[0].alumno_id, {
                examen_id: examenId,
                materia_adeudada_id: examen.materia_adeudada_id
            });
        }
    }
}

module.exports = new AlumnoService();

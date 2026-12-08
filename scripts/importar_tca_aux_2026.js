/**
 * Importador de alumnos T.C.A (Paso 4) y AUX (Paso 5) — Ciclo 2026 desde alumnos_bd.csv.
 *
 * Uso:
 *   node scripts/importar_tca_aux_2026.js --check-file
 *   node scripts/importar_tca_aux_2026.js --file="/root/alumnos_bd.csv" --modalidad=TCA
 *   node scripts/importar_tca_aux_2026.js --file="/root/alumnos_bd.csv" --modalidad=TCA --apply
 *   node scripts/importar_tca_aux_2026.js --file="/root/alumnos_bd.csv" --modalidad=AUX --apply
 *   node scripts/importar_tca_aux_2026.js --file="/root/alumnos_bd.csv" --modalidad=ALL --apply
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { normalizeText } = require('../src/api/utils/string.util');
const { parseNumericString, parseExcelOrTextDate, extractValidEmail, splitAdultName } = require('./importar_bec_2026');
const { parseCSV, splitApellidoNombreCsv } = require('./importar_ingresantes_2027');

const DEFAULT_CSV_PATH = 'C:\\Users\\Compumar\\Downloads\\alumnos_bd.csv';
const DEFAULT_ANIO_LECTIVO = 2026;

const TURNO_ABBR_MAP = {
    TM: 'MAÑANA',
    TT: 'TARDE',
    TN: 'NOCHE'
};

const ESP_ALIASES = {
    'ESM S/MET': 'ESMALTE SOBRE METALES',
    'ESM S/ MET': 'ESMALTE SOBRE METALES',
    'DECORACION': 'DECORACION',
    'MOLDERIA': 'MOLDERIA',
    'MODELADO': 'MODELADO',
    'ALFARERIA': 'ALFARERIA',
    'VITRAL': 'VITRAL'
};

function normModalidad(m) {
    return String(m || '').toUpperCase().replace(/[^A-Z]/g, '');
}

function normTurno(t) {
    return normalizeText(t || '');
}

function parseCursoCsvTcaAux(rawCurso) {
    const clean = normalizeText(rawCurso).replace(/°/g, 'º');
    if (!clean) {return null;}

    const turnoMatch = /\b(TM|TT|TN)\s*$/.exec(clean);
    if (!turnoMatch) {return null;}
    const turno = TURNO_ABBR_MAP[turnoMatch[1]];
    const sinTurno = clean.slice(0, turnoMatch.index).trim();

    if (/\bTCA\b/.test(sinTurno)) {
        const prefix = sinTurno.replace(/\bTCA\b/, '').trim();
        const twoNums = /^(\d)\s*º\s*(\d)\s*º?$/.exec(prefix);
        if (twoNums) {
            return {
                modalidad: 'TCA',
                anio: `${twoNums[1]}º`,
                division: `${twoNums[2]}º`,
                especialidad: '',
                turno
            };
        }
        const oneNum = /^(\d)\s*º?$/.exec(prefix);
        if (oneNum) {
            return {
                modalidad: 'TCA',
                anio: `${oneNum[1]}º`,
                division: '',
                especialidad: '',
                turno
            };
        }
        return null;
    }

    if (/\bAUX\b/.test(sinTurno)) {
        const auxMatch = /^(\d)\s*º?\s*AUX\s+(.+)$/.exec(sinTurno);
        if (!auxMatch) {return null;}
        const anio = `${auxMatch[1]}º`;
        const espRaw = auxMatch[2].trim();
        const especialidad = ESP_ALIASES[espRaw] || espRaw;
        return {
            modalidad: 'AUX',
            anio,
            division: '',
            especialidad,
            turno
        };
    }

    return null;
}

function findMatchingCursoDb(spec, cursosDb) {
    if (!spec) {return null;}
    const targetMod = normModalidad(spec.modalidad);
    const targetTurno = normTurno(spec.turno);
    const targetAnio = String(spec.anio).replace(/°/g, 'º').trim();
    const targetDiv = String(spec.division || '').replace(/°/g, 'º').trim();
    const targetEsp = normalizeText(spec.especialidad || '');

    const candidates = cursosDb.filter(c => {
        const cMod = normModalidad(c.modalidad);
        const cTurno = normTurno(c.turno);
        const cAnio = String(c.anio || '').replace(/°/g, 'º').trim();
        const cEsp = normalizeText(c.especialidad || '');
        if (cMod !== targetMod || cTurno !== targetTurno || cAnio !== targetAnio) {return false;}
        if (targetMod === 'AUX') {return cEsp === targetEsp;}
        return true;
    });

    if (candidates.length === 0) {return null;}

    // Exact match de división primero
    const exact = candidates.find(c => String(c.division || '').replace(/°/g, 'º').trim() === targetDiv);
    if (exact) {return exact;}

    // Fallback controlado para TCA:
    // - '1º TCA TN' -> '1º 1º TCA NOCHE' (si no existe 1º sin división)
    // - '2º2º TCA TN' o '3º1º TCA TN' -> '2º' / '3º' sin división (si existe único curso de ese año/turno)
    if (targetMod === 'TCA') {
        if (!targetDiv) {
            const div1 = candidates.find(c => String(c.division || '').replace(/°/g, 'º').trim() === '1º');
            if (div1) {return div1;}
        } else if (candidates.length === 1 && !candidates[0].division) {
            return candidates[0];
        }
    }

    return null;
}

function parseContactoUrgencia(obsRaw) {
    const obs = String(obsRaw || '').trim();
    if (!obs) {return null;}
    const match = /Contacto(?:\s+de\s+Urgencia)?:\s*([^.]+?)(?:\.|$)/i.exec(obs);
    if (!match) {return null;}

    let segment = match[1].trim();
    const parenGroups = [];
    segment = segment.replace(/\(([^)]+)\)/g, (_, inner) => {
        parenGroups.push(inner.trim());
        return ' ';
    }).replace(/\s+/g, ' ').trim();

    const parsedName = splitAdultName(segment);
    if (!parsedName) {return null;}

    let telefono = null;
    let vinculo = null;
    for (const g of parenGroups) {
        if (/\d{4,}/.test(g)) {
            telefono = g.slice(0, 191);
        } else if (g) {
            vinculo = normalizeText(g).slice(0, 50);
        }
    }

    return {
        nombre: parsedName.nombre,
        apellido: parsedName.apellido,
        dni: null,
        telefono,
        email: null,
        parentesco: vinculo || 'CONTACTO DE URGENCIA'
    };
}

function loadTcaAuxFromCsv(csvPath, modalidadFilter = 'ALL', anioLectivo = '2026') {
    const raw = fs.readFileSync(csvPath, 'utf8');
    const rows = parseCSV(raw);
    if (rows.length < 2) {return [];}

    const headers = rows[0].map(h => h.trim());
    const idx = Object.fromEntries(headers.map((h, i) => [h, i]));
    const getCol = (r, name) => (idx[name] !== undefined && r[idx[name]] !== undefined ? String(r[idx[name]]).trim() : '');

    const filterNorm = normModalidad(modalidadFilter);
    const result = [];

    for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r.some(v => v && v.trim())) {continue;}

        if (getCol(r, 'MATRICULA') !== String(anioLectivo)) {continue;}
        if (/^s[ií]$/i.test(getCol(r, 'BAJA'))) {continue;}

        const cursoSpec = parseCursoCsvTcaAux(getCol(r, 'CURSO'));
        if (!cursoSpec) {continue;}
        if (filterNorm !== 'ALL' && cursoSpec.modalidad !== filterNorm) {continue;}

        result.push({
            rowNumber: i + 1,
            rawNombre: getCol(r, 'APELLIDO Y NOMBRE'),
            dniRaw: getCol(r, 'DU (DNI)'),
            fechaNacRaw: getCol(r, 'F NAC'),
            cursoRaw: getCol(r, 'CURSO'),
            cursoSpec,
            emailAlumnoRaw: getCol(r, 'CORREO ALUMNO'),
            direccionRaw: getCol(r, 'DIRECCION ALUMNO'),
            localidadRaw: getCol(r, 'LOCALIDAD ALUMNO'),
            observacionesRaw: getCol(r, 'OBSERVACIONES')
        });
    }
    return result;
}

async function main() {
    const args = process.argv.slice(2);
    const checkOnly = args.includes('--check-file');
    const apply = !checkOnly && args.includes('--apply');
    const fileArg = args.find(a => a.startsWith('--file='));
    const modArg = args.find(a => a.startsWith('--modalidad='));
    const anioArg = args.find(a => a.startsWith('--anio='));

    const csvPath = fileArg ? fileArg.slice('--file='.length) : DEFAULT_CSV_PATH;
    const modalidadFilter = (modArg ? modArg.slice('--modalidad='.length) : 'ALL').toUpperCase();
    const anioLectivo = anioArg ? parseInt(anioArg.slice('--anio='.length), 10) : DEFAULT_ANIO_LECTIVO;

    if (!fs.existsSync(csvPath)) {
        console.error(`❌ No se encontró el archivo CSV: ${csvPath}`);
        process.exit(1);
    }

    const modoLabel = checkOnly ? 'SOLO LECTURA CSV (--check-file)' : (apply ? 'ESCRITURA REAL (--apply)' : 'SIMULACIÓN (--dry-run)');
    console.log(`\n📘 Importador ${modalidadFilter} ${anioLectivo} — Modo: ${modoLabel}`);
    console.log(`📄 Archivo: ${csvPath}\n`);

    const filas = loadTcaAuxFromCsv(csvPath, modalidadFilter, String(anioLectivo));
    const db = checkOnly ? null : require('../config/database');

    let cursosDb = [];
    let systemUserId = 1;
    const usedEmails = new Set();

    if (!checkOnly) {
        const [colCheck] = await db.query("SHOW COLUMNS FROM alumnos LIKE 'fecha_nacimiento'");
        const fechaNullable = colCheck[0] && colCheck[0].Null === 'YES';
        const [famColCheck] = await db.query("SHOW COLUMNS FROM familiares LIKE 'dni'");
        const famDniNullable = famColCheck[0] && famColCheck[0].Null === 'YES';
        if (!fechaNullable || !famDniNullable) {
            console.error('❌ Falta ejecutar migraciones 2026_12_08 antes de importar.');
            await db.end();
            process.exit(1);
        }

        const [cursosRows] = await db.query(
            "SELECT id, anio, division, modalidad, especialidad, turno FROM cursos WHERE deleted_at IS NULL AND UPPER(REPLACE(modalidad, '.', '')) IN ('TCA', 'AUX')"
        );
        cursosDb = cursosRows;

        const [adminRows] = await db.query("SELECT id FROM usuarios WHERE activo = 1 ORDER BY id ASC LIMIT 1");
        systemUserId = adminRows[0] ? adminRows[0].id : 1;

        const [existingEmails] = await db.query("SELECT LOWER(email) AS email FROM alumnos WHERE email IS NOT NULL");
        existingEmails.forEach(r => usedEmails.add(r.email));
    }

    const stats = {
        totalFilas: filas.length,
        creados: 0,
        existentesCompletados: 0,
        existentesYaMatriculados: 0,
        familiaresAgregados: 0,
        inscripcionesCreadas: 0,
        omitidosSinDni: 0,
        omitidosSinCurso: 0,
        omitidosEliminados: 0,
        warnings: []
    };

    const seenInRun = new Set();

    for (const item of filas) {
        const dni = parseNumericString(item.dniRaw);
        const parsedName = splitApellidoNombreCsv(item.rawNombre);
        if (!dni || !parsedName) {
            stats.omitidosSinDni++;
            stats.warnings.push(`[Fila ${item.rowNumber}] Omitida por falta de DNI o nombre: "${item.rawNombre}"`);
            continue;
        }

        const cursoDb = checkOnly
            ? { id: item.cursoRaw, anio: item.cursoSpec.anio, division: item.cursoSpec.division }
            : findMatchingCursoDb(item.cursoSpec, cursosDb);

        if (!cursoDb) {
            stats.omitidosSinCurso++;
            stats.warnings.push(`[Fila ${item.rowNumber}] Curso no encontrado en BD para "${item.cursoRaw}" (DNI ${dni})`);
            continue;
        }

        const { apellido, nombre } = parsedName;
        const fechaNac = parseExcelOrTextDate(item.fechaNacRaw);
        let emailAlumno = extractValidEmail(item.emailAlumnoRaw);

        const dom = normalizeText(item.direccionRaw);
        const loc = normalizeText(item.localidadRaw);
        let direccion = dom || null;
        if (dom && loc && !dom.includes(loc)) {
            direccion = `${dom} (${loc})`.slice(0, 191);
        } else if (direccion) {
            direccion = direccion.slice(0, 191);
        }

        const contactoUrgencia = parseContactoUrgencia(item.observacionesRaw);
        const familiares = contactoUrgencia ? [contactoUrgencia] : [];

        if (checkOnly) {
            const firstTimeDni = !seenInRun.has(dni);
            seenInRun.add(dni);
            if (firstTimeDni) {
                if (emailAlumno && usedEmails.has(emailAlumno)) {
                    stats.warnings.push(`[Fila ${item.rowNumber}] DNI ${dni}: email duplicado (${emailAlumno}), se guardará NULL.`);
                    emailAlumno = null;
                }
                if (emailAlumno) {usedEmails.add(emailAlumno);}
                stats.creados++;
                stats.familiaresAgregados += familiares.length;
            } else {
                stats.existentesCompletados++;
            }
            stats.inscripcionesCreadas++;
            continue;
        }

        const [existing] = await db.query("SELECT id, deleted_at FROM alumnos WHERE dni = ? LIMIT 1", [dni]);

        if (existing.length > 0) {
            const alumno = existing[0];
            if (alumno.deleted_at) {
                stats.omitidosEliminados++;
                stats.warnings.push(`[Fila ${item.rowNumber}] DNI ${dni} (${apellido}, ${nombre}) eliminado lógicamente; omitido.`);
                continue;
            }

            const [famCount] = await db.query("SELECT COUNT(*) AS total FROM familiares WHERE alumno_id = ?", [alumno.id]);
            const necesitaFamiliares = famCount[0].total === 0 && familiares.length > 0;

            const [inscRows] = await db.query(
                "SELECT id, curso_id FROM inscripciones WHERE alumno_id = ? AND anio_lectivo = ?",
                [alumno.id, anioLectivo]
            );
            const yaEnCurso = inscRows.some(i => Number(i.curso_id) === Number(cursoDb.id));

            if (!necesitaFamiliares && yaEnCurso) {
                stats.existentesYaMatriculados++;
                continue;
            }

            if (!apply) {
                stats.existentesCompletados++;
                if (necesitaFamiliares) {stats.familiaresAgregados += familiares.length;}
                if (!yaEnCurso) {stats.inscripcionesCreadas++;}
                continue;
            }

            const conn = await db.getConnection();
            try {
                await conn.beginTransaction();
                let famInserted = 0;
                let inscInserted = 0;

                if (necesitaFamiliares) {
                    for (const f of familiares) {
                        await conn.query(
                            `INSERT INTO familiares (nombre, apellido, dni, telefono, email, parentesco, alumno_id, created_at, updated_at)
                             VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                            [f.nombre, f.apellido, f.dni, f.telefono, f.email, f.parentesco, alumno.id]
                        );
                        famInserted++;
                    }
                }
                if (!yaEnCurso) {
                    await conn.query(
                        `INSERT INTO inscripciones (alumno_id, curso_id, anio_lectivo, created_at, updated_at)
                         VALUES (?, ?, ?, NOW(), NOW())`,
                        [alumno.id, cursoDb.id, anioLectivo]
                    );
                    await conn.query(
                        `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                         VALUES (?, 'matriculacion', CURDATE(), ?, ?)`,
                        [alumno.id, JSON.stringify({ curso_id: cursoDb.id, curso_nombre: `${cursoDb.anio}${cursoDb.division || ''}`, anio_lectivo: anioLectivo }), systemUserId]
                    );
                    inscInserted++;
                }

                await conn.commit();
                stats.familiaresAgregados += famInserted;
                stats.inscripcionesCreadas += inscInserted;
                stats.existentesCompletados++;
            } catch (err) {
                await conn.rollback();
                stats.warnings.push(`[Fila ${item.rowNumber}] Error completando DNI ${dni}: ${err.message}`);
            } finally {
                conn.release();
            }
        } else {
            if (emailAlumno && usedEmails.has(emailAlumno)) {
                stats.warnings.push(`[Fila ${item.rowNumber}] DNI ${dni}: email duplicado (${emailAlumno}), se guardará NULL.`);
                emailAlumno = null;
            }
            if (emailAlumno) {usedEmails.add(emailAlumno);}

            if (!apply) {
                stats.creados++;
                stats.familiaresAgregados += familiares.length;
                stats.inscripcionesCreadas++;
                continue;
            }

            const conn = await db.getConnection();
            try {
                await conn.beginTransaction();
                const [resAlu] = await conn.query(
                    `INSERT INTO alumnos (apellido, nombre, dni, fecha_nacimiento, direccion, email, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                    [apellido, nombre, dni, fechaNac, direccion, emailAlumno]
                );
                const alumnoId = resAlu.insertId;

                let famInserted = 0;
                for (const f of familiares) {
                    await conn.query(
                        `INSERT INTO familiares (nombre, apellido, dni, telefono, email, parentesco, alumno_id, created_at, updated_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                        [f.nombre, f.apellido, f.dni, f.telefono, f.email, f.parentesco, alumnoId]
                    );
                    famInserted++;
                }

                await conn.query(
                    `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                     VALUES (?, 'alta', CURDATE(), ?, ?)`,
                    [alumnoId, JSON.stringify({ detalle: `Carga masiva ${modalidadFilter} ${anioLectivo}` }), systemUserId]
                );

                await conn.query(
                    `INSERT INTO inscripciones (alumno_id, curso_id, anio_lectivo, created_at, updated_at)
                     VALUES (?, ?, ?, NOW(), NOW())`,
                    [alumnoId, cursoDb.id, anioLectivo]
                );
                await conn.query(
                    `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                     VALUES (?, 'matriculacion', CURDATE(), ?, ?)`,
                    [alumnoId, JSON.stringify({ curso_id: cursoDb.id, curso_nombre: `${cursoDb.anio}${cursoDb.division || ''}`, anio_lectivo: anioLectivo }), systemUserId]
                );

                await conn.commit();
                stats.familiaresAgregados += famInserted;
                stats.inscripcionesCreadas++;
                stats.creados++;
            } catch (err) {
                await conn.rollback();
                stats.warnings.push(`[Fila ${item.rowNumber}] Error creando DNI ${dni}: ${err.message}`);
            } finally {
                conn.release();
            }
        }
    }

    if (apply) {
        const AuditoriaService = require('../src/api/services/auditoria.service');
        await AuditoriaService.registrar(systemUserId, `IMPORT_${modalidadFilter}`, 'ALUMNOS', null, {
            anioLectivo,
            modalidad: modalidadFilter,
            archivo: path.basename(csvPath),
            totalFilas: stats.totalFilas,
            creados: stats.creados,
            existentesCompletados: stats.existentesCompletados,
            existentesYaMatriculados: stats.existentesYaMatriculados,
            familiaresAgregados: stats.familiaresAgregados,
            inscripcionesCreadas: stats.inscripcionesCreadas,
            omitidosSinCurso: stats.omitidosSinCurso,
            warnings: stats.warnings.length
        });
    }

    console.log('=== RESUMEN ===');
    console.log(`Filas procesadas (${modalidadFilter}) : ${stats.totalFilas}`);
    console.log(`Alumnos nuevos a crear    : ${stats.creados}`);
    console.log(`Existentes completados    : ${stats.existentesCompletados}`);
    console.log(`Existentes ya completos   : ${stats.existentesYaMatriculados}`);
    console.log(`Contactos urgencia        : ${stats.familiaresAgregados}`);
    console.log(`Inscripciones ${anioLectivo}        : ${stats.inscripcionesCreadas}`);
    console.log(`Omitidos sin DNI/nombre   : ${stats.omitidosSinDni}`);
    console.log(`Omitidos curso no hallado : ${stats.omitidosSinCurso}`);
    console.log(`Omitidos (eliminados BD)  : ${stats.omitidosEliminados}`);
    console.log(`Avisos / advertencias     : ${stats.warnings.length}`);
    if (stats.warnings.length > 0) {
        console.log('\n=== DETALLE DE AVISOS ===');
        stats.warnings.forEach(w => console.log(` - ${w}`));
    }

    if (db) {await db.end();}
}

if (require.main === module) {
    main().catch(async err => {
        console.error('❌ Error fatal en importador TCA/AUX:', err);
        try {
            const db = require('../config/database');
            await db.end();
        } catch (_) { /* ignore */ }
        process.exit(1);
    });
}

module.exports = {
    parseCursoCsvTcaAux,
    findMatchingCursoDb,
    parseContactoUrgencia,
    loadTcaAuxFromCsv
};

/**
 * Importador de Ingresantes B.E.C 2027 desde alumnos_bd.csv.
 *
 * Uso:
 *   node scripts/importar_ingresantes_2027.js --check-file
 *   node scripts/importar_ingresantes_2027.js --file="/ruta/alumnos_bd.csv"
 *   node scripts/importar_ingresantes_2027.js --file="/ruta/alumnos_bd.csv" --apply
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { normalizeText } = require('../src/api/utils/string.util');
const { parseNumericString, extractValidEmail } = require('./importar_bec_2026');

const DEFAULT_CSV_PATH = 'C:\\Users\\Compumar\\Downloads\\alumnos_bd.csv';
const DEFAULT_ANIO_LECTIVO = 2027;

const SURNAME_PARTICLES = new Set([
    'DE', 'DEL', 'LA', 'LAS', 'LOS', 'DI', 'DA', 'DO', 'DOS', 'SAN', 'SANTA', 'VON', 'VAN', 'MC', 'MAC'
]);

function parseCSV(str) {
    const cleanStr = String(str || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let cur = '';
    let inQuotes = false;

    for (let i = 0; i < cleanStr.length; i++) {
        const c = cleanStr[i];
        const next = cleanStr[i + 1];
        if (inQuotes) {
            if (c === '"' && next === '"') {
                cur += '"';
                i++;
            } else if (c === '"') {
                inQuotes = false;
            } else {
                cur += c;
            }
        } else if (c === '"') {
            inQuotes = true;
        } else if (c === ',') {
            row.push(cur);
            cur = '';
        } else if (c === '\r' && next === '\n') {
            row.push(cur);
            rows.push(row);
            row = [];
            cur = '';
            i++;
        } else if (c === '\n') {
            row.push(cur);
            rows.push(row);
            row = [];
            cur = '';
        } else {
            cur += c;
        }
    }
    if (cur.length > 0 || row.length > 0) {
        row.push(cur);
        rows.push(row);
    }
    return rows;
}

function splitApellidoNombreCsv(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) {return null;}

    if (trimmed.includes(',')) {
        const [ap, ...rest] = trimmed.split(',');
        const apellido = normalizeText(ap);
        const nombre = normalizeText(rest.join(' '));
        if (apellido && nombre) {return { apellido, nombre };}
    }

    // Doble espacio explícito separando apellido y nombre
    const dblMatch = /^(.+?)\s{2,}(.+)$/.exec(trimmed);
    if (dblMatch) {
        const apellido = normalizeText(dblMatch[1]);
        const nombre = normalizeText(dblMatch[2]);
        if (apellido && nombre) {return { apellido, nombre };}
    }

    const tokens = normalizeText(trimmed).split(/\s+/).filter(Boolean);
    if (tokens.length === 1) {
        return { apellido: tokens[0], nombre: tokens[0] };
    }

    // Mantener partículas de apellido compuestas (ej. D' ANDREA, DE LA CRUZ)
    let splitIdx = 1;
    while (splitIdx < tokens.length - 1) {
        const prev = tokens[splitIdx - 1];
        if (prev.endsWith("'") || SURNAME_PARTICLES.has(prev)) {
            splitIdx++;
        } else {
            break;
        }
    }

    return {
        apellido: tokens.slice(0, splitIdx).join(' '),
        nombre: tokens.slice(splitIdx).join(' ')
    };
}

function loadIngresantesFromCsv(csvPath, targetMatricula = '2027') {
    const raw = fs.readFileSync(csvPath, 'utf8');
    const rows = parseCSV(raw);
    if (rows.length < 2) {return [];}

    const headers = rows[0].map(h => h.trim());
    const idx = Object.fromEntries(headers.map((h, i) => [h, i]));
    const getCol = (r, name) => (idx[name] !== undefined && r[idx[name]] !== undefined ? String(r[idx[name]]).trim() : '');

    const result = [];
    for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r.some(v => v && v.trim())) {continue;}

        const matricula = getCol(r, 'MATRICULA');
        const baja = getCol(r, 'BAJA');
        if (matricula !== String(targetMatricula)) {continue;}
        if (/^s[ií]$/i.test(baja)) {continue;}

        result.push({
            rowNumber: i + 1,
            rawNombre: getCol(r, 'APELLIDO Y NOMBRE'),
            dniRaw: getCol(r, 'DU (DNI)'),
            cursoRaw: getCol(r, 'CURSO'),
            emailAlumnoRaw: getCol(r, 'CORREO ALUMNO'),
            emailFamiliaRaw: getCol(r, 'CORREO FAMILIAS'),
            direccionRaw: getCol(r, 'DIRECCION ALUMNO'),
            localidadRaw: getCol(r, 'LOCALIDAD ALUMNO')
        });
    }
    return result;
}

async function main() {
    const args = process.argv.slice(2);
    const checkOnly = args.includes('--check-file');
    const apply = !checkOnly && args.includes('--apply');
    const fileArg = args.find(a => a.startsWith('--file='));
    const anioArg = args.find(a => a.startsWith('--anio='));
    const csvPath = fileArg ? fileArg.slice('--file='.length) : DEFAULT_CSV_PATH;
    const anioLectivo = anioArg ? parseInt(anioArg.slice('--anio='.length), 10) : DEFAULT_ANIO_LECTIVO;

    if (!fs.existsSync(csvPath)) {
        console.error(`❌ No se encontró el archivo CSV: ${csvPath}`);
        process.exit(1);
    }

    const modoLabel = checkOnly ? 'SOLO LECTURA CSV (--check-file)' : (apply ? 'ESCRITURA REAL (--apply)' : 'SIMULACIÓN (--dry-run)');
    console.log(`\n📘 Importador Ingresantes B.E.C ${anioLectivo} — Modo: ${modoLabel}`);
    console.log(`📄 Archivo: ${csvPath}\n`);

    const filas = loadIngresantesFromCsv(csvPath, String(anioLectivo));
    const db = checkOnly ? null : require('../config/database');

    let cursoIngresantes = { id: 0, nombre: '1º INGRESANTES B.E.C' };
    let systemUserId = 1;
    const usedEmails = new Set();

    if (!checkOnly) {
        const [colCheck] = await db.query("SHOW COLUMNS FROM alumnos LIKE 'fecha_nacimiento'");
        const fechaNullable = colCheck[0] && colCheck[0].Null === 'YES';
        const [famColCheck] = await db.query("SHOW COLUMNS FROM familiares LIKE 'dni'");
        const famDniNullable = famColCheck[0] && famColCheck[0].Null === 'YES';
        if (!fechaNullable || !famDniNullable) {
            console.error('❌ Falta ejecutar migraciones 2026_12_08 (fecha_nacimiento nullable y familiares.dni nullable).');
            await db.end();
            process.exit(1);
        }

        const [cursosRows] = await db.query(
            `SELECT id, anio, division, modalidad, especialidad
             FROM cursos
             WHERE deleted_at IS NULL
               AND UPPER(REPLACE(modalidad, '.', '')) = 'BEC'
               AND UPPER(TRIM(COALESCE(especialidad, ''))) LIKE 'INGRESANTE%'
             LIMIT 1`
        );
        if (cursosRows.length === 0) {
            console.error('❌ No se encontró el curso "INGRESANTES" de modalidad B.E.C en la BD.');
            await db.end();
            process.exit(1);
        }
        cursoIngresantes = cursosRows[0];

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
        omitidosEliminados: 0,
        warnings: []
    };

    for (const item of filas) {
        const dni = parseNumericString(item.dniRaw);
        const parsedName = splitApellidoNombreCsv(item.rawNombre);

        if (!dni || !parsedName) {
            stats.omitidosSinDni++;
            stats.warnings.push(`[Fila ${item.rowNumber}] Omitida por falta de DNI o nombre: "${item.rawNombre}" (${item.dniRaw})`);
            continue;
        }

        const { apellido, nombre } = parsedName;
        let emailAlumno = extractValidEmail(item.emailAlumnoRaw);
        const emailFamilia = extractValidEmail(item.emailFamiliaRaw);

        const dom = normalizeText(item.direccionRaw);
        const loc = normalizeText(item.localidadRaw);
        let direccion = dom || null;
        if (dom && loc && !dom.includes(loc)) {
            direccion = `${dom} (${loc})`.slice(0, 191);
        } else if (direccion) {
            direccion = direccion.slice(0, 191);
        }

        const familiares = emailFamilia ? [{
            nombre: 'FAMILIA',
            apellido,
            dni: null,
            telefono: null,
            email: emailFamilia,
            parentesco: 'TUTOR / ENCARGADO'
        }] : [];

        if (checkOnly) {
            if (emailAlumno && usedEmails.has(emailAlumno)) {
                stats.warnings.push(`[Fila ${item.rowNumber}] DNI ${dni}: email duplicado (${emailAlumno}), se guardará NULL.`);
                emailAlumno = null;
            }
            if (emailAlumno) {usedEmails.add(emailAlumno);}
            stats.creados++;
            stats.familiaresAgregados += familiares.length;
            stats.inscripcionesCreadas++;
            continue;
        }

        const [existing] = await db.query("SELECT id, deleted_at FROM alumnos WHERE dni = ? LIMIT 1", [dni]);

        if (existing.length > 0) {
            const alumno = existing[0];
            if (alumno.deleted_at) {
                stats.omitidosEliminados++;
                stats.warnings.push(`[Fila ${item.rowNumber}] DNI ${dni} (${apellido}, ${nombre}) está eliminado lógicamente; omitido.`);
                continue;
            }

            const [famCount] = await db.query("SELECT COUNT(*) AS total FROM familiares WHERE alumno_id = ?", [alumno.id]);
            const necesitaFamiliares = famCount[0].total === 0 && familiares.length > 0;

            const [inscRows] = await db.query(
                `SELECT i.id, i.curso_id, c.modalidad
                 FROM inscripciones i
                 JOIN cursos c ON i.curso_id = c.id
                 WHERE i.alumno_id = ? AND i.anio_lectivo = ?`,
                [alumno.id, anioLectivo]
            );
            const yaEnBec = inscRows.some(i => String(i.modalidad || '').toUpperCase().replace(/[^A-Z]/g, '') === 'BEC');

            if (!necesitaFamiliares && yaEnBec) {
                stats.existentesYaMatriculados++;
                continue;
            }

            if (!apply) {
                stats.existentesCompletados++;
                if (necesitaFamiliares) {stats.familiaresAgregados += familiares.length;}
                if (!yaEnBec) {stats.inscripcionesCreadas++;}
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
                if (!yaEnBec) {
                    await conn.query(
                        `INSERT INTO inscripciones (alumno_id, curso_id, anio_lectivo, created_at, updated_at)
                         VALUES (?, ?, ?, NOW(), NOW())`,
                        [alumno.id, cursoIngresantes.id, anioLectivo]
                    );
                    await conn.query(
                        `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                         VALUES (?, 'matriculacion', CURDATE(), ?, ?)`,
                        [alumno.id, JSON.stringify({ curso_id: cursoIngresantes.id, curso_nombre: '1º INGRESANTES B.E.C', anio_lectivo: anioLectivo }), systemUserId]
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
                stats.warnings.push(`[Fila ${item.rowNumber}] DNI ${dni}: email de alumno duplicado (${emailAlumno}), se guardará NULL.`);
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
                     VALUES (?, ?, ?, NULL, ?, ?, NOW(), NOW())`,
                    [apellido, nombre, dni, direccion, emailAlumno]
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
                    [alumnoId, JSON.stringify({ detalle: `Carga masiva Ingresantes BEC ${anioLectivo}` }), systemUserId]
                );

                await conn.query(
                    `INSERT INTO inscripciones (alumno_id, curso_id, anio_lectivo, created_at, updated_at)
                     VALUES (?, ?, ?, NOW(), NOW())`,
                    [alumnoId, cursoIngresantes.id, anioLectivo]
                );
                await conn.query(
                    `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                     VALUES (?, 'matriculacion', CURDATE(), ?, ?)`,
                    [alumnoId, JSON.stringify({ curso_id: cursoIngresantes.id, curso_nombre: '1º INGRESANTES B.E.C', anio_lectivo: anioLectivo }), systemUserId]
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
        await AuditoriaService.registrar(systemUserId, 'IMPORT_INGRESANTES', 'ALUMNOS', null, {
            anioLectivo,
            archivo: path.basename(csvPath),
            curso_id: cursoIngresantes.id,
            totalFilas: stats.totalFilas,
            creados: stats.creados,
            existentesCompletados: stats.existentesCompletados,
            existentesYaMatriculados: stats.existentesYaMatriculados,
            familiaresAgregados: stats.familiaresAgregados,
            inscripcionesCreadas: stats.inscripcionesCreadas,
            warnings: stats.warnings.length
        });
    }

    console.log('=== RESUMEN ===');
    console.log(`Filas de ingresantes      : ${stats.totalFilas}`);
    console.log(`Alumnos nuevos a crear    : ${stats.creados}`);
    console.log(`Existentes completados    : ${stats.existentesCompletados}`);
    console.log(`Existentes ya completos   : ${stats.existentesYaMatriculados}`);
    console.log(`Familiares (mail tutor)   : ${stats.familiaresAgregados}`);
    console.log(`Inscripciones ${anioLectivo}        : ${stats.inscripcionesCreadas}`);
    console.log(`Omitidos sin DNI/nombre   : ${stats.omitidosSinDni}`);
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
        console.error('❌ Error fatal en importador ingresantes:', err);
        try {
            const db = require('../config/database');
            await db.end();
        } catch (_) { /* ignore */ }
        process.exit(1);
    });
}

module.exports = {
    parseCSV,
    splitApellidoNombreCsv,
    loadIngresantesFromCsv
};

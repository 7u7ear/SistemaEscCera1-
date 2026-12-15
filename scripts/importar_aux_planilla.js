/**
 * Importador de planilla individual de curso AUX (.xlsx) — ej. "1ro mod.xlsx".
 *
 * Uso:
 *   node scripts/importar_aux_planilla.js --check-file
 *   node scripts/importar_aux_planilla.js --file="/root/1ro mod.xlsx"
 *   node scripts/importar_aux_planilla.js --file="/root/1ro mod.xlsx" --apply
 *
 * Opcionales:
 *   --anio-curso="1º" --especialidad="MODELADO" --turno="TARDE" --anio-lectivo=2026
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { normalizeText } = require('../src/api/utils/string.util');
const { readXlsxSheets, parseNumericString, parseExcelOrTextDate, extractValidEmail, splitAdultName } = require('./importar_bec_2026');
const { splitApellidoNombreCsv } = require('./importar_ingresantes_2027');
const { findMatchingCursoDb } = require('./importar_tca_aux_2026');

const DEFAULT_XLSX_PATH = 'C:\\Users\\Compumar\\Downloads\\1ro mod.xlsx';

function resolveAuxPlanillaCols(headerRow) {
    const findCol = (matcher) => {
        if (!headerRow) {return null;}
        for (const [idx, val] of headerRow.entries()) {
            const clean = String(val || '').replace(/\s+/g, ' ').trim();
            if (matcher(clean)) {return idx;}
        }
        return null;
    };

    return {
        nombre: findCol(v => /APELLIDO\s+Y\s+NOMBRE/i.test(v)),
        dni: findCol(v => /D\.?\s*N\.?\s*I/i.test(v)),
        mail: findCol(v => /^E?-?MAIL$/i.test(v) || /CORREO/i.test(v)),
        domicilio: findCol(v => /DOMICILIO|DIRECCION/i.test(v)),
        fechaNac: findCol(v => /FECHA\s+DE\s+NACIMIENTO|F\s*NAC/i.test(v)),
        contactoNombre: findCol(v => /CONTACTO\s+DE\s+URGENCIA/i.test(v)),
        contactoTel: findCol(v => /TELEFONO\s+DE\s+URGENCIA|TEL[EÉ]FONO\s+URGENCIA/i.test(v)),
        seMatriculo: findCol(v => /SE\s+MATRICUL/i.test(v))
    };
}

function parseContactoConTelefono(rawNombre, rawTelefono) {
    const rawNom = String(rawNombre || '').trim();
    if (!rawNom) {return null;}

    let parentesco = null;
    const cleanName = rawNom.replace(/\(([^)]+)\)/g, (_, inner) => {
        const cleanInner = normalizeText(inner);
        if (cleanInner) {parentesco = cleanInner.slice(0, 50);}
        return ' ';
    }).replace(/\s+/g, ' ').trim();

    const parsedName = splitAdultName(cleanName);
    if (!parsedName) {return null;}

    const rawTelStr = String(rawTelefono || '').trim();
    const telefono = parseNumericString(rawTelStr) || rawTelStr || null;

    return {
        nombre: parsedName.nombre,
        apellido: parsedName.apellido,
        dni: null,
        telefono: telefono ? String(telefono).slice(0, 191) : null,
        email: null,
        parentesco: parentesco || 'CONTACTO DE URGENCIA'
    };
}

function loadAuxPlanillaRows(xlsxPath) {
    const sheets = readXlsxSheets(xlsxPath);
    const sh = sheets.find(s => s.rows && s.rows.length >= 2);
    if (!sh) {return [];}

    const nonEmpty = sh.rows.filter(r => [...r.values()].some(v => v && v.trim()));
    if (nonEmpty.length < 2) {return [];}

    const cols = resolveAuxPlanillaCols(nonEmpty[0]);
    const g = (rowMap, colIdx) => (colIdx !== null && colIdx !== undefined ? (rowMap.get(colIdx) || '').trim() : '');

    const result = [];
    for (let i = 1; i < nonEmpty.length; i++) {
        const r = nonEmpty[i];
        const rawNombre = g(r, cols.nombre);
        const dniRaw = g(r, cols.dni);
        if (!rawNombre && !dniRaw) {continue;}

        const seMat = g(r, cols.seMatriculo);
        if (/^(no|baja)$/i.test(seMat)) {continue;}

        result.push({
            rowNumber: i + 1,
            rawNombre,
            dniRaw,
            mailRaw: g(r, cols.mail),
            domicilioRaw: g(r, cols.domicilio),
            fechaNacRaw: g(r, cols.fechaNac),
            contactoNombreRaw: g(r, cols.contactoNombre),
            contactoTelRaw: g(r, cols.contactoTel)
        });
    }
    return result;
}

function getArgValue(args, prefix, fallback) {
    const found = args.find(a => a.startsWith(prefix));
    return found ? found.slice(prefix.length) : fallback;
}

async function main() {
    const args = process.argv.slice(2);
    const checkOnly = args.includes('--check-file');
    const apply = !checkOnly && args.includes('--apply');

    const xlsxPath = getArgValue(args, '--file=', DEFAULT_XLSX_PATH);
    const anioCurso = getArgValue(args, '--anio-curso=', '1º');
    const especialidad = normalizeText(getArgValue(args, '--especialidad=', 'MODELADO'));
    const turno = normalizeText(getArgValue(args, '--turno=', 'TARDE'));
    const anioLectivo = parseInt(getArgValue(args, '--anio-lectivo=', '2026'), 10);

    if (!fs.existsSync(xlsxPath)) {
        console.error(`❌ No se encontró el archivo: ${xlsxPath}`);
        process.exit(1);
    }

    const modoLabel = checkOnly ? 'SOLO LECTURA EXCEL (--check-file)' : (apply ? 'ESCRITURA REAL (--apply)' : 'SIMULACIÓN (--dry-run)');
    console.log(`\n📘 Importador AUX ${anioCurso} ${especialidad} (${turno}) ${anioLectivo} — Modo: ${modoLabel}`);
    console.log(`📄 Archivo: ${xlsxPath}\n`);

    const filas = loadAuxPlanillaRows(xlsxPath);
    const db = checkOnly ? null : require('../config/database');

    let cursoDb = { id: 0, anio: anioCurso, division: '', especialidad, turno };
    let systemUserId = 1;
    let emailIsUnique = false;
    const usedEmails = new Set();

    if (!checkOnly) {
        const [colCheck] = await db.query("SHOW COLUMNS FROM alumnos LIKE 'fecha_nacimiento'");
        if (!colCheck[0] || colCheck[0].Null !== 'YES') {
            console.error('❌ Falta migración fecha_nacimiento nullable.');
            await db.end();
            process.exit(1);
        }

        const [emailIdx] = await db.query("SHOW INDEX FROM alumnos WHERE Column_name = 'email' AND Non_unique = 0");
        emailIsUnique = emailIdx.length > 0;
        if (emailIsUnique) {
            const [existingEmails] = await db.query("SELECT LOWER(email) AS email FROM alumnos WHERE email IS NOT NULL");
            existingEmails.forEach(r => usedEmails.add(r.email));
        }

        const [cursosRows] = await db.query(
            "SELECT id, anio, division, modalidad, especialidad, turno FROM cursos WHERE deleted_at IS NULL AND UPPER(REPLACE(modalidad, '.', '')) = 'AUX'"
        );
        cursoDb = findMatchingCursoDb({ modalidad: 'AUX', anio: anioCurso, division: '', especialidad, turno }, cursosRows);
        if (!cursoDb) {
            console.error(`❌ No se encontró el curso AUX ${anioCurso} ${especialidad} (${turno}) en la BD.`);
            await db.end();
            process.exit(1);
        }

        const [adminRows] = await db.query("SELECT id FROM usuarios WHERE activo = 1 ORDER BY id ASC LIMIT 1");
        systemUserId = adminRows[0] ? adminRows[0].id : 1;
    }

    const stats = {
        totalFilas: filas.length,
        creados: 0,
        existentesCompletados: 0,
        existentesYaMatriculados: 0,
        contactosAgregados: 0,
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
            stats.warnings.push(`[Fila ${item.rowNumber}] Omitida por falta de DNI o nombre.`);
            continue;
        }

        const { apellido, nombre } = parsedName;
        const fechaNac = parseExcelOrTextDate(item.fechaNacRaw);
        let emailAlumno = extractValidEmail(item.mailRaw);
        if (item.mailRaw && !emailAlumno) {
            stats.warnings.push(`[Fila ${item.rowNumber}] DNI ${dni}: email inválido ("${item.mailRaw}"), se guardará NULL.`);
        }
        const direccion = item.domicilioRaw ? normalizeText(item.domicilioRaw).slice(0, 191) : null;
        const contacto = parseContactoConTelefono(item.contactoNombreRaw, item.contactoTelRaw);
        const familiares = contacto ? [contacto] : [];

        if (checkOnly) {
            stats.creados++;
            stats.contactosAgregados += familiares.length;
            stats.inscripcionesCreadas++;
            continue;
        }

        const [existing] = await db.query("SELECT id, email, deleted_at FROM alumnos WHERE dni = ? LIMIT 1", [dni]);

        if (existing.length > 0) {
            const alumno = existing[0];
            if (alumno.deleted_at) {
                stats.omitidosEliminados++;
                stats.warnings.push(`[Fila ${item.rowNumber}] DNI ${dni} (${apellido}, ${nombre}) eliminado lógicamente; omitido.`);
                continue;
            }

            const [famCount] = await db.query("SELECT COUNT(*) AS total FROM familiares WHERE alumno_id = ?", [alumno.id]);
            const necesitaFam = famCount[0].total === 0 && familiares.length > 0;
            const [inscRows] = await db.query(
                "SELECT id, curso_id FROM inscripciones WHERE alumno_id = ? AND anio_lectivo = ?",
                [alumno.id, anioLectivo]
            );
            const yaEnCurso = inscRows.some(i => Number(i.curso_id) === Number(cursoDb.id));
            const necesitaEmail = (!alumno.email || !String(alumno.email).trim()) && Boolean(emailAlumno) && (!emailIsUnique || !usedEmails.has(emailAlumno));

            if (yaEnCurso && !necesitaFam && !necesitaEmail) {
                stats.existentesYaMatriculados++;
                continue;
            }

            if (!apply) {
                stats.existentesCompletados++;
                if (necesitaFam) {stats.contactosAgregados += familiares.length;}
                if (!yaEnCurso) {stats.inscripcionesCreadas++;}
                continue;
            }

            const conn = await db.getConnection();
            try {
                await conn.beginTransaction();
                let famInserted = 0;
                let inscInserted = 0;
                if (necesitaEmail) {
                    await conn.query("UPDATE alumnos SET email = ?, updated_at = NOW() WHERE id = ?", [emailAlumno, alumno.id]);
                    if (emailIsUnique) {usedEmails.add(emailAlumno);}
                }
                if (necesitaFam) {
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
                        [alumno.id, JSON.stringify({ curso_id: cursoDb.id, curso_nombre: `${cursoDb.anio} ${especialidad}`, anio_lectivo: anioLectivo }), systemUserId]
                    );
                    inscInserted++;
                }
                await conn.commit();
                stats.contactosAgregados += famInserted;
                stats.inscripcionesCreadas += inscInserted;
                stats.existentesCompletados++;
            } catch (err) {
                await conn.rollback();
                stats.warnings.push(`[Fila ${item.rowNumber}] Error completando DNI ${dni}: ${err.message}`);
            } finally {
                conn.release();
            }
        } else {
            if (emailIsUnique && emailAlumno && usedEmails.has(emailAlumno)) {
                stats.warnings.push(`[Fila ${item.rowNumber}] DNI ${dni}: email duplicado (${emailAlumno}), se guardará NULL.`);
                emailAlumno = null;
            }
            if (emailIsUnique && emailAlumno) {usedEmails.add(emailAlumno);}

            if (!apply) {
                stats.creados++;
                stats.contactosAgregados += familiares.length;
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
                    [alumnoId, JSON.stringify({ detalle: `Carga masiva AUX ${anioCurso} ${especialidad} ${turno} ${anioLectivo}` }), systemUserId]
                );

                await conn.query(
                    `INSERT INTO inscripciones (alumno_id, curso_id, anio_lectivo, created_at, updated_at)
                     VALUES (?, ?, ?, NOW(), NOW())`,
                    [alumnoId, cursoDb.id, anioLectivo]
                );
                await conn.query(
                    `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                     VALUES (?, 'matriculacion', CURDATE(), ?, ?)`,
                    [alumnoId, JSON.stringify({ curso_id: cursoDb.id, curso_nombre: `${cursoDb.anio} ${especialidad}`, anio_lectivo: anioLectivo }), systemUserId]
                );

                await conn.commit();
                stats.contactosAgregados += famInserted;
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
        await AuditoriaService.registrar(systemUserId, 'IMPORT_AUX_PLANILLA', 'ALUMNOS', null, {
            archivo: path.basename(xlsxPath),
            curso_id: cursoDb.id,
            anioLectivo,
            ...stats,
            warnings: stats.warnings.length
        });
    }

    console.log('=== RESUMEN ===');
    console.log(`Filas de alumnos leídas   : ${stats.totalFilas}`);
    console.log(`Alumnos nuevos a crear    : ${stats.creados}`);
    console.log(`Existentes completados    : ${stats.existentesCompletados}`);
    console.log(`Ya matriculados           : ${stats.existentesYaMatriculados}`);
    console.log(`Contactos urgencia        : ${stats.contactosAgregados}`);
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
        console.error('❌ Error fatal en importador AUX planilla:', err);
        try {
            const db = require('../config/database');
            await db.end();
        } catch (_) { /* ignore */ }
        process.exit(1);
    });
}

module.exports = {
    resolveAuxPlanillaCols,
    parseContactoConTelefono,
    loadAuxPlanillaRows
};

/**
 * Importador desde "BASE PRUEBA ALUMNOS.xlsx" (solapa "Ingresantes TCA y AUx"):
 *  - Ingresantes 2027: 1° TCA -> Ingresantes T.C.A (ciclo 2027), 1° AUX -> Ingresantes AUX (ciclo 2027)
 *  - Faltantes 2026: 1° AUX TN (Vitral, Modelado, Decoración) -> ciclo 2026
 *
 * Uso:
 *   node scripts/importar_ingresantes_tca_aux.js --check-file
 *   node scripts/importar_ingresantes_tca_aux.js --file="/root/BASE PRUEBA ALUMNOS.xlsx"
 *   node scripts/importar_ingresantes_tca_aux.js --file="/root/BASE PRUEBA ALUMNOS.xlsx" --apply
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { normalizeText } = require('../src/api/utils/string.util');
const { readXlsxSheets, parseNumericString, parseExcelOrTextDate, extractValidEmail } = require('./importar_bec_2026');
const { splitApellidoNombreCsv } = require('./importar_ingresantes_2027');
const { parseCursoCsvTcaAux, findMatchingCursoDb } = require('./importar_tca_aux_2026');

const DEFAULT_XLSX_PATH = 'C:\\Users\\Compumar\\Downloads\\BASE PRUEBA ALUMNOS.xlsx';
const DEFAULT_SHEET_NAME = 'Ingresantes TCA y AUx';

function resolveSheetColumns(rows) {
    const fallback = {
        baja: 4,
        nombre: 10,
        matricula: 14,
        curso: 15,
        dni: 16,
        fechaNac: 18,
        emailAlumno: 22,
        direccion: 31,
        localidad: 32
    };
    const headerRow = rows[0];
    if (!headerRow) {return fallback;}

    const findCol = (regex, fb) => {
        for (const [idx, val] of headerRow.entries()) {
            const clean = String(val || '').replace(/\s+/g, ' ').trim();
            if (regex.test(clean)) {return idx;}
        }
        return fb;
    };

    return {
        baja: findCol(/^BAJA$/i, fallback.baja),
        nombre: findCol(/APELLIDO\s+Y\s+NOMBRE/i, fallback.nombre),
        matricula: findCol(/^MATRICULA$/i, fallback.matricula),
        curso: findCol(/^CURSO$/i, fallback.curso),
        dni: findCol(/^DU\s*\(DNI\)$/i, fallback.dni),
        fechaNac: findCol(/^F\s*NAC$/i, fallback.fechaNac),
        emailAlumno: findCol(/^CORREO\s+ALUMNO$/i, fallback.emailAlumno),
        direccion: findCol(/^DIRECCION\s+ALUMNO$/i, fallback.direccion),
        localidad: findCol(/^LOCALIDAD\s+ALUMNO$/i, fallback.localidad)
    };
}

function classifyIngresantesTcaAuxRow(matriculaRaw, cursoRaw) {
    const mat = String(matriculaRaw || '').replace(/\.0+$/, '').trim();
    const cursoClean = normalizeText(cursoRaw).replace(/°/g, 'º');
    if (!cursoClean) {return null;}

    if (mat === '2027') {
        if (/\bTCA\b/.test(cursoClean)) {
            return { anioLectivo: 2027, targetType: 'INGRESANTES_TCA', label: 'Ingresantes T.C.A' };
        }
        if (/\bAUX\b/.test(cursoClean)) {
            return { anioLectivo: 2027, targetType: 'INGRESANTES_AUX', label: 'Ingresantes AUX' };
        }
        return null;
    }

    if (mat === '2026' && /\bAUX\b/.test(cursoClean)) {
        const spec = parseCursoCsvTcaAux(cursoRaw);
        if (!spec || spec.modalidad !== 'AUX') {return null;}
        return { anioLectivo: 2026, targetType: 'CURSO_AUX_2026', spec, label: cursoRaw };
    }

    return null;
}

function loadRowsFromXlsx(xlsxPath, sheetName = DEFAULT_SHEET_NAME) {
    const sheets = readXlsxSheets(xlsxPath);
    const sh = sheets.find(s => normalizeText(s.name) === normalizeText(sheetName));
    if (!sh) {
        throw new Error(`No se encontró la solapa "${sheetName}" en ${xlsxPath}`);
    }

    const nonEmpty = sh.rows.filter(r => [...r.values()].some(v => v && v.trim()));
    if (nonEmpty.length < 2) {return [];}

    const cols = resolveSheetColumns(nonEmpty);
    const g = (rowMap, colIdx) => (rowMap.get(colIdx) || '').trim();

    const result = [];
    for (let i = 1; i < nonEmpty.length; i++) {
        const r = nonEmpty[i];
        const baja = g(r, cols.baja);
        if (/^s[ií]$/i.test(baja)) {continue;}

        const matriculaRaw = g(r, cols.matricula);
        const cursoRaw = g(r, cols.curso);
        const target = classifyIngresantesTcaAuxRow(matriculaRaw, cursoRaw);
        if (!target) {continue;}

        result.push({
            rowNumber: i + 1,
            rawNombre: g(r, cols.nombre),
            dniRaw: g(r, cols.dni),
            fechaNacRaw: g(r, cols.fechaNac),
            emailAlumnoRaw: g(r, cols.emailAlumno),
            direccionRaw: g(r, cols.direccion),
            localidadRaw: g(r, cols.localidad),
            cursoRaw,
            target
        });
    }
    return result;
}

async function main() {
    const args = process.argv.slice(2);
    const checkOnly = args.includes('--check-file');
    const apply = !checkOnly && args.includes('--apply');
    const fileArg = args.find(a => a.startsWith('--file='));
    const sheetArg = args.find(a => a.startsWith('--sheet='));

    const xlsxPath = fileArg ? fileArg.slice('--file='.length) : DEFAULT_XLSX_PATH;
    const sheetName = sheetArg ? sheetArg.slice('--sheet='.length) : DEFAULT_SHEET_NAME;

    if (!fs.existsSync(xlsxPath)) {
        console.error(`❌ No se encontró el archivo: ${xlsxPath}`);
        process.exit(1);
    }

    const modoLabel = checkOnly ? 'SOLO LECTURA EXCEL (--check-file)' : (apply ? 'ESCRITURA REAL (--apply)' : 'SIMULACIÓN (--dry-run)');
    console.log(`\n📘 Importador Ingresantes TCA/AUX + 1° AUX TN — Modo: ${modoLabel}`);
    console.log(`📄 Archivo: ${xlsxPath} (solapa "${sheetName}")\n`);

    const filas = loadRowsFromXlsx(xlsxPath, sheetName);
    const db = checkOnly ? null : require('../config/database');

    let cursoIngTca = { id: 'INGRESANTES_TCA', anio: '1º', division: '' };
    let cursoIngAux = { id: 'INGRESANTES_AUX', anio: '1º', division: '' };
    let cursosAuxDb = [];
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
            console.log('⚠️  alumnos.email sigue teniendo índice UNIQUE.');
            if (apply) {
                console.error('❌ Ejecutá primero database/migrations/2026_12_13_alumnos_email_non_unique.sql antes de --apply.');
                await db.end();
                process.exit(1);
            }
        }

        const [cursosRows] = await db.query(
            "SELECT id, anio, division, modalidad, especialidad, turno FROM cursos WHERE deleted_at IS NULL AND UPPER(REPLACE(modalidad, '.', '')) IN ('TCA', 'AUX')"
        );

        const isIng = (c) => String(c.especialidad || '').trim().toUpperCase().startsWith('INGRESANTE');
        const normMod = (m) => String(m || '').toUpperCase().replace(/[^A-Z]/g, '');

        cursoIngTca = cursosRows.find(c => normMod(c.modalidad) === 'TCA' && isIng(c));
        cursoIngAux = cursosRows.find(c => normMod(c.modalidad) === 'AUX' && isIng(c));
        if (!cursoIngTca || !cursoIngAux) {
            console.error('❌ Faltan los cursos "INGRESANTES" de T.C.A y/o AUX en la BD.');
            await db.end();
            process.exit(1);
        }

        cursosAuxDb = cursosRows.filter(c => normMod(c.modalidad) === 'AUX' && !isIng(c));

        const [adminRows] = await db.query("SELECT id FROM usuarios WHERE activo = 1 ORDER BY id ASC LIMIT 1");
        systemUserId = adminRows[0] ? adminRows[0].id : 1;

        if (emailIsUnique) {
            const [existingEmails] = await db.query("SELECT LOWER(email) AS email FROM alumnos WHERE email IS NOT NULL");
            existingEmails.forEach(r => usedEmails.add(r.email));
        }
    }

    const stats = {
        totalFilas: filas.length,
        creados: 0,
        existentesCompletados: 0,
        existentesYaMatriculados: 0,
        inscripciones2027Tca: 0,
        inscripciones2027Aux: 0,
        inscripciones2026Aux: 0,
        omitidosSinDni: 0,
        omitidosSinCurso: 0,
        omitidosEliminados: 0,
        warnings: []
    };

    const seenDni = new Set();
    const seenEnrollment = new Set();

    for (const item of filas) {
        const dni = parseNumericString(item.dniRaw);
        const parsedName = splitApellidoNombreCsv(item.rawNombre);
        if (!dni || !parsedName) {
            stats.omitidosSinDni++;
            stats.warnings.push(`[Fila ${item.rowNumber}] Omitida por falta de DNI o nombre: "${item.rawNombre}"`);
            continue;
        }

        let cursoDb = null;
        if (item.target.targetType === 'INGRESANTES_TCA') {
            cursoDb = cursoIngTca;
        } else if (item.target.targetType === 'INGRESANTES_AUX') {
            cursoDb = cursoIngAux;
        } else if (checkOnly) {
            cursoDb = { id: item.target.label, anio: item.target.spec.anio, division: '' };
        } else {
            cursoDb = findMatchingCursoDb(item.target.spec, cursosAuxDb);
        }

        if (!cursoDb) {
            stats.omitidosSinCurso++;
            stats.warnings.push(`[Fila ${item.rowNumber}] Curso no encontrado en BD para "${item.cursoRaw}" (DNI ${dni})`);
            continue;
        }

        const { apellido, nombre } = parsedName;
        const anioLectivo = item.target.anioLectivo;
        const fechaNac = parseExcelOrTextDate(item.fechaNacRaw);
        let emailAlumno = extractValidEmail(item.emailAlumnoRaw);
        if (item.emailAlumnoRaw && !emailAlumno) {
            stats.warnings.push(`[Fila ${item.rowNumber}] DNI ${dni}: email inválido ("${item.emailAlumnoRaw}"), se guardará NULL.`);
        }

        const dom = normalizeText(item.direccionRaw);
        const loc = normalizeText(item.localidadRaw);
        let direccion = dom || null;
        if (dom && loc && !dom.includes(loc)) {
            direccion = `${dom} (${loc})`.slice(0, 191);
        } else if (direccion) {
            direccion = direccion.slice(0, 191);
        }

        const countEnrollmentStat = () => {
            if (item.target.targetType === 'INGRESANTES_TCA') {stats.inscripciones2027Tca++;}
            else if (item.target.targetType === 'INGRESANTES_AUX') {stats.inscripciones2027Aux++;}
            else {stats.inscripciones2026Aux++;}
        };

        if (checkOnly) {
            const firstDni = !seenDni.has(dni);
            seenDni.add(dni);
            if (firstDni) {
                stats.creados++;
            }
            const enrollKey = `${dni}|${cursoDb.id}|${anioLectivo}`;
            if (seenEnrollment.has(enrollKey)) {
                stats.existentesYaMatriculados++;
            } else {
                seenEnrollment.add(enrollKey);
                if (!firstDni) {stats.existentesCompletados++;}
                countEnrollmentStat();
            }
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

            const [inscRows] = await db.query(
                "SELECT id, curso_id FROM inscripciones WHERE alumno_id = ? AND anio_lectivo = ?",
                [alumno.id, anioLectivo]
            );
            const yaEnCurso = inscRows.some(i => Number(i.curso_id) === Number(cursoDb.id));
            const necesitaEmail = (!alumno.email || !String(alumno.email).trim()) && Boolean(emailAlumno);
            if (yaEnCurso && !necesitaEmail) {
                stats.existentesYaMatriculados++;
                continue;
            }

            if (!apply) {
                const enrollKey = `${dni}|${cursoDb.id}|${anioLectivo}`;
                if (seenEnrollment.has(enrollKey) && !necesitaEmail) {
                    stats.existentesYaMatriculados++;
                } else {
                    seenEnrollment.add(enrollKey);
                    stats.existentesCompletados++;
                    if (!yaEnCurso) {countEnrollmentStat();}
                }
                continue;
            }

            const conn = await db.getConnection();
            try {
                await conn.beginTransaction();
                if (necesitaEmail) {
                    await conn.query("UPDATE alumnos SET email = ?, updated_at = NOW() WHERE id = ?", [emailAlumno, alumno.id]);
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
                        [alumno.id, JSON.stringify({ curso_id: cursoDb.id, curso_nombre: item.target.label, anio_lectivo: anioLectivo }), systemUserId]
                    );
                    countEnrollmentStat();
                }
                await conn.commit();
                stats.existentesCompletados++;
            } catch (err) {
                await conn.rollback();
                stats.warnings.push(`[Fila ${item.rowNumber}] Error matriculando DNI ${dni}: ${err.message}`);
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
                if (!seenDni.has(dni)) {
                    seenDni.add(dni);
                    stats.creados++;
                } else {
                    stats.existentesCompletados++;
                }
                const enrollKey = `${dni}|${cursoDb.id}|${anioLectivo}`;
                if (seenEnrollment.has(enrollKey)) {
                    stats.existentesYaMatriculados++;
                } else {
                    seenEnrollment.add(enrollKey);
                    countEnrollmentStat();
                }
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

                await conn.query(
                    `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                     VALUES (?, 'alta', CURDATE(), ?, ?)`,
                    [alumnoId, JSON.stringify({ detalle: `Carga masiva ${item.target.label} ${anioLectivo}` }), systemUserId]
                );

                await conn.query(
                    `INSERT INTO inscripciones (alumno_id, curso_id, anio_lectivo, created_at, updated_at)
                     VALUES (?, ?, ?, NOW(), NOW())`,
                    [alumnoId, cursoDb.id, anioLectivo]
                );
                await conn.query(
                    `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                     VALUES (?, 'matriculacion', CURDATE(), ?, ?)`,
                    [alumnoId, JSON.stringify({ curso_id: cursoDb.id, curso_nombre: item.target.label, anio_lectivo: anioLectivo }), systemUserId]
                );

                await conn.commit();
                stats.creados++;
                countEnrollmentStat();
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
        await AuditoriaService.registrar(systemUserId, 'IMPORT_INGRESANTES_TCA_AUX', 'ALUMNOS', null, {
            archivo: path.basename(xlsxPath),
            solapa: sheetName,
            ...stats,
            warnings: stats.warnings.length
        });
    }

    console.log('=== RESUMEN ===');
    console.log(`Filas válidas leídas         : ${stats.totalFilas}`);
    console.log(`Alumnos nuevos a crear       : ${stats.creados}`);
    console.log(`Existentes completados       : ${stats.existentesCompletados}`);
    console.log(`Ya matriculados (mismo curso): ${stats.existentesYaMatriculados}`);
    console.log(`Inscrip. Ingresantes TCA 2027: ${stats.inscripciones2027Tca}`);
    console.log(`Inscrip. Ingresantes AUX 2027: ${stats.inscripciones2027Aux}`);
    console.log(`Inscrip. 1° AUX TN 2026      : ${stats.inscripciones2026Aux}`);
    console.log(`Omitidos sin DNI/nombre      : ${stats.omitidosSinDni}`);
    console.log(`Omitidos curso no hallado    : ${stats.omitidosSinCurso}`);
    console.log(`Omitidos (eliminados BD)     : ${stats.omitidosEliminados}`);
    console.log(`Avisos / advertencias        : ${stats.warnings.length}`);
    if (stats.warnings.length > 0) {
        console.log('\n=== DETALLE DE AVISOS ===');
        stats.warnings.forEach(w => console.log(` - ${w}`));
    }

    if (db) {await db.end();}
}

if (require.main === module) {
    main().catch(async err => {
        console.error('❌ Error fatal en importador Ingresantes TCA/AUX:', err);
        try {
            const db = require('../config/database');
            await db.end();
        } catch (_) { /* ignore */ }
        process.exit(1);
    });
}

module.exports = {
    resolveSheetColumns,
    classifyIngresantesTcaAuxRow,
    loadRowsFromXlsx
};

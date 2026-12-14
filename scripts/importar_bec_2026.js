/**
 * Importador masivo de alumnos B.E.C 2026 desde Excel (.xlsx) sin dependencias externas.
 *
 * Uso:
 *   node scripts/importar_bec_2026.js --check-file             -> Verifica lectura del Excel sin conectar a BD
 *   node scripts/importar_bec_2026.js                          -> Simulación (--dry-run) contra la BD
 *   node scripts/importar_bec_2026.js --file="/ruta/archivo.xlsx" --apply -> Ejecución real en BD
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { normalizeText, normalizeEmail } = require('../src/api/utils/string.util');

const DEFAULT_XLSX_PATH = 'C:\\Users\\Compumar\\Downloads\\Listado BEC 2026.xlsx';
const DEFAULT_ANIO_LECTIVO = 2026;

// =========================================================================
// Lector mínimo de .xlsx en Node puro (ZIP Central Directory + XML)
// =========================================================================

function readZipEntries(buffer) {
    // Buscar End of Central Directory (PK\x05\x06) desde el final
    let eocdOffset = -1;
    const minOffset = Math.max(0, buffer.length - 65557);
    for (let i = buffer.length - 22; i >= minOffset; i--) {
        if (buffer.readUInt32LE(i) === 0x06054b50) {
            eocdOffset = i;
            break;
        }
    }
    if (eocdOffset === -1) {
        throw new Error('Archivo .xlsx inválido (no se encontró EOCD ZIP)');
    }

    const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
    const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
    const entries = new Map();

    let offset = cdOffset;
    for (let i = 0; i < totalEntries; i++) {
        if (buffer.readUInt32LE(offset) !== 0x02014b50) {
            break;
        }
        const method = buffer.readUInt16LE(offset + 10);
        const compressedSize = buffer.readUInt32LE(offset + 20);
        const nameLen = buffer.readUInt16LE(offset + 28);
        const extraLen = buffer.readUInt16LE(offset + 30);
        const commentLen = buffer.readUInt16LE(offset + 32);
        const localHeaderOffset = buffer.readUInt32LE(offset + 42);
        const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLen);

        const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
        const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const rawSlice = buffer.subarray(dataStart, dataStart + compressedSize);

        let content;
        if (method === 0) {
            content = rawSlice;
        } else if (method === 8) {
            content = zlib.inflateRawSync(rawSlice);
        } else {
            throw new Error(`Método ZIP no soportado (${method}) en ${name}`);
        }

        entries.set(name, content.toString('utf8'));
        offset += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
}

function decodeXmlEntities(str) {
    if (!str) {return '';}
    return str
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function parseSharedStrings(xml) {
    if (!xml) {return [];}
    const strings = [];
    const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let siMatch;
    while ((siMatch = siRegex.exec(xml)) !== null) {
        const inner = siMatch[1];
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tMatch;
        let text = '';
        while ((tMatch = tRegex.exec(inner)) !== null) {
            text += decodeXmlEntities(tMatch[1]);
        }
        strings.push(text);
    }
    return strings;
}

function parseAttributes(attrStr) {
    const attrs = {};
    const attrRegex = /([a-zA-Z0-9_:-]+)="([^"]*)"/g;
    let m;
    while ((m = attrRegex.exec(attrStr)) !== null) {
        attrs[m[1]] = decodeXmlEntities(m[2]);
    }
    return attrs;
}

function colLettersToIndex(ref) {
    const letters = (ref || '').replace(/\d+/g, '');
    let idx = 0;
    for (let i = 0; i < letters.length; i++) {
        idx = idx * 26 + (letters.charCodeAt(i) - 64);
    }
    return idx - 1;
}

function parseWorksheetRows(xml, sharedStrings) {
    const rows = [];
    const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rowMatch;
    while ((rowMatch = rowRegex.exec(xml)) !== null) {
        const rowContent = rowMatch[1];
        const rowMap = new Map();
        const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
        let cellMatch;
        while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
            const attrs = parseAttributes(cellMatch[1]);
            const body = cellMatch[2] || '';
            const colIdx = colLettersToIndex(attrs.r);
            let value = '';

            if (attrs.t === 's') {
                const vMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
                if (vMatch) {
                    const sIdx = parseInt(vMatch[1], 10);
                    value = sharedStrings[sIdx] !== undefined ? sharedStrings[sIdx] : '';
                }
            } else if (attrs.t === 'inlineStr') {
                const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
                let tm;
                while ((tm = tRegex.exec(body)) !== null) {
                    value += decodeXmlEntities(tm[1]);
                }
            } else if (attrs.t === 'str') {
                const vMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
                value = vMatch ? decodeXmlEntities(vMatch[1]) : '';
            } else {
                const vMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
                value = vMatch ? decodeXmlEntities(vMatch[1]) : '';
            }

            rowMap.set(colIdx, String(value).trim());
        }
        rows.push(rowMap);
    }
    return rows;
}

function readXlsxSheets(filePath) {
    const buffer = fs.readFileSync(filePath);
    const entries = readZipEntries(buffer);
    const sharedStrings = parseSharedStrings(entries.get('xl/sharedStrings.xml'));

    const relsXml = entries.get('xl/_rels/workbook.xml.rels') || '';
    const relMap = new Map();
    const relRegex = /<Relationship\b([^>]*?)\/>/g;
    let rm;
    while ((rm = relRegex.exec(relsXml)) !== null) {
        const attrs = parseAttributes(rm[1]);
        if (attrs.Id && attrs.Target) {
            let target = attrs.Target.replace(/^\/+/, '');
            if (!target.startsWith('xl/')) {target = `xl/${target}`;}
            relMap.set(attrs.Id, target);
        }
    }

    const wbXml = entries.get('xl/workbook.xml') || '';
    const sheets = [];
    const sheetRegex = /<sheet\b([^>]*?)\/>/g;
    let sm;
    while ((sm = sheetRegex.exec(wbXml)) !== null) {
        const attrs = parseAttributes(sm[1]);
        const target = relMap.get(attrs['r:id']);
        if (!target || !entries.has(target)) {continue;}
        sheets.push({
            name: attrs.name,
            rows: parseWorksheetRows(entries.get(target), sharedStrings)
        });
    }
    return sheets;
}

// =========================================================================
// Helpers de limpieza y mapeo de datos escolares
// =========================================================================

function parseNumericString(raw) {
    if (!raw) {return '';}
    const str = String(raw).trim();
    if (/^\d+(\.\d+)?[eE][+-]?\d+$/.test(str) || /^\d+\.0+$/.test(str)) {
        const num = Math.round(Number(str));
        return Number.isFinite(num) ? String(num) : '';
    }
    return str.replace(/\D/g, '');
}

function isValidYmd(yearNum, monthNum, dayNum) {
    if (yearNum < 1930 || yearNum > 2026 || monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) {
        return false;
    }
    const dt = new Date(Date.UTC(yearNum, monthNum - 1, dayNum));
    return dt.getUTCFullYear() === yearNum && (dt.getUTCMonth() + 1) === monthNum && dt.getUTCDate() === dayNum;
}

function parseExcelOrTextDate(raw) {
    if (!raw) {return null;}
    const str = String(raw).trim();
    if (!str) {return null;}

    // Número serial de Excel (ej. 41450 o 41450.0)
    if (/^\d+(\.\d+)?$/.test(str)) {
        const serial = Math.floor(Number(str));
        if (serial > 1000 && serial < 90000) {
            const ms = Date.UTC(1899, 11, 30) + serial * 86400000;
            return new Date(ms).toISOString().slice(0, 10);
        }
        return null;
    }

    // D/M/YYYY, M/D/YYYY o DD-MM-YY(YY)
    const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/.exec(str);
    if (dmy) {
        let dayNum = parseInt(dmy[1], 10);
        let monthNum = parseInt(dmy[2], 10);
        if (monthNum > 12 && dayNum >= 1 && dayNum <= 12) {
            const tmp = dayNum;
            dayNum = monthNum;
            monthNum = tmp;
        }
        let yearNum = parseInt(dmy[3], 10);
        if (yearNum < 100) {
            yearNum = yearNum > 30 ? 1900 + yearNum : 2000 + yearNum;
        }
        if (!isValidYmd(yearNum, monthNum, dayNum)) {return null;}
        return `${String(yearNum).padStart(4, '0')}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    }

    // YYYY-MM-DD
    const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (ymd) {
        const y = parseInt(ymd[1], 10), m = parseInt(ymd[2], 10), d = parseInt(ymd[3], 10);
        return isValidYmd(y, m, d) ? str : null;
    }

    return null;
}

function extractValidEmail(raw) {
    if (!raw) {return null;}
    const cleaned = String(raw).replace(/\s*@\s*/g, '@');
    const parts = cleaned.split(/[\s,;\/]+/).map(s => normalizeEmail(s)).filter(Boolean);
    for (const p of parts) {
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p)) {
            return p;
        }
    }
    return null;
}

function splitAdultName(raw) {
    const clean = normalizeText(raw);
    if (!clean) {return null;}
    if (clean.includes(',')) {
        const [ap, ...rest] = clean.split(',');
        const apellido = ap.trim();
        const nombre = rest.join(' ').trim();
        if (apellido && nombre) {return { apellido, nombre };}
    }
    const tokens = clean.split(/\s+/).filter(Boolean);
    if (tokens.length === 1) {
        return { nombre: tokens[0], apellido: tokens[0] };
    }
    return {
        nombre: tokens[0],
        apellido: tokens.slice(1).join(' ')
    };
}

function parseSheetCurso(sheetName) {
    const match = /^\s*(\d+)\s*[°º]\s*(\d+)\s*[°º]\s*$/.exec(sheetName || '');
    if (!match) {return null;}
    return {
        anio: `${match[1]}º`,
        division: `${match[2]}º`
    };
}

function buildColumnMap(headerRow) {
    const findCol = (matcher) => {
        for (const [idx, val] of headerRow.entries()) {
            const cleanVal = String(val || '').replace(/\s+/g, ' ').trim();
            if (matcher(cleanVal)) {return idx;}
        }
        return null;
    };

    return {
        apellido: findCol(v => /Apellido\s+Estudiante/i.test(v)),
        nombre: findCol(v => /Nombre\s+Estudiante/i.test(v)),
        dni: findCol(v => /DNI\s+Estudiante/i.test(v)),
        emailCorreo: findCol(v => /Correo\s+electr[oó]nico\s*:?\s*Estudiante/i.test(v)),
        emailAlt: findCol(v => /E-?mail\s+Estudiante/i.test(v)),
        fechaNac: findCol(v => /Fecha de Nacimiento\s*:?\s*Estudiante/i.test(v)),
        domicilio: findCol(v => /Domicilio\s+Estudiante/i.test(v)),
        localidad: findCol(v => /Localidad\s*:?\s*Estudiante/i.test(v)),
        a1Nombre: findCol(v => /Adulto a cargo 1/i.test(v) && /Apellido/i.test(v)),
        a1Vinculo: findCol(v => /VINCULO.*Adulto a cargo 1/i.test(v)),
        a1Dni: findCol(v => /DNI\s+Adulto a cargo 1/i.test(v)),
        a1Tel: findCol(v => /^Tel[eé]fono.*Adulto a cargo 1/i.test(v)),
        a1TelAlt: findCol(v => /Otro\s+Tel[eé]fono.*Adulto a cargo 1/i.test(v)),
        a1Email: findCol(v => /Correo.*Adulto a cargo 1/i.test(v)),
        a2Nombre: findCol(v => /Adulto a cargo 2/i.test(v) && /Apellido/i.test(v)),
        a2Vinculo: findCol(v => /VINCULO.*Adulto a cargo 2/i.test(v)),
        a2Dni: findCol(v => /DNI\s+Adulto a cargo 2/i.test(v)),
        a2Tel: findCol(v => /^(Celular|Tel[eé]fono).*Adulto a cargo 2/i.test(v)),
        a2TelAlt: findCol(v => /Otro\s+Tel[eé]fono.*Adulto a cargo 2/i.test(v)),
        a2Email: findCol(v => /Correo.*Adulto a cargo 2/i.test(v))
    };
}

function getVal(rowMap, colIdx) {
    if (colIdx === null || colIdx === undefined) {return '';}
    return rowMap.get(colIdx) || '';
}

function extractFamiliar(rowMap, prefix, cols) {
    const rawName = getVal(rowMap, cols[`${prefix}Nombre`]);
    const parsedName = splitAdultName(rawName);
    if (!parsedName) {return null;}

    const dni = parseNumericString(getVal(rowMap, cols[`${prefix}Dni`])) || null;
    const rawTel = getVal(rowMap, cols[`${prefix}Tel`]) || getVal(rowMap, cols[`${prefix}TelAlt`]);
    const telefono = parseNumericString(rawTel) || rawTel.trim() || null;
    const email = extractValidEmail(getVal(rowMap, cols[`${prefix}Email`]));
    const parentesco = normalizeText(getVal(rowMap, cols[`${prefix}Vinculo`])) || null;

    return {
        nombre: parsedName.nombre,
        apellido: parsedName.apellido,
        dni,
        telefono: telefono ? String(telefono).slice(0, 191) : null,
        email,
        parentesco: parentesco ? parentesco.slice(0, 50) : null
    };
}

// =========================================================================
// Ejecución principal
// =========================================================================

async function main() {
    const args = process.argv.slice(2);
    const checkOnly = args.includes('--check-file');
    const apply = !checkOnly && args.includes('--apply');
    const fileArg = args.find(a => a.startsWith('--file='));
    const anioArg = args.find(a => a.startsWith('--anio='));
    const xlsxPath = fileArg ? fileArg.slice('--file='.length) : DEFAULT_XLSX_PATH;
    const anioLectivo = anioArg ? parseInt(anioArg.slice('--anio='.length), 10) : DEFAULT_ANIO_LECTIVO;

    if (!fs.existsSync(xlsxPath)) {
        console.error(`❌ No se encontró el archivo: ${xlsxPath}`);
        process.exit(1);
    }

    const modoLabel = checkOnly ? 'SOLO LECTURA EXCEL (--check-file)' : (apply ? 'ESCRITURA REAL (--apply)' : 'SIMULACIÓN (--dry-run)');
    console.log(`\n📘 Importador B.E.C ${anioLectivo} — Modo: ${modoLabel}`);
    console.log(`📄 Archivo: ${xlsxPath}\n`);

    const sheets = readXlsxSheets(xlsxPath);
    const db = checkOnly ? null : require('../config/database');

    let cursoMap = new Map();
    let systemUserId = 1;
    const usedEmails = new Set();

    if (!checkOnly) {
        // Verificar columnas necesarias en BD
        const [colCheck] = await db.query("SHOW COLUMNS FROM alumnos LIKE 'fecha_nacimiento'");
        const fechaNullable = colCheck[0] && colCheck[0].Null === 'YES';
        const [famColCheck] = await db.query("SHOW COLUMNS FROM familiares LIKE 'dni'");
        const famDniNullable = famColCheck[0] && famColCheck[0].Null === 'YES';
        const [famIdx] = await db.query("SHOW INDEX FROM familiares WHERE Column_name = 'dni' AND Non_unique = 0");
        const famDniIsUnique = famIdx.length > 0;

        if (!fechaNullable || !famDniNullable || famDniIsUnique) {
            console.log('⚠️  ATENCIÓN: Estado previo de estructura BD:');
            if (!fechaNullable) {console.log('   - alumnos.fecha_nacimiento todavía es NOT NULL (ejecutar migración 2026_12_08)');}
            if (!famDniNullable) {console.log('   - familiares.dni todavía es NOT NULL (ejecutar migración 2026_12_08_familiares_dni_nullable.sql)');}
            if (famDniIsUnique) {console.log('   - familiares.dni todavía tiene índice UNIQUE (ejecutar migración 2026_12_08)');}
            if (apply) {
                console.error('❌ Ejecutá primero las migraciones SQL de 2026_12_08 antes de correr --apply.');
                await db.end();
                process.exit(1);
            }
        }

        // Cargar cursos B.E.C existentes
        const [cursosRows] = await db.query(
            "SELECT id, anio, division, modalidad FROM cursos WHERE deleted_at IS NULL AND UPPER(REPLACE(modalidad, '.', '')) = 'BEC'"
        );
        for (const c of cursosRows) {
            const key = `${String(c.anio).replace(/°/g, 'º')}|${String(c.division || '').replace(/°/g, 'º')}`;
            cursoMap.set(key, c);
        }

        // Usuario administrador para registrar movimientos/auditoría
        const [adminRows] = await db.query("SELECT id FROM usuarios WHERE activo = 1 ORDER BY id ASC LIMIT 1");
        systemUserId = adminRows[0] ? adminRows[0].id : 1;

        // Emails existentes en alumnos para evitar choque con UNIQUE alumnos_email_unique
        const [existingEmails] = await db.query("SELECT LOWER(email) AS email FROM alumnos WHERE email IS NOT NULL");
        existingEmails.forEach(r => usedEmails.add(r.email));
    }

    const stats = {
        sheetsProcesadas: 0,
        totalFilas: 0,
        creados: 0,
        existentesCompletados: 0,
        existentesYaMatriculados: 0,
        familiaresAgregados: 0,
        inscripcionesCreadas: 0,
        omitidosSinDni: 0,
        omitidosEliminados: 0,
        warnings: []
    };

    for (const sh of sheets) {
        const cursoSpec = parseSheetCurso(sh.name);
        if (!cursoSpec) {continue;}
        if (!sh.rows || sh.rows.length < 2) {continue;}

        const cursoKey = `${cursoSpec.anio}|${cursoSpec.division}`;
        const cursoDb = checkOnly ? { id: 0 } : cursoMap.get(cursoKey);
        if (!cursoDb) {
            stats.warnings.push(`Solapa "${sh.name}": no se encontró el curso B.E.C (${cursoKey}) en la BD.`);
            continue;
        }

        stats.sheetsProcesadas++;
        const cols = buildColumnMap(sh.rows[0]);

        for (let rIdx = 1; rIdx < sh.rows.length; rIdx++) {
            const row = sh.rows[rIdx];
            const rawAp = getVal(row, cols.apellido);
            const rawNom = getVal(row, cols.nombre);
            const rawDni = getVal(row, cols.dni);
            const isEmptyOrDash = (v) => !v || v === '-' || v === '--';
            if (isEmptyOrDash(rawAp) && isEmptyOrDash(rawNom) && isEmptyOrDash(rawDni)) {continue;}

            stats.totalFilas++;
            const dni = parseNumericString(rawDni);
            if (!dni) {
                stats.omitidosSinDni++;
                stats.warnings.push(`[${sh.name} fila ${rIdx + 1}] Omitido por falta de DNI: ${rawAp}, ${rawNom}`);
                continue;
            }

            const apellido = normalizeText(rawAp);
            const nombre = normalizeText(rawNom);
            const fechaNac = parseExcelOrTextDate(getVal(row, cols.fechaNac));
            if (!fechaNac) {
                stats.warnings.push(`[${sh.name} fila ${rIdx + 1}] ${apellido}, ${nombre} (DNI ${dni}): fecha de nacimiento vacía o inválida ("${getVal(row, cols.fechaNac)}"), se cargará como NULL.`);
            }

            const dom = normalizeText(getVal(row, cols.domicilio));
            const loc = normalizeText(getVal(row, cols.localidad));
            let direccion = dom || null;
            if (dom && loc && !dom.includes(loc)) {
                direccion = `${dom} (${loc})`.slice(0, 191);
            } else if (direccion) {
                direccion = direccion.slice(0, 191);
            }

            let emailAlumno = extractValidEmail(getVal(row, cols.emailCorreo))
                || extractValidEmail(getVal(row, cols.emailAlt));

            const familiares = [
                extractFamiliar(row, 'a1', cols),
                extractFamiliar(row, 'a2', cols)
            ].filter(Boolean);

            if (checkOnly) {
                if (emailAlumno && usedEmails.has(emailAlumno)) {
                    stats.warnings.push(`[${sh.name} fila ${rIdx + 1}] DNI ${dni}: email de alumno duplicado (${emailAlumno}), se guardará NULL en alumnos.email.`);
                    emailAlumno = null;
                }
                if (emailAlumno) {usedEmails.add(emailAlumno);}
                stats.creados++;
                stats.familiaresAgregados += familiares.length;
                stats.inscripcionesCreadas++;
                continue;
            }

            const [existing] = await db.query(
                "SELECT id, deleted_at FROM alumnos WHERE dni = ? LIMIT 1",
                [dni]
            );

            if (existing.length > 0) {
                const alumno = existing[0];
                if (alumno.deleted_at) {
                    stats.omitidosEliminados++;
                    stats.warnings.push(`[${sh.name} fila ${rIdx + 1}] DNI ${dni} (${apellido}, ${nombre}) figura eliminado lógicamente (deleted_at != NULL); omitido.`);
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
                    let famCountInserted = 0;
                    let inscInserted = 0;
                    if (necesitaFamiliares) {
                        for (const f of familiares) {
                            await conn.query(
                                `INSERT INTO familiares (nombre, apellido, dni, telefono, email, parentesco, alumno_id, created_at, updated_at)
                                 VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                                [f.nombre, f.apellido, f.dni, f.telefono, f.email, f.parentesco, alumno.id]
                            );
                            famCountInserted++;
                        }
                    }
                    if (!yaEnBec) {
                        await conn.query(
                            `INSERT INTO inscripciones (alumno_id, curso_id, anio_lectivo, created_at, updated_at)
                             VALUES (?, ?, ?, NOW(), NOW())`,
                            [alumno.id, cursoDb.id, anioLectivo]
                        );
                        await conn.query(
                            `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                             VALUES (?, 'matriculacion', CURDATE(), ?, ?)`,
                            [alumno.id, JSON.stringify({ curso_id: cursoDb.id, curso_nombre: `${cursoSpec.anio}${cursoSpec.division}`, anio_lectivo: anioLectivo }), systemUserId]
                        );
                        inscInserted++;
                    }
                    await conn.commit();
                    stats.familiaresAgregados += famCountInserted;
                    stats.inscripcionesCreadas += inscInserted;
                    stats.existentesCompletados++;
                } catch (err) {
                    await conn.rollback();
                    stats.warnings.push(`[${sh.name} fila ${rIdx + 1}] Error completando DNI ${dni}: ${err.message}`);
                } finally {
                    conn.release();
                }
            } else {
                if (emailAlumno && usedEmails.has(emailAlumno)) {
                    stats.warnings.push(`[${sh.name} fila ${rIdx + 1}] DNI ${dni}: email de alumno duplicado (${emailAlumno}), se guardará NULL en alumnos.email.`);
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

                    let famCountInserted = 0;
                    for (const f of familiares) {
                        await conn.query(
                            `INSERT INTO familiares (nombre, apellido, dni, telefono, email, parentesco, alumno_id, created_at, updated_at)
                             VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                            [f.nombre, f.apellido, f.dni, f.telefono, f.email, f.parentesco, alumnoId]
                        );
                        famCountInserted++;
                    }

                    await conn.query(
                        `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                         VALUES (?, 'alta', CURDATE(), ?, ?)`,
                        [alumnoId, JSON.stringify({ detalle: `Carga masiva BEC ${anioLectivo}` }), systemUserId]
                    );

                    await conn.query(
                        `INSERT INTO inscripciones (alumno_id, curso_id, anio_lectivo, created_at, updated_at)
                         VALUES (?, ?, ?, NOW(), NOW())`,
                        [alumnoId, cursoDb.id, anioLectivo]
                    );
                    await conn.query(
                        `INSERT INTO alumno_movimientos (alumno_id, tipo_movimiento, fecha, detalle, usuario_id)
                         VALUES (?, 'matriculacion', CURDATE(), ?, ?)`,
                        [alumnoId, JSON.stringify({ curso_id: cursoDb.id, curso_nombre: `${cursoSpec.anio}${cursoSpec.division}`, anio_lectivo: anioLectivo }), systemUserId]
                    );

                    await conn.commit();
                    stats.familiaresAgregados += famCountInserted;
                    stats.inscripcionesCreadas++;
                    stats.creados++;
                } catch (err) {
                    await conn.rollback();
                    stats.warnings.push(`[${sh.name} fila ${rIdx + 1}] Error creando DNI ${dni}: ${err.message}`);
                } finally {
                    conn.release();
                }
            }
        }
    }

    if (apply) {
        const AuditoriaService = require('../src/api/services/auditoria.service');
        await AuditoriaService.registrar(systemUserId, 'IMPORT_BEC', 'ALUMNOS', null, {
            anioLectivo,
            archivo: path.basename(xlsxPath),
            sheetsProcesadas: stats.sheetsProcesadas,
            totalFilas: stats.totalFilas,
            creados: stats.creados,
            existentesCompletados: stats.existentesCompletados,
            existentesYaMatriculados: stats.existentesYaMatriculados,
            familiaresAgregados: stats.familiaresAgregados,
            inscripcionesCreadas: stats.inscripcionesCreadas,
            omitidosSinDni: stats.omitidosSinDni,
            omitidosEliminados: stats.omitidosEliminados,
            warnings: stats.warnings.length
        });
    }

    console.log('=== RESUMEN ===');
    console.log(`Solapas B.E.C procesadas : ${stats.sheetsProcesadas}`);
    console.log(`Filas de alumnos leídas   : ${stats.totalFilas}`);
    console.log(`Alumnos nuevos a crear    : ${stats.creados}`);
    console.log(`Existentes completados    : ${stats.existentesCompletados}`);
    console.log(`Existentes ya completos   : ${stats.existentesYaMatriculados}`);
    console.log(`Familiares a insertar     : ${stats.familiaresAgregados}`);
    console.log(`Inscripciones a crear     : ${stats.inscripcionesCreadas}`);
    console.log(`Omitidos sin DNI          : ${stats.omitidosSinDni}`);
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
        console.error('❌ Error fatal en importador:', err);
        try {
            const db = require('../config/database');
            await db.end();
        } catch (_) { /* ignore */ }
        process.exit(1);
    });
}

module.exports = {
    readXlsxSheets,
    parseNumericString,
    parseExcelOrTextDate,
    extractValidEmail,
    splitAdultName,
    parseSheetCurso,
    buildColumnMap,
    extractFamiliar
};

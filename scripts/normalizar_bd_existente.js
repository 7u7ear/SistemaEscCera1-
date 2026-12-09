/**
 * Script idempotente para unificar texto histórico en la base de datos:
 *  - Textos nominales, direcciones, materias, cargos, especialidades, licencias y trámites:
 *    MAYÚSCULAS sin tildes/diéresis, preservando Ñ y eliminando espacios redundantes.
 *  - Emails: minúsculas sin espacios.
 *
 * Uso:
 *   node scripts/normalizar_bd_existente.js          -> Simulación (--dry-run)
 *   node scripts/normalizar_bd_existente.js --apply  -> Ejecución real en BD
 */

require('dotenv').config();
const db = require('../config/database');
const { normalizeText, normalizeEmail } = require('../src/api/utils/string.util');

function normNullableText(val) {
    if (val === null || val === undefined) {return null;}
    const trimmed = String(val).trim();
    if (!trimmed) {return null;}
    return normalizeText(trimmed);
}

function normNullableEmail(val) {
    if (val === null || val === undefined) {return null;}
    const trimmed = String(val).trim();
    if (!trimmed) {return null;}
    return normalizeEmail(trimmed);
}

async function normalizeTable({ table, selectCols, textCols = [], emptyStringCols = [], emailCols = [], apply, warnings }) {
    const allCols = ['id', ...selectCols];
    const [rows] = await db.query(`SELECT ${allCols.join(', ')} FROM \`${table}\``);
    let toUpdate = 0;
    let updated = 0;

    for (const row of rows) {
        const changes = {};
        for (const col of textCols) {
            const nextVal = emptyStringCols.includes(col)
                ? (row[col] === null || row[col] === undefined ? '' : normalizeText(row[col]))
                : normNullableText(row[col]);
            if (nextVal !== row[col]) {
                changes[col] = nextVal;
            }
        }
        for (const col of emailCols) {
            const nextVal = normNullableEmail(row[col]);
            if (nextVal !== row[col]) {
                changes[col] = nextVal;
            }
        }

        const keys = Object.keys(changes);
        if (keys.length === 0) {continue;}
        toUpdate++;

        if (!apply) {continue;}

        const setClause = keys.map(k => `\`${k}\` = ?`).join(', ');
        const params = [...keys.map(k => changes[k]), row.id];
        try {
            await db.query(`UPDATE \`${table}\` SET ${setClause} WHERE id = ?`, params);
            updated++;
        } catch (err) {
            warnings.push(`[${table} id=${row.id}] No se pudo normalizar (${err.message})`);
        }
    }

    return { table, total: rows.length, pending: toUpdate, updated };
}

async function main() {
    const apply = process.argv.includes('--apply');
    console.log(`\n🧹 Normalización unificada de BD — Modo: ${apply ? 'ESCRITURA REAL (--apply)' : 'SIMULACIÓN (--dry-run)'}\n`);

    const warnings = [];
    const specs = [
        { table: 'docentes', selectCols: ['apellido', 'nombre', 'direccion', 'email'], textCols: ['apellido', 'nombre', 'direccion'], emailCols: ['email'] },
        { table: 'alumnos', selectCols: ['apellido', 'nombre', 'direccion', 'email'], textCols: ['apellido', 'nombre', 'direccion'], emailCols: ['email'] },
        { table: 'familiares', selectCols: ['apellido', 'nombre', 'parentesco', 'email'], textCols: ['apellido', 'nombre', 'parentesco'], emailCols: ['email'] },
        { table: 'cargos', selectCols: ['tipo_cargo'], textCols: ['tipo_cargo'] },
        { table: 'materias', selectCols: ['nombre'], textCols: ['nombre'] },
        { table: 'cursos', selectCols: ['especialidad'], textCols: ['especialidad'], emptyStringCols: ['especialidad'] },
        { table: 'usuarios', selectCols: ['nombre', 'email'], textCols: ['nombre'], emailCols: ['email'] },
        { table: 'licencias', selectCols: ['tipo_licencia', 'expediente', 'observaciones'], textCols: ['tipo_licencia', 'expediente', 'observaciones'] },
        { table: 'tramitaciones', selectCols: ['expediente', 'observaciones'], textCols: ['expediente', 'observaciones'] },
        { table: 'codigo_tramites', selectCols: ['codigo', 'descripcion_tramite'], textCols: ['codigo', 'descripcion_tramite'] },
        { table: 'cod_lic', selectCols: ['cod_licencia', 'descripcion'], textCols: ['cod_licencia', 'descripcion'] }
    ];

    for (const spec of specs) {
        const res = await normalizeTable({ ...spec, apply, warnings });
        console.log(`${res.table.padEnd(16)} | total=${String(res.total).padStart(4)} | a normalizar=${String(res.pending).padStart(4)}${apply ? ` | actualizados=${res.updated}` : ''}`);
    }

    if (warnings.length > 0) {
        console.log('\n⚠️  Avisos:');
        warnings.forEach(w => console.log(` - ${w}`));
    }

    await db.end();
}

if (require.main === module) {
    main().catch(async err => {
        console.error('❌ Error fatal:', err);
        try { await db.end(); } catch (_) { /* ignore */ }
        process.exit(1);
    });
}

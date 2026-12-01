const db = require('../../../config/database');

class DocenteRepository {
    async findAll() {
        const [rows] = await db.query(`
            SELECT id, rrhh_id, apellido, nombre, fechaNac, dni, cuil, fichaCensal, email, direccion, telefono, fecha_ingreso, estado
            FROM docentes
            WHERE deleted_at IS NULL
        `);
        return rows;
    }

    async findById(id) {
        const [rows] = await db.query(
            "SELECT * FROM docentes WHERE id = ? AND deleted_at IS NULL",
            [id]
        );
        return rows[0];
    }

    async findDuplicate(rrhh_id, dni, cuil, excludeId = null, fichaCensal = null, email = null) {
        const conditions = ['rrhh_id = ?', 'dni = ?', 'cuil = ?'];
        const params = [rrhh_id, dni, cuil];

        if (fichaCensal) {
            conditions.push('fichaCensal = ?');
            params.push(fichaCensal);
        }
        if (email) {
            conditions.push('LOWER(email) = LOWER(?)');
            params.push(email);
        }

        let sql = `SELECT id FROM docentes WHERE (${conditions.join(' OR ')}) AND deleted_at IS NULL`;

        if (excludeId) {
            sql += " AND id != ?";
            params.push(excludeId);
        }

        const [rows] = await db.query(sql, params);
        return rows[0];
    }

    async create(data) {
        const { rrhh_id, apellido, nombre, fechaNac, dni, cuil, fichaCensal, email, direccion, telefono, fecha_ingreso } = data;
        const [result] = await db.query(`
            INSERT INTO docentes
            (rrhh_id, apellido, nombre, fechaNac, dni, cuil, fichaCensal, email, direccion, telefono, fecha_ingreso, estado, created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?, 'activo', NOW())
        `, [rrhh_id, apellido, nombre, fechaNac, dni, cuil, fichaCensal || null, email, direccion || null, telefono || null, fecha_ingreso || null]);
        return result.insertId;
    }

    async update(id, data) {
        const { rrhh_id, apellido, nombre, fechaNac, dni, cuil, fichaCensal, email, direccion, telefono, fecha_ingreso, estado } = data;
        await db.query(`
            UPDATE docentes SET
            rrhh_id=?, apellido=?, nombre=?, fechaNac=?, dni=?, cuil=?, fichaCensal=?, email=?, direccion=?, telefono=?, fecha_ingreso=?, estado=?, updated_at=NOW()
            WHERE id=? AND deleted_at IS NULL
        `, [rrhh_id, apellido, nombre, fechaNac, dni, cuil, fichaCensal || null, email, direccion || null, telefono || null, fecha_ingreso || null, estado || 'activo', id]);
    }

    async delete(id, userId) {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            await connection.query(
                "UPDATE docentes SET deleted_at=NOW(), deleted_by=?, estado='inactivo' WHERE id=? AND deleted_at IS NULL",
                [userId, id]
            );
            // Desvincular asignaciones activas o en licencia para que los puestos pasen a VACANTE
            await connection.query(
                `UPDATE cargo_docente
                 SET estado='inactivo', fecha_fin=COALESCE(fecha_fin, CURDATE()), updated_at=NOW()
                 WHERE docente_id=? AND estado IN ('activo', 'licencia') AND deleted_at IS NULL`,
                [id]
            );
            await connection.commit();
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    async findCargos(docenteId) {
        const [rows] = await db.query(`
            SELECT c.id AS cargo_id, c.numero_puesto, c.tipo_cargo, cd.situacion_revista, cd.fecha_inicio
            FROM cargo_docente cd
            JOIN cargos c ON cd.cargo_id = c.id
            WHERE cd.docente_id = ? AND cd.deleted_at IS NULL AND c.deleted_at IS NULL AND cd.estado IN ('activo', 'licencia')
        `, [docenteId]);
        return rows;
    }

    async findByCargo(tipoCargo) {
        const [rows] = await db.query(`
            SELECT DISTINCT d.id, d.nombre, d.apellido, d.dni
            FROM docentes d
            JOIN cargo_docente cd ON d.id = cd.docente_id
            JOIN cargos c ON cd.cargo_id = c.id
            WHERE UPPER(c.tipo_cargo) = UPPER(?)
              AND cd.estado = 'activo'
              AND cd.deleted_at IS NULL
              AND d.deleted_at IS NULL
              AND c.deleted_at IS NULL
            ORDER BY d.apellido, d.nombre
        `, [tipoCargo]);
        return rows;
    }

    async findPreceptores() {
        const [rows] = await db.query(`
            SELECT d.id, d.nombre, d.apellido, d.dni,
                   GROUP_CONCAT(DISTINCT c.tipo_cargo SEPARATOR ', ') AS cargo_tipo
            FROM docentes d
            JOIN cargo_docente cd ON d.id = cd.docente_id
            JOIN cargos c ON cd.cargo_id = c.id
            WHERE (UPPER(c.tipo_cargo) LIKE '%PRECEPTOR%')
              AND cd.estado = 'activo'
              AND cd.deleted_at IS NULL
              AND d.deleted_at IS NULL
              AND c.deleted_at IS NULL
            GROUP BY d.id, d.nombre, d.apellido, d.dni
            ORDER BY d.apellido, d.nombre
        `);
        return rows;
    }
}

module.exports = new DocenteRepository();

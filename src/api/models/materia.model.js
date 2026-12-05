const db = require('../../../config/database');

class MateriaRepository {
    async findAll() {
        const [rows] = await db.query("SELECT * FROM materias WHERE deleted_at IS NULL ORDER BY nombre ASC");
        return rows;
    }

    async findById(id) {
        const [rows] = await db.query("SELECT * FROM materias WHERE id = ? AND deleted_at IS NULL", [id]);
        return rows[0];
    }

    async findByNombre(nombre) {
        const [rows] = await db.query("SELECT * FROM materias WHERE UPPER(TRIM(nombre)) = UPPER(TRIM(?)) AND deleted_at IS NULL", [nombre]);
        return rows[0];
    }

    async create(nombre) {
        const [result] = await db.query(
            "INSERT INTO materias (nombre, created_at, updated_at) VALUES (?, NOW(), NOW())",
            [nombre]
        );
        return result.insertId;
    }

    async update(id, nombre) {
        await db.query(
            "UPDATE materias SET nombre = ?, updated_at = NOW() WHERE id = ? AND deleted_at IS NULL",
            [nombre, id]
        );
    }

    async countUsages(id) {
        const [[{ totalDistribucion }]] = await db.query(
            "SELECT COUNT(*) AS totalDistribucion FROM distribucion_horas WHERE materia_id = ? AND deleted_at IS NULL",
            [id]
        );
        const [[{ totalAdeudadas }]] = await db.query(
            "SELECT COUNT(*) AS totalAdeudadas FROM materias_adeudadas WHERE materia_id = ?",
            [id]
        );
        return Number(totalDistribucion) + Number(totalAdeudadas);
    }

    async softDelete(id) {
        await db.query(
            "UPDATE materias SET deleted_at = NOW(), updated_at = NOW() WHERE id = ? AND deleted_at IS NULL",
            [id]
        );
    }
}

module.exports = new MateriaRepository();

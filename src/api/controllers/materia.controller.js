const MateriaService = require('../services/materia.service');
const { createMateriaSchema, updateMateriaSchema } = require('../validations/materia.validation');

class MateriaController {
    async getAll(req, res, next) {
        try {
            const materias = await MateriaService.getAllMaterias();
            res.json(materias);
        } catch (err) {
            next(err);
        }
    }

    async create(req, res, next) {
        try {
            const validated = createMateriaSchema.parse(req.body);
            const result = await MateriaService.createMateria(validated, req.user ? req.user.id : null);
            res.status(201).json({
                success: true,
                data: result
            });
        } catch (err) {
            next(err);
        }
    }

    async update(req, res, next) {
        try {
            const id = parseInt(req.params.id, 10);
            if (isNaN(id) || id <= 0) {
                return res.status(400).json({ error: 'ID de materia inválido' });
            }
            const validated = updateMateriaSchema.parse(req.body);
            const result = await MateriaService.updateMateria(id, validated, req.user ? req.user.id : null);
            res.json({
                success: true,
                data: result
            });
        } catch (err) {
            next(err);
        }
    }

    async delete(req, res, next) {
        try {
            const id = parseInt(req.params.id, 10);
            if (isNaN(id) || id <= 0) {
                return res.status(400).json({ error: 'ID de materia inválido' });
            }
            await MateriaService.deleteMateria(id, req.user ? req.user.id : null);
            res.json({
                success: true,
                message: 'Materia eliminada correctamente'
            });
        } catch (err) {
            next(err);
        }
    }
}

module.exports = new MateriaController();

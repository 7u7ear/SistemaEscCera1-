const MateriaRepository = require('../models/materia.model');
const AppError = require('../../shared/errors/AppError');
const AuditoriaService = require('./auditoria.service');
const { normalizeText } = require('../utils/string.util');

class MateriaService {
    async getAllMaterias() {
        return MateriaRepository.findAll();
    }

    async createMateria(data, userId) {
        const nombreNormalizado = normalizeText(data.nombre);
        if (!nombreNormalizado) {
            throw new AppError('El nombre de la materia es requerido', 400);
        }

        const existing = await MateriaRepository.findByNombre(nombreNormalizado);
        if (existing) {
            throw new AppError('Ya existe una materia con ese nombre', 400);
        }

        const materiaId = await MateriaRepository.create(nombreNormalizado);

        if (userId) {
            await AuditoriaService.registrar(userId, 'CREATE', 'MATERIAS', materiaId, {
                nombre: nombreNormalizado
            });
        }

        return {
            id: materiaId,
            nombre: nombreNormalizado
        };
    }

    async updateMateria(id, data, userId) {
        const current = await MateriaRepository.findById(id);
        if (!current) {
            throw new AppError('Materia no encontrada', 404);
        }

        const nombreNormalizado = normalizeText(data.nombre);
        if (!nombreNormalizado) {
            throw new AppError('El nombre de la materia es requerido', 400);
        }

        const existing = await MateriaRepository.findByNombre(nombreNormalizado);
        if (existing && Number(existing.id) !== Number(id)) {
            throw new AppError('Ya existe otra materia con ese nombre', 400);
        }

        await MateriaRepository.update(id, nombreNormalizado);

        if (userId) {
            await AuditoriaService.registrar(userId, 'UPDATE', 'MATERIAS', id, {
                nombre_anterior: current.nombre,
                nombre_nuevo: nombreNormalizado
            });
        }

        return {
            id: Number(id),
            nombre: nombreNormalizado
        };
    }

    async deleteMateria(id, userId) {
        const current = await MateriaRepository.findById(id);
        if (!current) {
            throw new AppError('Materia no encontrada', 404);
        }

        const usages = await MateriaRepository.countUsages(id);
        if (usages > 0) {
            throw new AppError('No se puede eliminar la materia porque está asignada a horarios o materias adeudadas. Podés editar su nombre.', 400);
        }

        await MateriaRepository.softDelete(id);

        if (userId) {
            await AuditoriaService.registrar(userId, 'DELETE', 'MATERIAS', id, {
                nombre: current.nombre
            });
        }
    }
}

module.exports = new MateriaService();

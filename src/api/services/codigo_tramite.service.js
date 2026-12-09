const CodigoTramiteRepository = require('../models/codigo_tramite.model');
const AppError = require('../../shared/errors/AppError');
const { normalizeText } = require('../utils/string.util');

class CodigoTramiteService {
    async getAll() {
        return CodigoTramiteRepository.findAll();
    }

    async create(data) {
        if (!data.codigo || !data.descripcion_tramite) {
            throw new AppError('Código y descripción son obligatorios', 400);
        }
        return CodigoTramiteRepository.create({
            codigo: normalizeText(data.codigo),
            descripcion_tramite: normalizeText(data.descripcion_tramite)
        });
    }

    async update(id, data) {
        const existing = await CodigoTramiteRepository.findById(id);
        if (!existing) {throw new AppError('Código de trámite no encontrado', 404);}
        await CodigoTramiteRepository.update(id, {
            codigo: normalizeText(data.codigo),
            descripcion_tramite: normalizeText(data.descripcion_tramite || data.descripcion)
        });
    }

    async delete(id) {
        const existing = await CodigoTramiteRepository.findById(id);
        if (!existing) {throw new AppError('Código de trámite no encontrado', 404);}
        await CodigoTramiteRepository.delete(id);
    }
}

module.exports = new CodigoTramiteService();

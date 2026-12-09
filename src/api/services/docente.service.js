const DocenteRepository = require('../models/docente.model');
const AppError = require('../../shared/errors/AppError');
const AuditoriaService = require('./auditoria.service');
const { normalizeText, normalizeEmail } = require('../utils/string.util');

class DocenteService {
    /**
     * Normaliza los campos de texto y resuelve fichaCensal cuando está en trámite.
     * @param {Object} docenteData
     * @returns {Object}
     */
    sanitizeDocenteData(docenteData) {
        const fichaCensal = docenteData.fichaCensalEnTramite
            ? null
            : (docenteData.fichaCensal && String(docenteData.fichaCensal).trim()
                ? String(docenteData.fichaCensal).trim()
                : null);

        return {
            ...docenteData,
            apellido: normalizeText(docenteData.apellido),
            nombre: normalizeText(docenteData.nombre),
            direccion: docenteData.direccion ? normalizeText(docenteData.direccion) : null,
            email: normalizeEmail(docenteData.email),
            fichaCensal
        };
    }

    async getAllDocentes() {
        return DocenteRepository.findAll();
    }

    async createDocente(docenteData) {
        const sanitized = this.sanitizeDocenteData(docenteData);
        const { rrhh_id, dni, cuil, fichaCensal, email } = sanitized;
        const exists = await DocenteRepository.findDuplicate(rrhh_id, dni, cuil, null, fichaCensal, email);
        if (exists) {
            throw new AppError('Ya existe un docente con ese RRHH ID, DNI, CUIL, Ficha Censal o Email', 400);
        }
        return DocenteRepository.create(sanitized);
    }

    async updateDocente(id, docenteData) {
        const sanitized = this.sanitizeDocenteData(docenteData);
        const { rrhh_id, dni, cuil, fichaCensal, email } = sanitized;
        const exists = await DocenteRepository.findDuplicate(rrhh_id, dni, cuil, id, fichaCensal, email);
        if (exists) {
            throw new AppError('Otro docente ya tiene ese RRHH ID, DNI, CUIL, Ficha Censal o Email', 400);
        }
        await DocenteRepository.update(id, sanitized);
    }

    async deleteDocente(id, userId) {
        const cargosActivos = await DocenteRepository.findCargos(id);
        await DocenteRepository.delete(id, userId);
        await AuditoriaService.registrar(userId, 'DELETE', 'DOCENTES', id, {
            puestos_desvinculados: Array.isArray(cargosActivos) ? cargosActivos.map(c => c.numero_puesto) : []
        });
    }

    async getDocenteCargos(id) {
        return DocenteRepository.findCargos(id);
    }

    async getDocentesByCargo(tipoCargo) {
        return DocenteRepository.findByCargo(tipoCargo);
    }

    async getPreceptores() {
        return DocenteRepository.findPreceptores();
    }
}

module.exports = new DocenteService();

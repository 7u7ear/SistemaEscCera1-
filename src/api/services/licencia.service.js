const LicenciaRepository = require('../models/licencia.model');
const TramitacionRepository = require('../models/tramitacion.model');
const AppError = require('../../shared/errors/AppError');
const logger = require('../services/logger.service');
const AuditoriaService = require('./auditoria.service');
const emailService = require('./email.service');
const { generarHtmlNotificacionLicencia, generarHtmlResolucionLicencia } = require('../templates/licencia_notificacion_template');
const { normalizeText } = require('../utils/string.util');

class LicenciaService {
    async getAllLicencias() {
        return LicenciaRepository.findAll();
    }

    async createLicencia(licenciaData, userId) {
        const {
            docente_id, cargo_ids, fecha_inicio, fecha_fin,
            corresponde_expediente, actualizar_puesto,
            generar_tramite, codigo_tramite_id
        } = licenciaData;
        const tipo_licencia = normalizeText(licenciaData.tipo_licencia);
        const expediente = licenciaData.expediente ? normalizeText(licenciaData.expediente) : null;
        const observaciones = licenciaData.observaciones ? normalizeText(licenciaData.observaciones) : null;

        let tramitacionId = null;

        // 1. Integration: Auto-generate tramitación if requested (Rule 3 - Service logic)
        if (generar_tramite && codigo_tramite_id) {
            tramitacionId = await TramitacionRepository.create({
                fecha: fecha_inicio,
                docente_id,
                expediente,
                codigo_tramite_id,
                estado: 'caratulado',
                observaciones: normalizeText(`Trámite generado automáticamente por registro de licencia: ${tipo_licencia}`),
                created_by: userId
            });
        }

        const targets = (!cargo_ids || cargo_ids.length === 0) ? [null] : cargo_ids;
        const results = [];

        for (const cid of targets) {
            const lid = await LicenciaRepository.create({
                docente_id,
                cargo_id: cid,
                tramitacion_id: tramitacionId,
                fecha_inicio,
                fecha_fin,
                tipo_licencia,
                corresponde_expediente,
                expediente,
                observaciones
            });
            results.push(lid);

            // Update cargo state (Rule 1: Layered state transition)
            if (actualizar_puesto && cid && docente_id) {
                await LicenciaRepository.updateCargoDocenteState(cid, docente_id, 'activo', 'licencia');
            }
        }

        await AuditoriaService.registrar(userId, 'CREATE', 'LICENCIAS', results[0] ?? null, { docente_id, tipo_licencia, fecha_inicio, cantidad: results.length });

        // Disparar notificaciones por email de forma asíncrona sin bloquear la respuesta
        this.notificarNuevaLicencia(docente_id, targets, fecha_inicio, fecha_fin, tipo_licencia, expediente, observaciones);

        return { licencias: results, tramitacion_id: tramitacionId };
    }

    async updateLicencia(id, updateData, userId) {
        const { finalizar_puesto } = updateData;
        const currentLicencia = await LicenciaRepository.findById(id);
        if (!currentLicencia) {throw new AppError('Licencia no encontrada', 404);}

        await LicenciaRepository.update(id, {
            ...updateData,
            ...(updateData.tipo_licencia !== undefined ? { tipo_licencia: normalizeText(updateData.tipo_licencia) } : {}),
            ...(updateData.expediente !== undefined ? { expediente: updateData.expediente ? normalizeText(updateData.expediente) : null } : {}),
            ...(updateData.observaciones !== undefined ? { observaciones: updateData.observaciones ? normalizeText(updateData.observaciones) : null } : {})
        });

        // If license ends, restore cargo status to 'activo'
        if (finalizar_puesto && currentLicencia.cargo_id && currentLicencia.docente_id) {
            await LicenciaRepository.updateCargoDocenteState(currentLicencia.cargo_id, currentLicencia.docente_id, 'licencia', 'activo');
            this.notificarResolucionLicencia(currentLicencia, 'Finalizada / Reincorporado');
        }

        await AuditoriaService.registrar(userId, 'UPDATE', 'LICENCIAS', id, { finalizar_puesto });
    }

    async deleteLicencia(id, userId) {
        const current = await LicenciaRepository.findById(id);
        if (!current) {throw new AppError('Licencia no encontrada', 404);}

        await LicenciaRepository.delete(id);
        await AuditoriaService.registrar(userId, 'DELETE', 'LICENCIAS', id, { docente_id: current.docente_id });
    }

    async getTiposLicencia() {
        return LicenciaRepository.findTipos();
    }

    async createTipoLicencia(cod, desc) {
        if (!cod || !desc) {throw new AppError('Código y descripción obligatorios', 400);}
        return LicenciaRepository.createTipo(normalizeText(cod), normalizeText(desc));
    }

    async notificarNuevaLicencia(docenteId, targets, fechaInicio, fechaFin, tipoLicencia, expediente, observaciones) {
        try {
            const docente = await LicenciaRepository.findDocenteInfo(docenteId);
            if (!docente) {return;}

            const anioLectivo = fechaInicio ? new Date(fechaInicio).getFullYear() : new Date().getFullYear();
            const secretariaEmail = process.env.SECRETARIA_EMAIL || process.env.SMTP_USER;
            const emailsPreceptores = new Set();
            const cargosInfo = [];

            for (const cid of targets) {
                if (cid) {
                    const cargo = await LicenciaRepository.findCargoInfo(cid);
                    if (cargo) {cargosInfo.push(cargo);}

                    const preceptores = await LicenciaRepository.findPreceptoresByCargo(cid, anioLectivo);
                    for (const p of preceptores) {
                        if (p.email && p.email.trim() !== '') {
                            emailsPreceptores.add(p.email.trim());
                        }
                    }
                }
            }

            const puestoNombre = cargosInfo.map(c => `${c.tipo_cargo} (${c.numero_puesto})`).join(', ') || 'General';
            const puestoNumero = cargosInfo.map(c => c.numero_puesto).join(', ') || '-';

            // 1. Notificar a Secretaría / Conducción
            if (secretariaEmail) {
                const htmlSecretaria = generarHtmlNotificacionLicencia({
                    docenteNombre: `${docente.apellido}, ${docente.nombre}`,
                    docenteDni: docente.dni,
                    puestoNombre,
                    puestoNumero,
                    fechaInicio,
                    fechaFin,
                    tipoLicencia,
                    codigoTramite: expediente || null,
                    observaciones,
                    destinatarioRol: 'Secretaría / Conducción'
                });
                await emailService.sendMail(
                    secretariaEmail,
                    `[Licencia Docente] ${docente.apellido}, ${docente.nombre} - ${tipoLicencia}`,
                    htmlSecretaria
                );
            }

            // 2. Notificar a Preceptores de los cursos involucrados
            for (const email of emailsPreceptores) {
                const htmlPreceptor = generarHtmlNotificacionLicencia({
                    docenteNombre: `${docente.apellido}, ${docente.nombre}`,
                    docenteDni: docente.dni,
                    puestoNombre,
                    puestoNumero,
                    fechaInicio,
                    fechaFin,
                    tipoLicencia,
                    codigoTramite: expediente || null,
                    observaciones,
                    destinatarioRol: 'Preceptor/a'
                });
                await emailService.sendMail(
                    email,
                    `[Aviso Licencia Docente en Curso] ${docente.apellido}, ${docente.nombre}`,
                    htmlPreceptor
                );
            }
        } catch (error) {
            logger.error('Error al enviar notificaciones por email de licencia:', error);
        }
    }

    async notificarResolucionLicencia(licencia, estado) {
        try {
            if (!licencia || !licencia.docente_id) {return;}
            const docente = await LicenciaRepository.findDocenteInfo(licencia.docente_id);
            if (!docente || !docente.email) {return;}

            const cargo = licencia.cargo_id ? await LicenciaRepository.findCargoInfo(licencia.cargo_id) : null;
            const puestoNombre = cargo ? `${cargo.tipo_cargo} (${cargo.numero_puesto})` : 'General';

            const html = generarHtmlResolucionLicencia({
                docenteNombre: `${docente.nombre} ${docente.apellido}`,
                puestoNombre,
                fechaInicio: licencia.fecha_inicio,
                fechaFin: licencia.fecha_fin,
                tipoLicencia: licencia.tipo_licencia,
                estado: estado || 'Procesada',
                observaciones: licencia.observaciones
            });

            await emailService.sendMail(
                docente.email,
                `[Resolución de Licencia] ${licencia.tipo_licencia} - ${estado}`,
                html
            );
        } catch (error) {
            logger.error('Error al enviar notificación de resolución de licencia al docente:', error);
        }
    }
}

module.exports = new LicenciaService();

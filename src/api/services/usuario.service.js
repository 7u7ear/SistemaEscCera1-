const db = require('../../../config/database');
const UsuarioRepository = require('../models/usuario.model');
const AppError = require('../../shared/errors/AppError');
const bcrypt = require('bcrypt');
const AuditoriaService = require('./auditoria.service');
const emailService = require('./email.service');
const logger = require('./logger.service');
const {
    generarHtmlUsuarioPendiente,
    generarHtmlNuevoUsuarioAdmin,
    generarHtmlEstadoUsuario
} = require('../templates/usuario_notificacion_template');
const { normalizeText, normalizeEmail } = require('../utils/string.util');

class UsuarioService {
    async getAllUsuarios() {
        return UsuarioRepository.findAll();
    }

    async getAllPerfiles() {
        return UsuarioRepository.findAllPerfiles();
    }

    async getUsuarioById(id) {
        return UsuarioRepository.findById(id);
    }

    async authenticate(username, password) {
        const user = await UsuarioRepository.findByUsername(username);

        if (!user) {
            throw new AppError('Usuario no encontrado o contraseña incorrecta', 401);
        }

        if (user.activo === 0 || user.estado !== 'activo') {
            throw new AppError('Usuario pendiente de activación o inactivo', 403);
        }

        const match = await bcrypt.compare(password, user.password);
        if (!match) {
            throw new AppError('Usuario no encontrado o contraseña incorrecta', 401);
        }

        return UsuarioRepository.findById(user.id);
    }

    async register(data) {
        const existing = await UsuarioRepository.findByUsername(data.username);
        if (existing) {
            throw new AppError('El nombre de usuario ya está en uso', 400);
        }

        const hashedPassword = await bcrypt.hash(data.password, 10);
        const newUser = {
            username: data.username,
            password: hashedPassword,
            nombre: normalizeText(data.nombre),
            email: normalizeEmail(data.email) || null
        };

        const insertId = await UsuarioRepository.create(newUser);

        await this.notificarRegistroPendiente(newUser);

        return insertId;
    }

    async notificarRegistroPendiente(newUser) {
        try {
            const appUrl = process.env.APP_URL || 'http://localhost:3000';

            if (newUser.email) {
                const htmlUser = generarHtmlUsuarioPendiente({
                    nombre: newUser.nombre,
                    username: newUser.username
                });
                await emailService.sendMail(
                    newUser.email,
                    'Registro recibido — Pendiente de aprobación (ECN Nº1 Cerámica)',
                    htmlUser
                );
            }

            const adminEmails = await UsuarioRepository.findAdminsWithEmail();
            const destinatariosAdmin = [...new Set([
                ...(Array.isArray(adminEmails) ? adminEmails : []),
                ...(process.env.SECRETARIA_EMAIL ? [process.env.SECRETARIA_EMAIL] : [])
            ].filter(Boolean))];

            if (destinatariosAdmin.length > 0) {
                const htmlAdmin = generarHtmlNuevoUsuarioAdmin({
                    nombre: newUser.nombre,
                    username: newUser.username,
                    email: newUser.email,
                    appUrl
                });
                for (const adminEmail of destinatariosAdmin) {
                    await emailService.sendMail(
                        adminEmail,
                        `[Nuevo Usuario Pendiente] ${newUser.nombre} (@${newUser.username})`,
                        htmlAdmin
                    );
                }
            }
        } catch (err) {
            logger.error('Error al enviar notificaciones de registro pendiente:', err);
        }
    }

    async adminCreateUser(data, adminId) {
        const existing = await UsuarioRepository.findByUsername(data.username);
        if (existing) {
            throw new AppError('El nombre de usuario ya está en uso', 400);
        }

        const hashedPassword = await bcrypt.hash(data.password, 10);
        const conn = await db.getConnection();
        let insertId;
        try {
            await conn.beginTransaction();
            const newUser = {
                ...data,
                nombre: normalizeText(data.nombre),
                email: normalizeEmail(data.email) || null,
                password: hashedPassword,
                estado: 'activo'
            };
            insertId = await UsuarioRepository.create(newUser, conn);
            await conn.commit();
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }

        const perfilIds = data.perfil_ids || (data.perfil_id ? [data.perfil_id] : []);
        await AuditoriaService.registrar(adminId, 'CREATE_USER_ADMIN', 'USUARIOS', insertId, { 
            username: data.username, 
            perfil_ids: perfilIds 
        });
        return insertId;
    }

    async updateUserStatus(id, estado, adminId) {
        const user = await UsuarioRepository.findById(id);
        if (!user) {throw new AppError('Usuario no encontrado', 404);}

        await UsuarioRepository.updateStatus(id, estado);
        await AuditoriaService.registrar(adminId, 'UPDATE_STATUS', 'USUARIOS', id, { estado_anterior: user.estado, nuevo_estado: estado });

        if (user.estado !== estado && user.email && ['activo', 'rechazado', 'inactivo'].includes(estado)) {
            await this.notificarCambioEstadoUsuario(user, estado);
        }
    }

    async notificarCambioEstadoUsuario(user, estado) {
        try {
            const appUrl = process.env.APP_URL || 'http://localhost:3000';
            const asunto = estado === 'activo'
                ? 'Cuenta aprobada — Sistema ECN Nº1 Cerámica'
                : 'Actualización de estado de cuenta — ECN Nº1 Cerámica';

            const html = generarHtmlEstadoUsuario({
                nombre: user.nombre,
                username: user.username,
                estado,
                appUrl
            });

            await emailService.sendMail(user.email, asunto, html);
        } catch (err) {
            logger.error('Error al enviar notificación de cambio de estado de usuario:', err);
        }
    }

    async updateUserPerfiles(id, perfilIds, adminId) {
        const user = await UsuarioRepository.findById(id);
        if (!user) {throw new AppError('Usuario no encontrado', 404);}

        const ids = Array.isArray(perfilIds) ? perfilIds.map(Number).filter(Boolean) : [];

        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            await UsuarioRepository.updatePerfiles(id, ids, conn);
            await conn.commit();
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }

        await AuditoriaService.registrar(adminId, 'UPDATE_PERFILES', 'USUARIOS', id, { 
            perfiles_anteriores: user.perfil_ids || [], 
            nuevos_perfiles: ids 
        });
    }

    async updateUserPerfil(id, perfil_id, adminId) {
        const ids = Array.isArray(perfil_id) ? perfil_id : (perfil_id ? [perfil_id] : []);
        return this.updateUserPerfiles(id, ids, adminId);
    }

    async updateUserData(id, data, adminId) {
        const user = await UsuarioRepository.findById(id);
        if (!user) {throw new AppError('Usuario no encontrado', 404);}

        const nombre = normalizeText(data.nombre);
        const email = normalizeEmail(data.email) || null;

        await UsuarioRepository.updateDatos(id, { nombre, email });
        await AuditoriaService.registrar(adminId, 'UPDATE_USER', 'USUARIOS', id, {
            antes: { nombre: user.nombre, email: user.email || null },
            despues: { nombre, email }
        });

        return { nombre, email };
    }

    async deleteUser(id, adminId) {
        if (Number(id) === Number(adminId)) {
            throw new AppError('No podés eliminar tu propio usuario', 400);
        }

        const user = await UsuarioRepository.findById(id);
        if (!user) {
            throw new AppError('Usuario no encontrado', 404);
        }

        const result = await UsuarioRepository.delete(id);
        await AuditoriaService.registrar(adminId, 'DELETE', 'USUARIOS', id, {
            username: user.username,
            nombre: user.nombre,
            tipo_baja: result.mode
        });
        return result;
    }
}

module.exports = new UsuarioService();

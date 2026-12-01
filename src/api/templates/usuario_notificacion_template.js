/**
 * Plantillas HTML para notificaciones por correo del módulo de Usuarios.
 */

function escapeHtml(str) {
    if (!str) {return '';}
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function renderCard({ headerColor, subtitulo, bodyHtml }) {
    return `
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <style>
            body { font-family: Arial, sans-serif; background-color: #f4f6f9; margin: 0; padding: 20px; color: #333; }
            .card { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.1); }
            .header { background-color: ${headerColor}; color: #ffffff; padding: 20px; text-align: center; }
            .header h2 { margin: 0; font-size: 20px; }
            .content { padding: 24px; line-height: 1.6; }
            .badge { display: inline-block; padding: 4px 10px; border-radius: 4px; font-weight: bold; font-size: 12px; }
            .btn { display: inline-block; background-color: #5E72E4; color: #ffffff; padding: 12px 26px; border-radius: 8px; text-decoration: none; font-weight: bold; margin: 16px 0; }
            .footer { background-color: #f8f9fa; padding: 14px; text-align: center; font-size: 12px; color: #777; border-top: 1px solid #eee; }
        </style>
    </head>
    <body>
        <div class="card">
            <div class="header">
                <h2>Sistema ECN Nº1 Cerámica</h2>
                <p style="margin: 5px 0 0 0; font-size: 14px;">${escapeHtml(subtitulo)}</p>
            </div>
            <div class="content">${bodyHtml}</div>
            <div class="footer">Mensaje automático — Sistema de Gestión Escolar ECN Nº1 Cerámica (CERA 1)</div>
        </div>
    </body>
    </html>`;
}

function generarHtmlUsuarioPendiente({ nombre, username }) {
    return renderCard({
        headerColor: '#5E72E4',
        subtitulo: 'Solicitud de Registro Recibida',
        bodyHtml: `
            <p>Hola <strong>${escapeHtml(nombre || username)}</strong>,</p>
            <p>Recibimos tu solicitud de registro para el usuario <strong>@${escapeHtml(username)}</strong>.</p>
            <p>Estado actual: <span class="badge" style="background:#fff3cd;color:#664d03;">PENDIENTE DE APROBACIÓN</span></p>
            <p>Un administrador o personal de secretaría revisará tu solicitud y te asignará los permisos correspondientes. Cuando tu cuenta sea habilitada te llegará otro correo de confirmación.</p>
        `
    });
}

function generarHtmlNuevoUsuarioAdmin({ nombre, username, email, appUrl }) {
    const loginUrl = `${appUrl}/login.html`;
    return renderCard({
        headerColor: '#f59e0b',
        subtitulo: 'Nuevo Usuario Pendiente de Aprobación',
        bodyHtml: `
            <p>Se registró un nuevo usuario en el sistema y aguarda revisión:</p>
            <ul>
                <li><strong>Nombre:</strong> ${escapeHtml(nombre)}</li>
                <li><strong>Usuario:</strong> @${escapeHtml(username)}</li>
                <li><strong>Correo:</strong> ${escapeHtml(email || 'No informado')}</li>
            </ul>
            <a href="${escapeHtml(loginUrl)}" class="btn">Ir al Sistema para Aprobar</a>
        `
    });
}

function generarHtmlEstadoUsuario({ nombre, username, estado, appUrl }) {
    const esActivo = estado === 'activo';
    const esRechazado = estado === 'rechazado';

    const config = esActivo
        ? {
            headerColor: '#198754',
            subtitulo: 'Cuenta Aprobada',
            badgeBg: '#d1e7dd',
            badgeColor: '#0f5132',
            estadoTexto: 'ACTIVA / APROBADA',
            mensaje: 'Tu solicitud de acceso fue aprobada. Ya podés ingresar al sistema con tu usuario y contraseña.',
            botonHtml: `<a href="${escapeHtml(appUrl)}/login.html" class="btn">Ingresar al Sistema</a>`
        }
        : {
            headerColor: esRechazado ? '#dc3545' : '#6c757d',
            subtitulo: esRechazado ? 'Solicitud No Aprobada' : 'Cuenta Desactivada',
            badgeBg: esRechazado ? '#f8d7da' : '#e2e3e5',
            badgeColor: esRechazado ? '#842029' : '#41464b',
            estadoTexto: esRechazado ? 'RECHAZADA' : 'INACTIVA',
            mensaje: esRechazado
                ? 'Tu solicitud de registro no fue aprobada. Ante cualquier duda, comunicate con Secretaría.'
                : 'Tu cuenta fue desactivada temporalmente. Ante cualquier consulta, comunicate con Secretaría.',
            botonHtml: ''
        };

    return renderCard({
        headerColor: config.headerColor,
        subtitulo: config.subtitulo,
        bodyHtml: `
            <p>Hola <strong>${escapeHtml(nombre || username)}</strong>,</p>
            <p>Te informamos que tu usuario <strong>@${escapeHtml(username)}</strong> cambió al estado: <span class="badge" style="background:${config.badgeBg};color:${config.badgeColor};">${config.estadoTexto}</span></p>
            <p>${config.mensaje}</p>
            ${config.botonHtml}
        `
    });
}

module.exports = {
    generarHtmlUsuarioPendiente,
    generarHtmlNuevoUsuarioAdmin,
    generarHtmlEstadoUsuario
};


let docentesGlobal = [];
let cargosGlobal = [];
let materiasGlobal = [];
let cursosGlobal = [];
let alumnosGlobal = [];
let modal;
let modalCargo;
let modalVerCargos;
let modalGestionCargo;
let modalTramitacion;
let usuarioActual = null;
let tramitacionesGlobal = [];
let codigosTramiteGlobal = [];
let historialTemporalTramite = [];
let modalGestionCodigos;
let modalLicencia;
let modalNuevoTipoLicencia;
let licenciasGlobal = [];
let tiposLicenciaGlobal = [];
let usuariosGlobal = [];
let modalUsuario;
let modalCrearUsuario;
let modalDetallePuesto;
let modalBajaSuplente;
let modalAlumno;
let modalMatricular;
let modalTrasladar;
let modalMateriaAdeudada;
let modalRegistrarExamen;
let modalHistorialExamenes;
let modalHistorialReemplazos;

// ============================
// INICIO
// ============================

function aplicarAutocompleteOff(root = document) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('form:not([autocomplete])').forEach(f => f.setAttribute('autocomplete', 'off'));
    root.querySelectorAll('input:not([autocomplete]), select:not([autocomplete]), textarea:not([autocomplete])').forEach(el => {
        const type = (el.getAttribute('type') || '').toLowerCase();
        el.setAttribute('autocomplete', type === 'password' ? 'new-password' : 'off');
    });
}

window.addEventListener("DOMContentLoaded", () => {
    aplicarAutocompleteOff(document);
    if (typeof MutationObserver === 'function' && document.body) {
        const observer = new MutationObserver(mutations => {
            mutations.forEach(m => {
                m.addedNodes.forEach(node => {
                    if (node.nodeType === 1) aplicarAutocompleteOff(node);
                });
            });
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }
    cargarUsuario();
    modal = new bootstrap.Modal(document.getElementById('modalDocente'));
    modalCargo = new bootstrap.Modal(document.getElementById('modalCargo'));
    modalVerCargos = new bootstrap.Modal(document.getElementById('modalVerCargos'));
    modalGestionCargo = new bootstrap.Modal(document.getElementById('modalGestionCargo'));
    modalTramitacion = new bootstrap.Modal(document.getElementById('modalTramitacion'));
    modalDetallePuesto = new bootstrap.Modal(document.getElementById('modalDetallePuesto'));
    modalBajaSuplente = new bootstrap.Modal(document.getElementById('modalBajaSuplente'));
    modalGestionCodigos = new bootstrap.Modal(document.getElementById('modalGestionCodigos'));
    modalLicencia = new bootstrap.Modal(document.getElementById('modalLicencia'));
    modalNuevoTipoLicencia = new bootstrap.Modal(document.getElementById('modalNuevoTipoLicencia'));
    modalUsuario = new bootstrap.Modal(document.getElementById('modalUsuario'));
    modalCrearUsuario = new bootstrap.Modal(document.getElementById('modalCrearUsuario'));
    modalAlumno = new bootstrap.Modal(document.getElementById('modalAlumno'));
    modalMatricular = new bootstrap.Modal(document.getElementById('modalMatricular'));
    modalTrasladar = new bootstrap.Modal(document.getElementById('modalTrasladar'));
    modalMateriaAdeudada = new bootstrap.Modal(document.getElementById('modalMateriaAdeudada'));
    modalRegistrarExamen = new bootstrap.Modal(document.getElementById('modalRegistrarExamen'));
    modalHistorialExamenes = new bootstrap.Modal(document.getElementById('modalHistorialExamenes'));
    // Reusar el modal de historial de reemplazos para movimientos y cadena de suplentes
    modalHistorialReemplazos = new bootstrap.Modal(document.getElementById('modalHistorialGenerico'));
});

// ============================
// CONTROL DE ACCESO Y PERMISOS SIDEBAR
// ============================

const SECCION_MODULO_MAP = {
    'docentes': 'docentes',
    'cargos': 'cargos',
    'tramitaciones': 'tramitaciones',
    'licencias': 'licencias',
    'planilla': 'planilla_firmas',
    'alumnos': 'estudiantes',
    'cursos_horarios': 'cursos_horarios',
    'usuarios': 'usuarios',
    'permisos': 'permisos',
    'auditoria': 'auditoria'
};

function tienePermisoModulo(modulo, nivel = 'lectura') {
    if (!usuarioActual) return false;

    // Perfil ADMINISTRADOR tiene acceso completo a todos los módulos
    const perfilesNombres = Array.isArray(usuarioActual.perfiles) 
        ? usuarioActual.perfiles.map(p => (p.nombre || '').toUpperCase()) 
        : (usuarioActual.perfil_nombre || '').toUpperCase().split(',').map(s => s.trim());
    if (perfilesNombres.includes('ADMINISTRADOR')) return true;

    if (!usuarioActual.permisos) return false;

    const permiso = usuarioActual.permisos[modulo];
    if (!permiso || permiso === 'ninguno') return false;

    if (nivel === 'lectura') {
        return permiso === 'lectura' || permiso === 'edicion';
    }
    if (nivel === 'edicion') {
        return permiso === 'edicion';
    }
    return false;
}

function aplicarPermisosSidebar() {
    if (!usuarioActual) return;

    const perfilesNombres = Array.isArray(usuarioActual.perfiles) 
        ? usuarioActual.perfiles.map(p => (p.nombre || '').toUpperCase()) 
        : (usuarioActual.perfil_nombre || '').toUpperCase().split(',').map(s => s.trim());
    const esAdmin = perfilesNombres.includes('ADMINISTRADOR');

    document.querySelectorAll('.sidebar-link[data-modulo]').forEach(link => {
        const modulo = link.getAttribute('data-modulo');
        const tieneAcceso = esAdmin || tienePermisoModulo(modulo, 'lectura');

        if (tieneAcceso) {
            link.style.display = 'flex';
        } else {
            // Ocultar completamente (no deshabilitar) si no tiene permiso L o E
            link.style.display = 'none';
        }
    });
}

// ============================
// NAVEGACIÓN
// ============================

function toggleSidebarMobile() {
    const sidebar = document.querySelector('.sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (!sidebar) return;
    const isOpen = sidebar.classList.toggle('open');
    if (backdrop) backdrop.classList.toggle('show', isOpen);
}

function cerrarSidebarMobile() {
    const sidebar = document.querySelector('.sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (sidebar) sidebar.classList.remove('open');
    if (backdrop) backdrop.classList.remove('show');
}

window.toggleSidebarMobile = toggleSidebarMobile;
window.cerrarSidebarMobile = cerrarSidebarMobile;

function mostrarSeccion(seccion) {
    cerrarSidebarMobile();
    // Si la sección corresponde a un módulo restringido, validar permiso de lectura antes de cargar
    const moduloRequerido = SECCION_MODULO_MAP[seccion];
    if (moduloRequerido && !tienePermisoModulo(moduloRequerido, 'lectura')) {
        alert("No cuenta con los permisos necesarios para acceder a este módulo.");
        mostrarSeccion('dashboard');
        return;
    }

    document.querySelectorAll('.sidebar-link').forEach(link => {
        link.classList.remove('active');
        const onclickAttr = link.getAttribute('onclick') || '';
        if (onclickAttr.includes(`'${seccion}'`)) {
            link.classList.add('active');
        }
    });

    document.querySelectorAll('.view-section').forEach(section => {
        section.classList.remove('active');
    });

    const targetSection = document.getElementById(`seccion-${seccion}`);
    if (targetSection) {
        targetSection.classList.add('active');
    }

    // Manejar visibilidad del header global
    const globalHeader = document.querySelector('.main-content > header');
    if (globalHeader) {
        globalHeader.style.display = (seccion === 'planilla') ? 'none' : 'flex';
    }

    if (seccion === 'dashboard') verInicio();
    if (seccion === 'docentes') verDocentes();
    if (seccion === 'cargos') verCargos();
    if (seccion === 'tramitaciones') verTramitaciones();
    if (seccion === 'licencias') verLicencias();
    if (seccion === 'planilla') verPlanillaFirmas();
    if (seccion === 'usuarios') verUsuarios();
    if (seccion === 'permisos') verPermisos();
    if (seccion === 'alumnos') verAlumnos();
    if (seccion === 'cursos_horarios') verCursosHorarios();
    if (seccion === 'auditoria') verAuditoria();
}

// ============================
// VALIDAR SESIÓN
// ============================

async function cargarUsuario() {
    const res = await api.get("/api/v1/usuarios/me");
    if (!res.ok) { window.location.href = "login.html"; return; }
    usuarioActual = await res.json();
    const perfilStr = usuarioActual.perfiles_nombres || usuarioActual.perfil_nombre || "Usuario";
    document.getElementById("titulo").innerText = `Bienvenido/a, ${usuarioActual.nombre}`;
    document.getElementById("userInfo").innerText = `Cargo: ${perfilStr} | Usuario: ${usuarioActual.username}`;

    // Aplicar filtrado dinámico del menú según permisos de lectura/edición
    aplicarPermisosSidebar();
    iniciarMonitorInactividad();

    verInicio();
}

window.tienePermisoModulo = tienePermisoModulo;
window.aplicarPermisosSidebar = aplicarPermisosSidebar;

// ============================
// UTILS
// ============================

async function verCargosDocente(id) {
    const res = await api.get(`/api/v1/docentes/${id}/cargos`);
    if (!res.ok) return alert("Error");
    const data = await res.json();

    let html = `<table class="table table-sm"><thead><tr><th>Puesto</th><th>Tipo</th><th>Desde</th></tr></thead><tbody>`;
    if (data.length === 0) { html = "<p class='text-center p-3'>Sin cargos.</p>"; }
    else {
        data.forEach(c => {
            html += `<tr><td>${c.numero_puesto}</td><td>${c.tipo_cargo}</td><td>${c.fecha_inicio ? new Date(c.fecha_inicio).toLocaleDateString() : '-'}</td></tr>`;
        });
        html += "</tbody></table>";
    }
    document.getElementById("bodyCargosDocente").innerHTML = html;
    modalVerCargos.show();
}

const INACTIVITY_LIMIT_MS = 15 * 60 * 1000; // 15 minutos
const INACTIVITY_WARNING_MS = 14 * 60 * 1000; // Aviso 1 minuto antes
const LAST_ACTIVITY_KEY = 'lastActivityAt';
let _inactivityTimerId = null;
let _lastActivityWrite = 0;

function _ocultarAvisoInactividad() {
    const banner = document.getElementById('inactivityWarningBanner');
    if (banner) banner.remove();
}

function _mostrarAvisoInactividad(segundosRestantes) {
    let banner = document.getElementById('inactivityWarningBanner');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'inactivityWarningBanner';
        banner.className = 'alert alert-warning shadow-lg border-warning position-fixed bottom-0 end-0 m-3 no-print';
        banner.style.zIndex = '2000';
        banner.style.maxWidth = '380px';
        document.body.appendChild(banner);
    }
    banner.innerHTML = `
        <div class="d-flex align-items-start gap-2">
            <i class="bi bi-clock-history fs-5 text-warning-emphasis"></i>
            <div class="small">
                <strong>Inactividad detectada:</strong> tu sesión se cerrará en <strong>${segundosRestantes}s</strong>.<br>
                Mové el mouse o presioná una tecla para continuar.
            </div>
        </div>
    `;
}

function _registrarActividadUsuario() {
    const now = Date.now();
    _ocultarAvisoInactividad();
    if (now - _lastActivityWrite < 3000) return;
    _lastActivityWrite = now;
    localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
}

function _cerrarSesionPorInactividad() {
    if (_inactivityTimerId) {
        clearInterval(_inactivityTimerId);
        _inactivityTimerId = null;
    }
    localStorage.removeItem('token');
    localStorage.removeItem('user_nombre');
    localStorage.removeItem('user_perfil');
    localStorage.removeItem(LAST_ACTIVITY_KEY);
    window.location.href = 'login.html?reason=inactivity';
}

function _verificarInactividad() {
    if (!localStorage.getItem('token')) {
        _cerrarSesionPorInactividad();
        return;
    }
    const last = parseInt(localStorage.getItem(LAST_ACTIVITY_KEY) || String(Date.now()), 10);
    const elapsed = Date.now() - last;
    if (elapsed >= INACTIVITY_LIMIT_MS) {
        _cerrarSesionPorInactividad();
        return;
    }
    if (elapsed >= INACTIVITY_WARNING_MS) {
        const restantes = Math.max(1, Math.ceil((INACTIVITY_LIMIT_MS - elapsed) / 1000));
        _mostrarAvisoInactividad(restantes);
    } else {
        _ocultarAvisoInactividad();
    }
}

function iniciarMonitorInactividad() {
    if (_inactivityTimerId) return;
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    _lastActivityWrite = Date.now();

    ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'].forEach(evt => {
        window.addEventListener(evt, _registrarActividadUsuario, { passive: true });
    });
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) _verificarInactividad();
    });
    window.addEventListener('storage', (e) => {
        if (e.key === 'token' && !e.newValue) {
            window.location.href = 'login.html';
        }
        if (e.key === LAST_ACTIVITY_KEY && e.newValue) {
            _ocultarAvisoInactividad();
        }
    });

    _inactivityTimerId = setInterval(_verificarInactividad, 10000);
}

async function logout() {
    try {
        await api.post("/api/v1/usuarios/logout");
    } finally {
        if (_inactivityTimerId) {
            clearInterval(_inactivityTimerId);
            _inactivityTimerId = null;
        }
        localStorage.removeItem('token');
        localStorage.removeItem('user_nombre');
        localStorage.removeItem('user_perfil');
        localStorage.removeItem(LAST_ACTIVITY_KEY);
        window.location.href = "login.html";
    }
}


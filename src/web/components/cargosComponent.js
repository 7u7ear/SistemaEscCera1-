// ============================
// MODULO CARGOS
// ============================

function fmtOrdinal(val) {
    if (!val && val !== 0) return '';
    const str = String(val).trim();
    const numMatch = str.match(/\d+/);
    if (numMatch) return `${numMatch[0]}º`;
    const clean = str.replace(/[°º┬║⊥\x00-\x1F\x7F-\x9F]+/g, '').trim();
    return clean ? `${clean}º` : '';
}

async function verCargos() {
    const res = await api.get("/api/v1/cargos");
    if (!res.ok) return alert("No tiene permiso para ver cargos");
    cargosGlobal = await res.json();
    renderTablaCargos(cargosGlobal);
}

function renderTablaCargos(data) {
    const container = document.getElementById("tablaCargos");
    if (data.length === 0) { container.innerHTML = "<p class='text-center p-4'>No hay cargos registrados.</p>"; return; }
    let html = `<table class="table table-hover align-middle">
        <thead class="table-light">
            <tr><th>Puesto</th><th>Tipo</th><th>Docente Asignado</th><th>Estado Puesto</th><th>Acciones</th></tr>
        </thead>
        <tbody>`;
    data.forEach(c => {
        // Visualización del docente y su rol/situación
        let docenteHtml = '';
        if (c.docente_nombre) {
            docenteHtml = `<i class="bi bi-person-circle me-1 text-primary"></i><strong>${c.docente_nombre}</strong>`;
            if (c.situacion_revista === 'suplente' && c.docente_licencia_nombre) {
                docenteHtml += `<div class="small text-muted"><i class="bi bi-arrow-return-right"></i> Suplente de: ${c.docente_licencia_nombre}</div>`;
            }
        } else if (c.docente_licencia_nombre) {
            docenteHtml = `<i class="bi bi-person-dash me-1 text-warning"></i><strong>${c.docente_licencia_nombre}</strong> <span class="badge bg-warning text-dark ms-1">En Licencia</span>`;
        } else {
            docenteHtml = `<span class="text-danger small fw-bold"><i class="bi bi-exclamation-triangle-fill me-1"></i>VACANTE</span>`;
        }

        // Estado del Puesto y afectación por Licencias
        let estadoBadge = `<span class="badge ${c.estado === 'activo' ? 'bg-success' : 'bg-secondary'}">${c.estado}</span>`;
        if (c.licencia_activa) {
            if (c.tramite_estado === 'caratulado' || c.tramite_estado === 'en_tramitacion') {
                estadoBadge += `<br><span class="badge bg-warning text-dark mt-1 shadow-sm" title="Licencia con trámite pendiente"><i class="bi bi-hourglass-split"></i> Lic. Pendiente (${c.licencia_activa})</span>`;
            } else {
                estadoBadge += `<br><span class="badge bg-info text-dark mt-1 shadow-sm" title="Licencia registrada vigente"><i class="bi bi-calendar-check"></i> Licencia (${c.licencia_activa})</span>`;
            }
        } else if (c.docente_estado === 'licencia') {
            estadoBadge += `<br><span class="badge bg-warning text-dark mt-1"><i class="bi bi-person-dash"></i> En Licencia</span>`;
        }

        html += `<tr>
            <td><span class="badge bg-secondary">${c.numero_puesto}</span></td>
            <td>${c.tipo_cargo}</td>
            <td>${docenteHtml}</td>
            <td>${estadoBadge}</td>
            <td>
                <div class="btn-group">
                    <button class="btn btn-sm btn-info text-white" onclick="abrirModalGestion(${c.id})" title="Gestionar Detalle"><i class="bi bi-gear-fill"></i></button>
                    <button class="btn btn-sm btn-outline-warning" onclick="abrirModalEditarCargo(${c.id})"><i class="bi bi-pencil"></i></button>
                    <button class="btn btn-sm btn-outline-danger" onclick="eliminarCargo(${c.id})"><i class="bi bi-trash"></i></button>
                </div>
            </td>
        </tr>`;
    });
    html += "</tbody></table>";
    container.innerHTML = html;
}

function filtrarCargos() {
    const texto = document.getElementById("buscadorCargos").value.toLowerCase();
    const filtrados = cargosGlobal.filter(c =>
        (c.numero_puesto && c.numero_puesto.toString().toLowerCase().includes(texto)) ||
        (c.docente_nombre && c.docente_nombre.toLowerCase().includes(texto)) ||
        (c.docente_licencia_nombre && c.docente_licencia_nombre.toLowerCase().includes(texto)) ||
        (c.tipo_cargo && c.tipo_cargo.toLowerCase().includes(texto)) ||
        (c.licencia_activa && c.licencia_activa.toLowerCase().includes(texto))
    );
    renderTablaCargos(filtrados);
}

function abrirModalCargo() {
    document.getElementById("modalTituloCargo").innerText = "Nuevo Puesto";
    document.getElementById("cargoId").value = "";
    document.querySelectorAll("#modalCargo input").forEach(i => i.value = "");
    modalCargo.show();
}

function abrirModalEditarCargo(id) {
    const c = cargosGlobal.find(car => car.id === id);
    if (!c) return;
    document.getElementById("modalTituloCargo").innerText = "Editar Puesto";
    document.getElementById("cargoId").value = c.id;
    document.getElementById("numero_puesto").value = c.numero_puesto;
    document.getElementById("tipo_cargo").value = c.tipo_cargo;
    document.getElementById("total_horas").value = c.total_horas;
    modalCargo.show();
}

async function guardarCargo() {
    const btnGuardar = document.querySelector("#modalCargo .modal-footer .btn-primary");
    if (btnGuardar) btnGuardar.disabled = true;

    try {
        const data = {
            numero_puesto: document.getElementById("numero_puesto").value.trim(),
            tipo_cargo: document.getElementById("tipo_cargo").value.trim().toUpperCase(),
            total_horas: document.getElementById("total_horas").value
        };
        const id = document.getElementById("cargoId").value;
        const url = id ? `/api/v1/cargos/${id}` : "/api/v1/cargos";
        const res = await (id ? api.put(url, data) : api.post(url, data));
        if (!res.ok) { const msg = await res.json(); alert("Error: " + api.getErrorMessage(msg)); return; }
        modalCargo.hide();
        verCargos();
    } catch (e) {
        alert("Error inesperado: " + e.message);
    } finally {
        if (btnGuardar) btnGuardar.disabled = false;
    }
}

async function eliminarCargo(id) {
    if (!confirm("¿Desea eliminar este cargo?")) return;
    const res = await api.delete(`/api/v1/cargos/${id}`);
    if (res.ok) {
        verCargos();
    } else {
        const err = await res.json();
        alert("Error al eliminar cargo: " + api.getErrorMessage(err));
    }
}

// ============================
// GESTIÓN AVANZADA DE CARGOS
// ============================

async function abrirModalGestion(cargoId, defaultTab = 'asignaciones') {
    const cargo = cargosGlobal.find(c => c.id == cargoId);
    if (!cargo) return;

    document.getElementById("gestionCargoId").value = cargoId;
    document.getElementById("gestionCargoTitulo").innerText = `Gestión de Puesto: ${cargo.numero_puesto} - ${cargo.tipo_cargo}`;

    // Reset UI visibility
    document.getElementById("formRapidoMateria").style.display = "none";

    // Forzar tab según parámetro
    const tabTarget = document.getElementById(defaultTab === 'historial' ? 'tab-historial' : (defaultTab === 'alta' ? 'tab-alta' : 'tab-asignaciones'));
    if (tabTarget) new bootstrap.Tab(tabTarget).show();

    // Cargar listas para selects si están vacías (silenciosamente)
    if (docentesGlobal.length === 0) await cargarDocentesData();
    if (materiasGlobal.length === 0) await cargarMaterias();
    if (cursosGlobal.length === 0) await cargarCursos();
    await cargarTiposHora();

    // Poblar Select Docentes (Para la solapa de Alta)
    const selectD = document.getElementById("selectDocente");
    selectD.innerHTML = '<option value="">-- Seleccionar Docente --</option>';
    docentesGlobal.sort((a,b) => a.apellido.localeCompare(b.apellido)).forEach(d => {
        selectD.innerHTML += `<option value="${d.id}">${d.apellido}, ${d.nombre}</option>`;
    });

    // Poblar Datalist de Materias para búsqueda en tiempo real
    poblarDatalistMaterias();

    // Poblar Select Cursos agrupados por modalidad (B.E.C, T.C.A, AUX)
    poblarSelectCursos();

    // Configurar fechas y limpiar inputs de Alta
    document.getElementById("fechaAsignacion").value = new Date().toISOString().split('T')[0];
    document.getElementById("situacionRevista").value = "interino"; // Default
    document.getElementById("selectReemplazaA").innerHTML = '<option value="">-- Seleccionar Docente Licenciado --</option>';
    document.getElementById("divReemplazaA").style.display = "none";
    document.getElementById("inputExpedienteAlta").value = "";
    document.getElementById("inputRolAsignacion").value = "";

    await renderCadenaAsignaciones(cargoId);
    await cargarDistribucion(cargoId);
    await cargarHistorialCargo(cargoId);

    modalGestionCargo.show();
}

async function renderCadenaAsignaciones(cargoId) {
    const container = document.getElementById("contenedorCadenaAsignacion");
    container.innerHTML = '<div class="text-center p-3 text-muted small"><div class="spinner-border spinner-border-sm" role="status"></div> Cargando cadena...</div>';

    try {
        const res = await api.get(`/api/v1/cargos/${cargoId}/cadena-activa`);
        if (!res.ok) throw new Error("Error API");
        const chain = await res.json();

        if (chain.length === 0) {
            container.innerHTML = `
                <div class="text-center p-5">
                    <i class="bi bi-person-exclamation text-muted display-6"></i>
                    <p class="mt-2 text-muted fw-bold">PUESTO VACANTE</p>
                    <button class="btn btn-sm btn-primary" onclick="new bootstrap.Tab(document.getElementById('tab-alta')).show()">Asignar un docente</button>
                </div>`;
            return;
        }

        let html = '';
        chain.forEach((node, index) => {
            const isLast = (index === chain.length - 1);
            let statusBadge = '';
            if (node.licencia_actual) {
                const pendText = (node.tramite_estado === 'caratulado' || node.tramite_estado === 'en_tramitacion') ? ' (Pendiente)' : '';
                statusBadge = `<span class="badge bg-warning text-dark badge-saas">Licencia: ${node.licencia_actual}${pendText}</span>`;
            } else if (node.estado === 'licencia') {
                statusBadge = '<span class="badge bg-warning text-dark badge-saas">En Licencia</span>';
            } else if (isLast) {
                statusBadge = '<span class="badge bg-white text-primary badge-saas">ACTUAL EN CURSO</span>';
            } else {
                statusBadge = '<span class="badge bg-success badge-saas">Activo</span>';
            }
            
            const cardClass = isLast ? 'active-chain-node node-actual' : 'active-chain-node node-highlight';
            const icon = node.situacion_revista === 'titular' ? 'bi-person-badge-fill' : 'bi-person-fill';

            html += `
                <div class="${cardClass} position-relative">
                    ${index > 0 ? '<div class="chain-connector" style="position:absolute; top:-15px; left:20px; height:15px; border-left:2px dashed #ccc;"></div>' : ''}
                    <div class="d-flex justify-content-between align-items-start">
                        <div class="d-flex gap-3 align-items-center">
                            <div class="bg-white rounded-circle p-2 shadow-sm text-primary">
                                <i class="bi ${icon} fs-5"></i>
                            </div>
                            <div>
                                <h6 class="mb-0 fw-bold">${node.docente_nombre}</h6>
                                <p class="mb-0 small opacity-75">${node.situacion_revista.toUpperCase()} • ROL: ${node.rol || '-'}</p>
                                <p class="mb-0 small text-muted">Alta: ${node.expediente_alta || 'S/E'}</p>
                            </div>
                        </div>
                        <div class="text-end">
                            ${statusBadge}
                        </div>
                    </div>
                </div>`;
        });
        container.innerHTML = html;
        
        // Actualizar selectReemplazaA para la solapa de Alta
        const selectR = document.getElementById("selectReemplazaA");
        selectR.innerHTML = '<option value="">-- Seleccionar Docente Licenciado --</option>';
        chain.forEach(node => {
            const pendText = (node.tramite_estado === 'caratulado' || node.tramite_estado === 'en_tramitacion') ? ' (Pendiente)' : '';
            const licInfo = node.licencia_actual ? ` [Lic: ${node.licencia_actual}${pendText}]` : (node.estado === 'licencia' ? ' [En Licencia]' : '');
            selectR.innerHTML += `<option value="${node.id}">[${node.situacion_revista.toUpperCase()}] ${node.docente_nombre}${licInfo}</option>`;
        });

    } catch (err) {
        container.innerHTML = '<div class="alert alert-danger p-2 small">Error al reconstruir cadena</div>';
    }
}

function mostrarFormMateria() {
    const div = document.getElementById("formRapidoMateria");
    
    // Si se está abriendo (estaba en none), reseteamos para que sea una NUEVA materia
    if (div.style.display === "none") {
        document.getElementById("editDistribucionId").value = "";
        document.querySelector("#formRapidoMateria button.btn-primary").innerText = "Guardar";
        limpiarFormMateria();
    }
    
    div.style.display = (div.style.display === "none") ? "block" : "none";
}

function limpiarFormMateria() {
    const inputBuscar = document.getElementById("inputBuscarMateria");
    if (inputBuscar) inputBuscar.value = "";
    document.getElementById("inputHoras").value = "";
    document.getElementById("inputHoraIngreso").value = "";
    document.getElementById("inputHoraEgreso").value = "";
    document.getElementById("selectMateria").value = "";
    document.getElementById("selectCurso").value = "";
    limpiarCursoSeleccionado();
    document.getElementById("selectDia").value = "lunes";
    document.getElementById("selectTipoHora").value = "";
}

function buscarMateriaPorNombre(nombre) {
    const val = (nombre || '').trim().toUpperCase();
    if (!val) return null;
    return materiasGlobal.find(m => (m.nombre || '').trim().toUpperCase() === val) || null;
}

function poblarDatalistMaterias() {
    const datalist = document.getElementById("listaMateriasDatalist");
    if (!datalist) return;
    datalist.innerHTML = "";
    materiasGlobal
        .slice()
        .sort((a, b) => (a.nombre || '').trim().localeCompare((b.nombre || '').trim()))
        .forEach(m => {
            const opt = document.createElement("option");
            opt.value = (m.nombre || '').trim();
            opt.dataset.id = m.id;
            datalist.appendChild(opt);
        });
}

function seleccionarMateriaDesdeInput() {
    const input = document.getElementById("inputBuscarMateria");
    const hidden = document.getElementById("selectMateria");
    if (!input || !hidden) return;
    const found = buscarMateriaPorNombre(input.value);
    if (found) {
        hidden.value = found.id;
    } else {
        hidden.value = "";
    }
}

function abrirModalCrearMateria() {
    const inputNombre = document.getElementById("inputNuevoNombreMateria");
    if (inputNombre) inputNombre.value = "";
    const modalEl = document.getElementById("modalNuevaMateria");
    if (modalEl && window.bootstrap && bootstrap.Modal) {
        const modal = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
        modal.show();
        setTimeout(() => {
            if (inputNombre) inputNombre.focus();
        }, 300);
    }
}

async function guardarNuevaMateria() {
    const input = document.getElementById("inputNuevoNombreMateria");
    const nombre = (input ? input.value : "").trim();
    if (!nombre) {
        return alert("El nombre de la materia o función es requerido");
    }

    try {
        const res = await api.post("/api/v1/materias", { nombre });
        const data = await res.json();
        if (!res.ok) {
            return alert(api.getErrorMessage(data));
        }

        const nuevaMateria = data.data || data;

        await cargarMaterias();
        poblarDatalistMaterias();

        // Seleccionar automáticamente en el formulario del puesto
        const hidden = document.getElementById("selectMateria");
        const inputBuscar = document.getElementById("inputBuscarMateria");
        if (hidden) hidden.value = nuevaMateria.id;
        if (inputBuscar) inputBuscar.value = nuevaMateria.nombre;

        // Cerrar modal
        const modalEl = document.getElementById("modalNuevaMateria");
        if (modalEl && window.bootstrap && bootstrap.Modal) {
            const modalInstance = bootstrap.Modal.getInstance(modalEl);
            if (modalInstance) modalInstance.hide();
        }
    } catch (err) {
        alert("Error al crear materia: " + api.getErrorMessage(err));
    }
}

async function cargarTiposHora() {
    const res = await api.get("/api/v1/cargos/config/tipos-hora");
    const select = document.getElementById("selectTipoHora");
    select.innerHTML = '<option value="">-- Tipo de Hora --</option>';
    if (res.ok) {
        const tipos = await res.json();
        tipos.forEach(t => {
            select.innerHTML += `<option value="${t.id}">${t.nombre}</option>`;
        });
    }
}

async function cargarMaterias() {
    const res = await api.get("/api/v1/materias");
    if (res.ok) {
        materiasGlobal = await res.json();
        poblarDatalistMaterias();
    }
}

let materiaEditandoId = null;

function escapeHtmlMateria(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

async function abrirModalGestionMaterias() {
    materiaEditandoId = null;
    const inputCrear = document.getElementById("inputCrearMateriaGestion");
    const buscador = document.getElementById("buscadorGestionMaterias");
    if (inputCrear) inputCrear.value = "";
    if (buscador) buscador.value = "";

    await cargarMaterias();
    renderTablaGestionMaterias();

    const modalEl = document.getElementById("modalGestionMaterias");
    if (modalEl && window.bootstrap && bootstrap.Modal) {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
}

function renderTablaGestionMaterias() {
    const container = document.getElementById("tablaGestionMaterias");
    const badgeTotal = document.getElementById("badgeTotalMateriasGestion");
    if (!container) return;

    const filtro = (document.getElementById("buscadorGestionMaterias")?.value || "").trim().toLowerCase();
    const lista = materiasGlobal
        .filter(m => (m.nombre || "").toLowerCase().includes(filtro))
        .slice()
        .sort((a, b) => (a.nombre || "").trim().localeCompare((b.nombre || "").trim()));

    if (badgeTotal) {
        badgeTotal.innerText = `${lista.length} materia${lista.length === 1 ? '' : 's'}`;
    }

    if (lista.length === 0) {
        container.innerHTML = '<p class="text-center text-muted p-4 mb-0">No se encontraron materias.</p>';
        return;
    }

    let html = `
        <table class="table table-sm table-hover align-middle mb-0">
            <thead class="table-light sticky-top">
                <tr>
                    <th style="width: 50px;" class="text-center">#</th>
                    <th>Nombre</th>
                    <th style="width: 170px;" class="text-end">Acciones</th>
                </tr>
            </thead>
            <tbody>
    `;

    lista.forEach((m, idx) => {
        const esEditando = Number(materiaEditandoId) === Number(m.id);
        const tieneEspacio = (m.nombre || "") !== (m.nombre || "").trim();
        const badgeEspacio = tieneEspacio
            ? ' <span class="badge bg-warning text-dark ms-1" title="Tiene espacios al inicio o al final">Espacio extra</span>'
            : '';

        if (esEditando) {
            html += `
                <tr>
                    <td class="text-center text-muted small">${idx + 1}</td>
                    <td>
                        <input type="text" id="inputEditMateria-${m.id}" class="form-control form-control-sm text-uppercase" value="${escapeHtmlMateria((m.nombre || '').trim())}">
                    </td>
                    <td class="text-end">
                        <div class="btn-group btn-group-sm">
                            <button type="button" class="btn btn-success fw-bold" onclick="guardarEdicionMateria(${m.id})" title="Guardar">
                                <i class="bi bi-check-lg"></i> Guardar
                            </button>
                            <button type="button" class="btn btn-outline-secondary" onclick="cancelarEdicionMateria()" title="Cancelar">
                                <i class="bi bi-x-lg"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        } else {
            html += `
                <tr>
                    <td class="text-center text-muted small">${idx + 1}</td>
                    <td class="fw-semibold text-dark">${escapeHtmlMateria(m.nombre)}${badgeEspacio}</td>
                    <td class="text-end">
                        <div class="btn-group btn-group-sm">
                            <button type="button" class="btn btn-outline-warning" onclick="iniciarEdicionMateria(${m.id})" title="Renombrar materia">
                                <i class="bi bi-pencil"></i>
                            </button>
                            <button type="button" class="btn btn-outline-danger" onclick="eliminarMateriaGestion(${m.id})" title="Eliminar materia">
                                <i class="bi bi-trash"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }
    });

    html += '</tbody></table>';
    container.innerHTML = html;
}

function iniciarEdicionMateria(id) {
    materiaEditandoId = id;
    renderTablaGestionMaterias();
    const input = document.getElementById(`inputEditMateria-${id}`);
    if (input) {
        input.focus();
        input.select();
    }
}

function cancelarEdicionMateria() {
    materiaEditandoId = null;
    renderTablaGestionMaterias();
}

async function crearMateriaDesdeGestion() {
    const input = document.getElementById("inputCrearMateriaGestion");
    const btn = document.getElementById("btnCrearMateriaGestion");
    const nombre = (input ? input.value : "").trim();
    if (!nombre) return alert("Ingrese el nombre de la materia");

    if (btn) btn.disabled = true;
    try {
        const res = await api.post("/api/v1/materias", { nombre });
        const data = await res.json();
        if (!res.ok) return alert("Error: " + api.getErrorMessage(data));

        if (input) input.value = "";
        await cargarMaterias();
        renderTablaGestionMaterias();
    } catch (err) {
        alert("Error al crear materia: " + api.getErrorMessage(err));
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function guardarEdicionMateria(id) {
    const input = document.getElementById(`inputEditMateria-${id}`);
    const nombre = (input ? input.value : "").trim();
    if (!nombre) return alert("El nombre de la materia no puede quedar vacío");

    try {
        const res = await api.put(`/api/v1/materias/${id}`, { nombre });
        const data = await res.json();
        if (!res.ok) return alert("Error: " + api.getErrorMessage(data));

        materiaEditandoId = null;
        await cargarMaterias();
        renderTablaGestionMaterias();
    } catch (err) {
        alert("Error al actualizar materia: " + api.getErrorMessage(err));
    }
}

async function eliminarMateriaGestion(id) {
    const m = materiasGlobal.find(item => Number(item.id) === Number(id));
    const nombreTxt = m ? (m.nombre || "").trim() : `ID ${id}`;
    if (!confirm(`¿Desea eliminar la materia "${nombreTxt}"?`)) return;

    try {
        const res = await api.delete(`/api/v1/materias/${id}`);
        const data = await res.json();
        if (!res.ok) return alert("No se pudo eliminar: " + api.getErrorMessage(data));

        await cargarMaterias();
        renderTablaGestionMaterias();
    } catch (err) {
        alert("Error al eliminar materia: " + api.getErrorMessage(err));
    }
}

window.abrirModalGestionMaterias = abrirModalGestionMaterias;
window.renderTablaGestionMaterias = renderTablaGestionMaterias;
window.iniciarEdicionMateria = iniciarEdicionMateria;
window.cancelarEdicionMateria = cancelarEdicionMateria;
window.crearMateriaDesdeGestion = crearMateriaDesdeGestion;
window.guardarEdicionMateria = guardarEdicionMateria;
window.eliminarMateriaGestion = eliminarMateriaGestion;

let selectorCursoEstado = {
    modalidad: null,
    turno: null,
    especialidad: null
};

function abrirSelectorGuiadoCurso() {
    selectorCursoEstado = { modalidad: null, turno: null, especialidad: null };
    renderPasoSelectorCurso();
    const modalEl = document.getElementById("modalSelectorCurso");
    if (modalEl && window.bootstrap && bootstrap.Modal) {
        const modal = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
        modal.show();
    }
}

function renderPasoSelectorCurso() {
    const contenedor = document.getElementById("selectorCursoContenido");
    const badgeMod = document.getElementById("badgePasoModalidad");
    const badgeTur = document.getElementById("badgePasoTurno");
    const badgeEsp = document.getElementById("badgePasoEsp");
    const sepEsp = document.getElementById("sepPasoEsp");
    const badgeCur = document.getElementById("badgePasoCurso");
    const btnVolver = document.getElementById("btnVolverPasoCurso");
    if (!contenedor) return;

    contenedor.innerHTML = "";

    // PASO 1: Elegir Carrera / Modalidad
    if (!selectorCursoEstado.modalidad) {
        btnVolver.style.display = "none";
        badgeMod.className = "badge bg-primary";
        badgeMod.textContent = "1. Carrera";
        badgeTur.className = "badge bg-light text-dark";
        badgeEsp.style.display = "none";
        sepEsp.style.display = "none";
        badgeCur.className = "badge bg-light text-dark";

        contenedor.innerHTML = `
            <div class="text-muted small mb-2 fw-semibold">Paso 1: Seleccioná la Carrera / Modalidad</div>
            <div class="d-grid gap-2">
                <button type="button" class="btn btn-outline-primary text-start p-3 fw-bold d-flex justify-content-between align-items-center" onclick="selectorCursoElegirMod('B.E.C')">
                    <div>
                        <div class="fs-6"><i class="bi bi-mortarboard-fill text-primary me-2"></i>B.E.C</div>
                        <small class="text-muted fw-normal">Bachillerato con Orientación en Cerámica</small>
                    </div>
                    <i class="bi bi-chevron-right text-muted fs-5"></i>
                </button>
                <button type="button" class="btn btn-outline-primary text-start p-3 fw-bold d-flex justify-content-between align-items-center" onclick="selectorCursoElegirMod('T.C.A')">
                    <div>
                        <div class="fs-6"><i class="bi bi-palette-fill text-primary me-2"></i>T.C.A</div>
                        <small class="text-muted fw-normal">Técnico Ceramista Artístico</small>
                    </div>
                    <i class="bi bi-chevron-right text-muted fs-5"></i>
                </button>
                <button type="button" class="btn btn-outline-primary text-start p-3 fw-bold d-flex justify-content-between align-items-center" onclick="selectorCursoElegirMod('AUX')">
                    <div>
                        <div class="fs-6"><i class="bi bi-tools text-primary me-2"></i>AUX</div>
                        <small class="text-muted fw-normal">Auxiliares de Taller (Cursos Específicos)</small>
                    </div>
                    <i class="bi bi-chevron-right text-muted fs-5"></i>
                </button>
            </div>
        `;
        return;
    }

    btnVolver.style.display = "inline-block";
    const mod = selectorCursoEstado.modalidad;
    badgeMod.className = "badge bg-success";
    badgeMod.textContent = `1. ${mod}`;

    // PASO 2: Elegir Turno
    if (!selectorCursoEstado.turno) {
        badgeTur.className = "badge bg-primary";
        badgeTur.textContent = "2. Turno";
        badgeEsp.style.display = "none";
        sepEsp.style.display = "none";
        badgeCur.className = "badge bg-light text-dark";

        const cursosDeMod = cursosGlobal.filter(c => (c.modalidad || '').toUpperCase().trim() === mod);
        const turnosDisponibles = Array.from(new Set(cursosDeMod.map(c => (c.turno || 'Sin Turno').toUpperCase().trim())));
        const ordenTurnos = ['MAÑANA', 'TARDE', 'NOCHE'];
        turnosDisponibles.sort((a, b) => {
            let ia = ordenTurnos.indexOf(a);
            let ib = ordenTurnos.indexOf(b);
            if (ia === -1) ia = 99;
            if (ib === -1) ib = 99;
            return ia - ib;
        });

        const btns = turnosDisponibles.map(t => {
            const count = cursosDeMod.filter(c => (c.turno || '').toUpperCase().trim() === t).length;
            let iconoTurno = 'bi-brightness-high text-warning';
            if (t === 'TARDE') iconoTurno = 'bi-sunset text-warning';
            if (t === 'NOCHE') iconoTurno = 'bi-moon-stars text-info';

            return `
                <button type="button" class="btn btn-outline-primary text-start p-3 fw-bold d-flex justify-content-between align-items-center" onclick="selectorCursoElegirTurno('${t}')">
                    <span class="fs-6"><i class="bi ${iconoTurno} me-2"></i>Turno ${t}</span>
                    <span class="badge bg-secondary">${count} cursos</span>
                </button>
            `;
        }).join('');

        contenedor.innerHTML = `
            <div class="text-muted small mb-2 fw-semibold">Paso 2: Seleccioná el Turno para <strong>${mod}</strong></div>
            <div class="d-grid gap-2">${btns}</div>
        `;
        return;
    }

    const tur = selectorCursoEstado.turno;
    badgeTur.className = "badge bg-success";
    badgeTur.textContent = `2. ${tur}`;

    // PASO 3 (SOLO PARA AUX): Elegir Especialidad
    if (mod === 'AUX' && !selectorCursoEstado.especialidad) {
        badgeEsp.style.display = "inline-block";
        sepEsp.style.display = "inline-block";
        badgeEsp.className = "badge bg-primary";
        badgeEsp.textContent = "3. Especialidad";
        badgeCur.className = "badge bg-light text-dark";

        const cursosModTur = cursosGlobal.filter(c => 
            (c.modalidad || '').toUpperCase().trim() === mod &&
            (c.turno || '').toUpperCase().trim() === tur
        );

        const especialidades = Array.from(new Set(cursosModTur.map(c => (c.especialidad || 'General').toUpperCase().trim()))).sort();

        const btns = especialidades.map(esp => {
            const count = cursosModTur.filter(c => (c.especialidad || 'General').toUpperCase().trim() === esp).length;
            return `
                <button type="button" class="btn btn-outline-primary text-start p-2 fw-bold d-flex justify-content-between align-items-center" onclick="selectorCursoElegirEspecialidad('${esp}')">
                    <span><i class="bi bi-gem me-2 text-primary"></i>${esp}</span>
                    <span class="badge bg-secondary">${count}</span>
                </button>
            `;
        }).join('');

        contenedor.innerHTML = `
            <div class="text-muted small mb-2 fw-semibold">Paso 3: Seleccioná la Especialidad (AUX - ${tur})</div>
            <div class="d-grid gap-2">${btns}</div>
        `;
        return;
    }

    if (mod === 'AUX') {
        badgeEsp.style.display = "inline-block";
        sepEsp.style.display = "inline-block";
        badgeEsp.className = "badge bg-success";
        badgeEsp.textContent = `3. ${selectorCursoEstado.especialidad}`;
    } else {
        badgeEsp.style.display = "none";
        sepEsp.style.display = "none";
    }

    // PASO FINAL: Elegir Año y División
    badgeCur.className = "badge bg-primary";
    badgeCur.textContent = (mod === 'AUX' ? "4. Curso" : "3. Curso");

    let cursosFinales = cursosGlobal.filter(c => 
        (c.modalidad || '').toUpperCase().trim() === mod &&
        (c.turno || '').toUpperCase().trim() === tur
    );

    if (mod === 'AUX') {
        cursosFinales = cursosFinales.filter(c => 
            (c.especialidad || 'General').toUpperCase().trim() === selectorCursoEstado.especialidad
        );
    }

    cursosFinales.sort((a, b) => {
        const anioA = parseInt(a.anio, 10) || 0;
        const anioB = parseInt(b.anio, 10) || 0;
        if (anioA !== anioB) return anioA - anioB;
        return (a.division || '').localeCompare(b.division || '');
    });

    const btns = cursosFinales.map(c => {
        const desc = `${fmtOrdinal(c.anio)} ${fmtOrdinal(c.division)} ${c.modalidad || ''} ${c.especialidad || ''} (${c.turno || ''})`.replace(/\s+/g, ' ').trim();
        return `
            <button type="button" class="btn btn-outline-success text-start p-2 fw-bold d-flex justify-content-between align-items-center" onclick="seleccionarCursoFinal(${c.id}, '${desc.replace(/'/g, "\\'")}')">
                <span><i class="bi bi-check-circle-fill text-success me-2"></i>${fmtOrdinal(c.anio)} ${fmtOrdinal(c.division)}</span>
                <span class="badge bg-success">Elegir</span>
            </button>
        `;
    }).join('');

    contenedor.innerHTML = `
        <div class="text-muted small mb-2 fw-semibold">Paso Final: Seleccioná el Año y División</div>
        <div class="d-grid gap-2">${btns || '<div class="text-muted text-center p-3">No hay cursos disponibles para esta combinación.</div>'}</div>
    `;
}

function selectorCursoElegirMod(mod) {
    selectorCursoEstado.modalidad = mod;
    renderPasoSelectorCurso();
}

function selectorCursoElegirTurno(turno) {
    selectorCursoEstado.turno = turno;
    renderPasoSelectorCurso();
}

function selectorCursoElegirEspecialidad(esp) {
    selectorCursoEstado.especialidad = esp;
    renderPasoSelectorCurso();
}

function selectorCursoVolverPaso() {
    if (selectorCursoEstado.especialidad) {
        selectorCursoEstado.especialidad = null;
    } else if (selectorCursoEstado.turno) {
        selectorCursoEstado.turno = null;
    } else if (selectorCursoEstado.modalidad) {
        selectorCursoEstado.modalidad = null;
    }
    renderPasoSelectorCurso();
}

function seleccionarCursoFinal(cursoId, descCurso) {
    const inputHidden = document.getElementById("selectCurso");
    const inputVisual = document.getElementById("inputCursoSeleccionado");
    const btnLimpiar = document.getElementById("btnLimpiarCursoSeleccionado");

    if (inputHidden) inputHidden.value = cursoId;
    if (inputVisual) inputVisual.value = descCurso;
    if (btnLimpiar) btnLimpiar.style.display = "inline-block";

    const modalEl = document.getElementById("modalSelectorCurso");
    if (modalEl && window.bootstrap && bootstrap.Modal) {
        const modalInstance = bootstrap.Modal.getInstance(modalEl);
        if (modalInstance) modalInstance.hide();
    }
}

function seleccionarCursoExtraclase() {
    seleccionarCursoFinal("null", "-- No aplica (Extraclase) --");
}

function limpiarCursoSeleccionado() {
    const inputHidden = document.getElementById("selectCurso");
    const inputVisual = document.getElementById("inputCursoSeleccionado");
    const btnLimpiar = document.getElementById("btnLimpiarCursoSeleccionado");

    if (inputHidden) inputHidden.value = "";
    if (inputVisual) inputVisual.value = "";
    if (btnLimpiar) btnLimpiar.style.display = "none";
}

function poblarSelectCursos() {
    // Inicialización del selector guiado
    limpiarCursoSeleccionado();
}

async function cargarCursos() {
    const res = await api.get("/api/v1/cursos");
    if (res.ok) {
        cursosGlobal = await res.json();
    }
}

function toggleReemplazoDrop() {
    const sit = document.getElementById("situacionRevista").value;
    const div = document.getElementById("divReemplazaA");
    const selectR = document.getElementById("selectReemplazaA");
    if (sit.toLowerCase() === 'suplente') {
        div.style.display = "block";
        if (!selectR.value && selectR.options.length > 1) {
            if (selectR.options.length === 2) {
                selectR.selectedIndex = 1;
            } else {
                for (let i = 1; i < selectR.options.length; i++) {
                    if (selectR.options[i].text.includes('Licencia') || selectR.options[i].text.includes('Lic:')) {
                        selectR.selectedIndex = i;
                        break;
                    }
                }
            }
        }
    } else {
        div.style.display = "none";
        selectR.value = "";
    }
}

async function cargarHistorialCargo(cargoId) {
    const res = await api.get(`/api/v1/cargos/${cargoId}/historial`);
    const container = document.getElementById("tablaHistorial");
    if (!res.ok) {
        container.innerHTML = "<div class='alert alert-danger'>Error al cargar historial</div>";
        return;
    }
    const data = await res.json();

    if (data.length === 0) {
        container.innerHTML = "<p class='text-center text-muted'>No hay docentes registrados históricamente en este cargo.</p>";
        return;
    }

    let html = `<table class="table table-sm align-middle mt-2">
        <thead class="table-light text-muted small">
            <tr><th>Status</th><th>Docente</th><th>Revista/Rol</th><th>Expedientes</th><th>Desde</th><th>Hasta</th><th>X</th></tr>
        </thead>
        <tbody>`;

    data.forEach(d => {
        let badge = '<span class="badge bg-secondary">Inactivo</span>';
        if (d.estado === 'activo') badge = '<span class="badge bg-success">Activo</span>';
        if (d.estado === 'licencia') badge = '<span class="badge bg-warning text-dark">Licencia</span>';

        const desde = d.fecha_inicio ? new Date(d.fecha_inicio).toLocaleDateString() : '-';
        const hasta = d.fecha_fin ? new Date(d.fecha_fin).toLocaleDateString() : 'Presente';
        const reemplazaText = d.reemplaza_a ? `<br><small class="text-danger fw-bold">Reemplaza a: ${d.reemplaza_nombre || d.reemplaza_a}</small>` : '';

        const expes = `
            <small class="d-block text-success" title="Exp. Alta"><i class="bi bi-file-earmark-check"></i> ${d.expediente_alta || '-'}</small>
            <small class="d-block text-danger" title="Exp. Baja"><i class="bi bi-file-earmark-x"></i> ${d.expediente_baja || '-'}</small>
        `;

        const actionBtn = (d.estado === 'activo' || d.estado === 'licencia') ? `<button class="btn btn-sm btn-outline-danger" onclick="darDeBaja(${cargoId}, ${d.id})" title="Registrar Baja"><i class="bi bi-box-arrow-right"></i></button>` : '';

        const rolText = d.rol && parseInt(d.rol) !== 0 ? ` <span class="badge bg-info text-dark">Rol: ${d.rol}</span>` : '';

        html += `<tr>
            <td>${badge}</td>
            <td class="fw-bold">${d.docente_nombre ?? 'N/A'}${reemplazaText}</td>
            <td class="small"><span class="text-capitalize">${d.situacion_revista}</span>${rolText}</td>
            <td>${expes}</td>
            <td class="small">${desde}</td>
            <td class="small text-muted">${hasta}</td>
            <td>${actionBtn}</td>
        </tr>`;
    });
    html += "</tbody></table>";
    container.innerHTML = html;
}

function darDeBaja(cargoId, cargoDocenteId) {
    document.getElementById("bajaCargoId").value = cargoId;
    document.getElementById("bajaCargoDocenteId").value = cargoDocenteId;
    document.getElementById("bajaFecha").value = new Date().toISOString().split('T')[0];
    document.getElementById("bajaExpediente").value = "";
    document.getElementById("bajaRetornaTitular").checked = true;
    modalBajaSuplente.show();
}

async function confirmarBaja() {
    const cargoId = document.getElementById("bajaCargoId").value;
    const cargoDocenteId = document.getElementById("bajaCargoDocenteId").value;
    const fechaFin = document.getElementById("bajaFecha").value;
    const expBaja = document.getElementById("bajaExpediente").value;
    const retornaTitular = document.getElementById("bajaRetornaTitular").checked;

    const res = await api.post(`/api/v1/cargos/${cargoId}/baja/${cargoDocenteId}`, { 
        fecha_fin: fechaFin, 
        expediente_baja: expBaja, 
        titular_regresa: retornaTitular 
    });

    if (res.ok) {
        modalBajaSuplente.hide();
        alert("Baja registrada correctamente");
        cargarHistorialCargo(cargoId);
        verCargos();
    } else {
        const msg = await res.json();
        alert("Error al registrar baja: " + api.getErrorMessage(msg));
    }
}

async function asignarDocente() {
    const cargoId = document.getElementById("gestionCargoId").value;
    const docenteId = document.getElementById("selectDocente").value;
    const situacion = document.getElementById("situacionRevista").value;
    const fechaInicio = document.getElementById("fechaAsignacion").value;
    const reemplazaA = document.getElementById("selectReemplazaA").value;
    const rol = document.getElementById("inputRolAsignacion").value;
    const expAlta = document.getElementById("inputExpedienteAlta").value;

    if (!docenteId) return alert("Seleccione un docente");
    if (!situacion) return alert("Indique situación de revista");

    const bodyData = {
        docente_id: docenteId,
        situacion_revista: situacion,
        fecha_inicio: fechaInicio || null,
        reemplaza_a: reemplazaA || null,
        rol: rol ? parseInt(rol, 10) : 0,
        expediente_alta: expAlta
    };

    const res = await api.post(`/api/v1/cargos/${cargoId}/asignar`, bodyData);

    if (res.ok) {
        alert("Docente asignado correctamente.");
        verCargos();
        renderCadenaAsignaciones(cargoId);
        cargarHistorialCargo(cargoId);
        // Volver a la solapa de asignaciones
        new bootstrap.Tab(document.getElementById('tab-asignaciones')).show();
    } else {
        const msg = await res.json();
        alert("Error al asignar: " + api.getErrorMessage(msg));
    }
}

let distribucionActual = [];

async function agregarMateria() {
    const cargoId = document.getElementById("gestionCargoId").value;
    const editId = document.getElementById("editDistribucionId").value;
    let materiaId = document.getElementById("selectMateria").value;
    const inputBuscar = (document.getElementById("inputBuscarMateria") ? document.getElementById("inputBuscarMateria").value : "").trim().toUpperCase();

    // Si no tiene materiaId pero escribió el nombre de una materia existente, resolverla
    if (!materiaId && inputBuscar) {
        const found = buscarMateriaPorNombre(inputBuscar);
        if (found) {
            materiaId = found.id;
            document.getElementById("selectMateria").value = found.id;
        }
    }

    const cursoId = document.getElementById("selectCurso").value;
    const horas = document.getElementById("inputHoras").value;
    const dia = document.getElementById("selectDia").value;
    const horaIngreso = document.getElementById("inputHoraIngreso").value;
    const horaEgreso = document.getElementById("inputHoraEgreso").value;
    const tipoHoraId = document.getElementById("selectTipoHora").value;

    if (!materiaId || !horas) return alert("Debe seleccionar una materia válida de la lista (o crearla con el botón '+') y especificar las horas");

    const bodyData = {
        materia_id: parseInt(materiaId),
        curso_id: (cursoId && cursoId !== "null") ? parseInt(cursoId) : null,
        cantidad_horas: parseInt(horas),
        dia: dia,
        hora_ingreso: horaIngreso || null,
        hora_egreso: horaEgreso || null,
        tipo_hora_id: tipoHoraId ? parseInt(tipoHoraId) : null
    };

    const url = editId ? `/api/v1/cargos/distribucion/${editId}` : `/api/v1/cargos/${cargoId}/distribucion`;
    const res = await (editId ? api.put(url, bodyData) : api.post(url, bodyData));

    if (res.ok) {
        cargarDistribucion(cargoId);
        // Limpiar y Resetear
        document.getElementById("editDistribucionId").value = "";
        limpiarFormMateria();
        document.getElementById("formRapidoMateria").style.display = "none";
    } else {
        const msg = await res.json();
        alert("Error al guardar materia: " + api.getErrorMessage(msg));
    }
}

async function cargarDistribucion(cargoId) {
    const res = await api.get(`/api/v1/cargos/${cargoId}/distribucion`);
    if (!res.ok) return;
    distribucionActual = await res.json();

    let html = `<table class="table table-sm table-hover mt-0">
        <thead class="text-muted small border-bottom bg-light">
            <tr><th>Materia</th><th>Tipo Hora</th><th>Curso</th><th>Día</th><th>Horario</th><th>Horas</th><th class="text-end">Acciones</th></tr>
        </thead>
        <tbody>`;
    distribucionActual.forEach(d => {
        const horario = (d.hora_ingreso && d.hora_egreso) ? `${d.hora_ingreso.substring(0, 5)} a ${d.hora_egreso.substring(0, 5)}` : 'A definir';
        let cursoTxt = '';
        if (d.curso_anio) {
            const turnoStr = d.curso_turno ? `(${d.curso_turno.toUpperCase()})` : '';
            cursoTxt = `${fmtOrdinal(d.curso_anio)} ${fmtOrdinal(d.curso_division)} ${d.curso_modalidad || ''} ${d.curso_especialidad || ''} ${turnoStr}`;
            cursoTxt = cursoTxt.trim().replace(/\s+/g, ' ');
        }
        html += `<tr>
            <td class="small fw-bold text-primary">${d.materia_nombre}</td>
            <td class="small"><span class="badge bg-light text-dark border">${d.tipo_hora_nombre || '-'}</span></td>
            <td class="small text-muted">${cursoTxt}</td>
            <td class="small text-capitalize">${d.dia}</td>
            <td class="small text-muted">${horario}</td>
            <td><span class="badge bg-primary-subtle text-primary">${d.cantidad_horas} hs</span></td>
            <td class="text-end">
                <button class="btn btn-link btn-sm p-0 text-primary me-2" onclick="editarMateria(${d.id})" title="Editar"><i class="bi bi-pencil-square"></i></button>
                <button class="btn btn-link btn-sm p-0 text-danger" onclick="eliminarMateria(${d.id})" title="Eliminar"><i class="bi bi-trash"></i></button>
            </td>
        </tr>`;
    });
    html += "</tbody></table>";
    document.getElementById("tablaDistribucion").innerHTML = html;
}

function editarMateria(id) {
    const d = distribucionActual.find(x => Number(x.id) === Number(id));
    if (!d) return;

    document.getElementById("editDistribucionId").value = d.id;
    document.getElementById("selectMateria").value = d.materia_id;
    const mat = materiasGlobal.find(m => Number(m.id) === Number(d.materia_id));
    const inputBuscar = document.getElementById("inputBuscarMateria");
    if (inputBuscar) inputBuscar.value = mat ? mat.nombre : (d.materia_nombre || "");

    const hiddenCurso = document.getElementById("selectCurso");
    const visualCurso = document.getElementById("inputCursoSeleccionado");
    const btnLimpiarCurso = document.getElementById("btnLimpiarCursoSeleccionado");

    if (d.curso_id && d.curso_id !== "null") {
        if (hiddenCurso) hiddenCurso.value = d.curso_id;
        const cur = cursosGlobal.find(c => Number(c.id) === Number(d.curso_id));
        if (cur && visualCurso) {
            visualCurso.value = `${fmtOrdinal(cur.anio)} ${fmtOrdinal(cur.division)} ${cur.modalidad || ''} ${cur.especialidad || ''} (${cur.turno || ''})`.replace(/\s+/g, ' ').trim();
        } else if (visualCurso) {
            visualCurso.value = `Curso ID: ${d.curso_id}`;
        }
        if (btnLimpiarCurso) btnLimpiarCurso.style.display = "inline-block";
    } else {
        if (hiddenCurso) hiddenCurso.value = "null";
        if (visualCurso) visualCurso.value = "-- No aplica (Extraclase) --";
        if (btnLimpiarCurso) btnLimpiarCurso.style.display = "inline-block";
    }
    document.getElementById("selectDia").value = d.dia;
    document.getElementById("inputHoraIngreso").value = d.hora_ingreso ? d.hora_ingreso.substring(0, 5) : "";
    document.getElementById("inputHoraEgreso").value = d.hora_egreso ? d.hora_egreso.substring(0, 5) : "";
    document.getElementById("inputHoras").value = d.cantidad_horas;
    document.getElementById("selectTipoHora").value = d.tipo_hora_id || "";

    document.getElementById("formRapidoMateria").style.display = "block";
    document.querySelector("#formRapidoMateria button.btn-primary").innerText = "Actualizar";
}

async function eliminarMateria(id) {
    if (!confirm("¿Desea eliminar este horario/materia de la composición?")) return;
    const res = await api.delete(`/api/v1/cargos/distribucion/${id}`);
    if (res.ok) {
        const cargoId = document.getElementById("gestionCargoId").value;
        cargarDistribucion(cargoId);
    } else {
        const err = await res.json();
        alert("Error al eliminar: " + api.getErrorMessage(err));
    }
}

// Gestión simple de tipos de hora
async function abrirGestionTiposHora() {
    const nombre = prompt("Ingrese el nombre del nuevo tipo de hora (ej: Extraclase):");
    if (!nombre) return;
    const res = await api.post("/api/v1/cargos/config/tipos-hora", { nombre });
    if (res.ok) {
        cargarTiposHora();
    } else {
        const err = await res.json();
        alert("Error al crear tipo de hora: " + api.getErrorMessage(err));
    }
}


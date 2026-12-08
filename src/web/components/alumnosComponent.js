// ============================
// MODULO ALUMNOS
// ============================

let alumnoDataActivo = null;
let trasladarAlumnoData = null;
let trasladarCursosCache = [];

function formatFechaDisplay(val) {
    if (!val) return '-';
    const soloFecha = String(val).split('T')[0];
    const partes = soloFecha.split('-');
    if (partes.length === 3 && partes[0].length === 4) {
        return `${partes[2]}/${partes[1]}/${partes[0]}`;
    }
    const parsed = new Date(val);
    return isNaN(parsed.getTime()) ? '-' : parsed.toLocaleDateString();
}

// Sanitiza año/división: extrae número base y normaliza ordinal (ej: 1, 1º, 1┬║, 1º⊥, 1º° -> 1º)
function fmtOrdinal(val) {
    if (!val && val !== 0) return '';
    const str = String(val).trim();
    const numMatch = str.match(/\d+/);
    if (numMatch) return `${numMatch[0]}º`;
    const clean = str.replace(/[°º┬║⊥\x00-\x1F\x7F-\x9F]+/g, '').trim();
    return clean ? `${clean}º` : '';
}

async function cargarAlumnosData() {
    try {
        const res = await api.get("/api/v1/alumnos");
        if (res.ok) {
            alumnosGlobal = await res.json();
            return { ok: true };
        } else {
            const errData = await res.json().catch(() => ({}));
            return { ok: false, status: res.status, message: api.getErrorMessage(errData) };
        }
    } catch (err) {
        return { ok: false, status: 0, message: err.message };
    }
}

async function verAlumnos() {
    const result = await cargarAlumnosData();
    if (!result.ok) {
        if (result.status === 403) {
            return alert("No tiene permiso para ver alumnos");
        }
        return alert(result.message || "Error al cargar alumnos");
    }
    renderTablaAlumnos(alumnosGlobal);
}

function renderTablaAlumnos(data) {
    const container = document.getElementById("tablaAlumnos");
    if (data.length === 0) {
        container.innerHTML = "<p class='text-center p-4 text-muted'>No hay alumnos registrados.</p>";
        return;
    }

    let html = `
        <table class="table table-hover align-middle">
            <thead class="table-light">
                <tr>
                    <th>Apellido y Nombre</th>
                    <th>DNI</th>
                    <th>Email</th>
                    <th>Curso Actual</th>
                    <th class="text-end">Acciones</th>
                </tr>
            </thead>
            <tbody>
    `;

    data.forEach(a => {
        html += `
            <tr>
                <td><strong>${a.apellido}, ${a.nombre}</strong></td>
                <td>${a.dni}</td>
                <td>${a.email || '-'}</td>
                <td><span class="badge bg-light text-dark border">${a.curso_actual || 'No Inscripto'}</span></td>
                <td class="text-end">
                    <div class="btn-group">
                        <button class="btn btn-sm btn-outline-primary" onclick="verFichaAlumno(${a.id})" title="Ficha del Alumno">
                            <i class="bi bi-file-earmark-person"></i> Ficha
                        </button>
                        <button class="btn btn-sm btn-outline-warning" onclick="abrirModalEditarAlumno(${a.id})" title="Editar Alumno">
                            <i class="bi bi-pencil"></i>
                        </button>
                        <button class="btn btn-sm btn-outline-success" onclick="abrirModalMatricular(${a.id})" title="Matricular en Curso">
                            <i class="bi bi-mortarboard"></i> Matriculación
                        </button>
                        <button class="btn btn-sm btn-outline-danger" onclick="eliminarAlumno(${a.id})" title="Eliminar Alumno">
                            <i class="bi bi-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });

    html += `
            </tbody>
        </table>
    `;
    container.innerHTML = html;
}

function filtrarAlumnos() {
    const query = document.getElementById("buscadorAlumnos").value.toLowerCase();
    const filtrados = alumnosGlobal.filter(a => 
        a.apellido.toLowerCase().includes(query) ||
        a.nombre.toLowerCase().includes(query) ||
        a.dni.includes(query)
    );
    renderTablaAlumnos(filtrados);
}

function agregarFilaResponsable(fam = {}) {
    const container = document.getElementById("contenedorResponsables");
    const idUnico = 'fam_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    
    const row = document.createElement("div");
    row.className = "card p-3 border shadow-sm item-responsable";
    row.id = idUnico;
    row.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-2">
            <span class="badge bg-secondary">Responsable</span>
            <button type="button" class="btn btn-sm btn-outline-danger border-0" onclick="document.getElementById('${idUnico}').remove()">
                <i class="bi bi-trash"></i> Eliminar
            </button>
        </div>
        <div class="row g-2">
            <div class="col-md-4">
                <label class="form-label text-muted small fw-bold mb-1">Parentesco</label>
                <select class="form-select form-select-sm familiar-parentesco">
                    <option value="Padre" ${fam.parentesco === 'Padre' ? 'selected' : ''}>Padre</option>
                    <option value="Madre" ${fam.parentesco === 'Madre' ? 'selected' : ''}>Madre</option>
                    <option value="Tutor / Encargado" ${fam.parentesco === 'Tutor / Encargado' ? 'selected' : ''}>Tutor / Encargado</option>
                    <option value="Abuelo/a" ${fam.parentesco === 'Abuelo/a' ? 'selected' : ''}>Abuelo/a</option>
                    <option value="Tío/a" ${fam.parentesco === 'Tío/a' ? 'selected' : ''}>Tío/a</option>
                    <option value="Hermano/a" ${fam.parentesco === 'Hermano/a' ? 'selected' : ''}>Hermano/a</option>
                    <option value="Otro" ${!['Padre','Madre','Tutor / Encargado','Abuelo/a','Tío/a','Hermano/a'].includes(fam.parentesco) && fam.parentesco ? 'selected' : ''}>Otro</option>
                </select>
            </div>
            <div class="col-md-4">
                <label class="form-label text-muted small fw-bold mb-1">Apellido *</label>
                <input type="text" class="form-control form-control-sm familiar-apellido" value="${fam.apellido || ''}" required>
            </div>
            <div class="col-md-4">
                <label class="form-label text-muted small fw-bold mb-1">Nombre *</label>
                <input type="text" class="form-control form-control-sm familiar-nombre" value="${fam.nombre || ''}" required>
            </div>
            <div class="col-md-4">
                <label class="form-label text-muted small fw-bold mb-1">DNI <span class="fw-normal">(opcional)</span></label>
                <input type="text" class="form-control form-control-sm familiar-dni" value="${fam.dni || ''}" placeholder="Opcional">
            </div>
            <div class="col-md-4">
                <label class="form-label text-muted small fw-bold mb-1">Teléfono</label>
                <input type="text" class="form-control form-control-sm familiar-telefono" value="${fam.telefono || ''}">
            </div>
            <div class="col-md-4">
                <label class="form-label text-muted small fw-bold mb-1">Email</label>
                <input type="email" class="form-control form-control-sm familiar-email" value="${fam.email || ''}">
            </div>
        </div>
    `;
    container.appendChild(row);
}

function abrirModalNuevoAlumno() {
    document.getElementById("modalAlumnoTitulo").innerText = "Nuevo Alumno";
    document.getElementById("alumnoId").value = "";
    document.getElementById("alumnoNombre").value = "";
    document.getElementById("alumnoApellido").value = "";
    document.getElementById("alumnoDni").value = "";
    document.getElementById("alumnoFechaNac").value = "";
    document.getElementById("alumnoDireccion").value = "";
    document.getElementById("alumnoEmail").value = "";
    
    document.getElementById("contenedorResponsables").innerHTML = "";
    agregarFilaResponsable();

    modalAlumno.show();
}

async function abrirModalEditarAlumno(id) {
    const res = await api.get(`/api/v1/alumnos/${id}`);
    if (!res.ok) return alert("Error al cargar datos del alumno");
    const a = await res.json();

    document.getElementById("modalAlumnoTitulo").innerText = "Editar Alumno";
    document.getElementById("alumnoId").value = a.id;
    document.getElementById("alumnoNombre").value = a.nombre;
    document.getElementById("alumnoApellido").value = a.apellido;
    document.getElementById("alumnoDni").value = a.dni;
    document.getElementById("alumnoFechaNac").value = a.fecha_nacimiento ? a.fecha_nacimiento.split('T')[0] : '';
    document.getElementById("alumnoDireccion").value = a.direccion || "";
    document.getElementById("alumnoEmail").value = a.email || "";

    const container = document.getElementById("contenedorResponsables");
    container.innerHTML = "";

    if (a.familiares && a.familiares.length > 0) {
        a.familiares.forEach(f => agregarFilaResponsable(f));
    } else {
        agregarFilaResponsable();
    }

    modalAlumno.show();
}

async function guardarAlumno() {
    const id = document.getElementById("alumnoId").value;
    const data = {
        nombre: document.getElementById("alumnoNombre").value.trim(),
        apellido: document.getElementById("alumnoApellido").value.trim(),
        dni: document.getElementById("alumnoDni").value.trim(),
        fecha_nacimiento: document.getElementById("alumnoFechaNac").value || null,
        direccion: document.getElementById("alumnoDireccion").value.trim() || null,
        email: document.getElementById("alumnoEmail").value.trim() || null,
        familiares: []
    };

    if (!data.apellido || !data.nombre || !data.dni) {
        return alert("Por favor complete los campos obligatorios del alumno (Apellido, Nombre y DNI).");
    }

    // Recolectar lista de responsables
    const itemsResponsable = document.querySelectorAll(".item-responsable");
    for (let i = 0; i < itemsResponsable.length; i++) {
        const card = itemsResponsable[i];
        const parentesco = card.querySelector(".familiar-parentesco").value;
        const apellido = card.querySelector(".familiar-apellido").value.trim();
        const nombre = card.querySelector(".familiar-nombre").value.trim();
        const dni = card.querySelector(".familiar-dni").value.trim() || null;
        const telefono = card.querySelector(".familiar-telefono").value.trim() || null;
        const email = card.querySelector(".familiar-email").value.trim() || null;

        // Si se llenó cualquier dato del responsable, requerir nombre y apellido
        if (dni || nombre || apellido || telefono || email) {
            if (!nombre || !apellido) {
                return alert(`En el responsable #${i + 1}, debe completar Nombre y Apellido.`);
            }
            data.familiares.push({ parentesco, apellido, nombre, dni, telefono, email });
        }
    }

    try {
        let res;
        if (id) {
            res = await api.put(`/api/v1/alumnos/${id}`, data);
        } else {
            res = await api.post("/api/v1/alumnos", data);
        }

        if (res.ok) {
            modalAlumno.hide();
            const fichaEl = document.getElementById("fichaAlumnoContainer");
            if (id && fichaEl && fichaEl.style.display === "block") {
                verFichaAlumno(id);
            } else {
                verAlumnos();
            }
        } else {
            const err = await res.json();
            alert(`Error: ${api.getErrorMessage(err)}`);
        }
    } catch (err) {
        alert(`Error de red: ${err.message}`);
    }
}

async function eliminarAlumno(id) {
    if (!confirm("¿Está seguro de eliminar este alumno? Esta acción eliminará permanentemente sus inscripciones e historial.")) return;

    const res = await api.delete(`/api/v1/alumnos/${id}`);
    if (res.ok) {
        verAlumnos();
    } else {
        const err = await res.json();
        alert(`Error: ${api.getErrorMessage(err)}`);
    }
}

// --- FICHA DEL ALUMNO ---
async function verFichaAlumno(id) {
    const res = await api.get(`/api/v1/alumnos/${id}`);
    if (!res.ok) return alert("Error al cargar ficha");
    const a = await res.json();
    alumnoDataActivo = a;

    // Mostrar sección Ficha y ocultar listado general
    document.getElementById("listaAlumnosCard").style.display = "none";
    const container = document.getElementById("fichaAlumnoContainer");
    container.style.display = "block";

    // Cargar contenido
    renderFichaLayout(a);
}

function volverAListadoAlumnos() {
    document.getElementById("fichaAlumnoContainer").style.display = "none";
    document.getElementById("listaAlumnosCard").style.display = "block";
    verAlumnos();
}

function renderFichaLayout(a) {
    const container = document.getElementById("fichaAlumnoContainer");
    const nacimiento = formatFechaDisplay(a.fecha_nacimiento);

    let familiaresHtml = '';
    if (a.familiares.length === 0) {
        familiaresHtml = '<p class="text-muted small">No hay familiares / responsables registrados.</p>';
    } else {
        a.familiares.forEach(f => {
            familiaresHtml += `
                <div class="border rounded p-3 mb-2 bg-light shadow-sm">
                    <div class="d-flex justify-content-between align-items-center mb-2">
                        <span class="badge bg-primary">${f.parentesco || 'Responsable'}</span>
                    </div>
                    <div class="row">
                        <div class="col-md-6">
                            <p class="mb-1 small text-muted">Nombre y Apellido</p>
                            <h6 class="fw-bold">${f.apellido}, ${f.nombre}</h6>
                        </div>
                        <div class="col-md-6">
                            <p class="mb-1 small text-muted">DNI</p>
                            <h6 class="fw-bold">${f.dni || '<span class="text-muted fw-normal">Sin registrar</span>'}</h6>
                        </div>
                        <div class="col-md-6 mt-2">
                            <p class="mb-1 small text-muted">Teléfono</p>
                            <h6 class="fw-bold">${f.telefono || '-'}</h6>
                        </div>
                        <div class="col-md-6 mt-2">
                            <p class="mb-1 small text-muted">Email</p>
                            <h6 class="fw-bold">${f.email || '-'}</h6>
                        </div>
                    </div>
                </div>
            `;
        });
    }

    let inscripcionesHtml = '';
    if (a.inscripciones.length === 0) {
        inscripcionesHtml = '<tr><td colspan="5" class="text-center text-muted p-3">El alumno no registra inscripciones.</td></tr>';
    } else {
        a.inscripciones.forEach(i => {
            const divisionStr = i.division ? ` ${fmtOrdinal(i.division)}` : '';
            inscripcionesHtml += `
                <tr>
                    <td><strong>${i.anio_lectivo}</strong></td>
                    <td>${fmtOrdinal(i.anio)}${divisionStr}</td>
                    <td><span class="badge bg-light text-dark border">${i.turno.toUpperCase()}</span></td>
                    <td>${i.especialidad} (${i.modalidad})</td>
                    <td>
                        <button class="btn btn-sm btn-outline-danger" onclick="confirmarDesinscripcion(${a.id}, ${i.curso_id}, ${i.anio_lectivo})">
                            <i class="bi bi-trash"></i> Desinscribir
                        </button>
                    </td>
                </tr>
            `;
        });
    }

    let adeudadasHtml = '';
    if (!a.materias_adeudadas || a.materias_adeudadas.length === 0) {
        adeudadasHtml = '<tr><td colspan="6" class="text-center text-muted p-3">No tiene materias adeudadas registradas.</td></tr>';
    } else {
        a.materias_adeudadas.forEach(ma => {
            const isPendiente = ma.estado === 'pendiente';
            const anioTxt = ma.anio_materia ? `${ma.anio_materia}° Año` : '<span class="text-muted">-</span>';
            const cicloTxt = ma.ciclo_lectivo ? ma.ciclo_lectivo : '<span class="text-muted">-</span>';
            
            let califHtml = '<span class="badge bg-light text-muted border">Sin rendir</span>';
            if (ma.ultima_nota !== null && ma.ultima_nota !== undefined) {
                const notaNum = parseFloat(ma.ultima_nota);
                const notaColor = notaNum >= 6 ? 'bg-success' : 'bg-danger';
                const fechaTxt = ma.ultima_fecha_examen ? formatFechaDisplay(ma.ultima_fecha_examen) : '';
                califHtml = `
                    <div>
                        <span class="badge ${notaColor}">Nota: ${notaNum}</span>
                        <div class="small text-muted mt-1">
                            ${ma.ultimo_libro ? `<span class="me-1">Libro: <strong>${ma.ultimo_libro}</strong></span>` : ''}
                            ${ma.ultimo_folio ? `<span>Folio: <strong>${ma.ultimo_folio}</strong></span>` : ''}
                            ${fechaTxt ? `<br><i class="bi bi-calendar-event"></i> ${fechaTxt}` : ''}
                        </div>
                    </div>
                `;
            }

            adeudadasHtml += `
                <tr>
                    <td>
                        <strong class="text-dark">${ma.materia_nombre}</strong>
                    </td>
                    <td><span class="badge bg-light text-dark border">${anioTxt}</span></td>
                    <td><span class="fw-semibold text-secondary">${cicloTxt}</span></td>
                    <td>
                        <span class="badge ${isPendiente ? 'bg-danger' : 'bg-success'}">${ma.estado.toUpperCase()}</span>
                    </td>
                    <td>${califHtml}</td>
                    <td class="text-end">
                        <div class="btn-group btn-group-sm">
                            <button class="btn btn-outline-success fw-bold" onclick="abrirModalRegistrarExamen(${ma.id})" title="Registrar Nota, Libro, Folio y Fecha">
                                <i class="bi bi-pencil-square"></i> Rendir
                            </button>
                            <button class="btn btn-outline-dark" onclick="verHistorialExamenes(${ma.id})" title="Ver Historial de Exámenes">
                                <i class="bi bi-clock-history"></i> Historial (${ma.total_examenes || 0})
                            </button>
                            <button class="btn btn-outline-danger" onclick="eliminarMateriaAdeudada(${ma.id})" title="Eliminar Materia Adeudada">
                                <i class="bi bi-trash"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        });
    }

    container.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-4">
            <div>
                <button class="btn btn-light border btn-sm mb-2" onclick="volverAListadoAlumnos()">
                    <i class="bi bi-arrow-left"></i> Volver a listado
                </button>
                <h3 class="fw-bold mb-0 text-dark"><i class="bi bi-person-badge"></i> Ficha Escolar: ${a.apellido}, ${a.nombre}</h3>
            </div>
            <div class="btn-group flex-wrap">
                <button class="btn btn-warning fw-semibold" onclick="abrirModalEditarAlumno(${a.id})"><i class="bi bi-pencil-square"></i> Editar Datos</button>
                <button class="btn btn-success" onclick="abrirModalMatricular(${a.id})"><i class="bi bi-mortarboard-fill"></i> Matricular</button>
                <button class="btn btn-primary" onclick="abrirModalTrasladar(${a.id})"><i class="bi bi-arrow-left-right"></i> Pase de Curso</button>
                <button class="btn btn-outline-primary fw-bold" onclick="verBitacoraAlumno(${a.id})"><i class="bi bi-clock-history"></i> Historial de Movimientos</button>
            </div>
        </div>

        <div class="row g-4">
            <!-- Columna Datos Generales y Familiares -->
            <div class="col-md-5">
                <div class="card p-4 shadow-sm border-0 mb-4 bg-white">
                    <h5 class="fw-bold mb-3 text-primary"><i class="bi bi-info-circle-fill"></i> Datos Personales</h5>
                    <div class="mb-2">
                        <label class="text-muted small d-block">DNI / Documento</label>
                        <span class="fw-bold text-dark">${a.dni}</span>
                    </div>
                    <div class="mb-2">
                        <label class="text-muted small d-block">Fecha de Nacimiento</label>
                        <span class="fw-bold text-dark">${nacimiento}</span>
                    </div>
                    <div class="mb-2">
                        <label class="text-muted small d-block">Email de Contacto</label>
                        <span class="fw-bold text-dark">${a.email || '-'}</span>
                    </div>
                    <div class="mb-2">
                        <label class="text-muted small d-block">Dirección Residencial</label>
                        <span class="fw-bold text-dark">${a.direccion || '-'}</span>
                    </div>
                </div>

                <div class="card p-4 shadow-sm border-0 bg-white">
                    <h5 class="fw-bold mb-3 text-primary"><i class="bi bi-people-fill"></i> Responsable / Familiar</h5>
                    ${familiaresHtml}
                </div>
            </div>

            <!-- Columna Inscripciones y Previas -->
            <div class="col-md-7">
                <div class="card p-4 shadow-sm border-0 mb-4 bg-white">
                    <h5 class="fw-bold mb-3 text-primary"><i class="bi bi-mortarboard-fill"></i> Inscripciones y Cursos</h5>
                    <div class="table-responsive">
                        <table class="table table-sm align-middle table-hover">
                            <thead>
                                <tr>
                                    <th>Ciclo</th>
                                    <th>Curso</th>
                                    <th>Turno</th>
                                    <th>Especialidad</th>
                                    <th>Acción</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${inscripcionesHtml}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div class="card p-4 shadow-sm border-0 bg-white">
                    <div class="d-flex justify-content-between align-items-center mb-3">
                        <h5 class="fw-bold mb-0 text-primary"><i class="bi bi-exclamation-triangle-fill"></i> Materias Adeudadas (Previas)</h5>
                        <button class="btn btn-sm btn-primary fw-bold shadow-sm" onclick="abrirModalCargarMateria()"><i class="bi bi-plus-lg"></i> Cargar Previa</button>
                    </div>
                    <div class="table-responsive">
                        <table class="table table-sm align-middle table-hover">
                            <thead class="table-light">
                                <tr>
                                    <th>Materia</th>
                                    <th>Año Materia</th>
                                    <th>Ciclo Lectivo</th>
                                    <th>Estado</th>
                                    <th>Última Calificación</th>
                                    <th class="text-end">Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${adeudadasHtml}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    `;
}

function formatCursoCompleto(c) {
    if (!c) return '';
    const anioStr = fmtOrdinal(c.anio);
    const divStr = fmtOrdinal(c.division);
    const anioDiv = `${anioStr} ${divStr}`.trim();
    const esp = (c.especialidad && c.especialidad.trim() !== '') ? ` ${c.especialidad}` : (c.modalidad ? ` ${c.modalidad}` : '');
    const mod = (c.modalidad && c.modalidad !== '-' && c.especialidad && c.especialidad.trim() !== '') ? ` - ${c.modalidad}` : '';
    const tur = c.turno ? ` (${c.turno.toUpperCase()})` : '';
    return `${anioDiv}${esp}${mod}${tur}`.trim();
}

// --- MATRICULACIÓN / INSCRIPCIONES ---
function seleccionarCicloRapido(anio) {
    const input = document.getElementById("matricularCiclo");
    if (input) input.value = anio;
    document.querySelectorAll("#matricularCicloRapido button").forEach(btn => {
        const esActivo = parseInt(btn.dataset.anio, 10) === parseInt(anio, 10);
        btn.classList.toggle("btn-primary", esActivo);
        btn.classList.toggle("btn-outline-primary", !esActivo);
    });
}
window.seleccionarCicloRapido = seleccionarCicloRapido;

async function abrirModalMatricular(id) {
    const res = await api.get(`/api/v1/alumnos/${id}`);
    if (!res.ok) return alert("Error al buscar alumno");
    const a = await res.json();

    const anioActual = new Date().getFullYear();
    const aniosInscripto = new Set((a.inscripciones || []).map(i => Number(i.anio_lectivo)));
    const cicloSugerido = (aniosInscripto.has(anioActual) && !aniosInscripto.has(anioActual + 1))
        ? anioActual + 1
        : anioActual;

    document.getElementById("matricularAlumnoId").value = a.id;
    document.getElementById("matricularAlumnoNombre").innerText = `${a.apellido}, ${a.nombre}`;
    document.getElementById("matricularCiclo").value = cicloSugerido;
    document.getElementById("matricularCursoId").value = "";
    document.getElementById("cursoSeleccionadoMatricular").innerHTML = `
        <i class="bi bi-arrow-left-circle display-5 mb-2 d-block"></i>
        <p class="small">Seleccione un curso del menú</p>`;

    const rapidoDiv = document.getElementById("matricularCicloRapido");
    if (rapidoDiv) {
        const ciclos = [anioActual, anioActual + 1, anioActual + 2];
        rapidoDiv.innerHTML = ciclos.map(c => {
            const yaInscripto = aniosInscripto.has(c);
            const btnClass = c === cicloSugerido ? 'btn-primary' : 'btn-outline-primary';
            return `<button type="button" data-anio="${c}" class="btn btn-sm ${btnClass} fw-semibold" onclick="seleccionarCicloRapido(${c})">
                ${c}${yaInscripto ? ' (inscripto)' : ''}
            </button>`;
        }).join('');
    }

    const infoDiv = document.getElementById("matricularInfoAlumno");
    if (infoDiv) {
        const previasPendientes = (a.materias_adeudadas || []).filter(m => m.estado === 'pendiente').length;
        const ciclosStr = aniosInscripto.size > 0
            ? `Inscripciones actuales: <strong>${Array.from(aniosInscripto).sort().join(', ')}</strong>`
            : 'Sin inscripciones registradas';
        const previasBadge = previasPendientes === 0
            ? `<span class="badge bg-success-subtle text-success border border-success-subtle ms-2"><i class="bi bi-check-circle me-1"></i>Sin materias adeudadas</span>`
            : `<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle ms-2"><i class="bi bi-exclamation-triangle me-1"></i>Adeuda ${previasPendientes} materia(s) pendiente(s)</span>`;
        infoDiv.innerHTML = `<div class="bg-light border rounded px-3 py-2">${ciclosStr} ${previasBadge}</div>`;
    }

    // Cargar cursos y construir acordeón
    const resCursos = await api.get("/api/v1/cursos");
    if (!resCursos.ok) return alert("Error al cargar cursos");
    const cursos = await resCursos.json();

    buildAcordeonMatricular(cursos);
    modalMatricular.show();
}

function _escapeHtmlAlumno(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderAcordeonCursos({ containerId, accordionId, cursos, onSelectFnName, excludeCursoId = null }) {
    const MODAL_ORDER = ['B.E.C', 'T.C.A', 'AUX', 'INGRESANTES'];
    const TURNO_ORDER = ['MAÑANA', 'TARDE', 'NOCHE'];
    const esIngresantes = (c) => String(c.especialidad || '').trim().toUpperCase().startsWith('INGRESANTE');

    const cursosFiltrados = excludeCursoId
        ? cursos.filter(c => Number(c.id) !== Number(excludeCursoId))
        : cursos;

    const grouped = {};
    cursosFiltrados.forEach(c => {
        const mod = esIngresantes(c) ? 'INGRESANTES' : (c.modalidad || 'SIN MODALIDAD');
        if (!grouped[mod]) grouped[mod] = [];
        grouped[mod].push(c);
    });

    const mods = MODAL_ORDER.filter(m => grouped[m]).concat(
        Object.keys(grouped).filter(m => !MODAL_ORDER.includes(m))
    );

    let html = `<div class="accordion accordion-flush" id="${accordionId}">`;
    mods.forEach((mod, mi) => {
        const collapseId = `${accordionId}-mod-${mi}`;
        html += `
        <div class="accordion-item border-0">
            <h2 class="accordion-header">
                <button class="accordion-button py-2 px-2 fw-bold small collapsed" type="button"
                    data-bs-toggle="collapse" data-bs-target="#${collapseId}">
                    <i class="bi bi-folder2 text-primary me-2"></i>${mod}
                </button>
            </h2>
            <div id="${collapseId}" class="accordion-collapse collapse">
                <div class="accordion-body p-0 ps-2">`;

        if (mod === 'INGRESANTES') {
            const ordenIng = ['B.E.C', 'AUX', 'T.C.A'];
            const sortedIng = [...grouped[mod]].sort((a, b) => {
                const idxA = ordenIng.indexOf((a.modalidad || '').trim());
                const idxB = ordenIng.indexOf((b.modalidad || '').trim());
                return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
            });
            sortedIng.forEach(c => {
                const label = `Ingresantes ${c.modalidad || ''}`.trim();
                html += `<button type="button" class="list-group-item list-group-item-action py-1 px-2 small border-0"
                    onclick="${onSelectFnName}(${c.id}, '${label.replace(/'/g, "\\'")}', this)">
                    ${_escapeHtmlAlumno(label)}
                </button>`;
            });
        } else if (mod === 'B.E.C') {
            const byAnio = {};
            grouped[mod].forEach(c => {
                const k = c.anio || '?';
                if (!byAnio[k]) byAnio[k] = [];
                byAnio[k].push(c);
            });
            Object.keys(byAnio).sort().forEach((anio, ai) => {
                const subId = `${accordionId}-${mi}-anio-${ai}`;
                const cleanAnio = String(anio).trim().replace(/[°º]+$/g, '');
                const displayAnio = cleanAnio ? `${cleanAnio}º` : anio;
                html += `
                <div class="accordion-item border-0">
                    <h2 class="accordion-header">
                        <button class="accordion-button py-1 px-2 small collapsed" type="button"
                            data-bs-toggle="collapse" data-bs-target="#${subId}">
                            <i class="bi bi-folder2 text-primary me-2"></i>${displayAnio} Año
                        </button>
                    </h2>
                    <div id="${subId}" class="accordion-collapse collapse">
                        <div class="accordion-body p-0 ps-3">`;
                byAnio[anio].sort((a, b) => (a.division || '').localeCompare(b.division || '')).forEach(c => {
                    const label = `${fmtOrdinal(c.anio)} ${fmtOrdinal(c.division)} ${c.especialidad || c.modalidad}`.trim().replace(/\s+/g, ' ');
                    html += `<button type="button" class="list-group-item list-group-item-action py-1 px-2 small border-0"
                        onclick="${onSelectFnName}(${c.id}, '${label.replace(/'/g, "\\'")}', this)">
                        ${_escapeHtmlAlumno(label)}
                    </button>`;
                });
                html += `</div></div></div>`;
            });
        } else {
            const byTurno = {};
            grouped[mod].forEach(c => {
                const k = (c.turno || 'SIN TURNO').toUpperCase();
                if (!byTurno[k]) byTurno[k] = [];
                byTurno[k].push(c);
            });
            const turnos = TURNO_ORDER.filter(t => byTurno[t]).concat(
                Object.keys(byTurno).filter(t => !TURNO_ORDER.includes(t))
            );
            turnos.forEach((turno, ti) => {
                const subId = `${accordionId}-${mi}-turno-${ti}`;
                html += `
                <div class="accordion-item border-0">
                    <h2 class="accordion-header">
                        <button class="accordion-button py-1 px-2 small collapsed" type="button"
                            data-bs-toggle="collapse" data-bs-target="#${subId}">
                            <i class="bi bi-folder2 text-primary me-2"></i>${turno.charAt(0) + turno.slice(1).toLowerCase()}
                        </button>
                    </h2>
                    <div id="${subId}" class="accordion-collapse collapse">
                        <div class="accordion-body p-0 ps-3">`;
                byTurno[turno].sort((a, b) => (`${a.anio}${a.division}`).localeCompare(`${b.anio}${b.division}`)).forEach(c => {
                    const label = `${fmtOrdinal(c.anio)} ${fmtOrdinal(c.division)} ${c.especialidad || c.modalidad}`.trim().replace(/\s+/g, ' ');
                    html += `<button type="button" class="list-group-item list-group-item-action py-1 px-2 small border-0"
                        onclick="${onSelectFnName}(${c.id}, '${label.replace(/'/g, "\\'")}', this)">
                        ${_escapeHtmlAlumno(label)}
                    </button>`;
                });
                html += `</div></div></div>`;
            });
        }

        html += `</div></div></div>`;
    });

    html += '</div>';
    document.getElementById(containerId).innerHTML = html;
}

function buildAcordeonMatricular(cursos) {
    renderAcordeonCursos({
        containerId: 'acordeonMatricular',
        accordionId: 'accMat',
        cursos,
        onSelectFnName: 'seleccionarCursoMatricular'
    });
}

function seleccionarCursoMatricular(id, label, btnEl) {
    document.getElementById("matricularCursoId").value = id;
    document.querySelectorAll("#acordeonMatricular .list-group-item").forEach(btn => {
        btn.classList.remove("active", "bg-primary", "text-white");
    });
    if (btnEl) btnEl.classList.add("active", "bg-primary", "text-white");
    document.getElementById("cursoSeleccionadoMatricular").innerHTML = `
        <i class="bi bi-check-circle-fill text-success display-5 mb-2 d-block"></i>
        <p class="fw-bold mb-1">${_escapeHtmlAlumno(label)}</p>
        <p class="small text-muted">Curso seleccionado</p>`;
}


async function guardarMatriculacion() {
    const data = {
        alumno_id: parseInt(document.getElementById("matricularAlumnoId").value),
        curso_id: parseInt(document.getElementById("matricularCursoId").value),
        anio_lectivo: parseInt(document.getElementById("matricularCiclo").value)
    };

    if (!data.curso_id || !data.anio_lectivo) return alert("Por favor complete todos los datos");

    // Prevenir doble click
    const btnGuardar = document.querySelector("#modalMatricular .modal-footer .btn-primary");
    if (btnGuardar) {
        btnGuardar.disabled = true;
        btnGuardar.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Guardando...';
    }

    try {
        const res = await api.post("/api/v1/alumnos/matricular", data);
        if (res.ok) {
            modalMatricular.hide();
            const fichaEl = document.getElementById("fichaAlumnoContainer");
            if (fichaEl && fichaEl.style.display === "block") {
                verFichaAlumno(data.alumno_id);
            } else {
                verAlumnos();
            }
        } else {
            const err = await res.json();
            alert(`Error: ${api.getErrorMessage(err)}`);
        }
    } finally {
        if (btnGuardar) {
            btnGuardar.disabled = false;
            btnGuardar.innerHTML = 'Registrar Matriculación';
        }
    }
}

async function confirmarDesinscripcion(alumnoId, cursoId, anioLectivo) {
    if (!confirm(`¿Está seguro de dar de baja la inscripción de este alumno del curso para el ciclo ${anioLectivo}? Se registrará este movimiento.`)) return;

    const res = await api.post("/api/v1/alumnos/desinscribir", { alumno_id: alumnoId, cursoId, anioLectivo });
    if (res.ok) {
        verFichaAlumno(alumnoId);
    } else {
        const err = await res.json();
        alert(`Error: ${api.getErrorMessage(err)}`);
    }
}

// --- TRASLADOS / PASES / BAJAS ---
function _renderAcordeonTrasladar(excludeCursoId) {
    document.getElementById("trasladarCursoDestinoId").value = "";
    document.getElementById("cursoSeleccionadoTrasladar").innerHTML = `
        <i class="bi bi-arrow-left-circle display-5 mb-2 d-block"></i>
        <p class="small">Seleccione un curso del menú</p>`;
    renderAcordeonCursos({
        containerId: 'acordeonTrasladar',
        accordionId: 'accTras',
        cursos: trasladarCursosCache,
        onSelectFnName: 'seleccionarCursoTrasladar',
        excludeCursoId
    });
}

function seleccionarCursoTrasladar(id, label, btnEl) {
    document.getElementById("trasladarCursoDestinoId").value = id;
    document.querySelectorAll("#acordeonTrasladar .list-group-item").forEach(btn => {
        btn.classList.remove("active", "bg-primary", "text-white");
    });
    if (btnEl) btnEl.classList.add("active", "bg-primary", "text-white");
    document.getElementById("cursoSeleccionadoTrasladar").innerHTML = `
        <i class="bi bi-check-circle-fill text-success display-5 mb-2 d-block"></i>
        <p class="fw-bold mb-1">${_escapeHtmlAlumno(label)}</p>
        <p class="small text-muted">Curso de destino seleccionado</p>`;
}
window.seleccionarCursoTrasladar = seleccionarCursoTrasladar;

function onCambioCursoOrigenTraslado() {
    const sel = document.getElementById("trasladarCursoOrigenSelect");
    const origenId = sel ? sel.value : '';
    document.getElementById("trasladarCursoOrigenId").value = origenId;
    _renderAcordeonTrasladar(origenId || null);
}
window.onCambioCursoOrigenTraslado = onCambioCursoOrigenTraslado;

function onCambioTipoTraslado() {
    const tipo = document.getElementById("trasladarTipo").value;
    document.getElementById("bloqueTrasladarCambioCurso").classList.toggle("d-none", tipo !== "cambio_curso");
    document.getElementById("bloqueTrasladarPaseInstitucion").classList.toggle("d-none", tipo !== "pase_institucion");
    document.getElementById("bloqueTrasladarBaja").classList.toggle("d-none", tipo !== "baja");

    const btn = document.getElementById("btnConfirmarTraslado");
    if (btn) {
        if (tipo === "pase_institucion") {
            btn.textContent = "Registrar Pase";
            btn.className = "btn btn-warning px-4 fw-bold shadow-sm";
        } else if (tipo === "baja") {
            btn.textContent = "Confirmar Baja";
            btn.className = "btn btn-danger px-4 fw-bold shadow-sm";
        } else {
            btn.textContent = "Confirmar Pase";
            btn.className = "btn btn-primary px-4 fw-bold shadow-sm";
        }
    }
}
window.onCambioTipoTraslado = onCambioTipoTraslado;

function actualizarOrigenTraslado() {
    if (!trasladarAlumnoData) return;
    const cicloSel = parseInt(document.getElementById("trasladarCiclo").value, 10);
    const inscripcionesCiclo = (trasladarAlumnoData.inscripciones || []).filter(i => Number(i.anio_lectivo) === cicloSel);
    const container = document.getElementById("trasladarCursoOrigenContainer");

    let origenIdActual = null;
    if (inscripcionesCiclo.length > 1) {
        let selHtml = `<select id="trasladarCursoOrigenSelect" class="form-select fw-semibold" onchange="onCambioCursoOrigenTraslado()">`;
        inscripcionesCiclo.forEach((insc, idx) => {
            if (idx === 0) origenIdActual = insc.curso_id;
            selHtml += `<option value="${insc.curso_id}">${_escapeHtmlAlumno(formatCursoCompleto(insc))}</option>`;
        });
        selHtml += `</select>`;
        container.innerHTML = selHtml;
        document.getElementById("trasladarCursoOrigenId").value = origenIdActual;
    } else if (inscripcionesCiclo.length === 1) {
        origenIdActual = inscripcionesCiclo[0].curso_id;
        container.innerHTML = `<input type="text" id="trasladarCursoOrigenDisplay" class="form-control text-muted" readonly value="${_escapeHtmlAlumno(formatCursoCompleto(inscripcionesCiclo[0]))}">`;
        document.getElementById("trasladarCursoOrigenId").value = origenIdActual;
    } else {
        container.innerHTML = `<input type="text" id="trasladarCursoOrigenDisplay" class="form-control text-muted" readonly value="No Inscripto en Ciclo ${cicloSel}">`;
        document.getElementById("trasladarCursoOrigenId").value = "";
    }

    _renderAcordeonTrasladar(origenIdActual);
}
window.actualizarOrigenTraslado = actualizarOrigenTraslado;

async function abrirModalTrasladar(id) {
    const res = await api.get(`/api/v1/alumnos/${id}`);
    if (!res.ok) return alert("Error");
    const a = await res.json();

    const resCursos = await api.get("/api/v1/cursos");
    const cursos = resCursos.ok ? await resCursos.json() : [];

    trasladarAlumnoData = a;
    trasladarCursosCache = cursos;

    document.getElementById("trasladarAlumnoId").value = a.id;
    document.getElementById("trasladarAlumnoNombre").innerText = `${a.apellido}, ${a.nombre}`;
    document.getElementById("trasladarTipo").value = "cambio_curso";

    const hoy = new Date().toISOString().split('T')[0];
    document.getElementById("trasladarInstitucion").value = "";
    document.getElementById("trasladarFechaPase").value = hoy;
    document.getElementById("trasladarObsPase").value = "";
    document.getElementById("trasladarFechaBaja").value = hoy;
    document.getElementById("trasladarObservacionesBaja").value = "";

    const anioActual = new Date().getFullYear();
    const cicloSelect = document.getElementById("trasladarCiclo");
    let optsCiclo = '';
    for (let y = anioActual + 2; y >= 2024; y--) {
        optsCiclo += `<option value="${y}" ${y === anioActual ? 'selected' : ''}>${y}</option>`;
    }
    cicloSelect.innerHTML = optsCiclo;

    onCambioTipoTraslado();
    actualizarOrigenTraslado();
    modalTrasladar.show();
}

async function guardarTraslado() {
    const tipo = document.getElementById("trasladarTipo").value;
    const alumnoId = parseInt(document.getElementById("trasladarAlumnoId").value, 10);
    const cursoOrigenVal = document.getElementById("trasladarCursoOrigenId").value;
    const anioLectivo = parseInt(document.getElementById("trasladarCiclo").value, 10);

    const data = {
        tipo,
        alumno_id: alumnoId,
        curso_origen_id: cursoOrigenVal ? parseInt(cursoOrigenVal, 10) : null,
        anio_lectivo: anioLectivo
    };

    if (tipo === "cambio_curso") {
        const destinoVal = document.getElementById("trasladarCursoDestinoId").value;
        if (!destinoVal) return alert("Seleccione el curso de destino");
        data.curso_destino_id = parseInt(destinoVal, 10);
    } else if (tipo === "pase_institucion") {
        const inst = document.getElementById("trasladarInstitucion").value.trim();
        const fecha = document.getElementById("trasladarFechaPase").value;
        const obs = document.getElementById("trasladarObsPase").value.trim();
        if (!inst) return alert("Indique a qué institución se fue de pase");
        if (!fecha) return alert("Indique la fecha del pase");
        data.institucion_destino = inst;
        data.fecha_movimiento = fecha;
        data.observaciones = obs || null;
    } else if (tipo === "baja") {
        const obs = document.getElementById("trasladarObservacionesBaja").value.trim();
        const fecha = document.getElementById("trasladarFechaBaja").value;
        if (!obs) return alert("Ingrese observaciones o motivo para registrar la baja");
        data.observaciones = obs;
        if (fecha) data.fecha_movimiento = fecha;
    }

    const res = await api.post("/api/v1/alumnos/trasladar", data);
    if (res.ok) {
        modalTrasladar.hide();
        verFichaAlumno(data.alumno_id);
    } else {
        const err = await res.json();
        alert(`Error: ${api.getErrorMessage(err)}`);
    }
}

// --- HISTORIAL / BITÁCORA MOVIMIENTOS ---
async function verBitacoraAlumno(id) {
    const res = await api.get(`/api/v1/alumnos/${id}/movimientos`);
    if (!res.ok) return alert("Error al cargar historial");
    const movimientos = await res.json();

    let html = `
        <div class="modal-header border-0 bg-primary text-white">
            <h5 class="modal-title fw-bold"><i class="bi bi-clock-history"></i> Historial de Movimientos</h5>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
            <div class="timeline p-3">
    `;

    if (movimientos.length === 0) {
        html += '<p class="text-center text-muted">No se registran movimientos para este alumno.</p>';
    } else {
        movimientos.forEach(m => {
            const fecha = new Date(m.created_at).toLocaleString();
            let badgeClass = 'bg-secondary';
            if (m.tipo_movimiento === 'alta') badgeClass = 'bg-success';
            if (m.tipo_movimiento === 'matriculacion') badgeClass = 'bg-primary';
            if (m.tipo_movimiento === 'pase_curso') badgeClass = 'bg-warning text-dark';
            if (m.tipo_movimiento === 'pase_institucion') badgeClass = 'bg-info text-dark';
            if (m.tipo_movimiento === 'baja_inscripcion') badgeClass = 'bg-danger';

            let detalleStr = '';
            try {
                const det = typeof m.detalle === 'string' ? JSON.parse(m.detalle) : (m.detalle || {});
                if (m.tipo_movimiento === 'pase_institucion') {
                    const origenTxt = det.curso_origen_nombre && det.curso_origen_nombre !== 'Ninguno'
                        ? ` desde <strong>${_escapeHtmlAlumno(det.curso_origen_nombre)}</strong>`
                        : '';
                    const fechaTxt = det.fecha_pase ? ` | Fecha: <strong>${_escapeHtmlAlumno(formatFechaDisplay(det.fecha_pase))}</strong>` : '';
                    const obsTxt = det.observaciones ? `<br><span class="text-muted small">Obs.: ${_escapeHtmlAlumno(det.observaciones)}</span>` : '';
                    detalleStr = `Pase a institución <strong>${_escapeHtmlAlumno(det.institucion_destino || '-')}</strong>${origenTxt} (Ciclo ${det.anio_lectivo || '-'})${fechaTxt}${obsTxt}`;
                } else if (m.tipo_movimiento === 'baja_inscripcion') {
                    const cursoTxt = det.curso_nombre && det.curso_nombre !== 'Ninguno'
                        ? `Curso: <strong>${_escapeHtmlAlumno(det.curso_nombre)}</strong> `
                        : '';
                    const fechaTxt = det.fecha_baja ? ` | Fecha: <strong>${_escapeHtmlAlumno(formatFechaDisplay(det.fecha_baja))}</strong>` : '';
                    const obsTxt = det.observaciones ? `<br><span class="text-muted small">Observaciones: ${_escapeHtmlAlumno(det.observaciones)}</span>` : '';
                    detalleStr = `Baja ${cursoTxt}(Ciclo ${det.anio_lectivo || '-'})${fechaTxt}${obsTxt}`;
                } else if (det.curso_origen_nombre && det.curso_destino_nombre) {
                    detalleStr = `Traslado de <strong>${_escapeHtmlAlumno(det.curso_origen_nombre)}</strong> a <strong>${_escapeHtmlAlumno(det.curso_destino_nombre)}</strong>`;
                } else if (det.curso_nombre) {
                    detalleStr = `Curso: <strong>${_escapeHtmlAlumno(det.curso_nombre)}</strong> (Ciclo ${det.anio_lectivo})`;
                } else {
                    detalleStr = _escapeHtmlAlumno(det.detalle || '');
                }
            } catch (e) {
                detalleStr = _escapeHtmlAlumno(m.detalle || '');
            }

            html += `
                <div class="border-left pb-4 ps-4 position-relative" style="border-left: 3px solid #dee2e6; margin-left: 10px;">
                    <div class="position-absolute bg-white border rounded-circle d-flex align-items-center justify-content-center" 
                         style="width: 24px; height: 24px; left: -14px; top: 0;">
                        <i class="bi bi-circle-fill text-primary" style="font-size: 8px;"></i>
                    </div>
                    <span class="badge ${badgeClass} mb-1">${m.tipo_movimiento.toUpperCase()}</span>
                    <p class="mb-1 text-dark">${detalleStr}</p>
                    <small class="text-muted"><i class="bi bi-calendar"></i> ${fecha} | Realizado por: <b>${m.usuario_nombre || 'Sistema'}</b></small>
                </div>
            `;
        });
    }

    html += `
            </div>
        </div>
        <div class="modal-footer border-0">
            <button class="btn btn-light" data-bs-dismiss="modal">Cerrar</button>
        </div>
    `;

    document.getElementById("modalHistorialReemplazosContent").innerHTML = html;
    modalHistorialReemplazos.show();
}

// --- MATERIAS ADEUDADAS & HISTORIAL DE EXÁMENES ---
let materiaAdeudadaActiva = null;

async function abrirModalCargarMateria() {
    // Cargar materias si aún no se obtuvieron
    const res = await api.get("/api/v1/materias");
    if (!res.ok) return alert("Error al cargar materias");
    const materias = await res.json();

    let options = '<option value="">-- Seleccione Materia --</option>';
    materias.forEach(m => {
        options += `<option value="${m.id}">${m.nombre}</option>`;
    });
    document.getElementById("materiaAdeudadaId").innerHTML = options;
    document.getElementById("materiaAdeudadaAnio").value = "1";
    document.getElementById("materiaAdeudadaCicloLectivo").value = new Date().getFullYear();
    document.getElementById("materiaAdeudadaEstado").value = "pendiente";

    modalMateriaAdeudada.show();
}

async function guardarMateriaAdeudada() {
    const materiaIdVal = document.getElementById("materiaAdeudadaId").value;
    const anioVal = document.getElementById("materiaAdeudadaAnio").value;
    const cicloVal = document.getElementById("materiaAdeudadaCicloLectivo").value;

    if (!materiaIdVal) return alert("Seleccione una materia");

    const data = {
        alumno_id: alumnoDataActivo.id,
        materia_id: parseInt(materiaIdVal),
        anio_materia: anioVal ? parseInt(anioVal) : null,
        ciclo_lectivo: cicloVal ? parseInt(cicloVal) : null,
        estado: document.getElementById("materiaAdeudadaEstado").value
    };

    try {
        const res = await api.post("/api/v1/alumnos/materias-adeudadas", data);
        if (res.ok) {
            modalMateriaAdeudada.hide();
            await verFichaAlumno(alumnoDataActivo.id);
        } else {
            const err = await res.json();
            alert(`Error: ${api.getErrorMessage(err)}`);
        }
    } catch (e) {
        alert(`Error de conexión: ${api.getErrorMessage(e)}`);
    }
}

function abrirModalRegistrarExamen(materiaAdeudadaId) {
    const ma = (alumnoDataActivo.materias_adeudadas || []).find(m => m.id === materiaAdeudadaId);
    if (!ma) return;
    materiaAdeudadaActiva = ma;

    document.getElementById("regExamenMateriaAdeudadaId").value = ma.id;
    const anioTxt = ma.anio_materia ? `${ma.anio_materia}° Año` : '';
    const cicloTxt = ma.ciclo_lectivo ? `Ciclo ${ma.ciclo_lectivo}` : '';
    const sub = [anioTxt, cicloTxt].filter(Boolean).join(' - ');
    document.getElementById("regExamenMateriaNombre").innerText = `${ma.materia_nombre} ${sub ? `(${sub})` : ''}`;
    document.getElementById("regExamenInfoAlumno").innerText = `Estudiante: ${alumnoDataActivo.apellido}, ${alumnoDataActivo.nombre} (DNI ${alumnoDataActivo.dni})`;

    // Fecha hoy por defecto
    const hoy = new Date().toISOString().split('T')[0];
    document.getElementById("regExamenFecha").value = hoy;
    document.getElementById("regExamenNota").value = "";
    document.getElementById("regExamenLibro").value = "";
    document.getElementById("regExamenFolio").value = "";
    document.getElementById("regExamenObs").value = "";

    modalRegistrarExamen.show();
}

function abrirRegistrarExamenDesdeHistorial() {
    if (!materiaAdeudadaActiva) return;
    abrirModalRegistrarExamen(materiaAdeudadaActiva.id);
}

async function guardarExamenMateria() {
    const id = document.getElementById("regExamenMateriaAdeudadaId").value;
    const fecha = document.getElementById("regExamenFecha").value;
    const notaVal = document.getElementById("regExamenNota").value;
    const libro = document.getElementById("regExamenLibro").value.trim();
    const folio = document.getElementById("regExamenFolio").value.trim();
    const obs = document.getElementById("regExamenObs").value.trim();

    if (!fecha) return alert("Ingrese la fecha del examen");
    if (notaVal === "" || isNaN(notaVal)) return alert("Ingrese una calificación válida (1 al 10)");

    const nota = parseFloat(notaVal);
    if (nota < 1 || nota > 10) return alert("La nota debe estar entre 1 y 10");

    const payload = {
        fecha_examen: fecha,
        nota: nota,
        libro: libro || null,
        folio: folio || null,
        observaciones: obs || null
    };

    try {
        const res = await api.post(`/api/v1/alumnos/materias-adeudadas/${id}/examenes`, payload);
        if (res.ok) {
            modalRegistrarExamen.hide();
            await verFichaAlumno(alumnoDataActivo.id);
            // Si el modal de historial estaba abierto, actualizarlo también
            const modalHistEl = document.getElementById('modalHistorialExamenes');
            if (modalHistEl.classList.contains('show')) {
                await verHistorialExamenes(parseInt(id));
            }
        } else {
            const err = await res.json();
            alert(`Error: ${api.getErrorMessage(err)}`);
        }
    } catch (e) {
        alert(`Error al guardar examen: ${api.getErrorMessage(e)}`);
    }
}

async function verHistorialExamenes(materiaAdeudadaId) {
    const ma = (alumnoDataActivo.materias_adeudadas || []).find(m => m.id === materiaAdeudadaId);
    if (!ma) return;
    materiaAdeudadaActiva = ma;

    const anioTxt = ma.anio_materia ? `${ma.anio_materia}° Año` : '';
    const cicloTxt = ma.ciclo_lectivo ? `Ciclo ${ma.ciclo_lectivo}` : '';
    const sub = [anioTxt, cicloTxt].filter(Boolean).join(' - ');
    document.getElementById("historialExamenMateriaNombre").innerText = `${ma.materia_nombre} ${sub ? `(${sub})` : ''}`;
    document.getElementById("historialExamenDetalle").innerText = `Estudiante: ${alumnoDataActivo.apellido}, ${alumnoDataActivo.nombre} (DNI ${alumnoDataActivo.dni}) | Estado actual: ${ma.estado.toUpperCase()}`;

    const tbody = document.getElementById("historialExamenesTbody");
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted p-3"><span class="spinner-border spinner-border-sm me-2"></span>Cargando historial...</td></tr>';

    modalHistorialExamenes.show();

    try {
        const res = await api.get(`/api/v1/alumnos/materias-adeudadas/${materiaAdeudadaId}/examenes`);
        if (!res.ok) {
            const err = await res.json();
            tbody.innerHTML = `<tr><td colspan="7" class="text-danger text-center p-3">Error al cargar: ${api.getErrorMessage(err)}</td></tr>`;
            return;
        }

        const examenes = await res.json();
        if (!examenes || examenes.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" class="text-center text-muted p-4">
                        <i class="bi bi-info-circle fs-4 d-block mb-2 text-primary"></i>
                        No hay exámenes registrados para esta materia adeudada.<br>
                        <button class="btn btn-sm btn-outline-success mt-2" onclick="abrirRegistrarExamenDesdeHistorial()">
                            <i class="bi bi-pencil-square"></i> Registrar Primer Examen
                        </button>
                    </td>
                </tr>
            `;
            return;
        }

        let filasHtml = '';
        examenes.forEach((ex, idx) => {
            const notaNum = parseFloat(ex.nota);
            const aprobado = notaNum >= 6;
            const badgeColor = aprobado ? 'bg-success' : 'bg-danger';
            const estadoTexto = aprobado ? 'APROBADA' : 'DESAPROBADA';
            const fechaStr = new Date(ex.fecha_examen).toLocaleDateString();

            filasHtml += `
                <tr>
                    <td><strong>${fechaStr}</strong></td>
                    <td><span class="badge ${badgeColor} fs-6">${notaNum}</span></td>
                    <td>${ex.libro ? `<strong>${ex.libro}</strong>` : '<span class="text-muted">-</span>'}</td>
                    <td>${ex.folio ? `<strong>${ex.folio}</strong>` : '<span class="text-muted">-</span>'}</td>
                    <td><span class="badge ${badgeColor}">${estadoTexto}</span></td>
                    <td><small class="text-muted">${ex.observaciones || '-'}</small></td>
                    <td class="text-end">
                        <button class="btn btn-sm btn-outline-danger" onclick="eliminarExamenPrevia(${ex.id}, ${materiaAdeudadaId})" title="Eliminar registro de examen">
                            <i class="bi bi-trash"></i>
                        </button>
                    </td>
                </tr>
            `;
        });

        tbody.innerHTML = filasHtml;
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-danger text-center p-3">Error: ${api.getErrorMessage(e)}</td></tr>`;
    }
}

async function eliminarExamenPrevia(examenId, materiaAdeudadaId) {
    if (!confirm("¿Está seguro de eliminar este registro de examen? Si la materia estaba aprobada y ya no quedan notas aprobadas, volverá a estado pendiente.")) {
        return;
    }

    try {
        const res = await api.delete(`/api/v1/alumnos/materias-adeudadas/examenes/${examenId}`);
        if (res.ok) {
            await verFichaAlumno(alumnoDataActivo.id);
            await verHistorialExamenes(materiaAdeudadaId);
        } else {
            const err = await res.json();
            alert(`Error: ${api.getErrorMessage(err)}`);
        }
    } catch (e) {
        alert(`Error al eliminar examen: ${api.getErrorMessage(e)}`);
    }
}

async function cambiarEstadoMateria(id, nuevoEstado) {
    const res = await api.put(`/api/v1/alumnos/materias-adeudadas/${id}`, { estado: nuevoEstado });
    if (res.ok) {
        verFichaAlumno(alumnoDataActivo.id);
    } else {
        const err = await res.json();
        alert(`Error: ${api.getErrorMessage(err)}`);
    }
}

async function eliminarMateriaAdeudada(id) {
    if (!confirm("¿Está seguro de eliminar este registro de materia adeudada y todo su historial de exámenes?")) return;

    const res = await api.delete(`/api/v1/alumnos/materias-adeudadas/${id}`);
    if (res.ok) {
        verFichaAlumno(alumnoDataActivo.id);
    } else {
        const err = await res.json();
        alert(`Error: ${api.getErrorMessage(err)}`);
    }
}

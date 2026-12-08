# Tareas Pendientes — Sistema Escolar CERA 1

> Última actualización: 2026-12-08
> Este documento es la fuente de verdad del estado del proyecto. Leerlo al inicio de cada sesión.

---

## 🔴 ALTA PRIORIDAD — Próximos Desarrollos

### Carga Masiva de Estudiantes, Adultos Responsables y Matriculación 2026
- [x] Permitir `familiares.dni` opcional (`NULL`) en BD (`2026_12_08_familiares_dni_nullable.sql`), API y UI (2026-12-08).
- [x] **Preparación previa en BD y reglas:** `alumnos.fecha_nacimiento` opcional (`NULL`), índice `idx_familiares_dni` no-único (`2026_12_08_alumnos_fecha_nac_nullable_y_familiares_idx.sql`), y regla de matriculación (máximo `1` curso `B.E.C` por año lectivo; múltiples permitidos en `T.C.A` / `AUX`) (2026-12-08).
- [x] **Paso 1 — B.E.C (`Listado BEC 2026.xlsx`):** carga completada en DonWeb (`243` nuevos + `31` ya existentes = `274` matriculados en las `17` divisiones, `452` familiares cargados, `0` omitidos sin DNI) (2026-12-08).
- [x] **Paso 2 — Cursos Ingresantes:** los 3 cursos de `INGRESANTES` (`B.E.C`, `AUX` y `T.C.A`) creados y agrupados en solapa propia `INGRESANTES` en Cursos y Horarios (2026-12-08).
- [x] **Paso 3 — Ingresantes (`alumnos_bd.csv`):** carga completada en DonWeb (`70` ingresantes nuevos en `Ingresantes B.E.C` ciclo `2027`, `69` correos de tutores cargados, `0` errores) (2026-12-08).
- [x] **Paso 4 — T.C.A (`alumnos_bd.csv`):** carga completada en DonWeb (`148` alumnos nuevos, `130` contactos de urgencia, `148` inscripciones `2026`, `0` errores) (2026-12-08).
- [x] **Paso 5 — Auxiliares (`alumnos_bd.csv`):** carga completada en DonWeb (`181` alumnos nuevos + `12` existentes completados con 2ª cursada = `193` inscripciones `2026`, `172` contactos de urgencia, `0` errores) (2026-12-08).

### Ajustes para Producción Online (DonWeb)
- [x] **Rate Limiter para uso compartido en escuela (`src/api/server.js`)**: Límite de `apiLimiter` subido a `1500` req / 15 min por IP con respuesta JSON estándar (2026-12-01).
- [x] **Docentes — Ficha Censal "En trámite" y campos obligatorios (`docentes`, `docente.validation.js`, `docentesComponent.js`)**: Migración `database/migrations/2026_12_01_docentes_ficha_censal_nullable.sql` (`fichaCensal` nullable), checkbox "En trámite" con badge `EN TRÁMITE`, y `email` y `fechaNac` obligatorios (2026-12-01).
- [x] **Docente eliminado en Grilla Horaria y Puestos (`curso.controller.js`, `cargo.model.js`, `docente.model.js`, `docentesComponent.js`)**: Filtro `d.deleted_at IS NULL` para mostrar `VACANTE` + pop-up de confirmación al eliminar docente con puestos activos desvinculando sus asignaciones en transacción (2026-12-01).
- [x] **Canjear dominio gratis en DonWeb y activar HTTPS (Certbot + Nginx)** + actualizar `APP_URL` en `.env` (`https://gestionceramica1.online`) (2026-12-01).

### Normalización de Nombres y Texto
- [x] Normalización a MAYÚSCULAS sin acentos/tildes ni caracteres especiales en nombres de docentes, materias, alumnos y cargos (ej: "Educación Física" → "EDUCACION FISICA"), preservando correos electrónicos intactos en minúsculas (2026-11-15):
  - Función de sanitización/conversión `string.util.js` (`normalizeText`, `normalizeEmail`) integrada en Services (`docente`, `alumno`, `cargo`, `usuario`).
  - Preservación explícita de la letra `Ñ` y remoción limpia de diéresis y acentos agudos.
  - Script de migración SQL aplicado a la base de datos local y disponible en `database/migrations/2026_11_15_normalize_text_and_names.sql`.

### Licencias & Puestos
- [x] Afectación inmediata del puesto al crear licencia (estado `PENDIENTE`) (2026-11-15):
  - Detección inmediata en `cargo.model.js` (`docente_licencia_nombre`, `licencia_activa`, `tramite_estado`) evitando que puestos con titular en licencia figuren como "VACANTE".
  - Badges informativos en la tabla de Cargos: `Lic. Pendiente` (con trámite caratulado/en tramitación) y `Licencia Vigente`.
  - Integración en la cadena de asignaciones (`findActiveChain`) soportando licencias específicas y generales (`cargo_id IS NULL`), facilitando el reemplazo inmediato por suplentes.
  - Visualización sincronizada en Cursos y Horarios (`(En Licencia)`).

---

## 🟠 DEUDA TÉCNICA / REFACTORING

> Los ítems marcados con 🔍 fueron detectados en auditoría de compliance (2026-08-01). Son incumplimientos activos de reglas.

### Correcciones de Compliance (hacer primero)
- [x] 🔍 **Eliminar `credentials: "include"`** en `src/web/utils/api.js` — eliminado (2026-09-19)
- [x] 🔍 **Eliminar 4 `console.log()`** en frontend:
  - `src/web/components/licenciasComponent.js` línea 116
  - `src/web/components/permisosComponent.js` línea 82
  - `src/web/components/tramitacionesComponent.js` líneas 156 y 163
- [x] 🔍 **Agregar auditoría** a `licencia.service.js` (create, update, delete) — implementado (2026-09-19)
- [x] 🔍 **Agregar auditoría** a `tramitacion.service.js` — implementado (2026-09-19)
- [x] 🔍 **Revisar DELETE físico** en `alumno.service.js` — convertido a borrado lógico `deleted_at` (migración aplicada 2026-09-19)

### Refactoring General
- [x] Eliminar fallback de sesiones en `src/api/middlewares/auth.js` — completado (solo JWT)
- [x] Esquemas Zod: `tramitacion.validation.js`, `codigo_tramite.validation.js`, `permiso.validation.js` (2026-11-15)
- [x] Actualizar `usuario.validation.js` — añadir adminCreate, status y perfil (2026-11-15)
- [x] Actualizar `cargo.validation.js` — añadir tipos-hora (2026-11-15)
- [x] Refactorizar módulo Permisos → MVC + Service Layer (2026-11-15):
  - [x] `src/api/models/permiso.model.js`
  - [x] `src/api/services/permiso.service.js`
  - [x] `src/api/controllers/permiso.controller.js`
  - [x] Modificar `src/api/routes/v1/permisos.routes.js`
- [x] Aplicar Zod en controllers: `usuario`, `cargo`, `tramitacion`, `codigo_tramite` (2026-11-15)
- [x] Campo `anio_materia` y `ciclo_lectivo` en materias adeudadas + historial de exámenes (nota, libro, folio, fecha) (2026-10-12)
- [x] Revisión visual botones negros→azules en modales: tramitaciones, licencias, docentes, cargos (2026-11-15)

---

## 🟡 MEDIA PRIORIDAD

- [ ] **Evitar aviso de "Guardar contraseña" en Dashboard (`src/web/dashboard.html`)**: Agregar `autocomplete="new-password"` en `#crearPassword` (modal Crear Usuario) y `autocomplete="off"` en los formularios/inputs del dashboard para que el navegador no ofrezca guardar datos escolares ni autocompletarlos como contraseñas.
- [ ] **Planilla de Firmas (`src/web/components/planillaFirmasComponent.js`)**: Evitar que se recorten el nombre completo del docente y la materia con `...` (actualmente `table-layout: fixed`, `white-space: nowrap`, `overflow: hidden` y `text-overflow: ellipsis` truncan textos largos tanto en pantalla como en `@media print`; permitir salto de línea y ajustar anchos de columna).
- [ ] **Diseño responsivo — Etapa 2 (componentes):** Etapa 1 completada (menú hamburguesa, `.main-content`, `flex-wrap`, pestañas deslizables y `login.html` adaptable — 2026-12-08); falta revisar `table-responsive` y grillas puntuales dentro de los componentes JS (`cursosHorarios`, `alumnos`, `cargos`, etc.).
- [ ] Reportes y constancias en PDF (Alumno Regular, pases)

---

## 🟢 BAJA PRIORIDAD / MEJORAS FUTURAS

- [ ] Dashboard estadístico con gráficos interactivos (ausentismo docente, cupos de alumnos)
- [ ] Alertas automáticas por vencimiento de licencias

---

## ✅ COMPLETADO

- [x] Gestión de Usuarios (aprobación, perfiles iniciales, creación por admin)
- [x] Definición de los 9 perfiles institucionales
- [x] Módulo Planilla de Firmas (cargos × horarios × licencias)
- [x] Módulo Tramitaciones integrado con Cargos
- [x] Módulo Licencias vinculado a cargos docentes
- [x] Módulo Alumnos (legajos, matriculación, materias adeudadas)
- [x] `api.getErrorMessage()` helper + parseo correcto de errores en todo el frontend
- [x] Alerta de usuarios pendientes de aprobación en Dashboard
- [x] Métricas en vivo en Dashboard (docentes, puestos, estudiantes, cursos)
- [x] Normalización de ordinales (1º° → 1º en todo el frontend)
- [x] Documentación oficial: `docs/manual/manual_usuario.md` y `docs/manual/manual_tecnico.md`
- [x] Configuración de base de datos MySQL local (WAMP) documentada en `docs/README.md`
- [x] **Módulo Email + Notificaciones de Licencias** (2026-10-12):
  - Nodemailer + SMTP configurado con fallback a `logs/email.log`
  - Plantillas HTML de notificación (`licencia_notificacion_template.js`)
  - Asignación de preceptor por curso (`curso_preceptor` en BD + UI en Cursos y Horarios)
  - Notificaciones automáticas por correo al preceptor y secretaría al registrar licencias
  - Notificación automática por correo al docente al aprobar/rechazar licencias
- [x] **Módulo Recuperación de Contraseña & Autenticación** (2026-10-12):
  - Servicio `password_reset.service.js` con tokens seguros y validez de 1 hora
  - Endpoints `/api/v1/auth/forgot-password` y `/api/v1/auth/reset-password`
  - Modal interactivo de "¿Olvidaste tu contraseña?" y formulario de cambio de clave en `login.html`
  - Icono "ojo" (ver/ocultar contraseña) en inputs de login y registro
  - Campo email en registro de usuarios y columna `email` en tabla `usuarios`
- [x] **Módulo Mails y Planta Docente por Curso** (2026-10-12):
  - Endpoints `/api/v1/cursos/:id/emails` y `/api/v1/cursos/:id/docentes`
  - Nueva pestaña "Docentes Asignados" con planta docente del curso, materias, cargos, puestos, situación de revista, correos, teléfonos e impresión
  - Nueva pestaña "Mails del Curso" con 3 listas independientes: Estudiantes, Tutores y Docentes
  - Botón "Copiar CCO / BCC" para pegado directo en clientes de correo
  - Exportación y descarga directa en formatos TXT y CSV para cada una de las listas
  - Métricas de cobertura de correos en tiempo real y buscador/filtro interactivo
- [x] **Sidebar Dinámico por Permisos** (2026-10-12):
  - `aplicarPermisosSidebar` en `dashboard_script.js` oculta ítems sin permiso L o E
  - Endpoint `/api/v1/permisos/mis-permisos` y `getEffectivePermissions` en `usuario.model.js`
  - Protección de rutas en `mostrarSeccion` con alerta y redirección al dashboard
- [x] **Visualizador de Auditoría** (2026-10-12):
  - Endpoint `GET /api/v1/auditoria` con filtros por fecha, usuario, entidad y acción
  - Paginación de 50 registros por página con navegación
  - Filtros dinámicos poblados desde la BD (entidades y acciones reales)
  - Sección `seccion-auditoria` en dashboard con tabla detallada y badges por acción
  - Exportación directa a CSV con BOM UTF-8
  - Acceso restringido a perfiles: Administrador (edición), Secretario (edición), Conducción (lectura)
- [x] **Asignación Múltiple de Preceptores y Jefe de Preceptores** (2026-10-12):
  - Soporte para múltiples preceptores por curso en base de datos (`idx_curso_docente_anio` en `curso_preceptor`)
  - Reconocimiento de cargos activos de `PRECEPTOR` y `JEFE DE PRECEPTORES` con badges diferenciados
  - Modal interactivo con selector múltiple, buscador en tiempo real, contador y botones marcar/desmarcar todos
  - Actualización sincronizada en cabecera del curso, planta de Docentes Asignados y listas de Mails del Curso
  - Registro de auditoría bajo la entidad `CURSOS` y acción `ASSIGN_PRECEPTORES`
- [x] **Asignación de Múltiples Perfiles por Usuario** (2026-10-12):
  - Tabla intermedia `usuario_perfil` con claves foráneas en cascada e índices optimizados
  - Combinación matemática de permisos con precedencia (`edición` > `lectura` > `ninguno`)
  - Transacciones atómicas para actualización y creación de usuarios con múltiples perfiles
  - Middleware de seguridad `permisos.js` adaptado para consultar todos los perfiles asignados en tiempo real
  - Modal de gestión de usuarios y creación con lista de checkboxes interactiva
  - Visualización de múltiples badges de perfil en la tabla de usuarios y en la barra superior del dashboard
  - Registro de auditoría `UPDATE_PERFILES` con historial de perfiles anteriores y nuevos
- [x] **Nuevo Perfil de Permisos 'JEFE DE PRECEPTORES/AS'** (2026-10-27):
  - Incorporación a tabla `perfiles` con migración `database/migrations/2026_10_27_add_perfil_jefe_preceptores.sql`
  - Permisos iniciales en `perfil_modulo`: Estudiantes (`edicion`), Planilla de Firmas (`edicion`) y Docentes (`lectura`)
  - Integración automática en la Matriz de Permisos RBAC y en la asignación de perfiles a usuarios
- [x] **Corrección de Licencias Expiradas en Planilla de Firmas** (2026-10-27):
  - Filtro estricto por rango de fechas en `getPersonalLicencia` (`l.id IS NOT NULL OR ds.id IS NOT NULL`) para evitar que licencias vencidas aparezcan como ausentes indefinidas
  - Corrección en modal de licencias: checkbox de cambio de estado a 'Licencia' desmarcado por defecto para no desactivar puestos en licencias de corta duración
- [x] **Notificaciones por Email en Registro y Aprobación de Usuarios** (2026-12-01):
  - Plantillas HTML en `src/api/templates/usuario_notificacion_template.js`
  - Mail automático al usuario al registrarse (*Pendiente de aprobación*) y aviso a administradores activos con correo configurado
  - Mail automático al usuario cuando su cuenta es aprobada, rechazada o desactivada (`updateUserStatus`)
- [x] **Auto-refresco de Usuarios Pendientes en Dashboard y Sidebar** (2026-12-01):
  - Polling automático cada 30s (con pestaña activa) y al volver a la pestaña en `inicioComponent.js`
  - Globito indicador en el menú lateral (`#badgeUsuariosPendientesSidebar`) sincronizado al aprobar o rechazar usuarios



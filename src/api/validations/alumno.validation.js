const { z } = require('zod');

const familiarSchema = z.object({
    id: z.union([z.string(), z.number()]).optional().nullable(),
    parentesco: z.string().optional().nullable(),
    nombre: z.string().min(1, 'Nombre del familiar es requerido'),
    apellido: z.string().min(1, 'Apellido del familiar es requerido'),
    dni: z.string().optional().nullable().or(z.literal('')),
    telefono: z.string().optional().nullable(),
    email: z.string().email('Email de familiar inválido').optional().nullable().or(z.literal(''))
});

const createAlumnoSchema = z.object({
    apellido: z.string().min(1, 'Apellido es requerido'),
    nombre: z.string().min(1, 'Nombre es requerido'),
    dni: z.string().min(1, 'DNI es requerido'),
    fecha_nacimiento: z.string().optional().nullable().or(z.literal('')),
    direccion: z.string().optional().nullable(),
    email: z.string().email('Email inválido').optional().nullable().or(z.literal('')),
    familiar: familiarSchema.optional().nullable(),
    familiares: z.array(familiarSchema).optional().nullable()
});

const updateAlumnoSchema = z.object({
    apellido: z.string().min(1, 'Apellido es requerido'),
    nombre: z.string().min(1, 'Nombre es requerido'),
    dni: z.string().min(1, 'DNI es requerido'),
    fecha_nacimiento: z.string().optional().nullable().or(z.literal('')),
    direccion: z.string().optional().nullable(),
    email: z.string().email('Email inválido').optional().nullable().or(z.literal('')),
    familiares: z.array(familiarSchema).optional().nullable()
});

const inscribirAlumnoSchema = z.object({
    alumno_id: z.union([z.string(), z.number()]),
    curso_id: z.union([z.string(), z.number()]),
    anio_lectivo: z.number().int().min(2000).max(2100)
});

const paseCursoSchema = z.object({
    tipo: z.enum(['cambio_curso', 'pase_institucion', 'baja']).optional().default('cambio_curso'),
    alumno_id: z.union([z.string(), z.number()]),
    curso_origen_id: z.union([z.string(), z.number()]).optional().nullable(),
    curso_destino_id: z.union([z.string(), z.number()]).optional().nullable(),
    anio_lectivo: z.number().int().min(2000).max(2100),
    institucion_destino: z.string().trim().max(191).optional().nullable(),
    fecha_movimiento: z.string().trim().optional().nullable(),
    observaciones: z.string().trim().max(500).optional().nullable()
}).superRefine((data, ctx) => {
    if (data.tipo === 'cambio_curso' && !data.curso_destino_id) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Debe seleccionar el curso de destino',
            path: ['curso_destino_id']
        });
    }
    if (data.tipo === 'pase_institucion') {
        if (!data.institucion_destino || !data.institucion_destino.trim()) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'Debe indicar la institución de destino',
                path: ['institucion_destino']
            });
        }
        if (!data.fecha_movimiento || !/^\d{4}-\d{2}-\d{2}$/.test(data.fecha_movimiento)) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'Debe indicar una fecha válida para el pase',
                path: ['fecha_movimiento']
            });
        }
    }
    if (data.tipo === 'baja') {
        if (!data.observaciones || !data.observaciones.trim()) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'Debe ingresar observaciones para registrar la baja',
                path: ['observaciones']
            });
        }
        if (data.fecha_movimiento && !/^\d{4}-\d{2}-\d{2}$/.test(data.fecha_movimiento)) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'La fecha de baja no es válida',
                path: ['fecha_movimiento']
            });
        }
    }
});

const materiasAdeudadasSchema = z.object({
    alumno_id: z.union([z.string(), z.number()]),
    materia_id: z.union([z.string(), z.number()]),
    anio_materia: z.coerce.number().int().min(1).max(7).optional().nullable(),
    ciclo_lectivo: z.coerce.number().int().min(2000).max(2100).optional().nullable(),
    estado: z.enum(['pendiente', 'aprobada'])
});

const registrarExamenSchema = z.object({
    fecha_examen: z.string().min(1, 'La fecha de examen es obligatoria'),
    nota: z.coerce.number().min(1, 'La nota mínima es 1').max(10, 'La nota máxima es 10'),
    libro: z.string().max(50).optional().nullable(),
    folio: z.string().max(50).optional().nullable(),
    observaciones: z.string().max(255).optional().nullable()
});

const positiveIntSchema = z.coerce.number().int().positive();

const desinscribirAlumnoSchema = z.object({
    alumnoId: positiveIntSchema.optional(),
    alumno_id: positiveIntSchema.optional(),
    cursoId: positiveIntSchema.optional(),
    curso_id: positiveIntSchema.optional(),
    anioLectivo: z.coerce.number().int().min(2000).max(2100).optional(),
    anio_lectivo: z.coerce.number().int().min(2000).max(2100).optional()
}).superRefine((data, ctx) => {
    if (!(data.alumnoId ?? data.alumno_id)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'alumnoId es requerido', path: ['alumnoId'] });
    }
    if (!(data.cursoId ?? data.curso_id)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'cursoId es requerido', path: ['cursoId'] });
    }
    if (!(data.anioLectivo ?? data.anio_lectivo)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'anioLectivo es requerido', path: ['anioLectivo'] });
    }
}).transform((data) => ({
    alumnoId: data.alumnoId ?? data.alumno_id,
    cursoId: data.cursoId ?? data.curso_id,
    anioLectivo: data.anioLectivo ?? data.anio_lectivo
}));

module.exports = {
    createAlumnoSchema,
    updateAlumnoSchema,
    inscribirAlumnoSchema,
    desinscribirAlumnoSchema,
    paseCursoSchema,
    materiasAdeudadasSchema,
    registrarExamenSchema
};

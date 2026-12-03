const { z } = require('zod');

const createCursoSchema = z.object({
    anio: z.string().trim().min(1, 'El año es obligatorio').max(4, 'Año inválido'),
    division: z.string().trim().max(4, 'División inválida').optional().nullable(),
    modalidad: z.enum(['B.E.C', 'T.C.A', 'AUX'], {
        errorMap: () => ({ message: "La modalidad debe ser 'B.E.C', 'T.C.A' o 'AUX'" })
    }),
    turno: z.enum(['MAÑANA', 'TARDE', 'NOCHE', 'COMPLETO'], {
        errorMap: () => ({ message: "El turno debe ser 'MAÑANA', 'TARDE', 'NOCHE' o 'COMPLETO'" })
    }),
    especialidad: z.string().trim().max(50, 'La especialidad no puede superar los 50 caracteres').optional().nullable()
}).refine(
    (data) => data.modalidad !== 'AUX' || (typeof data.especialidad === 'string' && data.especialidad.trim().length > 0),
    {
        message: 'La especialidad es obligatoria para la modalidad AUX',
        path: ['especialidad']
    }
);

module.exports = {
    createCursoSchema
};

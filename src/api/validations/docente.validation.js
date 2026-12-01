const { z } = require('zod');

const baseDocenteFields = {
    rrhh_id: z.string().trim().min(1, 'RRHH ID es requerido'),
    apellido: z.string().trim().min(1, 'Apellido es requerido'),
    nombre: z.string().trim().min(1, 'Nombre es requerido'),
    dni: z.string().trim().min(1, 'DNI es requerido'),
    cuil: z.string().trim().min(1, 'CUIL es requerido'),
    fechaNac: z.string().trim().min(1, 'Fecha de nacimiento es requerida'),
    fichaCensal: z.string().trim().optional().nullable(),
    fichaCensalEnTramite: z.boolean().optional(),
    email: z.string().trim().min(1, 'Email es requerido').email('Email inválido'),
    direccion: z.string().optional().nullable(),
    telefono: z.string().optional().nullable(),
    fecha_ingreso: z.string().optional().nullable()
};

const withFichaCensalRule = (schema) =>
    schema.refine(
        (data) => Boolean(data.fichaCensalEnTramite) || (typeof data.fichaCensal === 'string' && data.fichaCensal.trim().length > 0),
        {
            message: 'Ficha Censal es requerida si no está marcada como En trámite',
            path: ['fichaCensal']
        }
    );

const createDocenteSchema = withFichaCensalRule(z.object(baseDocenteFields));

const updateDocenteSchema = withFichaCensalRule(
    z.object({
        ...baseDocenteFields,
        estado: z.enum(['activo', 'inactivo']).optional()
    })
);

module.exports = {
    createDocenteSchema,
    updateDocenteSchema
};

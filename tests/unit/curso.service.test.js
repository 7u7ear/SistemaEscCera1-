/**
 * Unit tests for CursoService.
 */

jest.mock('../../src/api/models/curso.model', () => ({
  findById: jest.fn(),
  getDocentesMateriasByCurso: jest.fn(),
  getPreceptoresByCurso: jest.fn()
}));

jest.mock('../../src/api/services/auditoria.service', () => ({
  registrar: jest.fn()
}));

const CursoRepository = require('../../src/api/models/curso.model');
const CursoService = require('../../src/api/services/curso.service');

describe('CursoService', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('getDocentesDelCurso', () => {
    it('debe agrupar por materia y cargo priorizando el primer registro y marcar docentes en licencia', async () => {
      CursoRepository.findById.mockResolvedValue({ id: 1, anio: '1º', division: '1º' });
      CursoRepository.getPreceptoresByCurso.mockResolvedValue([]);
      CursoRepository.getDocentesMateriasByCurso.mockResolvedValue([
        {
          materia_id: 10,
          materia_nombre: 'MATEMATICA',
          cargo_id: 21,
          numero_puesto: '101',
          situacion_revista: 'suplente',
          cargo_estado: 'activo',
          docente_id: 5,
          docente_nombre: 'ANA',
          docente_apellido: 'GOMEZ',
          docente_email: 'ana@esc.edu.ar',
          docente_telefono: '1122'
        },
        {
          materia_id: 10,
          materia_nombre: 'MATEMATICA',
          cargo_id: 21,
          numero_puesto: '101',
          situacion_revista: 'titular',
          cargo_estado: 'licencia',
          docente_id: 4,
          docente_nombre: 'LUIS',
          docente_apellido: 'PEREZ',
          docente_email: 'luis@esc.edu.ar',
          docente_telefono: '3344'
        },
        {
          materia_id: 12,
          materia_nombre: 'CERAMICA',
          cargo_id: 22,
          numero_puesto: '102',
          situacion_revista: 'titular',
          cargo_estado: 'licencia',
          docente_id: 7,
          docente_nombre: 'MARIA',
          docente_apellido: 'LOPEZ',
          docente_email: 'maria@esc.edu.ar',
          docente_telefono: null
        }
      ]);

      const result = await CursoService.getDocentesDelCurso(1, 2026);

      expect(result).toHaveLength(2);
      expect(result[0].docente_completo).toBe('GOMEZ, ANA');
      expect(result[1].docente_completo).toBe('LOPEZ, MARIA (En Licencia)');
    });
  });
});

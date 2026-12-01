/**
 * Unit tests for DocenteService and docente validation schemas.
 */

jest.mock('../../src/api/models/docente.model', () => ({
  findAll: jest.fn(),
  findDuplicate: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
  findCargos: jest.fn(),
}));

jest.mock('../../src/api/services/auditoria.service', () => ({
  registrar: jest.fn()
}));

const DocenteRepository = require('../../src/api/models/docente.model');
const AuditoriaService = require('../../src/api/services/auditoria.service');
const DocenteService = require('../../src/api/services/docente.service');
const { createDocenteSchema } = require('../../src/api/validations/docente.validation');

describe('DocenteService', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('getAllDocentes', () => {
    it('should return all docentes from repository', async () => {
      const fakeDocentes = [{ id: 1, apellido: 'García', nombre: 'Juan' }];
      DocenteRepository.findAll.mockResolvedValue(fakeDocentes);
      const result = await DocenteService.getAllDocentes();
      expect(result).toEqual(fakeDocentes);
    });
  });

  describe('createDocente', () => {
    it('should throw 400 if a duplicate docente exists', async () => {
      DocenteRepository.findDuplicate.mockResolvedValue({ id: 99 });
      await expect(DocenteService.createDocente({
        rrhh_id: 'X001', dni: '12345678', cuil: '20123456789',
        email: 'test@escuela.edu.ar', fechaNac: '1985-05-10', fichaCensalEnTramite: true
      })).rejects.toMatchObject({ status: 400 });
    });

    it('should create a docente if no duplicate exists, normalize names and keep fichaCensal null when in tramite', async () => {
      DocenteRepository.findDuplicate.mockResolvedValue(null);
      DocenteRepository.create.mockResolvedValue(5);
      const id = await DocenteService.createDocente({
        rrhh_id: 'X002', apellido: 'López', nombre: 'Ana María',
        email: 'Ana.Lopez@Escuela.Edu.Ar',
        fechaNac: '1990-01-15',
        fichaCensal: '999999',
        fichaCensalEnTramite: true,
        dni: '87654321', cuil: '27876543219'
      });
      expect(id).toBe(5);
      expect(DocenteRepository.create).toHaveBeenCalledWith(expect.objectContaining({
        apellido: 'LOPEZ',
        nombre: 'ANA MARIA',
        email: 'ana.lopez@escuela.edu.ar',
        fichaCensal: null
      }));
    });
  });

  describe('deleteDocente', () => {
    it('should delete docente and audit detached cargos', async () => {
      DocenteRepository.findCargos.mockResolvedValue([{ cargo_id: 2, numero_puesto: '105' }]);
      DocenteRepository.delete.mockResolvedValue();

      await DocenteService.deleteDocente(10, 1);

      expect(DocenteRepository.delete).toHaveBeenCalledWith(10, 1);
      expect(AuditoriaService.registrar).toHaveBeenCalledWith(1, 'DELETE', 'DOCENTES', 10, {
        puestos_desvinculados: ['105']
      });
    });
  });

  describe('getDocenteCargos', () => {
    it('should return cargos from repository', async () => {
      const fakeCargos = [{ cargo_id: 1, numero_puesto: 'P01' }];
      DocenteRepository.findCargos.mockResolvedValue(fakeCargos);
      const result = await DocenteService.getDocenteCargos(1);
      expect(result).toEqual(fakeCargos);
    });
  });

  describe('docente validation schema', () => {
    const baseValid = {
      rrhh_id: '100',
      apellido: 'Perez',
      nombre: 'Juan',
      dni: '30111222',
      cuil: '20-30111222-3',
      fechaNac: '1983-04-20',
      email: 'juan@bue.edu.ar',
      fichaCensal: '450123'
    };

    it('should require email and fechaNac', () => {
      expect(() => createDocenteSchema.parse({ ...baseValid, email: '' })).toThrow();
      expect(() => createDocenteSchema.parse({ ...baseValid, fechaNac: '' })).toThrow();
    });

    it('should require fichaCensal unless fichaCensalEnTramite is true', () => {
      expect(() => createDocenteSchema.parse({ ...baseValid, fichaCensal: '' })).toThrow();
      const parsed = createDocenteSchema.parse({ ...baseValid, fichaCensal: '', fichaCensalEnTramite: true });
      expect(parsed.fichaCensalEnTramite).toBe(true);
    });
  });
});

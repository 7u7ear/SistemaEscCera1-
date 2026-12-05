/**
 * Unit tests for MateriaService.
 */

jest.mock('../../src/api/models/materia.model', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  findByNombre: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  countUsages: jest.fn(),
  softDelete: jest.fn()
}));

jest.mock('../../src/api/services/auditoria.service', () => ({
  registrar: jest.fn()
}));

const MateriaRepository = require('../../src/api/models/materia.model');
const MateriaService = require('../../src/api/services/materia.service');
const AuditoriaService = require('../../src/api/services/auditoria.service');

describe('MateriaService', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('getAllMaterias', () => {
    it('debe retornar todas las materias desde el repositorio', async () => {
      const fake = [{ id: 1, nombre: 'MATEMATICA' }];
      MateriaRepository.findAll.mockResolvedValue(fake);
      const res = await MateriaService.getAllMaterias();
      expect(res).toEqual(fake);
    });
  });

  describe('createMateria', () => {
    it('debe lanzar error 400 si el nombre es vacío', async () => {
      await expect(MateriaService.createMateria({ nombre: '   ' }, 1))
        .rejects.toMatchObject({ status: 400 });
    });

    it('debe lanzar error 400 si la materia ya existe', async () => {
      MateriaRepository.findByNombre.mockResolvedValue({ id: 10, nombre: 'EDUCACION FISICA' });
      await expect(MateriaService.createMateria({ nombre: 'Educación Física' }, 1))
        .rejects.toMatchObject({ status: 400 });
    });

    it('debe normalizar el texto a mayúsculas sin acentos, crear y auditar', async () => {
      MateriaRepository.findByNombre.mockResolvedValue(null);
      MateriaRepository.create.mockResolvedValue(15);

      const result = await MateriaService.createMateria({ nombre: '  educación artística  ' }, 2);

      expect(MateriaRepository.create).toHaveBeenCalledWith('EDUCACION ARTISTICA');
      expect(AuditoriaService.registrar).toHaveBeenCalledWith(2, 'CREATE', 'MATERIAS', 15, {
        nombre: 'EDUCACION ARTISTICA'
      });
      expect(result).toEqual({ id: 15, nombre: 'EDUCACION ARTISTICA' });
    });
  });

  describe('updateMateria', () => {
    it('debe lanzar 404 si la materia no existe', async () => {
      MateriaRepository.findById.mockResolvedValue(null);
      await expect(MateriaService.updateMateria(99, { nombre: 'BIOLOGIA' }, 1))
        .rejects.toMatchObject({ status: 404 });
    });

    it('debe lanzar 400 si ya existe otra materia con el mismo nombre', async () => {
      MateriaRepository.findById.mockResolvedValue({ id: 7, nombre: 'BIOLOGIA ' });
      MateriaRepository.findByNombre.mockResolvedValue({ id: 61, nombre: 'BIOLOGIA' });
      await expect(MateriaService.updateMateria(7, { nombre: 'Biología' }, 1))
        .rejects.toMatchObject({ status: 400 });
    });

    it('debe normalizar el nombre, actualizar y registrar auditoría', async () => {
      MateriaRepository.findById.mockResolvedValue({ id: 7, nombre: 'BIOLOGIA ' });
      MateriaRepository.findByNombre.mockResolvedValue({ id: 7, nombre: 'BIOLOGIA ' });

      const res = await MateriaService.updateMateria(7, { nombre: ' Biología ' }, 2);

      expect(MateriaRepository.update).toHaveBeenCalledWith(7, 'BIOLOGIA');
      expect(AuditoriaService.registrar).toHaveBeenCalledWith(2, 'UPDATE', 'MATERIAS', 7, {
        nombre_anterior: 'BIOLOGIA ',
        nombre_nuevo: 'BIOLOGIA'
      });
      expect(res).toEqual({ id: 7, nombre: 'BIOLOGIA' });
    });
  });

  describe('deleteMateria', () => {
    it('debe impedir eliminar si la materia está en uso en horarios o previas', async () => {
      MateriaRepository.findById.mockResolvedValue({ id: 10, nombre: 'ED. FISICA' });
      MateriaRepository.countUsages.mockResolvedValue(3);

      await expect(MateriaService.deleteMateria(10, 2))
        .rejects.toMatchObject({ status: 400 });
      expect(MateriaRepository.softDelete).not.toHaveBeenCalled();
    });

    it('debe hacer baja lógica y auditar cuando la materia no está en uso', async () => {
      MateriaRepository.findById.mockResolvedValue({ id: 99, nombre: 'PRUEBA' });
      MateriaRepository.countUsages.mockResolvedValue(0);

      await MateriaService.deleteMateria(99, 2);

      expect(MateriaRepository.softDelete).toHaveBeenCalledWith(99);
      expect(AuditoriaService.registrar).toHaveBeenCalledWith(2, 'DELETE', 'MATERIAS', 99, {
        nombre: 'PRUEBA'
      });
    });
  });
});

/**
 * Unit tests for AlumnoService.
 */

jest.mock('../../config/database', () => ({
  query: jest.fn(),
  getConnection: jest.fn()
}));

jest.mock('../../src/api/services/auditoria.service', () => ({
  registrar: jest.fn()
}));

const db = require('../../config/database');
const AuditoriaService = require('../../src/api/services/auditoria.service');
const AlumnoService = require('../../src/api/services/alumno.service');

describe('AlumnoService', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('getAlumnosPorCurso', () => {
    it('debe excluir alumnos eliminados lógicamente (deleted_at IS NULL)', async () => {
      const fakeRows = [{ id: 1, apellido: 'PEREZ', nombre: 'JUAN', dni: '40123456' }];
      db.query.mockResolvedValue([fakeRows]);

      const res = await AlumnoService.getAlumnosPorCurso(3, 2026);

      expect(res).toEqual(fakeRows);
      const [sql, params] = db.query.mock.calls[0];
      expect(sql).toContain('a.deleted_at IS NULL');
      expect(params).toEqual([3, 2026]);
    });
  });

  describe('deleteAlumno', () => {
    it('debe realizar borrado lógico con deleted_at y registrar auditoría', async () => {
      db.query
        .mockResolvedValueOnce([[{ id: 10, dni: '42000111' }]])
        .mockResolvedValueOnce([{ affectedRows: 1 }]);

      await AlumnoService.deleteAlumno(10, 2);

      expect(db.query.mock.calls[1][0]).toContain('UPDATE alumnos SET deleted_at = NOW() WHERE id = ?');
      expect(db.query.mock.calls[1][1]).toEqual([10]);
      expect(AuditoriaService.registrar).toHaveBeenCalledWith(2, 'DELETE', 'ALUMNOS', 10, { dni: '42000111' });
    });
  });

  describe('matricularAlumno', () => {
    it('debe permitir matricular en un ciclo futuro (ej. 2027) y auditar', async () => {
      const mockConn = {
        beginTransaction: jest.fn(),
        query: jest.fn()
          .mockResolvedValueOnce([[]])
          .mockResolvedValueOnce([{ insertId: 55 }])
          .mockResolvedValueOnce([[{ nombre: '2º1º' }]])
          .mockResolvedValueOnce([{ affectedRows: 1 }]),
        commit: jest.fn(),
        rollback: jest.fn(),
        release: jest.fn()
      };
      db.getConnection.mockResolvedValue(mockConn);

      const id = await AlumnoService.matricularAlumno({ alumno_id: 3, curso_id: 5, anio_lectivo: 2027 }, 2);

      expect(id).toBe(55);
      expect(mockConn.commit).toHaveBeenCalled();
      expect(AuditoriaService.registrar).toHaveBeenCalledWith(2, 'MATRICULAR', 'ALUMNOS', 3, {
        curso_id: 5,
        anio_lectivo: 2027
      });
    });

    it('debe lanzar error 400 si el alumno ya está matriculado en ese ciclo lectivo', async () => {
      const mockConn = {
        beginTransaction: jest.fn(),
        query: jest.fn().mockResolvedValueOnce([[{ id: 1 }]]),
        commit: jest.fn(),
        rollback: jest.fn(),
        release: jest.fn()
      };
      db.getConnection.mockResolvedValue(mockConn);

      await expect(
        AlumnoService.matricularAlumno({ alumno_id: 3, curso_id: 5, anio_lectivo: 2027 }, 2)
      ).rejects.toMatchObject({ status: 400 });
      expect(mockConn.rollback).toHaveBeenCalled();
    });
  });

  describe('createAlumno con familiares sin DNI', () => {
    it('debe insertar familiar con dni null cuando no se provee DNI', async () => {
      const mockConn = {
        beginTransaction: jest.fn(),
        query: jest.fn()
          .mockResolvedValueOnce([[]])
          .mockResolvedValueOnce([{ insertId: 77 }])
          .mockResolvedValueOnce([{ affectedRows: 1 }])
          .mockResolvedValueOnce([{ affectedRows: 1 }]),
        commit: jest.fn(),
        rollback: jest.fn(),
        release: jest.fn()
      };
      db.getConnection.mockResolvedValue(mockConn);

      const id = await AlumnoService.createAlumno({
        apellido: 'Gomez',
        nombre: 'Lucia',
        dni: '48123456',
        fecha_nacimiento: '2012-05-10',
        familiares: [
          {
            parentesco: 'Madre',
            nombre: 'Georgina',
            apellido: 'López',
            dni: null,
            telefono: '15-6483-9199',
            email: 'georgina.lopez3@bue.edu.ar'
          }
        ]
      }, 2);

      expect(id).toBe(77);
      expect(mockConn.commit).toHaveBeenCalled();
      const famInsertCall = mockConn.query.mock.calls[2];
      expect(famInsertCall[0]).toContain('INSERT INTO familiares');
      expect(famInsertCall[1]).toEqual([
        'GEORGINA',
        'LOPEZ',
        null,
        '15-6483-9199',
        'georgina.lopez3@bue.edu.ar',
        'MADRE',
        77
      ]);
    });
  });
});

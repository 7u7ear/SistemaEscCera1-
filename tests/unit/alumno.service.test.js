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
const { desinscribirAlumnoSchema } = require('../../src/api/validations/alumno.validation');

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
          .mockResolvedValueOnce([[{ id: 5, modalidad: 'B.E.C', nombre: '2º1º' }]])
          .mockResolvedValueOnce([[]])
          .mockResolvedValueOnce([{ insertId: 55 }])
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

    it('debe lanzar error 400 si el alumno ya está matriculado en otro curso de B.E.C ese ciclo lectivo', async () => {
      const mockConn = {
        beginTransaction: jest.fn(),
        query: jest.fn()
          .mockResolvedValueOnce([[{ id: 6, modalidad: 'B.E.C', nombre: '2º2º' }]])
          .mockResolvedValueOnce([[{ id: 1, curso_id: 5, modalidad: 'B.E.C' }]]),
        commit: jest.fn(),
        rollback: jest.fn(),
        release: jest.fn()
      };
      db.getConnection.mockResolvedValue(mockConn);

      await expect(
        AlumnoService.matricularAlumno({ alumno_id: 3, curso_id: 6, anio_lectivo: 2026 }, 2)
      ).rejects.toMatchObject({ status: 400 });
      expect(mockConn.rollback).toHaveBeenCalled();
    });

    it('debe permitir matricular en T.C.A o AUX aunque ya esté en otro curso de T.C.A/AUX o B.E.C', async () => {
      const mockConn = {
        beginTransaction: jest.fn(),
        query: jest.fn()
          .mockResolvedValueOnce([[{ id: 30, modalidad: 'AUX', nombre: '1ºVITRAL' }]])
          .mockResolvedValueOnce([[{ id: 1, curso_id: 18, modalidad: 'T.C.A' }]])
          .mockResolvedValueOnce([{ insertId: 88 }])
          .mockResolvedValueOnce([{ affectedRows: 1 }]),
        commit: jest.fn(),
        rollback: jest.fn(),
        release: jest.fn()
      };
      db.getConnection.mockResolvedValue(mockConn);

      const id = await AlumnoService.matricularAlumno({ alumno_id: 3, curso_id: 30, anio_lectivo: 2026 }, 2);
      expect(id).toBe(88);
      expect(mockConn.commit).toHaveBeenCalled();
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

  describe('trasladarAlumno (cambio de curso, pase a institución y baja)', () => {
    it('debe registrar pase_institucion con institución y fecha, y desinscribir del curso origen', async () => {
      const mockConn = {
        beginTransaction: jest.fn(),
        query: jest.fn()
          .mockResolvedValueOnce([[{ id: 1, modalidad: 'B.E.C', nombre: '1º1º' }]])
          .mockResolvedValueOnce([{ affectedRows: 1 }])
          .mockResolvedValueOnce([{ insertId: 90 }]),
        commit: jest.fn(),
        rollback: jest.fn(),
        release: jest.fn()
      };
      db.getConnection.mockResolvedValue(mockConn);

      await AlumnoService.trasladarAlumno({
        tipo: 'pase_institucion',
        alumno_id: 10,
        curso_origen_id: 1,
        anio_lectivo: 2026,
        institucion_destino: 'Escuela Técnica N° 5',
        fecha_movimiento: '2026-06-15'
      }, 2);

      expect(mockConn.query.mock.calls[1][0]).toContain('DELETE FROM inscripciones');
      expect(mockConn.query.mock.calls[2][0]).toContain("'pase_institucion'");
      expect(mockConn.commit).toHaveBeenCalled();
      expect(AuditoriaService.registrar).toHaveBeenCalledWith(
        2,
        'PASE_INSTITUCION',
        'ALUMNOS',
        10,
        expect.objectContaining({ institucion_destino: 'ESCUELA TECNICA N° 5', fecha_pase: '2026-06-15' })
      );
    });

    it('debe registrar baja con observaciones y desinscribir del curso origen', async () => {
      const mockConn = {
        beginTransaction: jest.fn(),
        query: jest.fn()
          .mockResolvedValueOnce([[{ id: 2, modalidad: 'AUX', nombre: '1º' }]])
          .mockResolvedValueOnce([{ affectedRows: 1 }])
          .mockResolvedValueOnce([{ insertId: 91 }]),
        commit: jest.fn(),
        rollback: jest.fn(),
        release: jest.fn()
      };
      db.getConnection.mockResolvedValue(mockConn);

      await AlumnoService.trasladarAlumno({
        tipo: 'baja',
        alumno_id: 10,
        curso_origen_id: 2,
        anio_lectivo: 2026,
        observaciones: 'Abandono por cambio de domicilio',
        fecha_movimiento: '2026-07-01'
      }, 2);

      expect(mockConn.query.mock.calls[1][0]).toContain('DELETE FROM inscripciones');
      expect(mockConn.query.mock.calls[2][0]).toContain("'baja_inscripcion'");
      expect(mockConn.commit).toHaveBeenCalled();
      expect(AuditoriaService.registrar).toHaveBeenCalledWith(
        2,
        'BAJA_MATRICULA',
        'ALUMNOS',
        10,
        expect.objectContaining({ observaciones: 'Abandono por cambio de domicilio' })
      );
    });
  });

  describe('desinscribirAlumno & desinscribirAlumnoSchema', () => {
    it('debe aceptar tanto camelCase como snake_case y normalizar los parámetros', () => {
      expect(desinscribirAlumnoSchema.parse({ alumnoId: 10, cursoId: 3, anioLectivo: 2026 })).toEqual({
        alumnoId: 10,
        cursoId: 3,
        anioLectivo: 2026
      });
      expect(desinscribirAlumnoSchema.parse({ alumno_id: '10', cursoId: 3, anioLectivo: 2026 })).toEqual({
        alumnoId: 10,
        cursoId: 3,
        anioLectivo: 2026
      });
      expect(desinscribirAlumnoSchema.parse({ alumno_id: 10, curso_id: '3', anio_lectivo: '2026' })).toEqual({
        alumnoId: 10,
        cursoId: 3,
        anioLectivo: 2026
      });
    });

    it('debe rechazar si falta alguno de los parámetros requeridos', () => {
      expect(() => desinscribirAlumnoSchema.parse({ cursoId: 3, anioLectivo: 2026 })).toThrow();
    });

    it('debe eliminar la inscripción, registrar movimiento y auditar BAJA_MATRICULA', async () => {
      const mockConn = {
        beginTransaction: jest.fn(),
        query: jest.fn()
          .mockResolvedValueOnce([[{ nombre: '2º1º' }]])
          .mockResolvedValueOnce([{ affectedRows: 1 }])
          .mockResolvedValueOnce([{ insertId: 77 }]),
        commit: jest.fn(),
        rollback: jest.fn(),
        release: jest.fn()
      };
      db.getConnection.mockResolvedValue(mockConn);

      await AlumnoService.desinscribirAlumno(10, 3, 2026, 2);

      expect(mockConn.query.mock.calls[1][0]).toContain('DELETE FROM inscripciones');
      expect(mockConn.query.mock.calls[1][1]).toEqual([10, 3, 2026]);
      expect(mockConn.query.mock.calls[2][0]).toContain("'baja_inscripcion'");
      expect(mockConn.commit).toHaveBeenCalled();
      expect(AuditoriaService.registrar).toHaveBeenCalledWith(2, 'BAJA_MATRICULA', 'ALUMNOS', 10, {
        curso_id: 3,
        anio_lectivo: 2026
      });
    });
  });
});

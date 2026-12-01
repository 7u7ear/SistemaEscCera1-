/**
 * Unit tests for UsuarioService authentication and email notifications.
 * The DB module is mocked so these run without a real database.
 */
const AppError = require('../../src/shared/errors/AppError');

// --- Mocks ---
jest.mock('../../src/api/models/usuario.model', () => ({
  findByUsername: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  updateStatus: jest.fn(),
  updatePerfil: jest.fn(),
  findAdminsWithEmail: jest.fn(),
}));

jest.mock('../../src/api/services/auditoria.service', () => ({
  registrar: jest.fn(),
}));

jest.mock('../../src/api/services/email.service', () => ({
  sendMail: jest.fn().mockResolvedValue({ success: true }),
}));

jest.mock('../../src/api/services/logger.service', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
}));

jest.mock('bcrypt', () => ({
  compare: jest.fn(),
  hash: jest.fn().mockResolvedValue('hashed_pw'),
}));

const UsuarioRepository = require('../../src/api/models/usuario.model');
const emailService = require('../../src/api/services/email.service');
const bcrypt = require('bcrypt');
const UsuarioService = require('../../src/api/services/usuario.service');

describe('UsuarioService.authenticate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should throw 401 if user does not exist', async () => {
    UsuarioRepository.findByUsername.mockResolvedValue(null);
    await expect(UsuarioService.authenticate('nobody', '1234')).rejects.toThrow(AppError);
    await expect(UsuarioService.authenticate('nobody', '1234')).rejects.toMatchObject({
      status: 401,
    });
  });

  it('should throw 403 if user is not active', async () => {
    UsuarioRepository.findByUsername.mockResolvedValue({ username: 'test', estado: 'inactivo', password: 'hash' });
    await expect(UsuarioService.authenticate('test', '1234')).rejects.toMatchObject({ status: 403 });
  });

  it('should throw 401 if password does not match', async () => {
    UsuarioRepository.findByUsername.mockResolvedValue({ username: 'test', estado: 'activo', password: 'hash' });
    bcrypt.compare.mockResolvedValue(false);
    await expect(UsuarioService.authenticate('test', 'wrong')).rejects.toMatchObject({ status: 401 });
  });

  it('should return user without password on success', async () => {
    const fakeUser = { id: 1, username: 'admin', estado: 'activo', password: 'hash', nombre: 'Admin' };
    UsuarioRepository.findByUsername.mockResolvedValue(fakeUser);
    UsuarioRepository.findById.mockResolvedValue({ id: 1, username: 'admin', estado: 'activo', nombre: 'Admin' });
    bcrypt.compare.mockResolvedValue(true);

    const result = await UsuarioService.authenticate('admin', 'correct');
    expect(result).not.toHaveProperty('password');
    expect(result.username).toBe('admin');
  });
});

describe('UsuarioService email notifications', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('register should send pending email to user and notify active admins with email', async () => {
    UsuarioRepository.findByUsername.mockResolvedValue(null);
    UsuarioRepository.create.mockResolvedValue(15);
    UsuarioRepository.findAdminsWithEmail.mockResolvedValue(['admin@escuela.edu.ar']);

    const id = await UsuarioService.register({
      username: 'nuevo1',
      password: 'secret123',
      nombre: 'María Pérez',
      email: 'Maria.Perez@Escuela.Edu.Ar'
    });

    expect(id).toBe(15);
    expect(emailService.sendMail).toHaveBeenCalledTimes(2);
    expect(emailService.sendMail).toHaveBeenNthCalledWith(
      1,
      'maria.perez@escuela.edu.ar',
      expect.stringContaining('Pendiente de aprobación'),
      expect.stringContaining('PENDIENTE DE APROBACIÓN')
    );
    expect(emailService.sendMail).toHaveBeenNthCalledWith(
      2,
      'admin@escuela.edu.ar',
      expect.stringContaining('Nuevo Usuario Pendiente'),
      expect.stringContaining('@nuevo1')
    );
  });

  it('updateUserStatus should notify user when approved', async () => {
    UsuarioRepository.findById.mockResolvedValue({
      id: 15,
      username: 'nuevo1',
      nombre: 'MARIA PEREZ',
      email: 'maria@escuela.edu.ar',
      estado: 'pendiente'
    });

    await UsuarioService.updateUserStatus(15, 'activo', 2);

    expect(UsuarioRepository.updateStatus).toHaveBeenCalledWith(15, 'activo');
    expect(emailService.sendMail).toHaveBeenCalledWith(
      'maria@escuela.edu.ar',
      expect.stringContaining('Cuenta aprobada'),
      expect.stringContaining('ACTIVA / APROBADA')
    );
  });

  it('updateUserStatus should not send email if status did not change', async () => {
    UsuarioRepository.findById.mockResolvedValue({
      id: 15,
      username: 'nuevo1',
      nombre: 'MARIA PEREZ',
      email: 'maria@escuela.edu.ar',
      estado: 'activo'
    });

    await UsuarioService.updateUserStatus(15, 'activo', 2);
    expect(emailService.sendMail).not.toHaveBeenCalled();
  });
});

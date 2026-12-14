const {
  parseNumericString,
  parseExcelOrTextDate,
  extractValidEmail,
  splitAdultName,
  parseSheetCurso,
  buildColumnMap,
  extractFamiliar
} = require('../../scripts/importar_bec_2026');

describe('importar_bec_2026 helpers', () => {
  it('parseNumericString convierte notación científica y limpia no dígitos', () => {
    expect(parseNumericString('5.3330923E7')).toBe('53330923');
    expect(parseNumericString('1.564839199E9')).toBe('1564839199');
    expect(parseNumericString('33.016.893')).toBe('33016893');
    expect(parseNumericString('Carolina Benitez')).toBe('');
  });

  it('parseExcelOrTextDate soporta serial Excel y formatos DD/MM/YYYY, M/D/0009 y YYYY-MM-DD', () => {
    expect(parseExcelOrTextDate('41450.0')).toBe('2013-06-25');
    expect(parseExcelOrTextDate('10/08/1981')).toBe('1981-08-10');
    expect(parseExcelOrTextDate('3/20/0009')).toBe('2009-03-20');
    expect(parseExcelOrTextDate('2012-05-10')).toBe('2012-05-10');
    expect(parseExcelOrTextDate('31/02/2010')).toBeNull();
    expect(parseExcelOrTextDate('')).toBeNull();
  });

  it('extractValidEmail extrae el primer email válido en minúsculas y corrige espacios junto al @', () => {
    expect(extractValidEmail(' Georgina.Lopez3@Bue.Edu.Ar / otro@mail.com ')).toBe('georgina.lopez3@bue.edu.ar');
    expect(extractValidEmail('ROMINALANOSA @GMAIL.COM')).toBe('rominalanosa@gmail.com');
    expect(extractValidEmail('sin mail')).toBeNull();
  });

  it('splitAdultName separa con o sin coma normalizando a mayúsculas sin tildes', () => {
    expect(splitAdultName('López, Georgina')).toEqual({ apellido: 'LOPEZ', nombre: 'GEORGINA' });
    expect(splitAdultName('GEORGINA LÓPEZ')).toEqual({ nombre: 'GEORGINA', apellido: 'LOPEZ' });
  });

  it('parseSheetCurso interpreta solapas como 1°1° y 4° 3° e ignora otras hojas', () => {
    expect(parseSheetCurso('1°1°')).toEqual({ anio: '1º', division: '1º' });
    expect(parseSheetCurso('4° 3°')).toEqual({ anio: '4º', division: '3º' });
    expect(parseSheetCurso('Hoja 32')).toBeNull();
  });

  it('buildColumnMap prioriza Correo electronico Estudiante y acepta Fecha de Nacimiento sin dos puntos', () => {
    const header = new Map([
      [3, 'Apellido \nEstudiante'],
      [4, 'Nombre \nEstudiante'],
      [5, 'DNI \nEstudiante'],
      [7, 'E-mail \nEstudiante'],
      [9, 'Fecha de Nacimiento\n Estudiante'],
      [18, 'Correo electronico \nEstudiante:'],
      [19, 'Apellido y Nombres \nAdulto a cargo 1:'],
      [20, 'VINCULO CON ESTUDIANTE:\nAdulto a cargo 1:'],
      [21, 'DNI \nAdulto a cargo 1'],
      [27, 'Teléfono de contacto:\n Adulto a cargo 1'],
      [29, 'Correo electrónico: \nAdulto a cargo 1']
    ]);
    const cols = buildColumnMap(header);
    expect(cols.emailCorreo).toBe(18);
    expect(cols.emailAlt).toBe(7);
    expect(cols.fechaNac).toBe(9);

    const row = new Map([
      [19, 'BAQUERO JUAN ROQUE'],
      [20, 'PADRE'],
      [21, '1.4602791E7'],
      [27, '2.7983313E7'],
      [29, 'CascoBaqueroJuan@gmail.com']
    ]);
    expect(extractFamiliar(row, 'a1', cols)).toEqual({
      nombre: 'BAQUERO',
      apellido: 'JUAN ROQUE',
      dni: '14602791',
      telefono: '27983313',
      email: 'cascobaquerojuan@gmail.com',
      parentesco: 'PADRE'
    });
  });
});

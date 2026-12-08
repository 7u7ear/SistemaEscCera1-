const { parseCSV, splitApellidoNombreCsv } = require('../../scripts/importar_ingresantes_2027');

describe('importar_ingresantes_2027 helpers', () => {
  it('parseCSV maneja comillas y saltos de línea correctamente', () => {
    const rows = parseCSV('A,B,C\n1,"Perez, Juan","Nota 1"\n2,Lopez,Nota 2');
    expect(rows).toEqual([
      ['A', 'B', 'C'],
      ['1', 'Perez, Juan', 'Nota 1'],
      ['2', 'Lopez', 'Nota 2']
    ]);
  });

  it('splitApellidoNombreCsv separa coma, doble espacio y partículas de apellido', () => {
    expect(splitApellidoNombreCsv('Perez, Juan')).toEqual({ apellido: 'PEREZ', nombre: 'JUAN' });
    expect(splitApellidoNombreCsv('Albarracin Olmedo  Ezequiel Daniel')).toEqual({
      apellido: 'ALBARRACIN OLMEDO',
      nombre: 'EZEQUIEL DANIEL'
    });
    expect(splitApellidoNombreCsv("Almazán D' Andrea Guillermina")).toEqual({
      apellido: "ALMAZAN",
      nombre: "D' ANDREA GUILLERMINA"
    });
    expect(splitApellidoNombreCsv("D' Andrea Guillermina")).toEqual({
      apellido: "D' ANDREA",
      nombre: 'GUILLERMINA'
    });
    expect(splitApellidoNombreCsv('Ayala Milena Sara')).toEqual({
      apellido: 'AYALA',
      nombre: 'MILENA SARA'
    });
  });
});

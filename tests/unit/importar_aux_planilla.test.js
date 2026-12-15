const {
  resolveAuxPlanillaCols,
  parseContactoConTelefono
} = require('../../scripts/importar_aux_planilla');

describe('importar_aux_planilla helpers', () => {
  it('resolveAuxPlanillaCols mapea columnas estándar de planilla AUX', () => {
    const header = new Map([
      [1, 'APELLIDO Y NOMBRE'],
      [2, 'D.N.I.'],
      [3, 'MAIL'],
      [5, 'DOMICILIO'],
      [6, 'FECHA DE NACIMIENTO'],
      [7, 'CONTACTO DE URGENCIA'],
      [8, 'TELEFONO DE URGENCIA'],
      [13, 'Se matriculó?']
    ]);
    expect(resolveAuxPlanillaCols(header)).toEqual({
      nombre: 1,
      dni: 2,
      mail: 3,
      domicilio: 5,
      fechaNac: 6,
      contactoNombre: 7,
      contactoTel: 8,
      seMatriculo: 13
    });
  });

  it('parseContactoConTelefono extrae parentesco entre paréntesis o usa valor por defecto', () => {
    expect(parseContactoConTelefono('Caronia, Lucio Francisco (esposo)', '1158209956')).toEqual({
      nombre: 'LUCIO FRANCISCO',
      apellido: 'CARONIA',
      dni: null,
      telefono: '1158209956',
      email: null,
      parentesco: 'ESPOSO'
    });
    expect(parseContactoConTelefono('Alejandro Vargas', '1127147460')).toEqual({
      nombre: 'ALEJANDRO',
      apellido: 'VARGAS',
      dni: null,
      telefono: '1127147460',
      email: null,
      parentesco: 'CONTACTO DE URGENCIA'
    });
  });
});

const {
  parseCursoCsvTcaAux,
  findMatchingCursoDb,
  parseContactoUrgencia
} = require('../../scripts/importar_tca_aux_2026');

describe('importar_tca_aux_2026 helpers', () => {
  it('parseCursoCsvTcaAux interpreta variantes de TCA y AUX en 3 turnos', () => {
    expect(parseCursoCsvTcaAux('1º 2º TCA TM')).toEqual({
      modalidad: 'TCA',
      anio: '1º',
      division: '2º',
      especialidad: '',
      turno: 'MAÑANA'
    });
    expect(parseCursoCsvTcaAux('1º2º TCA TN')).toEqual({
      modalidad: 'TCA',
      anio: '1º',
      division: '2º',
      especialidad: '',
      turno: 'NOCHE'
    });
    expect(parseCursoCsvTcaAux('2º2º TCA TN')).toEqual({
      modalidad: 'TCA',
      anio: '2º',
      division: '2º',
      especialidad: '',
      turno: 'NOCHE'
    });
    expect(parseCursoCsvTcaAux('1º AUX DECORACIÒN TT')).toEqual({
      modalidad: 'AUX',
      anio: '1º',
      division: '',
      especialidad: 'DECORACION',
      turno: 'TARDE'
    });
    expect(parseCursoCsvTcaAux('2ºAUX ESM S/MET TN')).toEqual({
      modalidad: 'AUX',
      anio: '2º',
      division: '',
      especialidad: 'ESMALTE SOBRE METALES',
      turno: 'NOCHE'
    });
  });

  it('findMatchingCursoDb resuelve alias y fallbacks de TCA TN y AUX', () => {
    const cursosDb = [
      { id: 25, anio: '1º', division: '1º', modalidad: 'T.C.A', especialidad: '', turno: 'NOCHE' },
      { id: 27, anio: '2º', division: '', modalidad: 'T.C.A', especialidad: '', turno: 'NOCHE' },
      { id: 33, anio: '1º', division: '', modalidad: 'AUX', especialidad: 'DECORACIÓN', turno: 'TARDE' },
      { id: 49, anio: '2º', division: '', modalidad: 'AUX', especialidad: 'ESMALTE SOBRE METALES ', turno: 'NOCHE' }
    ];

    expect(findMatchingCursoDb(parseCursoCsvTcaAux('1º TCA TN'), cursosDb).id).toBe(25);
    expect(findMatchingCursoDb(parseCursoCsvTcaAux('2º2º TCA TN'), cursosDb).id).toBe(27);
    expect(findMatchingCursoDb(parseCursoCsvTcaAux('1º AUX DECORACIÒN TT'), cursosDb).id).toBe(33);
    expect(findMatchingCursoDb(parseCursoCsvTcaAux('2ºAUX ESM S/MET TN'), cursosDb).id).toBe(49);
  });

  it('parseContactoUrgencia extrae nombre, apellido, parentesco opcional y teléfono', () => {
    expect(parseContactoUrgencia('Contacto de Urgencia: Mariel Sosa (11-5486-8031). Matriculación confirmada (TRUE).')).toEqual({
      nombre: 'MARIEL',
      apellido: 'SOSA',
      dni: null,
      telefono: '11-5486-8031',
      email: null,
      parentesco: 'CONTACTO DE URGENCIA'
    });
    expect(parseContactoUrgencia('Correo sec: a@b.com. Contacto: Gonzalo Garay Fernández (hijo) (11-3607-5222). Cód: 123.')).toEqual({
      nombre: 'GONZALO',
      apellido: 'GARAY FERNANDEZ',
      dni: null,
      telefono: '11-3607-5222',
      email: null,
      parentesco: 'HIJO'
    });
  });
});

const { classifyIngresantesTcaAuxRow } = require('../../scripts/importar_ingresantes_tca_aux');

describe('importar_ingresantes_tca_aux helpers', () => {
  it('clasifica ingresantes 2027 de TCA y AUX correctamente', () => {
    expect(classifyIngresantesTcaAuxRow('2027.0', '1° TCA')).toEqual({
      anioLectivo: 2027,
      targetType: 'INGRESANTES_TCA',
      label: 'Ingresantes T.C.A'
    });
    expect(classifyIngresantesTcaAuxRow('2027', '1° AUX ALFARERIA')).toEqual({
      anioLectivo: 2027,
      targetType: 'INGRESANTES_AUX',
      label: 'Ingresantes AUX'
    });
  });

  it('clasifica 1° AUX TN 2026 e ignora 1° BEC u otros registros ya cargados', () => {
    const res = classifyIngresantesTcaAuxRow('2026.0', '1° AUX DECORACIÓN TN');
    expect(res.anioLectivo).toBe(2026);
    expect(res.targetType).toBe('CURSO_AUX_2026');
    expect(res.spec).toEqual({
      modalidad: 'AUX',
      anio: '1º',
      division: '',
      especialidad: 'DECORACION',
      turno: 'NOCHE'
    });

    expect(classifyIngresantesTcaAuxRow('2027.0', '1º BEC')).toBeNull();
    expect(classifyIngresantesTcaAuxRow('2026.0', '1° 1° BEC')).toBeNull();
  });
});

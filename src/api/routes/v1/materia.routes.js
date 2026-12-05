const express = require('express');
const MateriaController = require('../../controllers/materia.controller');
const auth = require('../../middlewares/auth');
const permisoModulo = require('../../middlewares/permisos');

const router = express.Router();

router.use(auth);

router.get('/', MateriaController.getAll);
router.post('/', permisoModulo('cargos', 'edicion'), MateriaController.create);
router.put('/:id', permisoModulo('cargos', 'edicion'), MateriaController.update);
router.delete('/:id', permisoModulo('cargos', 'edicion'), MateriaController.delete);

module.exports = router;

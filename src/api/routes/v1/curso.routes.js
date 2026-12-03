const express = require('express');
const CursoController = require('../../controllers/curso.controller');
const auth = require('../../middlewares/auth');
const permisoModulo = require('../../middlewares/permisos');

const router = express.Router();

router.use(auth);

router.get('/', CursoController.getAll);
router.post('/', permisoModulo('cargos', 'edicion'), CursoController.create);
router.get('/:id/horario', CursoController.getHorario);

router.get('/:id/preceptor', CursoController.getPreceptor);
router.post('/:id/preceptor', CursoController.assignPreceptor);

router.get('/:id/emails', CursoController.getEmails);
router.get('/:id/docentes', CursoController.getDocentes);

module.exports = router;


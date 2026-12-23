const { Router } = require('express');
const FormController  = require ('../../../controllers/operations/surveys/forms.controller');

const authJwt = require('../../../middlewares/auth.middleware');

const router = Router();

router.get('/',FormController.getAllForms);
router.get('/:form_id',FormController.getForm);
router.post('/createForm',FormController.createForm);
router.put('/updateForm/:form_id',FormController.updateForm);
router.delete('/:form_id',FormController.deleteForm);
router.delete('/deleteQuestionForm/:form_id/question/:question_id',FormController.deleteQuestionForm);
//SEARCH CREW
router.get('/formWhitAllNecesary/:form_id',FormController.getFormAllNecesary);
router.post('/sendEvaluation',FormController.sendEvaluation);
router.post('/sendRetroalimentacion/elavuations',FormController.sendRetroalimentation);
router.post('/sendRetroalimentacion/test', authJwt.verifyToken, authJwt.isPanelAdmin, FormController.sendRetroalimentationTest);

module.exports = router;
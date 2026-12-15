const Users = require('./catalogs/user.models');
const Roles = require('./catalogs/roles.models');
const AccessProfile = require('./catalogs/accessProfile.models');
const Positions = require('./catalogs/positions.models');
const Departaments = require('./catalogs/departament.models');
const Yacht = require('./catalogs/yacht.models');
const Company = require('./catalogs/company.models');
const Staff = require('./catalogs/staff.models');
const StaffCompany = require('./catalogs/staffCompany.models');
const Question = require('./operations/surveys/question.models');
const HouseRule = require('./catalogs/houseRule.models');
const Form = require('./operations/surveys/form.models');
// commentcards
const ComentCard = require('./operations/comentCard/comentCard.models');
const ComentCardRespond = require('./operations/comentCard/comentCardRespond.models');
const ComentCardAnswers = require('./operations/comentCard/comentCardAnswers.models');
const ComentCardQuestions = require('./operations/comentCard/comentCardQuestions.models');
const ComentCardYacht = require('./operations/comentCard/cardYacht.models');
const ComentCardQR = require('./operations/comentCard/cardQR.models');
// Invetory Models
const Order = require('./operations/orders/order.models');
const orderItems = require('./operations/orders/orderItems.models');
const Warehouse = require('./catalogs/wareHouse.models');
const Stock = require('./operations/inventory/stock.models');
const Product = require('./operations/inventory/product.models');
const Transaction = require('./operations/inventory/transaction.models');
const Request = require('./operations/yachtRequest/request.models');
const LaundryYacht = require('./operations/yachtRequest/laundryYacht');
const ShippingGuide = require('./operations/shippingGuide/shippingGuide.models');
const shippingGuideItems = require('./operations/shippingGuide/shippingGuideItems.models');
// Manameng Indicators
const Indicator = require('./operations/indicators/indicator.models');
const Tabulation = require('./operations/indicators/tabulation.models');
const Formula = require('./operations/indicators/formula.models');
const Process = require('./operations/indicators/process.models');
const ProcessStaff = require('./operations/indicators/processStaffs.models');
const Impact = require('./operations/indicators/impact.models');
const Levels = require('./operations/indicators/levels.models');
const Strategy = require('./operations/indicators/strategy.models');
const Register = require('./operations/inventory/register.models');
const Consecutivo = require('./catalogs/consecutivo.model');

const Regulation = require('./rrhh/regulation.models');
const StaffReadRegulation = require('./rrhh/readRegulation.models');
const Trading = require('./rrhh/trading.models');
const StaffTradingView = require('./rrhh/staffTradingView.models');
const Format = require('./rrhh/format.models');
const DoctorFormat = require('./rrhh/doctorFormat.models');
const Induction = require('./rrhh/induction.models');
const InductionCompany = require('./rrhh/inductionCompany.models');
const InductionMaterial = require('./rrhh/inductionMaterial.models');
const InductionQuestion = require('./rrhh/inductionQuestion.models');
const InductionOption = require('./rrhh/inductionOption.models');
const InductionProgress = require('./rrhh/inductionProgress.models');
const InductionAttempt = require('./rrhh/inductionAttempt.models');
const HrSurvey = require('./rrhh/hrSurvey.models');
const HrSurveyPosition = require('./rrhh/hrSurveyPosition.models');
const HrSurveyQuestion = require('./rrhh/hrSurveyQuestion.models');
const HrSurveyOption = require('./rrhh/hrSurveyOption.models');
const HrSurveyParticipation = require('./rrhh/hrSurveyParticipation.models');
const HrSurveyResponse = require('./rrhh/hrSurveyResponse.models');
const HrSurveyAnswer = require('./rrhh/hrSurveyAnswer.models');
const ShippingGuideCount = require('./operations/shippingGuide/shippingGuideCount.model');
const ShipmentDates = require('./operations/surveys/shipmentDates.models');
const WeeklyEvaluationSetting = require('./operations/surveys/weeklyEvaluationSetting.models');
const FormRespond = require('./operations/surveys/formRespond.models');
const FormAnswers = require('./operations/surveys/formAnswers.models');
const FormQuestion = require('./operations/surveys/formQuestion.models');
const ProductConfiguration = require('./operations/inventory/productConfiguration');
const RequestItems = require('./operations/yachtRequest/requestItems.models');
const StaffDocumentation = require('./catalogs/staffDocumentation.models');
require('./reports/bonusIncident.models');
require('./catalogs/staffDocumentationHistory.models');
const Documentation = require('./catalogs/documentation.models');
const StockHistory = require('./operations/inventory/stockHistory.models');
const Cruise = require('./bar/cruises.models');
const Passenger = require('./bar/passenger.models');
const ConsumerCard = require('./bar/consumerCard.models');
const ConsumerCardItems = require('./bar/consumerCardItems.models');
const ConsumerCardItemIngredient = require('./bar/consumerCardItemIngredient.models');
const ProductBar = require('./bar/productBar.models');
const CortecyCardItems = require('./bar/cortecyCardItems.models');
const CortecyCard = require('./bar/cortecyCard.models');
const Recipe = require('./bar/recipe.models');
const RecipeDetail = require('./bar/recipeDetail.models');
const YachtEquipment = require('./catalogs/yachtEquipment.models');
const EquipmentHourReading = require('./catalogs/equipmentHourReading.models');
const MaintenanceFault = require('./catalogs/maintenanceFault.models');
const MaintenanceRecordAttachment = require('./catalogs/maintenanceRecordAttachment.models');
const MaintenanceRule = require('./catalogs/maintenanceRule.models');
const MaintenanceRuleAssignment = require('./catalogs/maintenanceRuleAssignment.models');
const MaintenanceRuleMaterial = require('./catalogs/maintenanceRuleMaterial.models');
const MaintenanceRecord = require('./catalogs/maintenanceRecord.models');
const MaintenanceRecordMaterial = require('./catalogs/maintenanceRecordMaterial.models');
const MaintenanceTask = require('./catalogs/maintenanceTask.models');

const initModels = () => {

    //catalogs
    Consecutivo,
        ShippingGuideCount,
        Question,
        HouseRule,
        Trading,
        Format,
        DoctorFormat,
        Impact
    Levels,
        Strategy

    Users.belongsTo(Roles, { as: "user_rol", foreignKey: "role_id" });
    Roles.hasMany(Users, { as: "rol_user", foreignKey: "role_id" });

    Staff.belongsTo(Roles, { as: "rol", foreignKey: "role_id" });

    Users.belongsTo(AccessProfile, { as: "accessProfile", foreignKey: "access_profile_id" });
    Staff.belongsTo(AccessProfile, { as: "accessProfile", foreignKey: "access_profile_id" });
    Roles.hasMany(Staff, { as: "staffs", foreignKey: "role_id" });

    Staff.belongsTo(Positions, { as: "staff_position", foreignKey: "position_id" });
    Positions.hasMany(Staff, { as: "position_staff", foreignKey: "position_id" });

    Staff.belongsTo(Departaments, { as: "staff_departament", foreignKey: "departament_id" });
    Departaments.hasMany(Staff, { as: "departament_staff", foreignKey: "departament_id" });

    Departaments.belongsTo(Staff, { as: "responsible", foreignKey: "responsible_staff_id" });
    Positions.belongsTo(Departaments, { as: "departament", foreignKey: "departament_id" });
    Departaments.hasMany(Positions, { as: "departament_positions", foreignKey: "departament_id" });

    StaffDocumentation.belongsTo(Staff, { as: "staff", foreignKey: "staff_id" });
    StaffDocumentation.belongsTo(Documentation, { as: "document", foreignKey: "document_id" });
    Staff.hasMany(StaffDocumentation, { as: "documentation", foreignKey: "staff_id", onDelete: 'CASCADE', hooks: true });

    StaffCompany.belongsTo(Staff, { as: "staff", foreignKey: "staff_id" });
    StaffCompany.belongsTo(Company, { as: "company", foreignKey: "company_id" });
    ShipmentDates.belongsTo(StaffCompany, { as: "empresa", foreignKey: "staff_company_id" });

    StaffCompany.hasMany(ShipmentDates, { as: "embarques", foreignKey: "staff_company_id", onDelete: 'CASCADE', hooks: true });
    Staff.hasMany(StaffCompany, { as: 'companies', foreignKey: 'staff_id', onDelete: 'CASCADE', hooks: true });
    Company.hasMany(StaffCompany, { as: 'personal', foreignKey: 'company_id', onDelete: 'CASCADE', hooks: true });

    Company.hasOne(Yacht, { foreignKey: 'company_id', as: 'yacht' });
    Yacht.belongsTo(Company, { foreignKey: 'company_id', as: 'company' });

    //rrhh
    Company.hasMany(Regulation, { as: "regulations", foreignKey: "company_id" });
    Regulation.belongsTo(Company, { as: "company", foreignKey: "company_id" });

    Staff.hasMany(StaffReadRegulation, { as: "regulation_reads", foreignKey: "staff_id" });
    StaffReadRegulation.belongsTo(Staff, { as: "staff", foreignKey: "staff_id" });

    Regulation.hasMany(StaffReadRegulation, { as: "reads", foreignKey: "regulation_id" });
    StaffReadRegulation.belongsTo(Regulation, { as: "regulation", foreignKey: "regulation_id" });

    // foreignKey usa el nombre del atributo (tradingId/staffId), no el de la columna:
    // con "trading_id" Sequelize crea un atributo extra con ON DELETE SET NULL que
    // choca con la columna NOT NULL al hacer sync.
    Trading.hasMany(StaffTradingView, { as: "views", foreignKey: "tradingId", onDelete: "CASCADE", hooks: true });
    StaffTradingView.belongsTo(Trading, { as: "trading", foreignKey: "tradingId", onDelete: "CASCADE" });
    StaffTradingView.belongsTo(Staff, { as: "staff", foreignKey: "staffId", onDelete: "CASCADE" });

    //inducciones
    Induction.hasMany(InductionCompany, { as: "companies", foreignKey: "induction_id", onDelete: "CASCADE", hooks: true });
    InductionCompany.belongsTo(Induction, { as: "induction", foreignKey: "induction_id" });
    InductionCompany.belongsTo(Company, { as: "company", foreignKey: "company_id" });
    Company.hasMany(InductionCompany, { as: "inductionCompanies", foreignKey: "company_id" });

    Induction.hasMany(InductionMaterial, { as: "materials", foreignKey: "induction_id", onDelete: "CASCADE", hooks: true });
    InductionMaterial.belongsTo(Induction, { as: "induction", foreignKey: "induction_id" });

    Induction.hasMany(InductionQuestion, { as: "questions", foreignKey: "induction_id", onDelete: "CASCADE", hooks: true });
    InductionQuestion.belongsTo(Induction, { as: "induction", foreignKey: "induction_id" });

    InductionQuestion.hasMany(InductionOption, { as: "options", foreignKey: "question_id", onDelete: "CASCADE", hooks: true });
    InductionOption.belongsTo(InductionQuestion, { as: "question", foreignKey: "question_id" });

    Induction.hasMany(InductionProgress, { as: "progress", foreignKey: "induction_id", onDelete: "CASCADE", hooks: true });
    InductionProgress.belongsTo(Induction, { as: "induction", foreignKey: "induction_id" });
    InductionProgress.belongsTo(Staff, { as: "staff", foreignKey: "staff_id" });
    Staff.hasMany(InductionProgress, { as: "inductionProgress", foreignKey: "staff_id" });

    Induction.hasMany(InductionAttempt, { as: "attempts", foreignKey: "induction_id", onDelete: "CASCADE", hooks: true });
    InductionAttempt.belongsTo(Induction, { as: "induction", foreignKey: "induction_id" });
    InductionAttempt.belongsTo(Staff, { as: "staff", foreignKey: "staff_id" });
    Staff.hasMany(InductionAttempt, { as: "inductionAttempts", foreignKey: "staff_id" });

    // Encuestas RRHH (anónimas: HrSurveyResponse no se asocia con Staff). foreignKey usa el nombre del atributo (no el field) para no duplicar columnas.
    HrSurvey.hasMany(HrSurveyPosition, { as: "positions", foreignKey: "surveyId", onDelete: "CASCADE", hooks: true });
    HrSurveyPosition.belongsTo(HrSurvey, { as: "survey", foreignKey: "surveyId" });
    HrSurveyPosition.belongsTo(Positions, { as: "position", foreignKey: "positionId" });

    HrSurvey.hasMany(HrSurveyQuestion, { as: "questions", foreignKey: "surveyId", onDelete: "CASCADE", hooks: true });
    HrSurveyQuestion.belongsTo(HrSurvey, { as: "survey", foreignKey: "surveyId" });

    HrSurveyQuestion.hasMany(HrSurveyOption, { as: "options", foreignKey: "questionId", onDelete: "CASCADE", hooks: true });
    HrSurveyOption.belongsTo(HrSurveyQuestion, { as: "question", foreignKey: "questionId" });

    HrSurvey.hasMany(HrSurveyParticipation, { as: "participations", foreignKey: "surveyId", onDelete: "CASCADE", hooks: true });
    HrSurveyParticipation.belongsTo(HrSurvey, { as: "survey", foreignKey: "surveyId" });
    HrSurveyParticipation.belongsTo(Staff, { as: "staff", foreignKey: "staffId" });

    HrSurvey.hasMany(HrSurveyResponse, { as: "responses", foreignKey: "surveyId", onDelete: "CASCADE", hooks: true });
    HrSurveyResponse.belongsTo(HrSurvey, { as: "survey", foreignKey: "surveyId" });

    HrSurveyResponse.hasMany(HrSurveyAnswer, { as: "answers", foreignKey: "responseId", onDelete: "CASCADE", hooks: true });
    HrSurveyAnswer.belongsTo(HrSurveyResponse, { as: "response", foreignKey: "responseId" });
    HrSurveyAnswer.belongsTo(HrSurveyQuestion, { as: "question", foreignKey: "questionId" });
    HrSurveyAnswer.belongsTo(HrSurveyOption, { as: "option", foreignKey: "optionId" });

    //coment cards
    ComentCardRespond.hasMany(ComentCardAnswers, { as: 'respuestas', foreignKey: "respuesta_coment_card_id", onDelete: "CASCADE", hooks: true });
    ComentCardAnswers.belongsTo(ComentCardRespond, { as: 'respuesta_formulario', foreignKey: "respuesta_coment_card_id" });

    ComentCardQuestions.hasOne(ComentCardAnswers, { as: 'respuesta', foreignKey: "pregunta_id", onDelete: "CASCADE", hooks: true });
    ComentCardAnswers.belongsTo(ComentCardQuestions, { as: 'pregunta', foreignKey: "pregunta_id" });

    ComentCard.hasMany(ComentCardQuestions, { as: 'preguntas', foreignKey: "coment_card_id", onDelete: "CASCADE", hooks: true });
    ComentCardQuestions.belongsTo(ComentCard, { as: 'coment_card', foreignKey: "coment_card_id" });

    ComentCardYacht.belongsTo(ComentCard, { as: "coment_card", foreignKey: "coment_card_id" });
    ComentCardYacht.belongsTo(Yacht, { as: "yate", foreignKey: "yacht_id" });
    ComentCard.hasMany(ComentCardYacht, { as: 'yates', foreignKey: 'coment_card_id' });

    ComentCardYacht.hasMany(ComentCardQR, { as: 'links_acceso', foreignKey: "coment_card_yacht_id", onDelete: "CASCADE", hooks: true });
    ComentCardQR.belongsTo(ComentCardYacht, { as: 'card_yacht', foreignKey: "coment_card_yacht_id" });

    ComentCardQR.hasMany(ComentCardRespond, { as: 'respuestas_coment_card', foreignKey: 'card_qr_id', onDelete: "CASCADE", hooks: true });
    ComentCardRespond.belongsTo(ComentCardQR, { as: 'coment_card', foreignKey: 'card_qr_id' });

    //Evaluations

    Form.hasMany(FormRespond, { as: 'respuestas', foreignKey: 'form_id', onDelete: "CASCADE", hooks: true });
    FormRespond.belongsTo(Form, { as: 'formulario', foreignKey: 'form_id' });

    FormRespond.hasMany(FormAnswers, { as: 'respuestas', foreignKey: "respuesta_form_id", onDelete: "CASCADE", hooks: true });
    FormAnswers.belongsTo(FormRespond, { as: 'respuesta_formulario', foreignKey: "respuesta_form_id" });

    FormQuestion.hasOne(FormAnswers, { as: 'respuesta', foreignKey: "pregunta_id", onDelete: "CASCADE", hooks: true });
    FormAnswers.belongsTo(FormQuestion, { as: 'pregunta', foreignKey: "pregunta_id" });

    Form.hasMany(FormQuestion, { as: 'preguntas', foreignKey: "form_id", onDelete: "CASCADE", hooks: true });
    FormQuestion.belongsTo(Form, { as: 'formulario', foreignKey: "form_id" });

    Company.hasMany(FormRespond, { as: 'respuestas', foreignKey: 'company_id', onDelete: "CASCADE", hooks: true });
    FormRespond.belongsTo(Company, { as: 'empresa', foreignKey: 'company_id' });

    //INVENTORY RELATIONS
    Yacht.hasOne(Warehouse, { foreignKey: 'yacht_id', as: 'warehouse' });

    Order.belongsTo(Company, { foreignKey: 'company_id', as: 'company' });
    Order.hasMany(orderItems, { foreignKey: 'order_id', as: 'orderItems' });
    orderItems.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });

    ShippingGuide.hasMany(shippingGuideItems, { foreignKey: 'guide_id', as: 'details' });
    shippingGuideItems.belongsTo(ShippingGuide, { foreignKey: 'guide_id', as: 'guide' });

    Order.belongsTo(Staff, { foreignKey: 'user_id', as: 'responsible' });
    Staff.hasMany(Order, { foreignKey: 'user_id', as: 'orders' });

    //WAREHOUSE
    Warehouse.belongsTo(Yacht, { foreignKey: 'yacht_id', as: 'yacht' });
    Company.hasMany(Order, { foreignKey: 'company_id', as: 'orders' });

    Staff.hasMany(Transaction, { foreignKey: 'user_id', as: 'transactions' });
    Warehouse.hasMany(Transaction, { foreignKey: 'warehouse_from_id', as: 'outgoingTransactions' });// Bodega de origen
    Transaction.belongsTo(Warehouse, { foreignKey: 'warehouse_from_id', as: 'warehouseFrom' });

    Warehouse.hasMany(Transaction, { foreignKey: 'warehouse_to_id', as: 'incomingTransactions' }); // Bodega de destino
    Transaction.belongsTo(Warehouse, { foreignKey: 'warehouse_to_id', as: 'warehouseTo' });

    Warehouse.hasMany(Stock, { foreignKey: 'warehouse_id', as: 'stocks' });
    Stock.belongsTo(Warehouse, { foreignKey: 'warehouse_id', as: 'warehouse' });

    Product.hasMany(Stock, { foreignKey: 'product_id', as: 'stocks' });
    Stock.belongsTo(Product, { foreignKey: 'product_id', as: 'product' });

    Company.hasMany(Stock, { foreignKey: 'company_id', as: 'stocks' });
    Stock.belongsTo(Company, { foreignKey: 'company_id', as: 'company' });

    Stock.hasMany(StockHistory, { foreignKey: 'stock_id', as: 'historial' });
    StockHistory.belongsTo(Stock, { foreignKey: 'stock_id', as: 'stock' });

    Product.hasMany(Transaction, { foreignKey: 'product_id', as: 'transactions' });
    Transaction.belongsTo(Product, { foreignKey: 'product_id', as: 'product' });
    Transaction.belongsTo(Staff, { foreignKey: 'user_id', as: 'responsible' });

    Register.hasMany(Transaction, { foreignKey: 'register_id', as: 'transactiones' });
    Transaction.belongsTo(Register, { foreignKey: 'register_id', as: 'registro' });

    Company.hasMany(Register, { foreignKey: 'company_id', as: 'registros' });
    Register.belongsTo(Company, { foreignKey: 'company_id', as: 'empresa' });

    Staff.hasMany(Register, { foreignKey: 'user_id', as: 'registros' });
    Register.belongsTo(Staff, { foreignKey: 'user_id', as: 'responsable' });
    Register.belongsTo(Staff, { foreignKey: 'received_by', as: 'receptor' });
    Register.belongsTo(Staff, { foreignKey: 'resolved_by', as: 'resolutor' });
    Register.belongsTo(Order, { foreignKey: 'order_id', as: 'pedido' });

    Product.hasMany(ProductConfiguration, { as: 'configurations', foreignKey: 'product_id', onDelete: "CASCADE", hooks: true });
    ProductConfiguration.belongsTo(Product, { as: "product", foreignKey: "product_id" });

    LaundryYacht.belongsTo(Product, { as: "product", foreignKey: "product_id" });
    LaundryYacht.belongsTo(Warehouse, { as: "warehose", foreignKey: "warehouse_id" });
    Product.hasMany(LaundryYacht, { as: 'wineries', foreignKey: 'product_id' });

    Warehouse.hasMany(Request, { foreignKey: 'warehouse_id', as: 'requests' });
    Request.belongsTo(Warehouse, { foreignKey: 'warehouse_id', as: 'warehouse' });

    Request.hasMany(RequestItems, { foreignKey: 'request_id', as: 'requestItems' });
    RequestItems.belongsTo(Request, { foreignKey: 'request_id', as: 'request' });

    Request.belongsTo(Staff, { foreignKey: 'user_id', as: 'responsible' });
    Staff.hasMany(Request, { foreignKey: 'user_id', as: 'request' });
    RequestItems.belongsTo(ProductConfiguration, { foreignKey: 'configuration_id', as: 'configuracion' });

    // INDICATOR
    Process.hasMany(Indicator, { as: "indicadores", foreignKey: "departament_id" });
    Indicator.belongsTo(Process, { as: "departament", foreignKey: "departament_id" });

    Formula.hasMany(Indicator, { as: "indicator", foreignKey: "formula_id" });
    Indicator.belongsTo(Formula, { as: "formula_indicator", foreignKey: "formula_id" });

    Indicator.hasMany(Tabulation, { as: "tabulations", foreignKey: "indicator_id" });
    Tabulation.belongsTo(Indicator, { as: "indicator", foreignKey: "indicator_id" });

    Departaments.hasOne(Process, { foreignKey: 'departament_id', as: 'proceso' });
    Process.belongsTo(Departaments, { foreignKey: 'departament_id', as: 'departamento' });

    Process.hasMany(ProcessStaff, { as: "processStaff", foreignKey: "process_id" });
    ProcessStaff.belongsTo(Process, { as: "process", foreignKey: "process_id" });
    ProcessStaff.belongsTo(Staff, { as: "staffs", foreignKey: "staff_id" });

    //CRUISE-BAR
    Cruise.belongsTo(Yacht, { as: 'yacht', foreignKey: 'yacht_id', });
    Yacht.hasMany(Cruise, { as: 'cruises', foreignKey: 'yacht_id', onDelete: 'CASCADE', hooks: true });

    Passenger.belongsTo(Cruise, { as: 'cruise', foreignKey: 'cruise_id', });
    Cruise.hasMany(Passenger, { as: 'passengers', foreignKey: 'cruise_id', onDelete: 'CASCADE', hooks: true });

    ConsumerCard.belongsTo(Passenger, { as: 'passenger', foreignKey: 'passenger_id', onDelete: 'CASCADE', hooks: true });
    Passenger.hasOne(ConsumerCard, { as: 'consumer_card', foreignKey: 'passenger_id' });

    // BAR
    ProductBar.belongsTo(Product, { as: 'product', foreignKey: "productId" });

    // RECETAS
    ProductBar.hasOne(Recipe, { as: 'recipe', foreignKey: "productBarId" });
    Recipe.belongsTo(ProductBar);

    Recipe.hasMany(RecipeDetail, { as: 'recipe_details', foreignKey: "recipeId" });
    RecipeDetail.belongsTo(Recipe);

    RecipeDetail.belongsTo(Product, { as: 'recipe_product', foreignKey: "productId" });

    //CONSUMOS
    ConsumerCard.hasMany(ConsumerCardItems, { as: 'items', foreignKey: 'consumer_card_id' });
    ConsumerCardItems.belongsTo(ConsumerCard, { as: 'consumer_card', foreignKey: 'consumer_card_id', onDelete: 'CASCADE' });

    ConsumerCardItems.belongsTo(ProductBar, { as: 'product', foreignKey: 'product_id', });

    ConsumerCardItems.hasMany(ConsumerCardItemIngredient, { as: 'ingredients', foreignKey: 'consumerCardItemId', onDelete: 'CASCADE', hooks: true });
    ConsumerCardItemIngredient.belongsTo(ConsumerCardItems, { as: 'item', foreignKey: 'consumerCardItemId' });
    ConsumerCardItemIngredient.belongsTo(Product, { as: 'product', foreignKey: 'productId' });

    CortecyCard.belongsTo(Cruise, { as: 'cruise', foreignKey: 'cruise_id', });
    Cruise.hasMany(CortecyCard, { as: 'cortecy_cards', foreignKey: 'cruise_id', onDelete: 'CASCADE', hooks: true });

    CortecyCardItems.belongsTo(CortecyCard, { as: 'cortecy_card', foreignKey: 'cortecy_card_id', onDelete: 'CASCADE' });
    CortecyCard.hasMany(CortecyCardItems, { as: 'items', foreignKey: 'cortecy_card_id' });

    CortecyCardItems.belongsTo(ProductBar, { as: 'product', foreignKey: 'product_id', });

    // MAINTENANCE DOMAIN
    YachtEquipment.belongsTo(Yacht, { as: 'yacht', foreignKey: 'yacht_id' });
    Yacht.hasMany(YachtEquipment, { as: 'equipment', foreignKey: 'yacht_id', onDelete: 'CASCADE', hooks: true });

    EquipmentHourReading.belongsTo(YachtEquipment, { as: 'equipment', foreignKey: 'equipment_id' });
    YachtEquipment.hasMany(EquipmentHourReading, { as: 'hourReadings', foreignKey: 'equipment_id', onDelete: 'CASCADE', hooks: true });

    MaintenanceRuleAssignment.belongsTo(YachtEquipment, { as: 'equipment', foreignKey: 'equipment_id' });
    YachtEquipment.hasMany(MaintenanceRuleAssignment, { as: 'ruleAssignments', foreignKey: 'equipment_id', onDelete: 'CASCADE', hooks: true });

    MaintenanceRuleAssignment.belongsTo(MaintenanceRule, { as: 'rule', foreignKey: 'rule_id' });
    MaintenanceRule.hasMany(MaintenanceRuleAssignment, { as: 'assignments', foreignKey: 'rule_id', onDelete: 'CASCADE', hooks: true });

    MaintenanceRuleMaterial.belongsTo(MaintenanceRule, { as: 'rule', foreignKey: 'rule_id' });
    MaintenanceRule.hasMany(MaintenanceRuleMaterial, { as: 'recommendedMaterials', foreignKey: 'rule_id', onDelete: 'CASCADE', hooks: true });
    MaintenanceRuleMaterial.belongsTo(Product, { as: 'product', foreignKey: 'product_id' });

    MaintenanceRecord.belongsTo(YachtEquipment, { as: 'equipment', foreignKey: 'equipment_id' });
    YachtEquipment.hasMany(MaintenanceRecord, { as: 'records', foreignKey: 'equipment_id' });
    MaintenanceRecord.belongsTo(Yacht, { as: 'yacht', foreignKey: 'yacht_id' });
    MaintenanceRecord.belongsTo(MaintenanceRule, { as: 'rule', foreignKey: 'rule_id' });
    MaintenanceRule.hasMany(MaintenanceRecord, { as: 'records', foreignKey: 'rule_id' });

    MaintenanceRecordMaterial.belongsTo(MaintenanceRecord, { as: 'record', foreignKey: 'record_id' });
    MaintenanceRecord.hasMany(MaintenanceRecordMaterial, { as: 'materials', foreignKey: 'record_id', onDelete: 'CASCADE', hooks: true });
    MaintenanceRecordMaterial.belongsTo(Product, { as: 'product', foreignKey: 'product_id' });

    MaintenanceFault.belongsTo(YachtEquipment, { as: 'equipment', foreignKey: 'equipment_id' });
    YachtEquipment.hasMany(MaintenanceFault, { as: 'faults', foreignKey: 'equipment_id', onDelete: 'CASCADE', hooks: true });
    MaintenanceFault.belongsTo(MaintenanceRecord, { as: 'record', foreignKey: 'record_id' });
    MaintenanceRecord.hasOne(MaintenanceFault, { as: 'fault', foreignKey: 'record_id' });
    MaintenanceRecordAttachment.belongsTo(MaintenanceRecord, { as: 'record', foreignKey: 'record_id' });
    MaintenanceRecord.hasMany(MaintenanceRecordAttachment, { as: 'attachments', foreignKey: 'record_id', onDelete: 'CASCADE', hooks: true });
    MaintenanceTask.belongsTo(MaintenanceRuleAssignment, { as: 'assignment', foreignKey: 'assignment_id' });
    MaintenanceRuleAssignment.hasMany(MaintenanceTask, { as: 'tasks', foreignKey: 'assignment_id', onDelete: 'CASCADE', hooks: true });
    MaintenanceTask.belongsTo(YachtEquipment, { as: 'equipment', foreignKey: 'equipment_id' });
    YachtEquipment.hasMany(MaintenanceTask, { as: 'tasks', foreignKey: 'equipment_id', onDelete: 'CASCADE', hooks: true });
    MaintenanceTask.belongsTo(MaintenanceRule, { as: 'rule', foreignKey: 'rule_id' });
    MaintenanceTask.belongsTo(MaintenanceRecord, { as: 'record', foreignKey: 'record_id' });

    WeeklyEvaluationSetting.belongsTo(Company, { as: 'company', foreignKey: 'company_id' });
}

module.exports = initModels;
export const SURVEY_AUDIENCE_OPTIONS = [
  { value: 'all', label: 'الجميع (الأسر، الطلاب، المعلمون، الكادر والإدارة)' },
  { value: 'internal', label: 'المعلمون والكادر والإدارة فقط' },
  { value: 'parent', label: 'أولياء الأمور فقط' },
  { value: 'student', label: 'الطلاب فقط' },
  { value: 'teacher', label: 'المعلمون فقط' },
  { value: 'staff', label: 'الكادر الإداري والإشرافي فقط' },
  { value: 'admin', label: 'الإدارة المدرسية فقط' }
];

export const SURVEY_AUDIENCE_LABELS = Object.fromEntries(
  SURVEY_AUDIENCE_OPTIONS.map((o) => [o.value, o.label])
);

export const SURVEY_ROLE_LABELS = {
  parent: 'ولي أمر',
  student: 'طالب',
  teacher: 'معلم',
  staff: 'كادر إداري',
  supervisor: 'مشرف تربوي',
  admin: 'إدارة المدرسة',
  superadmin: 'إدارة المدرسة'
};

export function normalizeSurveyRole(userRole) {
  if (userRole === 'student') return 'student';
  if (userRole === 'teacher') return 'teacher';
  if (userRole === 'staff' || userRole === 'supervisor') return 'staff';
  if (userRole === 'admin' || userRole === 'superadmin') return 'admin';
  return 'parent';
}

export function isQuestionVisibleForRole(question, userRole) {
  if (!question || question.enabled === false) return false;
  const role = normalizeSurveyRole(userRole);
  const target = question.targetAudience || 'all';
  if (target === 'all') return true;
  if (target === 'internal') return role === 'teacher' || role === 'staff' || role === 'admin';
  return target === role;
}

export const DEFAULT_SURVEY_CONFIG = {
  surveyId: 'default',
  title: 'استبيان قياس الرضا والتميز المدرسي',
  description: 'نرحب بمشاركتكم الكريمة في استبيان التميز المدرسي للمدارس المتقدمة؛ آراء أولياء الأمور والطلاب والمعلمين والكادر والإدارة ركيزة أساسية لتطوير العملية التعليمية والبيئة المدرسية.',
  isOpen: true,
  questions: [
    {
      id: 'q_teaching_quality',
      text: 'ما مدى رضاك عن جودة التعليم وطرق التدريس والتفاعل داخل الفصول الدراسية؟',
      type: 'rating',
      targetAudience: 'all',
      required: true,
      enabled: true,
      options: []
    },
    {
      id: 'q_school_env',
      text: 'ما تقييمك للبيئة المدرسية والنظافة وتوافر وسائل الأمن والسلامة والمرافق؟',
      type: 'rating',
      targetAudience: 'all',
      required: true,
      enabled: true,
      options: []
    },
    {
      id: 'q_family_comm',
      text: 'ما مدى رضاك عن سرعة وفعالية تواصل المدرسة مع الأسرة وإشراك ولي الأمر في متابعة مستوى الطالب؟',
      type: 'rating',
      targetAudience: 'parent',
      required: true,
      enabled: true,
      options: []
    },
    {
      id: 'q_student_support',
      text: 'هل تشعر أن المدرسة تدعم الطلاب وتوفر توجيهاً إرشادياً وتجاوباً سريعاً مع الاستفسارات؟',
      type: 'rating',
      targetAudience: 'student',
      required: true,
      enabled: true,
      options: []
    },
    {
      id: 'q_teacher_support',
      text: 'ما مدى رضاك عن توفر الوسائل التعليمية والتقنية وبرامج التطوير المهني داخل المدرسة؟',
      type: 'rating',
      targetAudience: 'teacher',
      required: true,
      enabled: true,
      options: []
    },
    {
      id: 'q_staff_workflow',
      text: 'ما مدى رضاك عن وضوح الإجراءات الإدارية وسرعة إنجاز المعاملات والتنسيق اليومي؟',
      type: 'rating',
      targetAudience: 'staff',
      required: true,
      enabled: true,
      options: []
    },
    {
      id: 'q_admin_excellence',
      text: 'ما تقييمك لمستوى تفاعل منسوبي المدرسة وأولياء الأمور مع مبادرات وخطط التميز المدرسي؟',
      type: 'rating',
      targetAudience: 'admin',
      required: true,
      enabled: true,
      options: []
    },
    {
      id: 'q_internal_work_env',
      text: 'ما تقييمك لبيئة العمل المؤسسية وروح التعاون بين المعلمين والكادر والإدارة المدرسية؟',
      type: 'rating',
      targetAudience: 'internal',
      required: true,
      enabled: true,
      options: []
    },
    {
      id: 'q_activities',
      text: 'ما تقييمك لتنوع الأنشطة اللاصفية وبرامج تنمية المهارات والمواهب؟',
      type: 'rating',
      targetAudience: 'all',
      required: true,
      enabled: true,
      options: []
    },
    {
      id: 'q_recommendation',
      text: 'هل ترى أن المدرسة بيئة جاذبة ومحفزة للتعلم والإبداع؟',
      type: 'choice',
      targetAudience: 'all',
      required: true,
      enabled: true,
      options: ['نعم وبدرجة كبيرة', 'نعم', 'إلى حد ما', 'تحتاج إلى تطوير']
    },
    {
      id: 'q_suggestions',
      text: 'ما أبرز مقترحاتك أو مبادراتك لتطوير المدرسة وتعزيز التميز المدرسي؟',
      type: 'text',
      targetAudience: 'all',
      required: false,
      enabled: true,
      options: []
    }
  ]
};

export function normalizeSurveyConfig(rawConfig) {
  if (!rawConfig || !Array.isArray(rawConfig.questions)) {
    return { surveyId: 'default', ...DEFAULT_SURVEY_CONFIG };
  }
  return {
    surveyId: rawConfig.surveyId || 'default',
    title: rawConfig.title || DEFAULT_SURVEY_CONFIG.title,
    description: rawConfig.description ?? DEFAULT_SURVEY_CONFIG.description,
    isOpen: rawConfig.isOpen !== false,
    questions: rawConfig.questions
  };
}

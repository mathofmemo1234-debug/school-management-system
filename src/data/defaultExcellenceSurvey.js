export const DEFAULT_SURVEY_CONFIG = {
  title: 'استبيان قياس الرضا والتميز المدرسي',
  description: 'نرحب بمشاركتكم الكريمة في استبيان التميز المدرسي للمدارس المتقدمة؛ آراؤكم ومقترحاتكم ركيزة أساسية لتطوير العملية التعليمية والبيئة المدرسية.',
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
    return { ...DEFAULT_SURVEY_CONFIG };
  }
  return {
    title: rawConfig.title || DEFAULT_SURVEY_CONFIG.title,
    description: rawConfig.description ?? DEFAULT_SURVEY_CONFIG.description,
    isOpen: rawConfig.isOpen !== false,
    questions: rawConfig.questions
  };
}

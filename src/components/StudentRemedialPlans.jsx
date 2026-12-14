import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { db } from '../firebase';
import {
  collection,
  query,
  where,
  onSnapshot,
  setDoc,
  doc
} from 'firebase/firestore';
import {
  ClipboardCheck,
  Search,
  Save,
  Printer,
  Plus,
  Trash2,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Clock,
  GraduationCap,
  Upload,
  FileText,
  X
} from 'lucide-react';
import {
  uploadFileToFirestore,
  downloadFile,
  readFileAsDataUrl,
  createImageThumbnail
} from '../utils/fileStorageService';

const DEFAULT_FOCUS_AREAS = [
  'المهارات القرائية والكتابية والفهم القرائي',
  'المهارات الأساسية في الرياضيات والحساب',
  'المفاهيم العلمية والتفكير الناقد',
  'مهارات اللغة الإنجليزية الأساسية',
  'مهارات الاستذكار وتنظيم الوقت',
  'الدافعية والمشاركة الصفية والانضباط'
];

const createDefaultPlan = (student) => ({
  status: 'in_progress', // 'in_progress' | 'improved' | 'completed'
  academicYear: '1447 - 1448 هـ',
  strengths:
    'يمتلك الطالب قابلية جيدة للتعلم والمشاركة الإيجابية عند التحفيز والتشجيع المستمر، مع قدرة على الاستجابة للتوجيه المباشر.',
  focusAreas: ['المهارات القرائية والكتابية والفهم القرائي', 'مهارات الاستذكار وتنظيم الوقت'],
  generalDiagnosis:
    'بناءً على الملاحظة الصفية والمتابعة التربوية، يحتاج الطالب إلى دعم مركز في المهارات الأساسية وتدريب إضافي متدرج لرفع مستوى الإتقان والثقة بالنفس.',
  generalGoals:
    '1. معالجة الفجوات المهارية الأساسية تدريجياً خلال الفصل الدراسي.\n2. تنمية مهارات الفهم والتطبيق العملي والاستذكار المنظم.\n3. إشراك الأسرة في المتابعة المنزلية الأسبوعية لقياس التحسن المستمر.',
  actions: [
    {
      id: 'act_1',
      skill: 'المهارات القرائية والكتابية',
      procedure: 'تخصيص أوراق عمل متدرجة وجلسات قراءة موجهة أسبوعياً',
      timeline: '4 أسابيع (حصتان أسبوعياً)',
      responsible: 'معلم المادة',
      progress: 'قيد التنفيذ'
    },
    {
      id: 'act_2',
      skill: 'المهارات الرياضية الأساسية',
      procedure: 'تدريبات تطبيقية مبسطة وحل مسائل يومية قصيرة مع تغذية راجعة فورية',
      timeline: '4 أسابيع',
      responsible: 'معلم الرياضيات',
      progress: 'قيد التنفيذ'
    },
    {
      id: 'act_3',
      skill: 'المتابعة المنزلية وتنظيم الوقت',
      procedure: 'إعداد جدول استذكار يومي مبسط ومتابعة إنجازه بالتواصل مع ولي الأمر',
      timeline: 'مستمر طوال الفصل',
      responsible: 'الموجه الطلابي وولي الأمر',
      progress: 'مفعّل'
    }
  ],
  followUpNotes:
    'يتم تقويم مستوى التحسن كل أسبوعين من خلال الملاحظة المباشرة والتدريبات التطبيقية، وتحديث الخطة وفق استجابة الطالب وتقدمه.',
  parentRecommendations:
    'تخصيص وقت هادئ للمراجعة اليومية (20 - 30 دقيقة) وتشجيع الطالب على القراءة والتدرب العملي والتواصل الدوري مع المدرسة.',
  attachments: [],
  studentName: student?.name || '',
  studentClass: student?.class || student?.className || ''
});

const STATUS_BADGES = {
  in_progress: { label: 'قيد التنفيذ والمتابعة', bg: 'rgba(245, 158, 11, 0.14)', color: '#b45309', border: 'rgba(245, 158, 11, 0.35)' },
  improved: { label: 'ملحوظ التحسن', bg: 'rgba(59, 130, 246, 0.12)', color: '#1d4ed8', border: 'rgba(59, 130, 246, 0.35)' },
  completed: { label: 'مكتملة — تم إتقان المهارات', bg: 'rgba(22, 163, 74, 0.14)', color: '#15803d', border: 'rgba(22, 163, 74, 0.35)' }
};

export default function StudentRemedialPlans({
  schoolId = 'default_school_1',
  schoolName = 'المدارس المتقدمة للتعلم الذكي',
  userData = {},
  userRole = 'admin',
  initialStudent = null,
  readOnly = false
}) {
  const isStaffOrAdmin = ['admin', 'superadmin', 'teacher', 'staff', 'supervisor'].includes(userRole);
  const isStudentSelf = userRole === 'student';
  const isParentView = userRole === 'parent';

  const [studentsList, setStudentsList] = useState([]);
  const [plansMap, setPlansMap] = useState({});
  const [selectedStudent, setSelectedStudent] = useState(() => {
    if (initialStudent) return initialStudent;
    if (isStudentSelf) {
      return {
        id: userData?.id || userData?.nationalId,
        nationalId: String(userData?.nationalId || userData?.id || ''),
        name: userData?.name || 'طالب',
        class: userData?.class || userData?.className || ''
      };
    }
    if (isParentView && userData?.studentNationalId) {
      return {
        id: userData.studentNationalId,
        nationalId: String(userData.studentNationalId),
        name: userData.studentName || `طالب (${userData.studentNationalId})`,
        class: userData.studentClass || ''
      };
    }
    return null;
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [planForm, setPlanForm] = useState(() => createDefaultPlan(selectedStudent));
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [showPrintModal, setShowPrintModal] = useState(false);

  // Sync initialStudent if passed externally
  useEffect(() => {
    if (initialStudent) {
      setSelectedStudent(initialStudent);
    }
  }, [initialStudent]);

  // Load students list for staff/admin
  useEffect(() => {
    if (!isStaffOrAdmin || !schoolId || schoolId === 'ALL') return;
    const q = query(collection(db, 'students'), where('schoolId', '==', schoolId));
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
      setStudentsList(list);
    });
    return () => unsub();
  }, [isStaffOrAdmin, schoolId]);

  // Load all remedial plans for schoolId
  useEffect(() => {
    if (!schoolId || schoolId === 'ALL') return;
    const q = query(collection(db, 'student_remedial_plans'), where('schoolId', '==', schoolId));
    const unsub = onSnapshot(q, (snap) => {
      const map = {};
      snap.forEach((d) => {
        const data = { id: d.id, ...d.data() };
        const key = String(data.studentNationalId || data.studentId || '').trim();
        if (key) map[key] = data;
      });
      setPlansMap(map);
    });
    return () => unsub();
  }, [schoolId]);

  // Populate form when selectedStudent or plansMap changes
  useEffect(() => {
    if (!selectedStudent) return;
    const nid = String(selectedStudent.nationalId || selectedStudent.id || '').trim();
    const existing = plansMap[nid];
    if (existing) {
      setPlanForm({
        ...createDefaultPlan(selectedStudent),
        ...existing,
        actions: Array.isArray(existing.actions) ? existing.actions : createDefaultPlan(selectedStudent).actions,
        focusAreas: Array.isArray(existing.focusAreas) ? existing.focusAreas : [],
        attachments: Array.isArray(existing.attachments) ? existing.attachments : []
      });
    } else {
      setPlanForm(createDefaultPlan(selectedStudent));
    }
    setSaveMessage('');
  }, [selectedStudent, plansMap]);

  const classOptions = useMemo(() => {
    return Array.from(new Set(studentsList.map((s) => s.class || s.className).filter(Boolean)));
  }, [studentsList]);

  const filteredStudents = useMemo(() => {
    return studentsList.filter((s) => {
      const cls = s.class || s.className || '';
      if (classFilter && cls !== classFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          String(s.name || '').toLowerCase().includes(q) ||
          String(s.nationalId || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [studentsList, classFilter, searchQuery]);

  const canEdit = !readOnly && isStaffOrAdmin;

  const toggleFocusArea = (area) => {
    if (!canEdit) return;
    setPlanForm((prev) => {
      const exists = (prev.focusAreas || []).includes(area);
      return {
        ...prev,
        focusAreas: exists
          ? prev.focusAreas.filter((a) => a !== area)
          : [...(prev.focusAreas || []), area]
      };
    });
  };

  const handleActionChange = (idx, field, val) => {
    setPlanForm((prev) => ({
      ...prev,
      actions: prev.actions.map((row, i) => (i === idx ? { ...row, [field]: val } : row))
    }));
  };

  const addActionRow = () => {
    setPlanForm((prev) => ({
      ...prev,
      actions: [
        ...(prev.actions || []),
        {
          id: `act_${Date.now()}`,
          skill: '',
          procedure: '',
          timeline: '',
          responsible: userData?.name || 'معلم المادة',
          progress: 'قيد التنفيذ'
        }
      ]
    }));
  };

  const removeActionRow = (idx) => {
    setPlanForm((prev) => ({
      ...prev,
      actions: prev.actions.filter((_, i) => i !== idx)
    }));
  };

  const handleUploadAttachments = async (e) => {
    const selected = Array.from(e.target.files || []);
    if (selected.length === 0) return;

    setIsUploading(true);
    try {
      const uploaded = [];
      for (let i = 0; i < selected.length; i++) {
        const file = selected[i];
        const isImg = file.type.startsWith('image/');
        const res = await uploadFileToFirestore(file, {
          category: 'remedial_plans',
          metadata: {
            schoolId,
            studentNationalId: selectedStudent?.nationalId || ''
          }
        });
        let thumb = '';
        if (isImg) {
          thumb =
            res.dataUrl && res.dataUrl.length < 180000
              ? res.dataUrl
              : await createImageThumbnail(res.dataUrl || (await readFileAsDataUrl(file)), 960, 0.78);
        }
        uploaded.push({
          id: res.fileId || `att_${Date.now()}_${i}`,
          fileName: file.name,
          fileUrl: res.url,
          fileData: thumb,
          fileType: isImg ? 'image' : file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'document'
        });
      }
      setPlanForm((prev) => ({
        ...prev,
        attachments: [...(prev.attachments || []), ...uploaded]
      }));
    } catch (err) {
      console.error(err);
      alert('تعذر رفع المرفقات.');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleSavePlan = async (e) => {
    e.preventDefault();
    if (!selectedStudent || !canEdit) return;
    setIsSaving(true);
    setSaveMessage('');
    const nid = String(selectedStudent.nationalId || selectedStudent.id || '').trim();
    const docId = `${schoolId}_${nid}`;
    const nowIso = new Date().toISOString();

    try {
      await setDoc(
        doc(db, 'student_remedial_plans', docId),
        {
          id: docId,
          schoolId,
          studentId: selectedStudent.id || nid,
          studentNationalId: nid,
          studentName: selectedStudent.name || '',
          studentClass: selectedStudent.class || selectedStudent.className || '',
          ...planForm,
          updatedBy: userData?.name || 'إدارة المدرسة',
          updatedByRole: userRole,
          updatedAt: nowIso
        },
        { merge: true }
      );
      setSaveMessage('تم حفظ وتحديث الخطة العلاجية للطالب بنجاح!');
      setTimeout(() => setSaveMessage(''), 4000);
    } catch (err) {
      console.error('Error saving remedial plan:', err);
      alert('حدث خطأ أثناء حفظ الخطة العلاجية.');
    } finally {
      setIsSaving(false);
    }
  };

  // Directory View for Staff / Admin
  if (isStaffOrAdmin && !selectedStudent) {
    const savedCount = Object.keys(plansMap).length;
    return (
      <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div
          className="glass-panel"
          style={{
            padding: '24px 28px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '50px',
                height: '50px',
                borderRadius: '14px',
                background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <ClipboardCheck size={26} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.35rem', color: 'var(--color-primary-dark)' }}>
                الخطط العلاجية للطلاب
              </h2>
              <p style={{ margin: '3px 0 0 0', fontSize: '0.88rem', color: '#64748b' }}>
                {schoolName} • إعداد وتحديث وطباعة الخطة العلاجية العامة لكل طالب ({savedCount} خطة محفوظة من {studentsList.length} طالب)
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم الطالب أو الهوية..."
                style={{
                  padding: '9px 36px 9px 12px',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  minWidth: '230px',
                  fontSize: '0.88rem'
                }}
              />
              <Search size={16} color="#64748b" style={{ position: 'absolute', right: '11px', top: '11px' }} />
            </div>

            {classOptions.length > 0 && (
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                style={{
                  padding: '9px 12px',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  fontFamily: 'inherit',
                  fontSize: '0.88rem'
                }}
              >
                <option value="">كافة الفصول ({studentsList.length})</option>
                {classOptions.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        {filteredStudents.length === 0 ? (
          <div className="glass-panel" style={{ padding: '44px', textAlign: 'center', color: '#64748b' }}>
            لا يوجد طلاب مضافون حالياً في هذه المدرسة. يمكنك إضافة الطلاب من تبويب «المعلمون والكادر والطلاب ← إدارة الطلاب».
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '14px' }}>
            {filteredStudents.map((stu) => {
              const stuKey = String(stu.nationalId || stu.id || '').trim();
              const existingPlan = plansMap[stuKey];
              const badge = existingPlan
                ? STATUS_BADGES[existingPlan.status] || STATUS_BADGES.in_progress
                : null;

              return (
                <div
                  key={stu.id}
                  className="glass-panel"
                  style={{
                    padding: '18px 20px',
                    background: '#fff',
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                    justifyContent: 'space-between'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '6px' }}>
                      <strong style={{ fontSize: '1rem', color: 'var(--color-primary-dark)' }}>
                        {stu.name}
                      </strong>
                      {badge ? (
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 9px', borderRadius: '999px', background: badge.bg, color: badge.color, border: `1px solid ${badge.border}` }}>
                          {badge.label}
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 9px', borderRadius: '999px', background: '#f1f5f9', color: '#64748b' }}>
                          جاهزة للإعداد
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                      الصف: <strong>{stu.class || stu.className || 'غير محدد'}</strong> • الهوية: <span dir="ltr">{stu.nationalId}</span>
                    </div>
                    {existingPlan?.updatedAt && (
                      <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: '4px' }}>
                        آخر تحديث: {new Date(existingPlan.updatedAt).toLocaleDateString('ar-SA')} ({existingPlan.updatedBy || ''})
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedStudent(stu)}
                    className="btn btn-primary btn-sm"
                    style={{ width: '100%' }}
                  >
                    <ClipboardCheck size={16} />
                    <span>{existingPlan ? 'عرض وتحرير الخطة العلاجية' : 'إعداد الخطة العلاجية'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (!selectedStudent) {
    return (
      <div className="glass-panel" style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
        لا يوجد طالب مرتبط بهذا الحساب لعرض خطته العلاجية.
      </div>
    );
  }

  const activeNid = String(selectedStudent.nationalId || selectedStudent.id || '').trim();
  const hasSavedPlan = Boolean(plansMap[activeNid]);
  const statusBadge = STATUS_BADGES[planForm.status] || STATUS_BADGES.in_progress;

  // For Student/Parent when no plan has been saved yet by teacher/admin
  if (!canEdit && !hasSavedPlan) {
    return (
      <div className="glass-panel" style={{ padding: '38px 24px', textAlign: 'center', background: '#fff' }}>
        <ClipboardCheck size={44} color="var(--color-primary)" style={{ marginBottom: '12px' }} />
        <h3 style={{ margin: '0 0 8px 0', color: 'var(--color-primary-dark)' }}>
          الخطة العلاجية للطالب — {selectedStudent.name}
        </h3>
        <p style={{ margin: 0, color: '#64748b', fontSize: '0.95rem' }}>
          لم يتم إدراج خطة علاجية مخصصة لهذا الطالب من قِبل المدرسة حتى الآن.
        </p>
      </div>
    );
  }

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div
        className="glass-panel"
        style={{
          padding: '22px 26px',
          background: 'rgba(255,255,255,0.92)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '14px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          {isStaffOrAdmin && (
            <button
              type="button"
              onClick={() => setSelectedStudent(null)}
              className="btn btn-secondary btn-sm"
            >
              <ArrowRight size={16} />
              <span>قائمة الطلاب</span>
            </button>
          )}
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <GraduationCap size={25} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.3rem', color: 'var(--color-primary-dark)' }}>
              الخطة العلاجية للطالب — {selectedStudent.name}
            </h2>
            <p style={{ margin: '3px 0 0 0', fontSize: '0.86rem', color: '#64748b' }}>
              {schoolName} • الصف: <strong>{selectedStudent.class || selectedStudent.className || '—'}</strong> • الهوية: <span dir="ltr">{activeNid}</span>
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 700, padding: '5px 12px', borderRadius: '999px', background: statusBadge.bg, color: statusBadge.color, border: `1px solid ${statusBadge.border}` }}>
            {statusBadge.label}
          </span>

          {canEdit && (
            <button
              type="button"
              onClick={() => setPlanForm(createDefaultPlan(selectedStudent))}
              className="btn btn-secondary btn-sm"
              title="استعادة القالب النموذجي للخطة العلاجية"
            >
              <Sparkles size={15} />
              <span>استيراد قالب نموذجي</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowPrintModal(true)}
            className="btn btn-primary btn-sm"
          >
            <Printer size={16} />
            <span>معاينة وطباعة الخطة</span>
          </button>
        </div>
      </div>

      {saveMessage && (
        <div
          style={{
            background: 'rgba(56, 161, 105, 0.14)',
            border: '1px solid #16a34a',
            color: '#15803d',
            padding: '12px 16px',
            borderRadius: '12px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <CheckCircle2 size={18} />
          <span>{saveMessage}</span>
        </div>
      )}

      {/* Editable Form */}
      <form onSubmit={handleSavePlan} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <fieldset disabled={!canEdit} style={{ border: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* Status & Year */}
          <div className="glass-panel" style={{ padding: '20px 24px', background: '#fff', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>حالة الخطة العلاجية</label>
              <select
                value={planForm.status}
                onChange={(e) => setPlanForm({ ...planForm, status: e.target.value })}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontFamily: 'inherit', background: '#fff' }}
              >
                <option value="in_progress">قيد التنفيذ والمتابعة</option>
                <option value="improved">ملحوظ التحسن</option>
                <option value="completed">مكتملة — تم إتقان المهارات</option>
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>العام الدراسي</label>
              <input
                type="text"
                value={planForm.academicYear}
                onChange={(e) => setPlanForm({ ...planForm, academicYear: e.target.value })}
              />
            </div>
          </div>

          {/* Focus Areas */}
          <div className="glass-panel" style={{ padding: '20px 24px', background: '#fff' }}>
            <h3 style={{ margin: '0 0 12px 0', fontSize: '1.02rem', color: 'var(--color-primary-dark)' }}>
              المجالات المستهدفة بالخطة العلاجية
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px' }}>
              {DEFAULT_FOCUS_AREAS.map((area) => {
                const active = (planForm.focusAreas || []).includes(area);
                return (
                  <button
                    key={area}
                    type="button"
                    onClick={() => toggleFocusArea(area)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: active ? '1.5px solid var(--color-primary-dark)' : '1px solid #cbd5e1',
                      background: active ? 'rgba(99, 178, 198, 0.14)' : '#f8fafc',
                      color: active ? 'var(--color-primary-dark)' : '#475569',
                      fontWeight: active ? 700 : 500,
                      fontSize: '0.86rem',
                      textAlign: 'right',
                      cursor: canEdit ? 'pointer' : 'default',
                      fontFamily: 'inherit',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px'
                    }}
                  >
                    {active ? <CheckCircle2 size={16} color="#16a34a" /> : <Clock size={16} color="#94a3b8" />}
                    <span>{area}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Strengths, Diagnosis & General Goals */}
          <div className="glass-panel" style={{ padding: '20px 24px', background: '#fff', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>نقاط القوة لدى الطالب</label>
              <textarea
                rows={2}
                value={planForm.strengths}
                onChange={(e) => setPlanForm({ ...planForm, strengths: e.target.value })}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontFamily: 'inherit', resize: 'vertical' }}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>التشخيص العام وأبرز الاحتياجات</label>
              <textarea
                rows={3}
                value={planForm.generalDiagnosis}
                onChange={(e) => setPlanForm({ ...planForm, generalDiagnosis: e.target.value })}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontFamily: 'inherit', resize: 'vertical' }}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>الأهداف العامة للخطة العلاجية</label>
              <textarea
                rows={3}
                value={planForm.generalGoals}
                onChange={(e) => setPlanForm({ ...planForm, generalGoals: e.target.value })}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontFamily: 'inherit', resize: 'vertical' }}
              />
            </div>
          </div>

          {/* Action Steps Table */}
          <div className="glass-panel" style={{ padding: '20px 24px', background: '#fff', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--color-primary-dark)' }}>
                البرنامج التنفيذي والإجراءات العلاجية
              </h3>
              {canEdit && (
                <button type="button" onClick={addActionRow} className="btn btn-secondary btn-sm">
                  <Plus size={15} />
                  <span>إضافة إجراء علاجي</span>
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {(planForm.actions || []).map((row, idx) => (
                <div
                  key={row.id || idx}
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderRadius: '12px',
                    padding: '12px 14px',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                    gap: '10px',
                    alignItems: 'end'
                  }}
                >
                  <div>
                    <label style={{ display: 'block', fontSize: '0.76rem', color: '#64748b', marginBottom: '4px' }}>المهارة / المجال</label>
                    <input
                      type="text"
                      value={row.skill}
                      onChange={(e) => handleActionChange(idx, 'skill', e.target.value)}
                      placeholder="المهارة المستهدفة"
                      style={{ padding: '8px 10px', fontSize: '0.86rem' }}
                    />
                  </div>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label style={{ display: 'block', fontSize: '0.76rem', color: '#64748b', marginBottom: '4px' }}>الإجراء والنشاط العلاجي</label>
                    <input
                      type="text"
                      value={row.procedure}
                      onChange={(e) => handleActionChange(idx, 'procedure', e.target.value)}
                      placeholder="وصف الأنشطة وأوراق العمل..."
                      style={{ padding: '8px 10px', fontSize: '0.86rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.76rem', color: '#64748b', marginBottom: '4px' }}>المدة الزمنية</label>
                    <input
                      type="text"
                      value={row.timeline}
                      onChange={(e) => handleActionChange(idx, 'timeline', e.target.value)}
                      placeholder="مثال: 4 أسابيع"
                      style={{ padding: '8px 10px', fontSize: '0.86rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.76rem', color: '#64748b', marginBottom: '4px' }}>المسؤول</label>
                    <input
                      type="text"
                      value={row.responsible}
                      onChange={(e) => handleActionChange(idx, 'responsible', e.target.value)}
                      style={{ padding: '8px 10px', fontSize: '0.86rem' }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ display: 'block', fontSize: '0.76rem', color: '#64748b', marginBottom: '4px' }}>التقدم</label>
                      <input
                        type="text"
                        value={row.progress}
                        onChange={(e) => handleActionChange(idx, 'progress', e.target.value)}
                        style={{ padding: '8px 10px', fontSize: '0.86rem' }}
                      />
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => removeActionRow(idx)}
                        title="حذف السطر"
                        style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: '8px', padding: '8px', cursor: 'pointer', marginTop: '18px' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Follow-up & Parent Recommendations */}
          <div className="glass-panel" style={{ padding: '20px 24px', background: '#fff', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>آلية المتابعة وقياس الأثر</label>
              <textarea
                rows={3}
                value={planForm.followUpNotes}
                onChange={(e) => setPlanForm({ ...planForm, followUpNotes: e.target.value })}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontFamily: 'inherit', resize: 'vertical' }}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>توصيات لولي الأمر والأسرة</label>
              <textarea
                rows={3}
                value={planForm.parentRecommendations}
                onChange={(e) => setPlanForm({ ...planForm, parentRecommendations: e.target.value })}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontFamily: 'inherit', resize: 'vertical' }}
              />
            </div>
          </div>

          {/* Attachments */}
          <div className="glass-panel" style={{ padding: '20px 24px', background: '#fff', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <strong style={{ color: 'var(--color-primary-dark)' }}>مرفقات وأوراق عمل الخطة العلاجية ({(planForm.attachments || []).length})</strong>
              {canEdit && (
                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
                  <Upload size={15} />
                  <span>{isUploading ? 'جاري الرفع...' : 'إرفاق صور أو ملفات PDF'}</span>
                  <input type="file" multiple onChange={handleUploadAttachments} accept="image/*,application/pdf,.doc,.docx" style={{ display: 'none' }} />
                </label>
              )}
            </div>

            {(planForm.attachments || []).length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                {planForm.attachments.map((att, idx) => (
                  <div key={att.id || idx} style={{ border: '1px solid #cbd5e1', borderRadius: '10px', padding: '8px 12px', background: '#f8fafc', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem' }}>
                    <FileText size={16} color="var(--color-primary-dark)" />
                    <span>{att.fileName}</span>
                    {att.fileUrl && (
                      <button type="button" onClick={() => downloadFile(att.fileUrl, att.fileName)} style={{ background: '#0f766e', color: '#fff', border: 'none', padding: '2px 8px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.74rem' }}>
                        تحميل
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setPlanForm((prev) => ({ ...prev, attachments: prev.attachments.filter((a) => a.id !== att.id) }))}
                        style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </fieldset>

        {canEdit && (
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={isSaving || isUploading}>
              <Save size={18} />
              <span>{isSaving ? 'جاري الحفظ...' : 'حفظ الخطة العلاجية للطالب'}</span>
            </button>
          </div>
        )}
      </form>

      {/* Print Modal */}
      {showPrintModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="excellence-modal-root"
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.78)',
              zIndex: 99999,
              padding: '16px',
              overflowY: 'auto',
              display: 'flex',
              justifyContent: 'center'
            }}
            dir="rtl"
          >
            <style>{`
              @media print {
                body > *:not(.excellence-modal-root) { display: none !important; }
                .no-print { display: none !important; }
                .excellence-modal-root { position: static !important; padding: 0 !important; background: #fff !important; display: block !important; }
                .avoid-break { break-inside: avoid !important; page-break-inside: avoid !important; }
                @page { size: A4 portrait; margin: 12mm; }
              }
            `}</style>
            <div style={{ width: '210mm', maxWidth: '100%', background: '#fff', borderRadius: '14px', overflow: 'hidden', height: 'fit-content' }}>
              <div className="no-print" style={{ background: '#0f172a', color: '#fff', padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>معاينة وطباعة الخطة العلاجية — {selectedStudent.name}</strong>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" onClick={() => window.print()} className="btn btn-primary btn-sm">
                    <Printer size={16} /> طباعة (PDF)
                  </button>
                  <button type="button" onClick={() => setShowPrintModal(false)} className="btn btn-secondary btn-sm">
                    إغلاق
                  </button>
                </div>
              </div>

              <div style={{ padding: '18mm 14mm', fontFamily: "'Cairo', sans-serif", color: '#0f172a', lineHeight: 1.65 }}>
                <div style={{ textAlign: 'center', borderBottom: '2px solid #0284c7', paddingBottom: '12px', marginBottom: '18px' }}>
                  <h1 style={{ margin: 0, fontSize: '1.35rem', color: '#0369a1' }}>الخطة العلاجية الفردية للطالب</h1>
                  <p style={{ margin: '4px 0 0 0', fontSize: '0.92rem', color: '#334155' }}>
                    {schoolName} • العام الدراسي: <strong>{planForm.academicYear}</strong>
                  </p>
                </div>

                <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '14px', fontSize: '0.88rem' }}>
                  <tbody>
                    <tr>
                      <td style={{ border: '1px solid #cbd5e1', padding: '8px', background: '#f8fafc' }}>اسم الطالب: <strong>{selectedStudent.name}</strong></td>
                      <td style={{ border: '1px solid #cbd5e1', padding: '8px', background: '#f8fafc' }}>الصف: <strong>{selectedStudent.class || selectedStudent.className || '—'}</strong></td>
                      <td style={{ border: '1px solid #cbd5e1', padding: '8px', background: '#f8fafc' }}>الهوية: <strong>{activeNid}</strong></td>
                      <td style={{ border: '1px solid #cbd5e1', padding: '8px', background: '#f8fafc' }}>الحالة: <strong>{statusBadge.label}</strong></td>
                    </tr>
                  </tbody>
                </table>

                <div style={{ marginBottom: '12px' }}>
                  <strong style={{ color: '#0369a1', display: 'block', marginBottom: '4px' }}>المجالات المستهدفة:</strong>
                  <div>{(planForm.focusAreas || []).join(' ، ') || '—'}</div>
                </div>

                <div style={{ marginBottom: '12px' }}>
                  <strong style={{ color: '#0369a1', display: 'block', marginBottom: '4px' }}>نقاط القوة:</strong>
                  <div style={{ whiteSpace: 'pre-line' }}>{planForm.strengths}</div>
                </div>

                <div style={{ marginBottom: '12px' }}>
                  <strong style={{ color: '#0369a1', display: 'block', marginBottom: '4px' }}>التشخيص العام والأهداف العلاجية:</strong>
                  <div style={{ whiteSpace: 'pre-line', marginBottom: '6px' }}>{planForm.generalDiagnosis}</div>
                  <div style={{ whiteSpace: 'pre-line' }}>{planForm.generalGoals}</div>
                </div>

                <div style={{ marginBottom: '14px' }}>
                  <strong style={{ color: '#0369a1', display: 'block', marginBottom: '6px' }}>البرنامج التنفيذي:</strong>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                    <thead>
                      <tr style={{ background: '#e0f2fe', color: '#0369a1' }}>
                        <th style={{ border: '1px solid #cbd5e1', padding: '7px' }}>المهارة / المجال</th>
                        <th style={{ border: '1px solid #cbd5e1', padding: '7px' }}>الإجراء العلاجي</th>
                        <th style={{ border: '1px solid #cbd5e1', padding: '7px' }}>المدة</th>
                        <th style={{ border: '1px solid #cbd5e1', padding: '7px' }}>المسؤول</th>
                        <th style={{ border: '1px solid #cbd5e1', padding: '7px' }}>التقدم</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(planForm.actions || []).map((act, i) => (
                        <tr key={act.id || i}>
                          <td style={{ border: '1px solid #cbd5e1', padding: '7px' }}>{act.skill}</td>
                          <td style={{ border: '1px solid #cbd5e1', padding: '7px' }}>{act.procedure}</td>
                          <td style={{ border: '1px solid #cbd5e1', padding: '7px' }}>{act.timeline}</td>
                          <td style={{ border: '1px solid #cbd5e1', padding: '7px' }}>{act.responsible}</td>
                          <td style={{ border: '1px solid #cbd5e1', padding: '7px' }}>{act.progress}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '18px', fontSize: '0.86rem' }}>
                  <div style={{ border: '1px solid #e2e8f0', padding: '10px', borderRadius: '8px' }}>
                    <strong style={{ color: '#0369a1', display: 'block', marginBottom: '4px' }}>المتابعة وقياس الأثر:</strong>
                    <div>{planForm.followUpNotes}</div>
                  </div>
                  <div style={{ border: '1px solid #e2e8f0', padding: '10px', borderRadius: '8px' }}>
                    <strong style={{ color: '#0369a1', display: 'block', marginBottom: '4px' }}>توصيات الأسرة:</strong>
                    <div>{planForm.parentRecommendations}</div>
                  </div>
                </div>

                <div className="avoid-break" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', textAlign: 'center', marginTop: '24px', fontSize: '0.85rem' }}>
                  <div><strong>المعلم / المنفذ</strong><div style={{ height: '28px' }} /><span>...................</span></div>
                  <div><strong>الموجه الطلابي</strong><div style={{ height: '28px' }} /><span>...................</span></div>
                  <div><strong>مدير المدرسة</strong><div style={{ height: '28px' }} /><span>...................</span></div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

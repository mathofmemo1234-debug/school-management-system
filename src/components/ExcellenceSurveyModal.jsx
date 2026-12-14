import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../firebase';
import { doc, onSnapshot, setDoc, getDoc } from 'firebase/firestore';
import {
  DEFAULT_SURVEY_CONFIG,
  normalizeSurveyConfig,
  normalizeSurveyRole,
  isQuestionVisibleForRole,
  SURVEY_ROLE_LABELS
} from '../data/defaultExcellenceSurvey';
import {
  ClipboardList,
  Star,
  CheckCircle2,
  Send,
  X,
  AlertCircle,
  Lock
} from 'lucide-react';

const RATING_LABELS = {
  1: 'غير راضٍ',
  2: 'مقبول',
  3: 'جيد',
  4: 'جيد جداً',
  5: 'ممتاز'
};

const SURVEY_SUBTITLES = {
  student: 'استبيان الطالب',
  parent: 'استبيان ولي الأمر',
  teacher: 'استبيان المعلم',
  staff: 'استبيان الكادر الإداري والإشرافي',
  admin: 'استبيان الإدارة المدرسية'
};

export default function ExcellenceSurveyModal({
  schoolId = 'default_school_1',
  schoolName = 'المدارس المتقدمة للتعلم الذكي',
  userData = {},
  userRole = 'parent',
  inline = false,
  onClose
}) {
  const [config, setConfig] = useState(DEFAULT_SURVEY_CONFIG);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submittedAt, setSubmittedAt] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const respondentKey = String(
    userData?.uid || userData?.id || userData?.nationalId || userData?.email || 'guest'
  ).replace(/[^\w.-]/g, '_');
  const activeSurveyId = config.surveyId || 'default';
  const responseDocId =
    activeSurveyId === 'default'
      ? `${schoolId}_${respondentKey}`
      : `${schoolId}_${activeSurveyId}_${respondentKey}`;

  useEffect(() => {
    if (!schoolId) return;
    const unsub = onSnapshot(
      doc(db, 'excellence_survey_configs', schoolId),
      (snap) => {
        if (snap.exists()) {
          setConfig(normalizeSurveyConfig(snap.data()));
        } else {
          setConfig(DEFAULT_SURVEY_CONFIG);
        }
        setLoading(false);
      },
      () => {
        setConfig(DEFAULT_SURVEY_CONFIG);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [schoolId]);

  useEffect(() => {
    if (!schoolId || !respondentKey) return;
    setAnswers({});
    setSubmittedAt('');
    setStatusMsg('');
    setErrorMsg('');
    getDoc(doc(db, 'excellence_survey_responses', responseDocId))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data.answers) setAnswers(data.answers);
          if (data.updatedAt || data.submittedAt) {
            setSubmittedAt(data.updatedAt || data.submittedAt);
          }
        }
      })
      .catch(() => {});
  }, [schoolId, respondentKey, responseDocId]);

  const normalizedRole = useMemo(() => normalizeSurveyRole(userRole), [userRole]);

  const visibleQuestions = useMemo(() => {
    return (config.questions || []).filter((q) => isQuestionVisibleForRole(q, userRole));
  }, [config.questions, userRole]);

  const handleAnswerChange = (qId, val) => {
    setAnswers((prev) => ({ ...prev, [qId]: val }));
    setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!config.isOpen) return;

    for (const q of visibleQuestions) {
      if (q.required) {
        const val = answers[q.id];
        if (val === undefined || val === null || String(val).trim() === '') {
          setErrorMsg(`يرجى الإجابة على السؤال المطلوب: "${q.text}"`);
          return;
        }
      }
    }

    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    const nowIso = new Date().toISOString();

    try {
      await setDoc(
        doc(db, 'excellence_survey_responses', responseDocId),
        {
          id: responseDocId,
          schoolId,
          surveyId: activeSurveyId,
          userId: userData?.uid || userData?.id || respondentKey,
          nationalId: userData?.nationalId || '',
          respondentName:
            userData?.name || SURVEY_ROLE_LABELS[userRole] || SURVEY_ROLE_LABELS[normalizedRole] || 'مشارك',
          respondentRole: normalizedRole,
          answers,
          submittedAt: submittedAt || nowIso,
          updatedAt: nowIso
        },
        { merge: true }
      );
      setSubmittedAt(nowIso);
      setStatusMsg('تم إرسال وحفظ مشاركتك في الاستبيان بنجاح. شكراً لمساهمتك في دعم التميز المدرسي!');
    } catch (err) {
      console.error('Survey submit error:', err);
      setErrorMsg('تعذر إرسال الاستبيان حالياً، يرجى المحاولة مرة أخرى.');
    } finally {
      setSaving(false);
    }
  };

  const content = (
    <div
      dir="rtl"
      className="glass-panel"
      style={{
        width: '100%',
        maxWidth: inline ? '920px' : '780px',
        margin: inline ? '0 auto' : undefined,
        maxHeight: inline ? 'none' : '90vh',
        overflowY: inline ? 'visible' : 'auto',
        background: '#ffffff',
        border: '1px solid rgba(99, 178, 198, 0.35)',
        borderRadius: '22px',
        padding: '28px',
        boxShadow: '0 20px 45px rgba(15, 23, 42, 0.12)'
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '14px',
          borderBottom: '1px solid #e2e8f0',
          paddingBottom: '18px',
          marginBottom: '20px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              width: '50px',
              height: '50px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, var(--color-primary), var(--color-primary-dark))',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <ClipboardList size={26} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.35rem', color: 'var(--color-primary-dark)' }}>
              {config.title}
            </h2>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.88rem', color: '#64748b' }}>
              {schoolName} • {SURVEY_SUBTITLES[normalizedRole] || 'استبيان ولي الأمر'}
            </p>
          </div>
        </div>

        {!inline && onClose && (
          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#f1f5f9',
              border: 'none',
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#475569'
            }}
            aria-label="إغلاق"
          >
            <X size={20} />
          </button>
        )}
      </div>

      {config.description && (
        <div
          style={{
            background: 'rgba(99, 178, 198, 0.08)',
            border: '1px solid rgba(99, 178, 198, 0.25)',
            borderRadius: '12px',
            padding: '12px 16px',
            marginBottom: '18px',
            fontSize: '0.92rem',
            color: '#1e293b',
            lineHeight: 1.7
          }}
        >
          {config.description}
        </div>
      )}

      {submittedAt && (
        <div
          style={{
            background: 'rgba(56, 161, 105, 0.1)',
            border: '1px solid rgba(56, 161, 105, 0.3)',
            color: '#15803d',
            borderRadius: '12px',
            padding: '10px 14px',
            marginBottom: '18px',
            fontSize: '0.86rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontWeight: 600
          }}
        >
          <CheckCircle2 size={18} />
          <span>
            سبق لك المشاركة في هذا الاستبيان ({new Date(submittedAt).toLocaleDateString('ar-SA')}) — يمكنك مراجعة إجاباتك أو تحديثها.
          </span>
        </div>
      )}

      {!config.isOpen ? (
        <div
          style={{
            textAlign: 'center',
            padding: '36px 20px',
            background: '#f8fafc',
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            color: '#64748b'
          }}
        >
          <Lock size={34} style={{ marginBottom: '10px', color: '#94a3b8' }} />
          <p style={{ margin: 0, fontWeight: 700, fontSize: '1rem', color: '#334155' }}>
            الاستبيان مغلق حالياً من قِبل إدارة المدرسة
          </p>
        </div>
      ) : loading ? (
        <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
          جاري تحميل عناصر الاستبيان...
        </div>
      ) : visibleQuestions.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '36px 20px',
            background: '#f8fafc',
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            color: '#64748b'
          }}
        >
          <p style={{ margin: 0, fontWeight: 700, fontSize: '1rem', color: '#334155' }}>
            لا توجد أسئلة مخصصة لهذه الفئة في الاستبيان حالياً
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {visibleQuestions.map((q, idx) => (
            <div
              key={q.id}
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '14px',
                padding: '16px 18px'
              }}
            >
              <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.96rem', marginBottom: '12px' }}>
                <span>{idx + 1}. {q.text}</span>
                {q.required && <span style={{ color: '#e11d48', marginRight: '4px' }}>*</span>}
              </div>

              {q.type === 'rating' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {[5, 4, 3, 2, 1].map((val) => {
                    const selected = Number(answers[q.id]) === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => handleAnswerChange(q.id, val)}
                        style={{
                          flex: '1 1 110px',
                          padding: '10px 12px',
                          borderRadius: '10px',
                          border: selected ? '2px solid var(--color-primary-dark)' : '1px solid #cbd5e1',
                          background: selected ? 'rgba(99, 178, 198, 0.16)' : '#ffffff',
                          color: selected ? 'var(--color-primary-dark)' : '#475569',
                          fontWeight: selected ? 800 : 600,
                          fontSize: '0.84rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          fontFamily: 'inherit'
                        }}
                      >
                        <Star
                          size={15}
                          fill={selected ? '#f59e0b' : 'none'}
                          color={selected ? '#f59e0b' : '#94a3b8'}
                        />
                        <span>{val} - {RATING_LABELS[val]}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {q.type === 'choice' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '8px' }}>
                  {(q.options || []).map((opt) => {
                    const selected = answers[q.id] === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleAnswerChange(q.id, opt)}
                        style={{
                          padding: '10px 14px',
                          borderRadius: '10px',
                          border: selected ? '2px solid var(--color-primary-dark)' : '1px solid #cbd5e1',
                          background: selected ? 'rgba(99, 178, 198, 0.16)' : '#ffffff',
                          color: selected ? 'var(--color-primary-dark)' : '#334155',
                          fontWeight: selected ? 700 : 600,
                          fontSize: '0.88rem',
                          cursor: 'pointer',
                          textAlign: 'center',
                          fontFamily: 'inherit'
                        }}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              )}

              {q.type === 'text' && (
                <textarea
                  rows={3}
                  value={answers[q.id] || ''}
                  onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                  placeholder="اكتب رأيك أو مقترحك هنا بكل حرية..."
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontFamily: 'inherit',
                    fontSize: '0.92rem',
                    resize: 'vertical'
                  }}
                />
              )}
            </div>
          ))}

          {errorMsg && (
            <div
              style={{
                background: 'rgba(229, 62, 62, 0.1)',
                border: '1px solid rgba(229, 62, 62, 0.3)',
                color: '#dc2626',
                padding: '12px 14px',
                borderRadius: '12px',
                fontSize: '0.88rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <AlertCircle size={18} />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div
              style={{
                background: 'rgba(56, 161, 105, 0.12)',
                border: '1px solid rgba(56, 161, 105, 0.35)',
                color: '#15803d',
                padding: '12px 16px',
                borderRadius: '12px',
                fontSize: '0.9rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <CheckCircle2 size={20} />
              <span>{statusMsg}</span>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', paddingTop: '6px' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Send size={18} />
              <span>{saving ? 'جاري الإرسال...' : submittedAt ? 'تحديث الإجابات' : 'إرسال الاستبيان'}</span>
            </button>

            {!inline && onClose && (
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                إغلاق
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );

  if (inline) return content;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        zIndex: 9999
      }}
    >
      {content}
    </div>
  );
}

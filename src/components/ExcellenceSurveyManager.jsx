import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../firebase';
import { collection, doc, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { DEFAULT_SURVEY_CONFIG, normalizeSurveyConfig } from '../data/defaultExcellenceSurvey';
import {
  ClipboardList,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Save,
  RotateCcw,
  BarChart3,
  Edit3,
  CheckCircle2,
  Users,
  Eye,
  EyeOff
} from 'lucide-react';

const AUDIENCE_LABELS = {
  all: 'أولياء الأمور والطلاب',
  parent: 'أولياء الأمور فقط',
  student: 'الطلاب فقط'
};

const TYPE_LABELS = {
  rating: 'تقييم (1 - 5)',
  choice: 'اختيار من متعدد',
  text: 'إجابة نصية'
};

export default function ExcellenceSurveyManager({
  schoolId = 'default_school_1',
  schoolName = 'المدارس المتقدمة للتعلم الذكي',
  userData = {}
}) {
  const [activeSubTab, setActiveSubTab] = useState('builder'); // 'builder' | 'results'
  const [config, setConfig] = useState(DEFAULT_SURVEY_CONFIG);
  const [responses, setResponses] = useState([]);
  const [roleFilter, setRoleFilter] = useState('all'); // 'all' | 'parent' | 'student'
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  // New question draft state
  const [newQText, setNewQText] = useState('');
  const [newQType, setNewQType] = useState('rating');
  const [newQAudience, setNewQAudience] = useState('all');
  const [newQOptions, setNewQOptions] = useState('ممتاز، جيد جداً، جيد، يحتاج تطوير');
  const [newQRequired, setNewQRequired] = useState(true);

  useEffect(() => {
    if (!schoolId) return;
    const unsubCfg = onSnapshot(
      doc(db, 'excellence_survey_configs', schoolId),
      (snap) => {
        if (snap.exists()) {
          setConfig(normalizeSurveyConfig(snap.data()));
        } else {
          setConfig(DEFAULT_SURVEY_CONFIG);
        }
      }
    );

    const qResp = query(
      collection(db, 'excellence_survey_responses'),
      where('schoolId', '==', schoolId)
    );
    const unsubResp = onSnapshot(qResp, (snap) => {
      const list = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
      list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      setResponses(list);
    });

    return () => {
      unsubCfg();
      unsubResp();
    };
  }, [schoolId]);

  const handleSaveConfig = async (customConfig = config) => {
    setSaving(true);
    setSaveMessage('');
    try {
      await setDoc(
        doc(db, 'excellence_survey_configs', schoolId),
        {
          schoolId,
          title: customConfig.title,
          description: customConfig.description,
          isOpen: customConfig.isOpen !== false,
          questions: customConfig.questions,
          updatedAt: new Date().toISOString(),
          updatedBy: userData?.name || 'مدير المدرسة'
        },
        { merge: true }
      );
      setSaveMessage('تم حفظ عناصر الاستبيان وتحديثها فوراً لدى أولياء الأمور والطلاب.');
      setTimeout(() => setSaveMessage(''), 4000);
    } catch (err) {
      console.error('Error saving survey config:', err);
      alert('حدث خطأ أثناء حفظ إعدادات الاستبيان');
    } finally {
      setSaving(false);
    }
  };

  const handleAddQuestion = () => {
    if (!newQText.trim()) return;
    const parsedOptions =
      newQType === 'choice'
        ? newQOptions
            .split(/[،,\n]/)
            .map((o) => o.trim())
            .filter(Boolean)
        : [];

    const newItem = {
      id: `q_${Date.now()}`,
      text: newQText.trim(),
      type: newQType,
      targetAudience: newQAudience,
      required: newQRequired,
      enabled: true,
      options: parsedOptions.length > 0 ? parsedOptions : ['نعم', 'إلى حد ما', 'لا']
    };

    setConfig((prev) => ({
      ...prev,
      questions: [...(prev.questions || []), newItem]
    }));
    setNewQText('');
  };

  const updateQuestion = (qId, patch) => {
    setConfig((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => (q.id === qId ? { ...q, ...patch } : q))
    }));
  };

  const removeQuestion = (qId) => {
    if (!window.confirm('هل تريد حذف هذا السؤال من الاستبيان؟')) return;
    setConfig((prev) => ({
      ...prev,
      questions: prev.questions.filter((q) => q.id !== qId)
    }));
  };

  const moveQuestion = (idx, dir) => {
    setConfig((prev) => {
      const next = [...prev.questions];
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= next.length) return prev;
      [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
      return { ...prev, questions: next };
    });
  };

  const resetToDefaults = () => {
    if (!window.confirm('هل تريد استعادة الأسئلة المبدئية الافتراضية؟ (اضغط حفظ لتطبيقها)')) return;
    setConfig({ ...DEFAULT_SURVEY_CONFIG });
  };

  const filteredResponses = useMemo(() => {
    if (roleFilter === 'all') return responses;
    return responses.filter((r) => r.respondentRole === roleFilter);
  }, [responses, roleFilter]);

  const parentCount = useMemo(
    () => responses.filter((r) => r.respondentRole === 'parent').length,
    [responses]
  );
  const studentCount = useMemo(
    () => responses.filter((r) => r.respondentRole === 'student').length,
    [responses]
  );

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Top Bar */}
      <div
        className="glass-panel"
        style={{
          padding: '22px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, var(--color-primary), var(--color-primary-dark))',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <ClipboardList size={24} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.3rem', color: 'var(--color-primary-dark)' }}>
              إدارة استبيان التميز المدرسي
            </h2>
            <p style={{ margin: '2px 0 0 0', fontSize: '0.86rem', color: '#64748b' }}>
              {schoolName} • تخصيص الأسئلة لولي الأمر والطالب ومتابعة النتائج
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setActiveSubTab('builder')}
            className={activeSubTab === 'builder' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
          >
            <Edit3 size={16} />
            <span>تخصيص عناصر الاستبيان</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('results')}
            className={activeSubTab === 'results' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
          >
            <BarChart3 size={16} />
            <span>النتائج ({responses.length})</span>
          </button>
        </div>
      </div>

      {saveMessage && (
        <div
          style={{
            background: 'rgba(56, 161, 105, 0.12)',
            border: '1px solid rgba(56, 161, 105, 0.35)',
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

      {activeSubTab === 'builder' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* General Survey Settings */}
          <div className="glass-panel" style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--color-primary-dark)' }}>
                الإعدادات العامة للاستبيان
              </h3>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '0.9rem' }}>
                <input
                  type="checkbox"
                  checked={config.isOpen !== false}
                  onChange={(e) => setConfig((prev) => ({ ...prev, isOpen: e.target.checked }))}
                  style={{ width: '18px', height: '18px' }}
                />
                <span>الاستبيان مفتوح لاستقبال المشاركات</span>
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>عنوان الاستبيان</label>
                <input
                  type="text"
                  value={config.title}
                  onChange={(e) => setConfig((prev) => ({ ...prev, title: e.target.value }))}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>الوصف التمهيدي</label>
                <input
                  type="text"
                  value={config.description}
                  onChange={(e) => setConfig((prev) => ({ ...prev, description: e.target.value }))}
                />
              </div>
            </div>
          </div>

          {/* Existing Questions List */}
          <div className="glass-panel" style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--color-primary-dark)' }}>
                عناصر وأسئلة الاستبيان ({config.questions?.length || 0})
              </h3>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button type="button" onClick={resetToDefaults} className="btn btn-secondary btn-sm">
                  <RotateCcw size={15} />
                  <span>استعادة المبدئي</span>
                </button>
                <button type="button" onClick={() => handleSaveConfig()} disabled={saving} className="btn btn-primary btn-sm">
                  <Save size={15} />
                  <span>{saving ? 'جاري الحفظ...' : 'حفظ التغييرات'}</span>
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {(config.questions || []).map((q, idx) => (
                <div
                  key={q.id}
                  style={{
                    background: q.enabled === false ? '#f1f5f9' : '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '14px',
                    padding: '14px 16px',
                    opacity: q.enabled === false ? 0.7 : 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 800, color: 'var(--color-primary-dark)', fontSize: '0.88rem' }}>
                      سؤال #{idx + 1} • {TYPE_LABELS[q.type] || q.type} • {AUDIENCE_LABELS[q.targetAudience] || q.targetAudience}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => moveQuestion(idx, -1)}
                        disabled={idx === 0}
                        title="تحريك لأعلى"
                        style={{ padding: '5px 8px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveQuestion(idx, 1)}
                        disabled={idx === config.questions.length - 1}
                        title="تحريك لأسفل"
                        style={{ padding: '5px 8px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateQuestion(q.id, { enabled: q.enabled === false })}
                        title={q.enabled === false ? 'إظهار السؤال' : 'إخفاء السؤال مؤقتاً'}
                        style={{ padding: '5px 8px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
                      >
                        {q.enabled === false ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeQuestion(q.id)}
                        title="حذف السؤال"
                        style={{ padding: '5px 8px', borderRadius: '8px', border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={q.text}
                    onChange={(e) => updateQuestion(q.id, { text: e.target.value })}
                    style={{ border: '1px solid #cbd5e1', padding: '9px 12px', borderRadius: '10px', fontSize: '0.92rem' }}
                  />

                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', fontSize: '0.84rem' }}>
                    <select
                      value={q.type}
                      onChange={(e) => updateQuestion(q.id, { type: e.target.value })}
                      style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontFamily: 'inherit' }}
                    >
                      <option value="rating">تقييم (1 إلى 5)</option>
                      <option value="choice">اختيار من متعدد</option>
                      <option value="text">إجابة نصية مفتوحة</option>
                    </select>

                    <select
                      value={q.targetAudience}
                      onChange={(e) => updateQuestion(q.id, { targetAudience: e.target.value })}
                      style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontFamily: 'inherit' }}
                    >
                      <option value="all">أولياء الأمور والطلاب</option>
                      <option value="parent">أولياء الأمور فقط</option>
                      <option value="student">الطلاب فقط</option>
                    </select>

                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(q.required)}
                        onChange={(e) => updateQuestion(q.id, { required: e.target.checked })}
                        style={{ width: '16px', height: '16px' }}
                      />
                      <span>سؤال إلزامي</span>
                    </label>
                  </div>

                  {q.type === 'choice' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontSize: '0.78rem', color: '#64748b' }}>الخيارات (مفصولة بفاصلة ،):</span>
                      <input
                        type="text"
                        value={(q.options || []).join('، ')}
                        onChange={(e) =>
                          updateQuestion(q.id, {
                            options: e.target.value
                              .split(/[،,]/)
                              .map((s) => s.trim())
                              .filter(Boolean)
                          })
                        }
                        style={{ border: '1px solid #cbd5e1', padding: '7px 10px', borderRadius: '8px', fontSize: '0.86rem' }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Add New Question Box */}
          <div className="glass-panel" style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--color-primary-dark)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Plus size={18} />
              <span>إضافة عنصر / سؤال جديد للاستبيان</span>
            </h3>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>نص السؤال</label>
              <input
                type="text"
                value={newQText}
                onChange={(e) => setNewQText(e.target.value)}
                placeholder="مثال: ما مدى رضاك عن برامج رعاية الموهوبين والتميز بالمدرسة؟"
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', alignItems: 'end' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.86rem', fontWeight: 700 }}>نوع الإجابة</label>
                <select
                  value={newQType}
                  onChange={(e) => setNewQType(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontFamily: 'inherit', background: '#fff' }}
                >
                  <option value="rating">تقييم (1 إلى 5)</option>
                  <option value="choice">اختيار من متعدد</option>
                  <option value="text">إجابة نصية مفتوحة</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.86rem', fontWeight: 700 }}>الفئة المستهدفة</label>
                <select
                  value={newQAudience}
                  onChange={(e) => setNewQAudience(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontFamily: 'inherit', background: '#fff' }}
                >
                  <option value="all">أولياء الأمور والطلاب</option>
                  <option value="parent">أولياء الأمور فقط</option>
                  <option value="student">الطلاب فقط</option>
                </select>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingBottom: '10px', cursor: 'pointer', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={newQRequired}
                  onChange={(e) => setNewQRequired(e.target.checked)}
                  style={{ width: '18px', height: '18px' }}
                />
                <span>إلزامي</span>
              </label>

              <button type="button" onClick={handleAddQuestion} className="btn btn-primary btn-sm" style={{ height: '42px' }}>
                <Plus size={16} />
                <span>إضافة للقائمة</span>
              </button>
            </div>

            {newQType === 'choice' && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>الخيارات (مفصولة بفاصلة ،)</label>
                <input
                  type="text"
                  value={newQOptions}
                  onChange={(e) => setNewQOptions(e.target.value)}
                  placeholder="ممتاز، جيد جداً، جيد، يحتاج تطوير"
                />
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '6px', borderTop: '1px solid #e2e8f0' }}>
              <button type="button" onClick={() => handleSaveConfig()} disabled={saving} className="btn btn-primary">
                <Save size={18} />
                <span>{saving ? 'جاري الحفظ...' : 'حفظ واعتماد الاستبيان النهائي'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* Summary Stats */}
          <div className="excellence-stats-grid">
            <div className="glass-panel" style={{ padding: '16px 20px' }}>
              <span style={{ fontSize: '0.82rem', color: '#64748b', display: 'block' }}>إجمالي المشاركات</span>
              <strong style={{ fontSize: '1.6rem', color: 'var(--color-primary-dark)' }}>{responses.length}</strong>
            </div>
            <div className="glass-panel" style={{ padding: '16px 20px' }}>
              <span style={{ fontSize: '0.82rem', color: '#64748b', display: 'block' }}>أولياء الأمور</span>
              <strong style={{ fontSize: '1.6rem', color: '#0284c7' }}>{parentCount}</strong>
            </div>
            <div className="glass-panel" style={{ padding: '16px 20px' }}>
              <span style={{ fontSize: '0.82rem', color: '#64748b', display: 'block' }}>الطلاب</span>
              <strong style={{ fontSize: '1.6rem', color: '#16a34a' }}>{studentCount}</strong>
            </div>
            <div className="glass-panel" style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Users size={20} color="var(--color-primary-dark)" />
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontFamily: 'inherit', fontWeight: 700 }}
              >
                <option value="all">عرض: جميع الفئات</option>
                <option value="parent">عرض: أولياء الأمور فقط</option>
                <option value="student">عرض: الطلاب فقط</option>
              </select>
            </div>
          </div>

          {filteredResponses.length === 0 ? (
            <div className="glass-panel" style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
              لا توجد مشاركات مسجلة في الاستبيان لهذه الفئة حتى الآن.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {(config.questions || []).map((q, idx) => {
                const relevantAnswers = filteredResponses
                  .map((r) => ({ resp: r, val: r.answers?.[q.id] }))
                  .filter((item) => item.val !== undefined && item.val !== null && String(item.val).trim() !== '');

                return (
                  <div key={q.id} className="glass-panel" style={{ padding: '18px 22px', background: '#fff' }}>
                    <h4 style={{ margin: '0 0 10px 0', color: '#0f172a', fontSize: '0.98rem' }}>
                      {idx + 1}. {q.text}
                    </h4>

                    {q.type === 'rating' && (() => {
                      const nums = relevantAnswers.map((a) => Number(a.val)).filter((n) => !isNaN(n));
                      const avg = nums.length > 0 ? (nums.reduce((s, n) => s + n, 0) / nums.length).toFixed(2) : '0';
                      const pct = nums.length > 0 ? Math.round((Number(avg) / 5) * 100) : 0;
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '1.2rem', color: 'var(--color-primary-dark)' }}>{avg} / 5</strong>
                          <div style={{ flex: 1, minWidth: '180px', height: '10px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, var(--color-primary), #16a34a)' }} />
                          </div>
                          <span style={{ fontSize: '0.82rem', color: '#64748b' }}>({nums.length} تقييم • {pct}%)</span>
                        </div>
                      );
                    })()}

                    {q.type === 'choice' && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                        {(q.options || []).map((opt) => {
                          const cnt = relevantAnswers.filter((a) => a.val === opt).length;
                          const pct = relevantAnswers.length > 0 ? Math.round((cnt / relevantAnswers.length) * 100) : 0;
                          return (
                            <div key={opt} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '8px 14px', fontSize: '0.86rem' }}>
                              <strong>{opt}:</strong> {cnt} ({pct}%)
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {q.type === 'text' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '240px', overflowY: 'auto' }}>
                        {relevantAnswers.length === 0 ? (
                          <span style={{ fontSize: '0.84rem', color: '#94a3b8' }}>لا توجد إجابات نصية بعد.</span>
                        ) : (
                          relevantAnswers.map((a) => (
                            <div key={a.resp.id} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px 12px', fontSize: '0.88rem' }}>
                              <div style={{ fontSize: '0.76rem', color: '#64748b', marginBottom: '4px' }}>
                                <strong>{a.resp.respondentName}</strong> ({a.resp.respondentRole === 'student' ? 'طالب' : 'ولي أمر'})
                              </div>
                              <div>{a.val}</div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

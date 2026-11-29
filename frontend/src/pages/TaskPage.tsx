import { useState, useMemo, useEffect, useCallback } from 'react';
import { useAppStore } from '../store/useAppStore';
import { getProductImage } from '../utils/helpers';
import { useNavigate } from 'react-router-dom';
import type { TaskRow, TaskSection, TaskSheet } from '../types';

// 작업수행서: 방송(날짜+시간) 1개당 1장. db/tasks.json 에 저장되고 편성표에 구간별 스와이프로 보인다.

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const NO_IMG = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50" viewBox="0 0 50 50"><rect width="50" height="50" fill="%23f8f9fa"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="8" fill="%23adb5bd">No Image</text></svg>';

const splitNames = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);
const emptyRow = (code: string): TaskRow => ({ code, main: '', hanger: '', hand: {}, wear: {}, model: {}, memo: '' });
const makeSections = (n: number, prev: TaskSection[] = []): TaskSection[] =>
  Array.from({ length: n }, (_, i) => prev[i] || { id: i + 1, note: '', rows: [] }).map((s, i) => ({ ...s, id: i + 1 }));

const inputStyle: React.CSSProperties = { width: '100%', padding: '6px 6px', border: '1px solid #e5e7eb', borderRadius: '6px', fontSize: '13px', fontWeight: 700, textAlign: 'center', boxSizing: 'border-box', outline: 'none', background: '#fff' };

const TaskPage = () => {
  const { allItems, allStockMap, allTasks, allSupplies, saveTaskToBackend } = useAppStore();
  const navigate = useNavigate();

  const masterCodes = useMemo(() => {
    const s = new Set(allItems.filter((i: any) => i.isMaster).map((i: any) => String(i.code)));
    Object.keys(allStockMap || {}).forEach(k => s.add(String(k)));
    return s;
  }, [allItems, allStockMap]);
  const isOurProduct = useCallback((code: any) => masterCodes.has(String(code)), [masterCodes]);
  const getMaster = useCallback((code: any) => allItems.find(i => i.isMaster && String(i.code) === String(code)), [allItems]);

  // 우리 상품이 나오는 방송 (오늘 이후)
  const ourSlots = useMemo(() => {
    const s = new Set<string>();
    allItems.forEach(i => { if (!i.isMaster && i.date && isOurProduct(i.code)) s.add(i.date.trim()); });
    return s;
  }, [allItems, isOurProduct]);
  const uniqueDates = useMemo(() => Array.from(new Set(Array.from(ourSlots).map(s => s.split(' ')[0]))).sort(), [ourSlots]);

  const [currentDate, setCurrentDate] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<string | null>(null);
  const slot = currentDate && currentTime ? `${currentDate} ${currentTime}` : '';

  useEffect(() => {
    if (uniqueDates.length > 0 && !currentDate) {
      const today = new Date().toISOString().split('T')[0];
      setCurrentDate(uniqueDates.includes(today) ? today : uniqueDates[0]);
    }
  }, [uniqueDates, currentDate]);

  const uniqueTimes = useMemo(() => {
    if (!currentDate) return [];
    return Array.from(ourSlots).filter(s => s.startsWith(currentDate)).map(s => s.split(' ')[1]).filter(Boolean).sort();
  }, [ourSlots, currentDate]);

  useEffect(() => {
    if (uniqueTimes.length > 0 && (!currentTime || !uniqueTimes.includes(currentTime))) setCurrentTime(uniqueTimes[0]);
  }, [uniqueTimes, currentTime]);

  // 이 방송의 우리 상품
  const slotItems = useMemo(() => {
    if (!slot) return [];
    const seen = new Set<string>();
    return allItems.filter(i => {
      if (i.isMaster || !i.date || i.date.trim() !== slot || !isOurProduct(i.code) || seen.has(String(i.code))) return false;
      seen.add(String(i.code));
      return true;
    });
  }, [allItems, slot, isOurProduct]);

  // ── 편집 중인 작업수행서 (저장 전까지는 화면에만) ──
  const [hostsInput, setHostsInput] = useState('');
  const [modelsInput, setModelsInput] = useState('');
  const [sectionsCount, setSectionsCount] = useState<number | string>(2);
  const [sections, setSections] = useState<TaskSection[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragCode, setDragCode] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const saved: TaskSheet | undefined = slot ? (allTasks || {})[slot] : undefined;

  // 방송을 바꾸면 저장된 작업수행서를 불러온다
  useEffect(() => {
    if (!slot) return;
    if (saved) {
      setHostsInput((saved.hosts || []).join(', '));
      setModelsInput((saved.models || []).join(', '));
      setSections(makeSections(saved.sections?.length || 1, saved.sections || []));
      setSectionsCount(saved.sections?.length || 1);
    } else {
      setHostsInput('');
      setModelsInput('');
      setSections(makeSections(2));
      setSectionsCount(2);
    }
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot]);

  const hosts = useMemo(() => splitNames(hostsInput), [hostsInput]);
  const models = useMemo(() => splitNames(modelsInput), [modelsInput]);
  const placed = useMemo(() => new Set(sections.flatMap(s => s.rows.map(r => r.code))), [sections]);

  const edit = (fn: (prev: TaskSection[]) => TaskSection[]) => { setSections(prev => fn(prev)); setDirty(true); };
  const editRow = (secId: number, code: string, fn: (r: TaskRow) => TaskRow) =>
    edit(prev => prev.map(s => s.id !== secId ? s : { ...s, rows: s.rows.map(r => r.code === code ? fn(r) : r) }));

  const changeSlot = (fn: () => void) => {
    if (dirty && !window.confirm('저장하지 않은 내용이 있어요. 그래도 다른 방송으로 이동할까요?')) return;
    fn();
  };

  const applySectionCount = () => {
    const n = Math.max(1, Math.min(10, Number(sectionsCount) || 1));
    if (n < sections.length && sections.slice(n).some(s => s.rows.length || s.note)
      && !window.confirm(`구간 ${n + 1}~${sections.length}에 넣은 상품이 빠져요. 계속할까요?`)) return;
    edit(prev => makeSections(n, prev));
  };

  const addToSection = (secId: number, code: string) => {
    edit(prev => prev.map(s => {
      const without = { ...s, rows: s.rows.filter(r => r.code !== code) };   // 다른 구간에 있으면 옮긴다
      if (s.id !== secId) return without;
      const existing = s.rows.find(r => r.code === code);
      return existing ? s : { ...without, rows: [...without.rows, emptyRow(code)] };
    }));
  };

  const moveRow = (secId: number, idx: number, dir: -1 | 1) =>
    edit(prev => prev.map(s => {
      if (s.id !== secId) return s;
      const rows = [...s.rows];
      const j = idx + dir;
      if (j < 0 || j >= rows.length) return s;
      [rows[idx], rows[j]] = [rows[j], rows[idx]];
      return { ...s, rows };
    }));

  const removeRow = (secId: number, code: string) =>
    edit(prev => prev.map(s => s.id !== secId ? s : { ...s, rows: s.rows.filter(r => r.code !== code) }));

  const handleSave = async () => {
    if (!slot) return;
    // 지금 없는 호스트·모델 이름의 값은 정리해서 저장
    const pick = (o: Record<string, string>, names: string[]) => Object.fromEntries(names.filter(n => o[n]).map(n => [n, o[n]]));
    const sheet: TaskSheet = {
      slot, hosts, models,
      sections: sections.map(s => ({ ...s, rows: s.rows.map(r => ({ ...r, hand: pick(r.hand, hosts), wear: pick(r.wear, hosts), model: pick(r.model, models) })) })),
    };
    setSaving(true);
    try {
      await saveTaskToBackend(slot, sheet);
      setDirty(false);
    } catch (e: any) {
      alert(e?.message || String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!slot || !saved) return;
    if (!window.confirm(`${slot} 방송의 작업수행서를 삭제할까요? 편성표에서도 사라져요.`)) return;
    setSaving(true);
    try {
      await saveTaskToBackend(slot, null);
      setSections(makeSections(2)); setSectionsCount(2); setHostsInput(''); setModelsInput(''); setDirty(false);
    } catch (e: any) {
      alert(e?.message || String(e));
    } finally {
      setSaving(false);
    }
  };

  const supplyText = (code: string) => allSupplies?.find(s => String(s.code) === String(code))?.text || '';
  const sizeList = (code: string) => {
    const m: any = getMaster(code);
    const fromMaster = String(m?.sizes || '').split(',').map((x: string) => x.trim()).filter(Boolean);
    const fromStock = (allStockMap?.[String(code)] || []).map((x: any) => x.size).filter(Boolean);
    return Array.from(new Set([...fromMaster, ...fromStock]));
  };

  // 표 칸: 메인, 행거, 호스트별 핸들링·착장, 모델별 착장, 메모
  const sizeCols = [
    { key: 'main', label: '메인', get: (r: TaskRow) => r.main, set: (r: TaskRow, v: string) => ({ ...r, main: v }) },
    { key: 'hanger', label: '행거', get: (r: TaskRow) => r.hanger, set: (r: TaskRow, v: string) => ({ ...r, hanger: v }) },
    ...hosts.map(h => ({ key: `hand-${h}`, label: `${h} 핸들링`, get: (r: TaskRow) => r.hand[h] || '', set: (r: TaskRow, v: string) => ({ ...r, hand: { ...r.hand, [h]: v } }) })),
    ...hosts.map(h => ({ key: `wear-${h}`, label: `${h} 착장`, get: (r: TaskRow) => r.wear[h] || '', set: (r: TaskRow, v: string) => ({ ...r, wear: { ...r.wear, [h]: v } }) })),
    ...models.map(m => ({ key: `model-${m}`, label: `모델 ${m} 착장`, get: (r: TaskRow) => r.model[m] || '', set: (r: TaskRow, v: string) => ({ ...r, model: { ...r.model, [m]: v } }) })),
  ];

  const savedAt = saved?.updatedAt && !isNaN(Date.parse(saved.updatedAt)) ? new Date(saved.updatedAt) : null;

  return (
    <section className="page-section active" id="page-task">
      <div style={{ display: 'flex', gap: '16px', height: 'calc(100vh - var(--nav-height) - 40px)', minHeight: '540px' }}>

        {/* ===== 왼쪽: 방송 선택 · 설정 · 상품 ===== */}
        <div className="task-left" style={{ width: '310px', flexShrink: 0, display: 'flex', flexDirection: 'column', gap: '10px', overflow: 'hidden' }}>
          <div className="dash-card" style={{ padding: '14px', flexShrink: 0 }}>
            <div className="dash-title" style={{ marginBottom: '12px', fontSize: '14px' }}>방송 선택</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', overflowX: 'auto', gap: '8px', paddingBottom: '4px' }}>
                {uniqueDates.length === 0
                  ? <div style={{ padding: '20px', textAlign: 'center', color: '#999', width: '100%' }}>우리 상품이 편성된 일정이 없습니다.</div>
                  : uniqueDates.map(d => {
                    const [y, mo, da] = d.split('-').map(Number);
                    const hasTask = Object.keys(allTasks || {}).some(k => k.startsWith(d));
                    return (
                      <button key={d} className={`date-btn ${d === currentDate ? 'active' : ''}`}
                        style={{ height: '54px', minWidth: '58px', flexDirection: 'column', gap: '2px', position: 'relative' }}
                        onClick={() => changeSlot(() => { setCurrentDate(d); setCurrentTime(null); })}>
                        <span style={{ fontSize: '12px', opacity: 0.8 }}>{mo}.{da}</span>
                        <span style={{ fontWeight: 'bold', fontSize: '16px' }}>{DOW[new Date(y, mo - 1, da).getDay()]}</span>
                        {hasTask && <span className="task-dot" />}
                      </button>
                    );
                  })}
              </div>
              <div style={{ display: 'flex', overflowX: 'auto', gap: '8px', paddingBottom: '4px' }}>
                {uniqueTimes.map(t => (
                  <button key={t} className={`date-btn ${t === currentTime ? 'active' : ''}`}
                    style={{ height: '40px', minWidth: '70px', borderRadius: '20px', position: 'relative' }}
                    onClick={() => changeSlot(() => setCurrentTime(t))}>
                    {t}
                    {(allTasks || {})[`${currentDate} ${t}`] && <span className="task-dot" />}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="dash-card" style={{ padding: '14px', flexShrink: 0 }}>
            <div className="dash-title" style={{ marginBottom: '10px', fontSize: '14px' }}>방송 설정</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label className="task-label">호스트
                <input type="text" placeholder="예: 지민, 서연 (쉼표로 구분)" value={hostsInput}
                  onChange={e => { setHostsInput(e.target.value); setDirty(true); }} className="task-text" />
              </label>
              <label className="task-label">모델
                <input type="text" placeholder="예: 모델A, 모델B (없으면 비워두기)" value={modelsInput}
                  onChange={e => { setModelsInput(e.target.value); setDirty(true); }} className="task-text" />
              </label>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <span className="task-label" style={{ flex: 1 }}>구간 수</span>
                <input type="number" min="1" max="10" value={sectionsCount} onChange={e => setSectionsCount(e.target.value)}
                  style={{ width: '50px', padding: '8px 4px', border: '1px solid #e0e0e0', borderRadius: '8px', fontSize: '14px', fontWeight: 800, textAlign: 'center' }} />
                <button onClick={applySectionCount} className="task-btn primary">적용</button>
              </div>
            </div>
          </div>

          <div className="dash-card" style={{ padding: '14px', flex: 1, overflowY: 'auto' }}>
            <div className="dash-title" style={{ marginBottom: '6px', fontSize: '14px' }}>이 방송의 우리 상품</div>
            <div style={{ fontSize: '11px', color: '#999', marginBottom: '10px' }}>구간으로 끌어다 놓거나, 구간 번호 버튼을 누르세요.</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {slotItems.length === 0
                ? <div style={{ color: '#999', fontSize: '13px', textAlign: 'center', padding: '20px 0' }}>{slot ? '이 방송에 우리 상품이 없습니다.' : '날짜와 시간을 선택해주세요.'}</div>
                : slotItems.map(si => {
                  const m: any = getMaster(si.code) || si;
                  const isPlaced = placed.has(String(si.code));
                  return (
                    <div key={si.code} draggable onDragStart={() => setDragCode(String(si.code))} onDragEnd={() => { setDragCode(null); setDragOver(null); }}
                      style={{ display: 'flex', gap: '10px', padding: '8px', borderRadius: '8px', border: '1px solid #eee', background: isPlaced ? '#f7f5fc' : '#fff', cursor: 'grab', alignItems: 'center', opacity: isPlaced ? 0.6 : 1 }}>
                      <img src={getProductImage(m) || NO_IMG} alt="" style={{ width: '46px', height: '46px', objectFit: 'contain', borderRadius: '4px', flexShrink: 0 }}
                        onClick={() => navigate(`/detail/${si.code}`)} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '11px', color: 'var(--primary)', fontWeight: 800 }}>{m.brand}</div>
                        <div style={{ fontSize: '12px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</div>
                        <div style={{ display: 'flex', gap: '4px', marginTop: '4px', flexWrap: 'wrap' }}>
                          {sections.map(s => (
                            <button key={s.id} className="task-sec-btn" onClick={() => addToSection(s.id, String(si.code))}>{s.id}</button>
                          ))}
                          {isPlaced && <span style={{ fontSize: '10px', color: 'var(--primary)', fontWeight: 700, alignSelf: 'center' }}>배치됨</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* ===== 오른쪽: 구간별 작업표 ===== */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div className="task-toolbar">
            <div style={{ fontWeight: 800, fontSize: '15px' }}>{slot ? `${slot} 방송 작업수행서` : '작업수행서'}</div>
            <div style={{ fontSize: '12px', color: dirty ? 'var(--cj-red, #e22d4b)' : '#999', fontWeight: 700 }}>
              {dirty ? '저장 안 됨' : saved && !savedAt ? '가상 데이터' : savedAt ? `저장됨 ${savedAt.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : '아직 작성 안 함'}
            </div>
            <div style={{ flex: 1 }} />
            {saved && <button className="task-btn" onClick={handleDelete} disabled={saving}>삭제</button>}
            <button className="task-btn" onClick={() => window.print()}>인쇄</button>
            <button className="task-btn primary" onClick={handleSave} disabled={saving || !slot}>{saving ? '저장 중…' : '저장'}</button>
          </div>

          <div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '20px' }}>
            {sections.map(sec => (
              <div key={sec.id} className={`dash-card task-section ${dragOver === sec.id ? 'drag-over' : ''}`}
                onDragOver={e => { e.preventDefault(); setDragOver(sec.id); }}
                onDragLeave={() => setDragOver(null)}
                onDrop={e => { e.preventDefault(); if (dragCode) addToSection(sec.id, dragCode); setDragOver(null); }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                  <h4 style={{ margin: 0, fontSize: '15px', color: '#111', borderBottom: '2px solid var(--primary)', paddingBottom: '4px' }}>구간 {sec.id}</h4>
                  <span style={{ fontSize: '12px', color: '#999' }}>{sec.rows.length}개 상품</span>
                </div>
                <textarea placeholder="구간 특이사항 (비워두면 편성표에 안 보여요)" value={sec.note}
                  onChange={e => edit(prev => prev.map(s => s.id === sec.id ? { ...s, note: e.target.value } : s))}
                  className="task-note" rows={2} />

                {sec.rows.length === 0
                  ? <div className="task-drop-hint">왼쪽 상품을 여기로 끌어다 놓으세요</div>
                  : (
                    <div style={{ overflowX: 'auto' }}>
                      <table className="task-table">
                        <thead>
                          <tr>
                            <th style={{ minWidth: '200px', textAlign: 'left' }}>상품</th>
                            {sizeCols.map(c => <th key={c.key} style={{ minWidth: '72px' }}>{c.label}</th>)}
                            <th style={{ minWidth: '160px' }}>메모</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sec.rows.map((row, idx) => {
                            const m: any = getMaster(row.code) || {};
                            const sizes = sizeList(row.code);
                            const listId = `sizes-${row.code}`;
                            const supply = supplyText(row.code);
                            return (
                              <tr key={row.code}>
                                <td>
                                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                                      <button className="task-mini" onClick={() => moveRow(sec.id, idx, -1)} disabled={idx === 0}>▲</button>
                                      <button className="task-mini" onClick={() => moveRow(sec.id, idx, 1)} disabled={idx === sec.rows.length - 1}>▼</button>
                                    </div>
                                    <img src={getProductImage(m) || NO_IMG} alt="" style={{ width: '40px', height: '40px', objectFit: 'contain', borderRadius: '4px' }} />
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                      <div style={{ fontSize: '10px', color: 'var(--primary)', fontWeight: 800 }}>{m.brand}</div>
                                      <div style={{ fontSize: '12px', fontWeight: 600, lineHeight: 1.3 }}>{m.name || row.code}</div>
                                      {supply && <div style={{ fontSize: '10px', color: '#888', marginTop: '2px' }}>준비물: {supply}</div>}
                                    </div>
                                    <button onClick={() => removeRow(sec.id, row.code)} title="빼기"
                                      style={{ background: 'none', border: 'none', color: '#bbb', cursor: 'pointer', fontSize: '16px' }}>×</button>
                                  </div>
                                  <datalist id={listId}>{sizes.map(s => <option key={s} value={s} />)}</datalist>
                                </td>
                                {sizeCols.map(c => (
                                  <td key={c.key}>
                                    <input list={listId} value={c.get(row)} placeholder="-" style={inputStyle}
                                      onChange={e => editRow(sec.id, row.code, r => c.set(r, e.target.value))} />
                                  </td>
                                ))}
                                <td>
                                  <input value={row.memo} placeholder="메모" style={{ ...inputStyle, textAlign: 'left', fontWeight: 500 }}
                                    onChange={e => editRow(sec.id, row.code, r => ({ ...r, memo: e.target.value }))} />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
              </div>
            ))}
            {hosts.length === 0 && sections.some(s => s.rows.length) && (
              <div style={{ fontSize: '12px', color: '#999' }}>왼쪽 '호스트'에 이름을 넣으면 호스트별 핸들링·착장 칸이 생겨요.</div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

export default TaskPage;

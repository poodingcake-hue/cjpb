import { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { getProductImage } from '../utils/helpers';
import { useNavigate } from 'react-router-dom';
import WeatherBadge from '../components/WeatherBadge';

const parseTime = (timeStr: any) => {
  if (!timeStr) return 0;
  const match = timeStr.match(/(\d{1,2}):(\d{1,2})/);
  if (match) return parseInt(match[1]) * 60 + parseInt(match[2]);
  return 0;
};

const SchedulePage = () => {
  const { allItems, allStockMap, selDate, setSelDate, initApp, isLoading, allSupplies, allWeather, allTasks } = useAppStore();
  const navigate = useNavigate();
  // 전체내역(미보유 상품 포함)을 펼쳐 둔 시간대
  const [expandedTimes, setExpandedTimes] = useState<Set<string>>(new Set());

  const toggleTime = (time: string) => {
    setExpandedTimes(prev => {
      const next = new Set(prev);
      if (next.has(time)) next.delete(time);
      else next.add(time);
      return next;
    });
  };

  useEffect(() => {
    if (allItems.length === 0 && !isLoading) {
      initApp();
    }
  }, [allItems, isLoading, initApp]);

  // 등록된(=보유 중인) 상품 코드. 편성표 본문은 이 코드에 해당하는 상품만 노출한다.
  const masterCodes = useMemo(() => {
    const codes = new Set(allItems.filter(i => i.isMaster).map(i => String(i.code)));
    allItems.filter(i => i.isMaster && i.extra_codes).forEach(i => {
      String(i.extra_codes).split(',').forEach(c => {
        const trimmed = c.trim();
        if (trimmed) codes.add(trimmed);
      });
    });
    if (allStockMap) {
      Object.keys(allStockMap).forEach(code => codes.add(String(code)));
    }
    return codes;
  }, [allItems, allStockMap]);

  const dates = useMemo(() => {
    const dSet = new Set<string>();
    const today = new Date();
    // Use local YYYY-MM-DD
    const todayKst = new Date(today.getTime() - (today.getTimezoneOffset() * 60000)).toISOString().split('T')[0];

    allItems.forEach(i => {
      if (!i.isMaster && i.dateKey && i.dateKey >= todayKst && masterCodes.has(String(i.code))) {
        dSet.add(i.dateKey);
      }
    });
    
    return Array.from(dSet).sort();
  }, [allItems, masterCodes]);

  useEffect(() => {
    if (!selDate && dates.length > 0) {
      setSelDate(dates[0]);
    }
  }, [dates, selDate, setSelDate]);

  // 대표 상품과 '함께 방송하는 상품'에 같은 코드가 중복 수집될 수 있어 시간대별로 중복을 제거한다
  const groupByTime = (items: any[]) => {
    const groups: Record<string, any[]> = {};
    const seen: Record<string, Set<string>> = {};
    items.forEach(item => {
      const tmMatch = item.date ? item.date.match(/(\d{1,2}:\d{1,2})/) : null;
      // 같은 시각이라도 채널(TV LIVE / 라이브쇼)이 다르면 다른 방송이라 따로 묶는다
      const tm = tmMatch ? tmMatch[1].padStart(5, '0') : "시간미상";
      const key = item.channel ? `${tm}|${item.channel}` : tm;
      if (!groups[key]) { groups[key] = []; seen[key] = new Set(); }
      const code = String(item.code);
      if (seen[key].has(code)) return;
      seen[key].add(code);
      groups[key].push(item);
    });
    return groups;
  };

  // 선택한 날짜에 편성된 상품 전체 (미보유 상품 포함) — '전체내역'용
  const fullScheduleGroups = useMemo(() => {
    if (!selDate) return {};

    return groupByTime(
      allItems
        .filter(i => !i.isMaster && i.dateKey === selDate)
        .sort((a, b) => parseTime(a.date) - parseTime(b.date))
    );
  }, [allItems, selDate]);

  const scheduleGroups = useMemo(() => {
    if (!selDate) return {};

    const filtered = allItems
      .filter(i => !i.isMaster && i.dateKey === selDate && masterCodes.has(String(i.code)))
      .sort((a, b) => parseTime(a.date) - parseTime(b.date));

    return groupByTime(filtered);
  }, [allItems, masterCodes, selDate]);

  const channelRank = (k: string) => (k.includes('|라이브쇼') ? 1 : 0);
  const sortedTimes = Object.keys(scheduleGroups).sort((a, b) => parseTime(a) - parseTime(b) || channelRank(a) - channelRank(b));

  if (isLoading) {
    return <div id="loading-overlay" style={{ display: 'flex' }}><div className="spinner-border text-primary" role="status"><span className="visually-hidden">Loading...</span></div></div>;
  }

  const getDisplayItem = (item: any) => {
    if (!item.isMaster) {
      const master = allItems.find(m => m.isMaster && (
        String(m.code) === String(item.code) ||
        (m.extra_codes && String(m.extra_codes).split(',').map(s => s.trim()).includes(String(item.code)))
      ));
      if (master) {
        return {
          ...item,
          brand: master.brand || item.brand,
          name: master.name || item.name,
          image: master.image || item.image,
          masterCode: master.code
        };
      }
    }
    return item;
  };

  const handleCardClick = (item: any) => {
    const displayItem = getDisplayItem(item);
    navigate(`/detail/${displayItem.masterCode || item.code}`);
  };

  // 보유 상품을 먼저, 펼친 경우 나머지 편성 상품을 뒤에 이어 붙인다
  const getRenderItems = (time: string) => {
    const owned = scheduleGroups[time] || [];
    if (!expandedTimes.has(time)) return owned;

    const ownedCodes = new Set(owned.map(i => String(i.code)));
    const others = (fullScheduleGroups[time] || []).filter(i => !ownedCodes.has(String(i.code)));
    return [...owned, ...others];
  };

  return (
    <section className="page-section active" id="page-schedule">
      <div id="dateScroller" className="date-scroller">
        {dates.map(d => {
          const parsed = new Date(d);
          const days = ['일', '월', '화', '수', '목', '금', '토'];
          const dayName = isNaN(parsed.getDay()) ? '' : days[parsed.getDay()];
          const dateNum = isNaN(parsed.getDate()) ? d : parsed.getDate();
          
          return (
            <button 
              key={d} 
              className={`date-btn ${d === selDate ? 'active' : ''}`}
              onClick={() => { setSelDate(d); setExpandedTimes(new Set()); }}
            >
              {dayName}<br />{dateNum}
            </button>
          );
        })}
      </div>

      <div id="scheduleContainer">
        {sortedTimes.length === 0 ? (
          <p style={{ padding: '20px' }}>해당 날짜에 편성된 일정이 없습니다.</p>
        ) : (
          sortedTimes.map(time => {
            const isExpanded = expandedTimes.has(time);

            return (
              <div key={time}>
                <div className="time-divider">
                  <span>{time.split('|')[0]} 방송</span>
                  {time.includes('|') && (
                    <span className={`channel-badge ${time.endsWith('|라이브쇼') ? 'is-live' : 'is-tv'}`}>{time.split('|')[1]}</span>
                  )}
                  <WeatherBadge weather={allWeather} date={selDate} time={time} />
                  <button
                    type="button"
                    className={`schedule-more-btn ${isExpanded ? 'active' : ''}`}
                    onClick={() => toggleTime(time)}
                    title={isExpanded ? '보유 상품만 보기' : `전체내역 보기 (${(fullScheduleGroups[time] || []).length}개)`}
                    aria-label={isExpanded ? '보유 상품만 보기' : '전체내역 보기'}
                    aria-expanded={isExpanded}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="7" height="7" rx="1.5" />
                      <rect x="14" y="3" width="7" height="7" rx="1.5" />
                      <rect x="3" y="14" width="7" height="7" rx="1.5" />
                      {isExpanded
                        ? <path d="M14 17.5h7" />
                        : <path d="M14 17.5h7M17.5 14v7" />}
                    </svg>
                  </button>
                </div>
                {(() => {
                  const task = (allTasks || {})[`${selDate} ${time.split('|')[0]}`];
                  const hasRows = task && (task.sections || []).some((sec: any) => sec.rows?.length);
                  if (!hasRows || isExpanded) return null;
                  return (
                    <div className="task-view">
                      {task.sections.filter((sec: any) => sec.rows?.length || sec.note).map((sec: any) => (
                        <div key={sec.id} className="task-view-sec">
                          <div className="task-view-head">
                            <span className="task-view-no">구간 {sec.id}</span>
                            <span className="task-view-count">{sec.rows.length}개</span>
                            {sec.note && <span className="task-view-note">{sec.note}</span>}
                            {sec.rows.length > 2 && <span className="task-view-more" aria-label="옆으로 넘겨 보기">👉</span>}
                          </div>
                          <div className="task-swipe">
                            {sec.rows.map((row: any, idx: number) => {
                              const d = getDisplayItem({ code: row.code, isMaster: false });
                              const supply = allSupplies?.find(x => String(x.code) === String(d.masterCode || row.code))?.text;
                              const sizes = (o: Record<string, string>, tag: string) =>
                                Object.entries(o || {}).filter(([, v]) => v).map(([k, v]) => (
                                  <div key={tag + k} className="tv-line"><b>{k}{tag}</b> <em>{v}</em></div>
                                ));
                              return (
                                <div key={row.code} className="task-card" onClick={() => navigate(`/detail/${d.masterCode || row.code}`)}>
                                  <div className="task-card-body">
                                    <div className="task-card-img">
                                      <img src={getProductImage(d) || ''} alt={d.name} />
                                      <span className="task-card-no">{idx + 1}</span>
                                    </div>
                                    <div className="task-card-info">
                                      {(row.main || row.hanger) && (
                                        <div className="tv-line">{row.main && <><em className="tv-main">{row.main}</em> </>}{row.hanger && <><b>행거</b> <em>{row.hanger}</em></>}</div>
                                      )}
                                      {Object.keys({ ...(row.hand || {}), ...(row.wear || {}) }).map(h => (
                                        <div key={h}>
                                          {row.hand?.[h] && <div className="tv-line"><b>{h}H</b> <em>{row.hand[h]}</em></div>}
                                          {row.wear?.[h] && <div className="tv-line"><b>{h}F</b> <em>{row.wear[h]}</em></div>}
                                        </div>
                                      ))}
                                      {sizes(row.model, 'F')}
                                      {row.memo && <div className="tv-memo">{row.memo}</div>}
                                      {supply && <div className="tv-supply">{supply}</div>}
                                    </div>
                                  </div>
                                  <div className="task-card-name">{d.name}</div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
                {!((allTasks || {})[`${selDate} ${time.split('|')[0]}`]?.sections || []).some((sec: any) => sec.rows?.length) || isExpanded ? (
                <div className="product-grid schedule-grid">
                  {getRenderItems(time).map((rawItem: any) => {
                    const isOwned = masterCodes.has(String(rawItem.code));
                    const displayItem = isOwned ? getDisplayItem(rawItem) : rawItem;
                    const targetCode = displayItem.masterCode || displayItem.code;
                    const supplyObj = allSupplies?.find(s => String(s.code) === String(targetCode));
                    const overlay = (supplyObj && supplyObj.text) ? <div className="supplies-overlay">{supplyObj.text}</div> : null;

                    return (
                      <div
                        key={rawItem.code}
                        className={`p-card ${isOwned ? 'is-owned' : 'is-unowned'}`}
                        onClick={isOwned ? () => handleCardClick(rawItem) : undefined}
                      >
                        <div className="p-img-box">
                          <img src={getProductImage(displayItem) || 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="%23f8f9fa"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="14" fill="%23adb5bd">No Image</text></svg>'} className="p-img" alt={displayItem.name} />
                          {overlay}
                        </div>
                        <div className="p-info">
                          <div className="p-brand">{displayItem.brand || ''}</div>
                          <div className="p-name">{displayItem.name || ''}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};

export default SchedulePage;

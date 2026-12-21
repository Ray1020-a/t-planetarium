// Visit logging (Stage 7). Records only a participant ID (V01 = VR group, D01 = desktop
// group; no names), what was looked at and for how long. Data stays in this browser's
// localStorage and is never sent anywhere; the experimenter exports a CSV.
const KEY = 'vr-planetarium-log-v1';
export const ID_PATTERN = /^[VvDd]\d{2,3}$/;
export const groupOf = (id) => (/^[Vv]/.test(id) ? 'VR 組' : '電腦組');

const EVENT_NAMES = {
  booth: '攤位停留',
  card: '開介紹卡',
  measure: '測距',
  voyage: '啟航',
  explore: '參觀天體',
  hotspot: '熱點',
  compare: '與地球比大小',
  tutorial: '使用教學',
  tour: '自動導覽',
  session: '總參觀時間',
};

function readAll() {
  try {
    const raw = localStorage.getItem(KEY);
    const data = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.warn('讀取參觀紀錄失敗', err);
    return [];
  }
}
function writeAll(rows) {
  try {
    localStorage.setItem(KEY, JSON.stringify(rows));
    return true;
  } catch (err) {
    console.warn('儲存參觀紀錄失敗（可能是隱私模式或空間不足）', err);
    return false;
  }
}

export function createLogger() {
  let participant = null; // { id, group }
  let sessionStart = null;
  const open = new Map(); // key → { type, body, start }

  function push(row) {
    if (!participant) return;
    const rows = readAll();
    rows.push(row);
    writeAll(rows);
  }
  function record(type, body, start, end) {
    push({
      id: participant.id,
      group: participant.group,
      event: EVENT_NAMES[type] || type,
      body: body || '',
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
      seconds: +((end - start) / 1000).toFixed(1),
    });
  }

  return {
    get participant() {
      return participant;
    },
    start(id) {
      participant = id ? { id: id.toUpperCase(), group: groupOf(id) } : null;
      sessionStart = Date.now();
    },
    // Instant event (a click): start = end.
    event(type, body) {
      if (!participant) return;
      const now = Date.now();
      record(type, body, now, now);
    },
    // Timed event: begin(key) … end(key).
    begin(type, body, key = type) {
      if (!participant) return;
      this.end(key);
      open.set(key, { type, body, start: Date.now() });
    },
    end(key) {
      const o = open.get(key);
      if (!o) return;
      open.delete(key);
      record(o.type, o.body, o.start, Date.now());
    },
    finish() {
      if (!participant) return;
      for (const k of [...open.keys()]) this.end(k);
      record('session', '', sessionStart, Date.now());
      sessionStart = Date.now();
    },
    count: () => readAll().length,
    clear: () => writeAll([]),
    // CSV with a BOM so Excel opens the Chinese headers correctly.
    toCSV() {
      const head = ['受測編號', '組別', '事件', '天體', '開始時間', '結束時間', '秒數'];
      const esc = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
      const lines = readAll().map((r) => [r.id, r.group, r.event, r.body, r.start, r.end, r.seconds].map(esc).join(','));
      return '\uFEFF' + [head.join(','), ...lines].join('\r\n');
    },
    download() {
      const blob = new Blob([this.toCSV()], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `參觀紀錄-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 1000);
    },
  };
}

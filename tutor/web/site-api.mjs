// 網頁版的「本機服務」：LiveClient 原本用 HTTP 問 server.js 的事，這裡直接在瀏覽器裡做。
// 出題、判題、存筆記都在使用者自己的裝置上；唯一的網路請求是拿使用者的 key 向 Google 換短期 token。
import { Lesson, ToolError } from './core-engine.mjs';
import { checkBank } from './core-bank.mjs';
import { createTools, openLive, viewing } from './core-lesson.mjs';
import { renderNote, noteName, renderTranscript, transcriptName, titled } from './core-note.mjs';
import { markSection, putNote } from './site-progress.mjs';

/**
 * cfg       site-config 的 LIVE，加上 key（用 getter，換 key 之後不用重新整理）
 * store     site-store 的 createStore
 * load(id)  回傳 { bank, page }
 * warn(msg) 進度存不進瀏覽器時通知畫面
 * lock(id)  同一回只能在一個分頁上課，不然兩邊會互相蓋掉。回傳放開的函式；別的分頁正在用就回傳 null
 */
export function createSiteApi({ cfg, store, load, fetchImpl, warn = () => {}, lock = async () => () => {} }) {
  let release = () => {};
  const lessons = new Map();
  const find = id => { const x = lessons.get(id); if (!x) throw new Error('這堂課已經不在了，請重新開始'); return x; };
  const wrap = (lesson, page) => { const x = { lesson, page, anims: new Map(), transcript: [], note: null, marked: new Map() }; lessons.set(lesson.id, x); return x; };
  /** 要記進度的狀態；還沒碰過的節不記 */
  const statusOf = r => (r.status !== 'open' ? r.status : r.probe ? 'open' : null);

  function endLesson(x, args = {}) {
    if (!x.lesson.ended) {
      const now = new Date(), info = { lesson: x.lesson, page: x.page, now };
      const name = `${noteName(info)}.md`;
      x.note = { bank: x.lesson.bank.id, title: titled(x.lesson, x.page), name, text: renderNote({ ...info, summary: args.summary, takeaways: Array.isArray(args.takeaways) ? args.takeaways : [] }) };
      const open = x.lesson.scope.find(r => r.status !== 'passed');
      x.lesson.pending = null;
      x.lesson.ended = { file: name, wip: !!open, ...(open && { resume: open.n }) };
    }
    if (x.transcript.length) x.lesson.ended.transcript = transcriptName(x.lesson.ended.file);
    return { saved: true, ...x.lesson.ended };
  }
  const TOOL = createTools(endLesson);

  /** 每次作答、換節、下課後都存。存不進去不能讓課停下來，但要說 */
  async function commit(x) {
    if (x.noteSaved) return; // 已經下課存好了。別的分頁可能接著上，不能再動它的進度
    const { lesson } = x, bank = lesson.bank.id;
    const changed = lesson.records.map(r => [r.n, statusOf(r)]).filter(([n, s]) => s && x.marked.get(n) !== s);
    const note = x.note;
    try {
      await store.update(doc => {
        for (const [n, s] of changed) markSection(doc, bank, n, s);
        if (note && !x.noteSaved) putNote(doc, lesson.id, note);
      }, { active: { [bank]: lesson.ended ? null : lesson.save() } });
      for (const [n, s] of changed) x.marked.set(n, s);
      if (note) { x.noteSaved = true; if (x.current) release(); }
      if (lesson.ended) delete lesson.ended.unsaved_note;
    } catch (e) {
      if (lesson.ended) lesson.ended.unsaved_note = true;
      warn(`進度存不進這個瀏覽器（${e.message || e}）。${lesson.ended ? '請先下載筆記，再關掉這一頁。' : '課可以繼續上，下課後請下載筆記。'}`);
    }
  }
  function restore({ bank, page }, state) {
    const x = wrap(Lesson.restore({ bank, state }), page);
    for (const r of x.lesson.records) if (statusOf(r)) x.marked.set(r.n, statusOf(r)); // 上次已經記過，不要蓋上新的時間
    return x;
  }

  async function begin(id, section, resume) {
    const at = await load(id), err = checkBank(at.bank, at.page);
    if (err.length) throw new Error('題庫和這一頁對不上。請重新整理網頁再試一次。');
    const state = await store.active(id);
    if (resume) {
      if (!state) throw new Error('找不到上次的進度，請選一節重新開始。');
      return restore(at, state);
    }
    const lesson = new Lesson({ id: crypto.randomUUID(), bank: at.bank, start: Number(section) });
    // 重新開始之前，上次沒下課的那一堂先存成筆記
    if (state) {
      let old = null;
      try { old = restore(at, state); } catch { warn('教材更新過，上次沒上完的那一堂接不回來。已經通過的節還在。'); }
      if (old?.lesson.records.some(r => r.probe)) {
        endLesson(old); await commit(old);
        if (!old.noteSaved) throw new Error('上次那堂課的筆記存不進這個瀏覽器，所以沒有開新的一堂。請先選「接續上次」，下課後下載筆記。');
      }
    }
    return wrap(lesson, at.page);
  }

  /** 每一種連不上的原因都要說怎麼辦 */
  function explain(e) {
    if (!e.googleStatus) return e.status ? e : new Error('連不上 Google。請檢查網路，再按「繼續」。');
    const how = e.googleStatus === 429 ? '額度用完或太頻繁。請稍後再按「繼續」，或按「API key」換一把。' : e.googleStatus < 500 ? '如果是 key 的問題，請按「API key」換一把，再按「繼續」。' : 'Google 暫時有問題，請稍後再按「繼續」。';
    return new Error(`${e.message}。${how}`);
  }

  const API = {
    async start({ bank: id, section = 1, resume = false }) {
      release();
      const held = await lock(id);
      if (!held) throw new Error('這一回正在另一個分頁上課。請到那裡繼續，或先關掉那個分頁。');
      release = held;
      try { const x = await begin(id, section, resume); x.current = true; return x.lesson.snapshot(); } catch (e) { release(); throw e; }
    },
    async connect({ id, plain = false }) {
      const x = find(id);
      if (x.lesson.ended) throw new Error('這堂課已經結束');
      if (!cfg.key) throw new Error('還沒有 API key。請按「API key」貼上你的 key，再按「繼續」。');
      return openLive({ cfg, x, plain, fetchImpl }).catch(e => { throw explain(e); });
    },
    async tool({ id, name, args, said }) {
      const x = find(id);
      const fail = error => ({ result: { error }, lesson: x.lesson.snapshot() });
      if (!Object.hasOwn(TOOL, name)) return fail(`沒有這個工具：${name}`);
      try {
        if (x.lesson.ended && name !== 'end_session') throw new ToolError('這堂課已經結束');
        const result = TOOL[name](x, { ...(args && typeof args === 'object' ? args : {}), said });
        if (!name.startsWith('point_')) await commit(x);
        return { result, lesson: x.lesson.snapshot() };
      } catch (e) {
        if (!(e instanceof ToolError)) throw e;
        return fail(e.message);
      }
    },
    async answer({ id, question_id, choice }) {
      const x = find(id), result = x.lesson.submitAnswer({ question_id, choice, source: 'click' });
      await commit(x);
      return { result, lesson: x.lesson.snapshot() };
    },
    /** 讀者自己把動畫停在哪一步，和本機服務相同 */
    async viewing({ id, ...what }) { viewing(find(id), what); return {}; },
    /** 逐字稿只留在記憶體，下課後讓使用者自己下載 */
    async transcript({ id, lines }) { find(id).transcript.push(...lines); return {}; },
    async log() { return {}; },
    async end({ id }) {
      const x = find(id), result = endLesson(x);
      await commit(x);
      return { result, lesson: x.lesson.snapshot() };
    },
  };

  const api = async (name, body) => { if (!Object.hasOwn(API, name)) throw new Error('沒有這個功能'); return API[name](body); };
  /** 下課後可以下載的檔案：[{ name, text }] */
  api.files = id => {
    const { lesson, page, note, transcript } = find(id);
    if (!note) return [];
    return [{ kind: '筆記', name: note.name, text: note.text },
      ...(transcript.length ? [{ kind: '逐字稿', name: transcriptName(note.name), text: renderTranscript({ note: note.name, lesson, page, lines: transcript }) }] : [])];
  };
  return api;
}

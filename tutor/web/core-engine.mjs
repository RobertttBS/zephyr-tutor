// 一堂課的狀態。順序和對錯都由這裡決定，不由模型決定。
const KEYS = ['A', 'B', 'C', 'D'];

const DEPTH = {
  solid: '使用者的方向正確。講解可以精簡，直接談機制和實際數字。',
  partial: '使用者懂一部分。從他說對的地方接下去，補上缺的那一塊。',
  misconception: '使用者有常見的誤解。先不要說「錯」，用一個反例讓他自己發現，再講解。',
  unsure: '使用者還沒有想法。從最簡單的例子或類比開始，一次只講一個概念。',
  skipped: '沒有做探底題，直接進入確認。',
};

/** 上完一節後停下來，換節由使用者決定（API key 版） */
const ASK_NEXT = '這一節的話都講完後，問他：「還有沒有想問的問題？沒問題的話可以按「進入下一節」，或跟我說要進下一節。」然後停下來等他。他有問題就回答，答完再問一次。只有他明確說要進下一節時，才呼叫 next_section。';
/** 最後一節的收尾（API key 版）：結束要靠按鈕，口頭承諾不算 */
const ASK_END = '這一回全部上完了。該講的都講完後，問他還有沒有想問或想補充的，並告訴他：「沒問題的話，請按「結束並存筆記」，筆記就會存好。」然後停下來等他。他問要不要自己按時，就明確請他按這個按鈕，不要說「不用按」或「我幫你結束」。只有他明確說要結束時，才呼叫 end_session。';
const ASK_DEEPER = '再問一個比較深的小問題。';

class ToolError extends Error {}

class Lesson {
  constructor({ id, bank, start = 1, now = new Date(), remote = false }) {
    if (!bank.sections[start - 1]) throw new ToolError('沒有這一節');
    // 遠端語音（Antigravity、Claude Code）的前台會自己接話，口頭問題叫不醒家教；只有畫面上的題目可以
    this.remote = remote;
    this.id = id; this.bank = bank; this.start = start; this.startedAt = now;
    this.idx = start - 1;
    this.furthest = start;
    this.pending = null; // 目前顯示在畫面上、還沒作答的題目
    this.lastQuestion = null;
    this.deferred = [];
    this.records = bank.sections.map(s => ({ n: s.n, title: s.title, probe: null, confirm: [], status: 'open' }));
    this.ended = null;
  }

  get section() { return this.bank.sections[this.idx]; }
  get record() { return this.records[this.idx]; }
  get last() { return this.idx === this.bank.sections.length - 1; }
  /** 探底後怎麼講 */
  depth(level) { return DEPTH[level] + (level === 'solid' && !this.remote ? ASK_DEEPER : ''); }
  /** 這堂課範圍內的紀錄：從開始的那一節到最後一節 */
  get scope() { return this.records.slice(this.start - 1); }
  get complete() { return this.scope.every(r => r.status === 'passed'); }

  view(q, kind) {
    return { question_id: q.id, kind, question: q.q, options: q.options.map((o, i) => ({ key: KEYS[i], text: o.text })) };
  }

  /** 這一節接下來會出的題目，不含答案。有題目在等作答，或這一節已確認完時是 null */
  get upcoming() {
    const r = this.record, s = this.section;
    if (this.pending || r.status !== 'open') return null;
    return r.probe ? this.view(s.confirm[r.confirm.length], 'confirm') : this.view(s.probe, 'probe');
  }

  /** 作答後該講的教材依據：探底後講第一題確認題要用的內容，確認題答錯就重講那一題 */
  evidenceAfter({ question_id, kind, correct }) {
    const { confirm } = this.section;
    if (kind === 'probe') return confirm[0].evidence;
    return correct ? [] : confirm.find(q => q.id === question_id)?.evidence || [];
  }

  /** 現在該講的教材依據，用在還沒作答就開始講解時也一樣 */
  get evidence() {
    const r = this.record, last = r.confirm.at(-1);
    if (r.status !== 'open') return [];
    return last ? this.evidenceAfter({ ...last, kind: 'confirm' }) : this.evidenceAfter({ kind: 'probe' });
  }

  /** 依目前進度決定下一題，模型只能說要探底還是確認 */
  /** said：上次判定之後家教講了幾個字，由畫面回報。太少代表還沒講解，不能直接出確認題 */
  showQuestion({ kind, said, skip_probe = false }) {
    const r = this.record, s = this.section;
    if (kind === 'confirm' && skip_probe === true && !r.probe) {
      if (r.status !== 'open') throw new ToolError('這一節已經確認完了。請呼叫 next_section。');
      if (said < 60) throw new ToolError('還沒講解。先把這一節的重點講完整，再出確認題。');
      r.probe = { question_id: s.probe.id, kind: 'probe', choice: null, level: 'skipped', text: '沒有作答', question: s.probe.q, source: null };
      this.pending = null;
    }
    if (this.pending) return { ...this.view(this.pending.q, this.pending.kind), note: '這一題已經在畫面上，等使用者回答。' };
    let q;
    if (kind === 'probe') {
      if (r.probe) throw new ToolError('這一節已經探底過了。請講解，然後用 kind=confirm 出確認題。');
      q = s.probe;
    } else if (kind === 'confirm') {
      if (!r.probe) throw new ToolError('還沒探底。請先用 kind=probe 出探底題。');
      if (r.status !== 'open') throw new ToolError('這一節已經確認完了。請呼叫 next_section。');
      if (said < 60) throw new ToolError('還沒講解。先把這一節的重點講完整，再出確認題。');
      q = s.confirm[r.confirm.length];
    } else throw new ToolError('kind 只能是 probe 或 confirm');
    this.pending = { q, kind };
    this.lastQuestion = q.id;
    return { ...this.view(q, kind), note: '題目已經顯示在畫面上。請把題目唸出來，選項簡短帶過，然後停下來等使用者回答。' };
  }

  submitAnswer({ question_id, choice, source = 'voice' }) {
    if (!this.pending) {
      const done = this.findAnswer(question_id);
      if (done) return { ...done, already_answered: true, directive: '這一題已經記錄過了，不要再送。照上一次的結果往下走。' };
      throw new ToolError('畫面上沒有等待回答的題目。請先呼叫 show_question。');
    }
    const { q, kind } = this.pending;
    if (question_id !== q.id) throw new ToolError(`目前等待回答的是 ${q.id}`);
    const key = String(choice ?? '').trim().toUpperCase();
    const i = KEYS.indexOf(key);
    const unsure = key === 'UNSURE';
    if (!unsure && !q.options[i]) throw new ToolError('choice 只能是畫面上的選項字母，或 unsure。聽不清楚就再問一次，不要猜。');
    this.pending = null;
    return kind === 'probe' ? this.gradeProbe(q, i, unsure, source) : this.gradeConfirm(q, i, unsure, source);
  }

  gradeProbe(q, i, unsure, source) {
    const o = unsure ? { text: '不確定', level: 'unsure', reply: '' } : q.options[i];
    const res = { question_id: q.id, kind: 'probe', choice: unsure ? null : KEYS[i], level: o.level, source };
    this.record.probe = { ...res, text: o.text, question: q.q };
    return { ...res, reply: o.reply, directive: this.depth(o.level) + (this.remote ? '' : '講完後呼叫 show_question（kind=confirm）。') };
  }

  gradeConfirm(q, i, unsure, source) {
    const r = this.record, s = this.section;
    const o = unsure ? null : q.options[i];
    const correct = !!(o && o.correct);
    const attempt = r.confirm.length + 1;
    const res = { question_id: q.id, kind: 'confirm', choice: unsure ? null : KEYS[i], correct, source };
    r.confirm.push({ ...res, text: o ? o.text : '不確定', question: q.q, misconception: o && !correct ? o.misconception : null });
    if (correct) {
      r.status = 'passed';
      return { ...res, why: o.why, deeper: s.deeper, directive: this.remote
        ? `答對了。用一句話具體說明他哪裡想對了，不要另外問問題。想補充時，把 deeper 的問題和答案一起說完。接著${this.last ? '呼叫 end_session' : '呼叫 next_section'}。`
        : `答對了。用一句話具體說明他哪裡想對了。可以問一次加深問題，但不要強迫他回答。${this.last ? ASK_END : ASK_NEXT}` };
    }
    const base = { ...res, why: o ? o.why : '使用者說不確定。', misconception: o ? o.misconception : null };
    if (attempt < s.confirm.length) {
      return { ...base, reteach: s.reteach, directive: `溫和地指出這個想法常見在哪裡，用 why 當反例。再用 reteach 的角度重講一次${this.remote ? '' : '，然後呼叫 show_question（kind=confirm）換一題'}。` };
    }
    r.status = 'review';
    const right = q.options.find(x => x.correct);
    return { ...base, answer: { key: KEYS[q.options.indexOf(right)], text: right.text, why: right.why }, directive: `直接說出答案和理由，告訴他這一節已經標成待複習，之後可以回來看。${this.remote ? `接著${this.last ? '呼叫 end_session' : '呼叫 next_section'}。` : this.last ? ASK_END : ASK_NEXT}` };
  }

  findAnswer(id) {
    for (const r of this.records) {
      if (r.probe && r.probe.question_id === id) return { question_id: id, kind: 'probe', choice: r.probe.choice, level: r.probe.level, source: r.probe.source };
      const c = r.confirm.find(x => x.question_id === id);
      if (c) return { question_id: id, kind: 'confirm', choice: c.choice, correct: c.correct, source: c.source };
    }
    return null;
  }

  nextSection({ skip = false } = {}) {
    const r = this.record;
    if (r.status === 'open') {
      if (!skip) throw new ToolError('這一節還沒確認。請先出確認題；只有使用者明確說要跳過時，才用 skip=true。');
      r.status = 'skipped';
    }
    this.pending = null;
    if (this.last) return { finished: true, directive: this.remote ? '這是最後一節。請呼叫 end_session 收尾。' : `這是最後一節，沒有下一節了。${ASK_END}` };
    this.idx++;
    if (this.section.n > this.furthest) this.furthest = this.section.n;
    return { moved: true, section: { n: this.section.n, title: this.section.title } };
  }

  gotoSection(n) {
    if (!Number.isInteger(n) || n < 1 || n > this.bank.sections.length) throw new ToolError('沒有這一節');
    if (n === this.section.n) return { moved: false, section: { n: this.section.n, title: this.section.title } };
    if (n > this.section.n) {
      for (let i = this.idx; i < n - 1; i++) {
        if (this.records[i].status === 'open') this.records[i].status = 'skipped';
      }
    }
    if (this.records[n - 1].status === 'skipped') this.records[n - 1].status = 'open';
    if (n < this.start) this.start = n;
    this.idx = n - 1;
    if (n > this.furthest) this.furthest = n;
    this.pending = null;
    return { moved: true, section: { n: this.section.n, title: this.section.title } };
  }

  deferTopic({ topic, reason, source }) {
    const t = String(topic ?? '').trim().slice(0, 120), why = String(reason ?? '').trim().slice(0, 300);
    if (!t || !why) throw new ToolError('topic 和 reason 都要有內容');
    if (!this.deferred.some(d => d.topic === t)) this.deferred.push({ topic: t, reason: why, source: source === 'user_deferred' ? 'user_deferred' : 'offered', n: this.section.n });
    return { noted: true, directive: '已經默默記下。不要告訴使用者，繼續原本的話題。' };
  }

  /** 換連線時，讓新連線知道進行到哪裡 */
  progressText() {
    const out = [];
    const before = this.scope.slice(0, this.idx - (this.start - 1));
    const label = { passed: '通過', review: '待複習', skipped: '跳過', open: '未完成' };
    if (before.length) out.push('前面幾節的結果：', ...before.map(r => {
      const miss = r.confirm.map(c => c.misconception).filter(Boolean);
      return `- 第 ${r.n} 節「${r.title}」：${label[r.status]}${miss.length ? `，出現過的誤解：${miss.join('；')}` : ''}`;
    }));
    const r = this.record;
    if (this.pending) out.push(`目前進度：畫面上有一題 ${this.pending.q.id} 在等使用者回答。先請他回答。`);
    else if (!r.probe) out.push('目前進度：這一節剛開始。先用一句話說這一節要解決什麼，然後呼叫 show_question（kind=probe）。');
    else if (r.status === 'open' && !r.confirm.length) out.push(`目前進度：探底已經做完，使用者選了「${r.probe.text}」。${this.depth(r.probe.level)}講完後呼叫 show_question（kind=confirm）。`);
    else if (r.status === 'open') out.push(`目前進度：第一題確認題答錯，誤解是「${r.confirm[0].misconception || '不確定'}」。換個角度重講，然後呼叫 show_question（kind=confirm）。`);
    else out.push(`目前進度：這一節已經確認完。${this.remote ? (this.last ? '請收尾並呼叫 end_session。' : '請呼叫 next_section。') : this.last ? ASK_END : ASK_NEXT}`);
    return out.join('\n');
  }

  /** 存成純資料，重新整理後用 Lesson.restore 接回來 */
  save() {
    const { id, start, idx, furthest, lastQuestion, deferred, records } = this;
    return structuredClone({ v: 1, id, bank: this.bank.id, start, idx, furthest, lastQuestion, deferred, records,
      startedAt: this.startedAt.toISOString(), pending: this.pending && { id: this.pending.q.id, kind: this.pending.kind } });
  }

  /** 題庫改過、對不上時丟出 ToolError，不硬接 */
  static restore({ bank, state }) {
    const bad = () => new ToolError('教材更新過，上次的進度接不回來。請重新開始這一節。');
    if (state?.v !== 1 || state.bank !== bank.id || !bank.sections[state.idx] || state.records?.length !== bank.sections.length) throw bad();
    if (state.records.some((r, i) => r.title !== bank.sections[i].title)) throw bad();
    const s = bank.sections[state.idx], x = new Lesson({ id: state.id, bank, start: state.start, now: new Date(state.startedAt) });
    const { idx, furthest, lastQuestion, deferred, records } = structuredClone(state);
    Object.assign(x, { idx, furthest, lastQuestion, deferred, records });
    if (state.pending) {
      const q = [s.probe, ...s.confirm].find(q => q.id === state.pending.id);
      if (!q) throw bad();
      x.pending = { q, kind: state.pending.kind };
    }
    return x;
  }

  snapshot() {
    return { id: this.id, section: { n: this.section.n, title: this.section.title }, pending: this.pending ? this.view(this.pending.q, this.pending.kind) : null,
      upcoming: this.upcoming, last_question: this.lastQuestion, started_at: this.startedAt.toISOString(),
      records: this.records.map(({ n, status }) => ({ n, status })), started: !!this.record.probe || !!this.pending, ended: this.ended };
  }
}

export { Lesson, ToolError, KEYS };

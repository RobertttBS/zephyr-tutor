// 和 Gemini Live 的連線：收發訊息、轉送工具呼叫、斷線續接。
// 不碰畫面，也不碰音效裝置，所以可以在 Node 裡測試。

// 模型偶爾不呼叫工具，而是把呼叫寫成文字說出來，例如 <tools> <tool_call> show_question{kind:confirm} </tool_call> </tools>。
// 這種文字不會觸發任何動作，也不該讓使用者看到。
const LEAK = /<\s*tool_call\s*>\s*(\w+)([^<]*)(<?)/g;
/** {block:3, part:"next"} → 物件。鍵和值都可能沒有引號 */
const leakArgs = s => Object.fromEntries([...s.matchAll(/["']?(\w+)["']?\s*:\s*(?:"([^"]*)"|'([^']*)'|([^,}\s][^,}]*))/g)].map(([, k, a, b, c]) => { const v = (a ?? b ?? c).trim(); return [k, /^-?\d+$/.test(v) ? Number(v) : v]; }));
/** 拿掉這種標籤。轉文字是一小段一小段來的：done=false 時，結尾還看不出是不是標籤的部分先留著 */
const untag = (s, done) => {
  s = s.replace(/<\s*(tools|tool_call)\s*>[\s\S]*?<\s*\/\s*\1\s*>/g, '').replace(/<\s*\/?\s*(tools|tool_call)\b[\s\S]*$/, '');
  return done ? s : s.replace(/<[\s/]*[a-z_]{0,9}\s*$/, '');
};
/** 家教請使用者看畫面上的題目 */
const CLAIM = /請[^。？！]{0,8}看[^。？！]{0,6}畫面[^。？！]{0,3}題目|題目[^。？！]{0,6}顯示在畫面上/;
const SENTENCE = /[。.！!？?…」）)]\s*$/; // 一句話講完了
const TAUGHT = 60; // 講了這麼多字才算講解過，和 engine.mjs 的 showQuestion 相同

/** 使用者是不是明確說了要換節。家教呼叫 next_section 不算數，要他自己說過才換。invited：家教剛問過要不要進下一節 */
const DONE_ASKING = /[沒没](有)?(什麼|什么|其他|其它|別的|别的|想|要|任何)*(問|问)(題|题)?(的|了)*/g;
const REFUSE = /不要|不想|先不|[還还][不沒没有]|先[別别]|[別别][進进跳]|等一下|等等|等下|等我|之前|什麼|什么|怎|為何|为何|哪|有[關关]|想[問问]|有[個个]?[問问][題题]|下一?[節节](會|会|是|在)/;
const NEXT = /下一?[節节]|下一?[個个]$|[往接][著着]?下(走|去|一)|next|跳[過过]|skip/i;
const YES = /^(嗯|好|可以|行|是|對|对|要|ok|okay|yes|[繼继][續续]|走)+(的|了|啊|吧|喔|哦|呀|啦)*$/i;
export function agrees(heard, invited) {
  const s = heard.replace(/[\s，。、,.!！?？~～]/g, '').replace(DONE_ASKING, '');
  return !REFUSE.test(s) && (NEXT.test(s) || (invited && YES.test(s)));
}

/** 明確說「進下一節」：這一節上完後，不用等家教呼叫工具，程式直接換。只說「好」不算，那要家教也同意才換 */
const GO = /([進进]入?|到|去|[換换]|跳到?|上|[講讲]|[聽听]|前往)下一?[節节]$|nextsection$|[跳略][過过]([這这]一?[節节])?$/i;
const BARE = /^(嗯|好|那|[沒没]有?|[沒没]問題|ok|[請请]|直接|我?[們们]?|我?要|想|[繼继][續续])*下一?[節节]$/i;
const NOT_YET = /再|才|之[後后]|然[後后]|如果|要是|是不是|要不要|[沒没]有?要|[剛刚]|忘/;
const TAIL = /(吧|了|啊|喔|哦|啦|[嗎吗]|好了|[謝谢]+|please|可以[嗎吗]?)+$/i;
const plain = s => s.replace(/[\s，。、,.!！?？~～「」]/g, '');
export function wantsNext(heard) {
  if (!agrees(heard, false)) return false;
  const all = plain(heard).replace(TAIL, ''), last = plain(heard.split(/[，。、,.!！?？]/).map(plain).filter(Boolean).at(-1) || '').replace(TAIL, '');
  return !NOT_YET.test(all) && (GO.test(all) || BARE.test(last));
}

export class LiveClient {
  /**
   * api(name, body)  呼叫本機服務
   * speaker          { play(base64, mime), clear(), drained(), playing() }
   * mic              { start(onChunk), stop() }，onChunk(base64, mime)
   * on(type, data)   畫面事件：state, lesson, question, graded, offer（要不要顯示「進入下一節」）, section, me, tutor, turn, point, ended, error
   */
  constructor({ api, speaker, mic, on, WebSocketImpl = globalThis.WebSocket, idleMs = 5 * 60e3, retryMs = 800, offerMs = 8000, sentenceMs = 4000, moveMs = 700 }) {
    Object.assign(this, { api, speaker, mic, on: (t, d) => { this.record(t, d); if (t === 'lesson') this.lesson = d; on(t, d); }, WS: WebSocketImpl, idleMs, retryMs, offerMs, sentenceMs, moveMs });
    this.next = null; // 家教這一輪呼叫了 next_section，還要看使用者有沒有同意
    this.go = null; // 使用者同意了，等著換節
    this.offered = false; this.urged = false;
    this.heard = ''; this.invited = false; // 使用者這一輪說的話；家教上一輪有沒有提到下一節
    this.id = null; this.ws = null; this.handle = null; this.gen = 0; this.pointSeq = 0; this.said = 0; this.turnSaid = ''; this.shown = 0; this.leaks = 0;
    this.marked = false; // 目前這一題出現後，標示過沒有
    this.replied = false; this.taught = 0; // 目前這一題出現後，使用者說過話沒有；他說話之後，家教講了幾個字
    this.lines = []; this.cur = null; this.sending = Promise.resolve(); // 還沒送到本機服務的逐字稿
    this.movingGen = 0; // 正在換節
    this.forced = false; this.echo = ''; // 用喇叭硬開插話時，麥克風可能收到家教自己的聲音；echo 是被打斷的那段話
    this.duplex = false; // 戴耳機才邊播邊收音；用喇叭時，家教會聽到自己而一直中斷
    this.plain = false; this.retries = 0; this.state = 'idle'; this.busy = false; this.cancelled = new Set();
  }

  /** 逐字稿：每一輪結束就送到本機服務，下課時才寫成檔案 */
  record(type, d) {
    const add = (who, text) => { this.cur = { t: Date.now(), who, text }; this.lines.push(this.cur); };
    if (type === 'me') { this.replied = true; this.reminded = false; this.heard += d; }
    if (type === 'me' || type === 'tutor') { if (this.cur?.who === type) this.cur.text += d; else add(type, d); }
    else if (type === 'lesson' && d.section.n !== this.lesson?.section.n) add('section', `第 ${d.section.n} 節：${d.section.title}`);
    else if (type === 'question' && d.question_id !== this.asked) { this.asked = d.question_id; this.replied = false; this.taught = 0; this.marked = false; add('question', `${d.question} ${d.options.map(o => `${o.key}. ${o.text}`).join('；')}`); }
    else if (type === 'graded') { this.urged = false; this.waitOffer(); add('graded', `選 ${d.choice || '不確定'}${d.kind === 'confirm' ? (d.correct ? '，答對' : '，沒答對') : ''}`); }
    else if (type === 'turn') this.flush();
  }
  flush() {
    this.cur = null;
    return this.sending = this.sending.then(async () => {
      const lines = this.lines.splice(0);
      if (!lines.length || !this.id) return;
      try { await this.api('transcript', { id: this.id, lines }); } catch { this.lines.unshift(...lines); } // 送不出去就留到下一次
    });
  }

  log(line) { this.api('log', { line }).catch(() => {}); }
  setState(s, detail) { this.state = s; this.log(`狀態 ${s} ${detail || ''}`); this.on('state', { state: s, detail }); }

  /** resume：網頁版重新整理後，接回上次沒上完的課 */
  async start({ bank, section, resume = false }) {
    const lesson = await this.api('start', { bank, section, ...(resume && { resume }) });
    this.id = lesson.id;
    this.on('lesson', lesson);
    if (resume && lesson.pending) this.on('question', lesson.pending); // 上次出了還沒答的那一題
    await this.open();
  }

  /** resume=true 時用續接代碼接回同一段對話 */
  async open({ resume = false } = {}) {
    if (this.go) return this.changeSection(); // 等換節的時候斷線或暫停過
    const gen = ++this.gen;
    this.setState('connecting');
    let c;
    try { c = await this.api('connect', { id: this.id, plain: this.plain }); }
    catch (e) { if (gen === this.gen) this.fail(e.message); return; }
    if (gen !== this.gen) return; // 等 token 的時候，使用者已經按了暫停或結束
    this.on('lesson', c.lesson);
    const handle = resume ? this.handle : null;
    if (!resume) this.handle = null;
    const ws = this.ws = new this.WS(c.url);
    ws.binaryType = 'arraybuffer';
    this.ready = false;
    let chain = Promise.resolve(); // 工具呼叫要等本機服務，訊息仍然依序處理
    ws.onopen = () => ws.send(JSON.stringify({ setup: { model: c.model, sessionResumption: handle ? { handle } : {} } }));
    ws.onmessage = ev => {
      chain = chain.then(async () => {
        if (gen !== this.gen) return;
        const d = ev.data;
        const text = typeof d === 'string' ? d : new TextDecoder().decode(d instanceof ArrayBuffer ? d : await d.arrayBuffer());
        await this.receive(JSON.parse(text), { resumed: !!handle });
      }).catch(e => { if (gen === this.gen) this.fail(e.message); });
    };
    ws.onclose = ev => { chain = chain.then(() => { if (gen === this.gen) this.lost(ev, { resumed: !!handle }); }); };
  }

  send(msg) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  say(text) { this.send({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } }); }

  async receive(m, { resumed }) {
    if (m.setupComplete) {
      this.ready = true; this.busy = false;
      this.setState('live'); this.touch();
      if (this.done) this.offer(true); // 上完一節之後斷線或重新整理過
      await this.mic.start((data, mimeType) => { if (this.ready) this.send({ realtimeInput: { audio: { data: this.listening ? data : data.replace(/[^=]/g, 'A'), mimeType } } }); }); // 全 A 就是靜音
      // Live API 要先收到使用者的話才會開口
      if (!resumed) this.say('【畫面】使用者已經準備好了，請依目前進度開始。');
      return;
    }
    if (m.sessionResumptionUpdate) {
      const u = m.sessionResumptionUpdate;
      if (u.resumable && u.newHandle) this.handle = u.newHandle;
    }
    if (m.toolCallCancellation) for (const id of m.toolCallCancellation.ids || []) this.cancelled.add(id);
    if (m.serverContent) this.content(m.serverContent);
    if (m.toolCall) await this.tools(m.toolCall.functionCalls || []);
    if (m.goAway) { this.leaving = true; if (!this.busy) this.reconnect(); }
  }

  get listening() { return this.duplex || !this.speaker.playing(); }
  /** 按「我要插話」：這一輪剩下的話不再播，馬上開始聽 */
  hush() { this.log('按了插話'); this.touch(); this.go = null; this.heard = ''; this.pointSeq++; this.hushed = this.busy; this.speaker.clear(); } // 這一輪已經說完時，不能吃掉下一輪

  content(c) {
    const cut = this.hushed || c.interrupted; // 使用者插話
    if (this.hushed) { if (c.interrupted || c.turnComplete) this.hushed = false; else c = { ...c, modelTurn: null, outputTranscription: null }; }
    if (c.interrupted) { this.echo = this.forced ? this.turnSaid : ''; clearTimeout(this.moveTimer); this.caption(true); if (this.cur?.who === 'tutor') this.cur.text += '（說到這裡被打斷）'; this.log('被打斷：Gemini 判斷有人說話'); this.go = this.next = null; this.heard = ''; this.pointSeq++; this.speaker.clear(); }
    // 家教開始回話，代表使用者說完了。已經明確說要換節，就不用聽它再問一次
    if (!this.busy && (c.modelTurn || c.outputTranscription) && this.explicit()) return void this.move({ skip: false }, '口頭說要進下一節').catch(e => this.fail(e.message));
    for (const p of (c.modelTurn && c.modelTurn.parts) || []) if (p.inlineData) { this.busy = true; this.speaker.play(p.inlineData.data, p.inlineData.mimeType); }
    if (c.inputTranscription && c.inputTranscription.text) { this.touch(); this.on('me', c.inputTranscription.text); this.waitMove(); }
    if (c.outputTranscription && c.outputTranscription.text) { this.busy = true; this.turnSaid += c.outputTranscription.text; this.caption(false); }
    if (c.turnComplete || c.interrupted) {
      this.caption(true);
      const raw = this.turnSaid, text = untag(raw, true);
      // 連線能撐過一輪對話，才算真的恢復正常
      this.busy = false; this.retries = 0; this.on('turn');
      // 標示完只說一兩句、也沒有問問題就結束這一輪時，要請它接著講，不然會一直沉默
      const mute = this.pointed && text.length < 60 && !/[?？]\s*$/.test(text) && !c.interrupted;
      this.pointed = false; this.turnSaid = ''; this.shown = 0; this.leaks = 0;
      if (!cut && this.explicit()) return void this.move({ skip: false }, '口頭說要進下一節').catch(e => this.fail(e.message));
      if (!cut) this.echo = '';
      const { heard, invited, finishing } = this, leak = [...raw.matchAll(LEAK)].find(m => m[1] === 'next_section'), want = this.next || (leak && this.askedNext(leakArgs(leak[2]).skip));
      this.next = null; if (!cut) this.heard = ''; if (text) this.invited = /下一[節节]/.test(text);
      if (want && !cut && !finishing && agrees(heard, invited)) { this.go = want; return void this.leave(); }
      const urge = !cut && !finishing && this.closeUp();
      const started = this.lesson?.started, fixed = !c.interrupted && !finishing && this.makeUp(raw, text);
      if (mute && !urge && !(started && fixed)) this.say('【畫面】已經標好了，請直接接著講解，不要重複剛才說過的話。');
      if (this.finishing) return void this.finish().catch(e => this.fail(e.message));
      if (this.leaving) this.reconnect();
    }
    this.waitOffer();
  }

  /** 把這一輪還沒顯示的話送到畫面和逐字稿 */
  caption(done) {
    // 標示要跟著聲音，標籤一完整就執行，不等這一輪結束
    const calls = [...this.turnSaid.matchAll(LEAK)].filter(m => done || m[3]);
    for (const [, name, args] of calls.slice(this.leaks)) if (name === 'point_at') this.pointLeak(leakArgs(args));
    this.leaks = calls.length;
    const add = untag(this.turnSaid, done).slice(this.shown);
    if (!add) return;
    this.shown += add.length; this.said += add.length; if (this.replied) this.taught += add.length;
    this.on('tutor', add);
    if (this.stale && !this.marked) this.mark(); // 沒有作答就開始講解，也要標
  }

  async pointLeak(args) {
    const gen = this.gen, { result } = await this.api('tool', { id: this.id, name: 'point_at', args }).catch(e => ({ result: { error: e.message } }));
    this.log(`標示變成文字，由程式執行 ${result.error || ''}`);
    if (gen === this.gen && !result.error) { this.pointed = true; this.pointWhenHeard(result.targets); }
  }

  /** 由程式標出接下來要講的地方。模型常常忘記標；它自己有標時會換成它標的。回傳給模型看的編號 */
  async mark() {
    this.marked = true;
    const gen = this.gen, { result } = await this.api('tool', { id: this.id, name: 'point_evidence', args: {} }).catch(() => ({ result: {} }));
    if (gen !== this.gen) return {};
    if (result.targets) this.pointWhenHeard(result.targets);
    return { ...(result.targets && { pointed: result.pointed }), ...(result.reader_view && { reader_view: result.reader_view }) };
  }

  /** 使用者用自己的話回答探底題、家教沒有送出作答就講解完了：探底題還掛著，要收掉才出得了確認題 */
  get stale() { return this.lesson?.pending?.kind === 'probe' && this.replied && this.taught >= TAUGHT; }

  /** 模型偶爾只說要出題、卻沒有真的呼叫工具。這時由程式補上，課程才不會停住。有補就回傳 true */
  makeUp(raw, text) {
    if (!this.lesson) return false;
    const leaks = [...raw.matchAll(LEAK)].filter(m => m[1] !== 'point_at'), [, name, args = ''] = leaks.find(m => m[1] === 'show_question') || leaks[0] || [];
    const act = p => { p.catch(e => this.fail(e.message)); return true; };
    if (!this.lesson.started) return act(this.ask('probe'));
    if (name === 'show_question' ? !/probe/.test(args) && (this.lesson.upcoming?.kind === 'confirm' || this.stale) : this.lesson.upcoming?.kind === 'confirm' && CLAIM.test(text)) return act(this.ask('confirm'));
    if (!name || name === 'show_question' || this.reminded || (name === 'next_section' && this.done)) return false;
    this.reminded = true; this.log(`工具 ${name} 變成文字，沒有執行`); // 使用者下次說話前只提醒一次
    this.say('【畫面】剛才的動作沒有執行。請真的呼叫工具，不要把工具名稱說出來。');
    return true;
  }

  async ask(kind) {
    const gen = this.gen, { result, lesson } = await this.api('tool', { id: this.id, name: 'show_question', args: { kind, ...(kind === 'confirm' && this.stale && { skip_probe: true }) }, said: this.said });
    if (gen !== this.gen) return;
    if (result.error) { if (kind === 'confirm') this.say(`【畫面】題目沒有出現：${result.error}`); return; }
    this.log(`程式補上${kind === 'probe' ? '探底' : '確認'}題`);
    this.on('lesson', lesson); await this.speaker.drained(); this.on('question', result);
    this.say(`【畫面】題目已經顯示在畫面上：${JSON.stringify(result)}。請把題目唸出來，然後等使用者回答。`);
  }

  /** 這一節已經上完時，不用標成跳過 */
  askedNext(skip) { return this.canMove({ skip: skip === true || skip === 'true' }) ? { skip: !this.done } : null; }
  /** 這一節確認完了，或使用者要跳過，而且後面還有 */
  canMove(args) {
    if (!this.lesson) return false;
    const { section, records } = this.lesson;
    return section.n < records.at(-1).n && (args?.skip === true || records.find(r => r.n === section.n).status !== 'open');
  }
  /** 這一節上完了，後面還有。停在這裡等使用者說要換節 */
  get done() { return !!this.lesson && this.canMove(); }
  /** 顯示或收掉「進入下一節」 */
  offer(on) { clearTimeout(this.offerTimer); if (this.offered !== on) { this.offered = on; this.on('offer', on); } }
  /** 家教沒有好好結束這一輪時，過一會兒也要給按鈕。只給按鈕，不會自己換節 */
  waitOffer() { clearTimeout(this.offerTimer); if (!this.done || this.offered) return; this.offerTimer = setTimeout(() => this.offer(true), this.offerMs); this.offerTimer.unref?.(); }
  /** 上完一節之後，家教說完一輪：答案講完了就給按鈕，沒講完先請它講完。有請它講就回傳 true */
  closeUp() {
    if (!this.done || this.offered || !this.said) return false;
    if (this.said < TAUGHT && !this.urged && this.lesson.records.find(r => r.n === this.lesson.section.n).status === 'review') {
      this.urged = true;
      this.say('【畫面】請先把這一題的答案和理由講完。講完後問使用者還有沒有想問的問題，然後停下來等他。');
      return true;
    }
    this.offer(true);
    return false;
  }
  /** 使用者按「進入下一節」 */
  advance() {
    if (this.offered) return this.move({ skip: false }, '按了進入下一節');
  }
  /** 使用者按「跳過本節」：不用等這一節確認完 */
  skip() { if (this.canMove({ skip: true })) return this.move({ skip: !this.done }, '按了跳過本節'); }
  /** 使用者自己決定要換節：停掉還沒播的話，馬上換 */
  async move(go, why) {
    if (this.movingGen || this.finishing || this.closing) return;
    this.log(why); this.offer(false); this.pointSeq++; this.speaker.clear();
    this.go = go;
    return this.changeSection();
  }
  /** 這一節上完了，而且使用者明確說要進下一節。用喇叭硬開插話時，家教自己的回音不算 */
  explicit() { return this.done && !this.movingGen && !this.finishing && !this.closing && wantsNext(this.heard) && !plain(this.echo).includes(plain(this.heard)); }
  /** 語音轉文字是一小段一小段來的，等一下看後面還有沒有話（例如「進下一節之前我想問…」） */
  waitMove() {
    clearTimeout(this.moveTimer);
    if (!this.explicit()) return;
    const { gen } = this;
    this.moveTimer = setTimeout(() => { if (gen === this.gen && this.explicit()) this.move({ skip: false }, '口頭說要進下一節').catch(e => this.fail(e.message)); }, this.moveMs);
    this.moveTimer.unref?.();
  }
  /** 使用者口頭同意了：等聲音播完再換。這段時間插話就取消 */
  async leave() {
    const { go, gen } = this;
    await this.speaker.drained();
    if (go === this.go && gen === this.gen && !this.finishing && !this.closing) this.changeSection();
  }

  /** 工具呼叫常在一句話的中間送到，後半句晚一點才來。等這一句講完、播完 */
  async spoken() {
    const stop = Date.now() + this.sentenceMs;
    await this.speaker.drained();
    while (this.busy && Date.now() < stop && this.turnSaid && !SENTENCE.test(untag(this.turnSaid, true))) { await new Promise(r => setTimeout(r, 50)); await this.speaker.drained(); }
  }

  async tools(calls) {
    this.touch();
    const gen = this.gen, responses = [];
    let after = null;
    for (const fc of calls) {
      if (this.cancelled.has(fc.id)) continue;
      if (fc.name === 'next_section' && this.canMove(fc.args)) {
        // 要不要換由使用者決定。語音轉文字可能比工具呼叫晚到，所以這一輪結束時再看一次，見 content()
        const ok = agrees(this.heard, this.invited), done = this.done;
        this.log(`家教要換節，使用者${ok ? '同意了' : '還沒說'}`);
        const directive = ok ? '使用者同意了，這一輪講完就會換節。說一句話收尾，然後停下來。不要開始講下一節。'
          : done ? '沒有換節，因為使用者還沒說要換。還沒講完的話先講完，再問他還有沒有想問的問題，並告訴他沒問題的話可以按「進入下一節」，或說要進下一節。已經問過就不要重複。然後停下來等他。'
            : '沒有換節，因為使用者沒有說要跳過。請接著上這一節。';
        responses.push({ id: fc.id, name: fc.name, response: { ok, directive }, ...(this.next && { scheduling: 'SILENT' }) });
        this.next = this.askedNext(fc.args?.skip);
        continue;
      }
      const { result, lesson } = await this.api('tool', { id: this.id, name: fc.name, args: { ...fc.args, ...(fc.name === 'show_question' && fc.args?.kind === 'confirm' && this.stale && { skip_probe: true }) }, said: this.said });
      this.log(`工具 ${fc.name} ${result.error || ''}`);
      if (gen !== this.gen) return;
      this.on('lesson', lesson);
      // 標示和默記不需要模型回應，SILENT 才不會讓它停下來重新開口
      responses.push({ id: fc.id, name: fc.name, response: result, ...(['point_at', 'defer_topic'].includes(fc.name) && { scheduling: 'SILENT' }) });
      if (result.error) continue;
      if (fc.name === 'show_question') this.spoken().then(() => { if (!this.closing && this.lesson.pending?.question_id === result.question_id) this.on('question', result); }); // 講完才跳題目；等的時候已經口頭作答就不用跳
      if (fc.name === 'submit_answer' && !result.already_answered) { this.said = 0; this.on('graded', result); Object.assign(result, await this.mark()); if (gen !== this.gen) return; }
      if (fc.name === 'point_at') this.pointed = true, this.pointWhenHeard(result.target);
      if (fc.name === 'end_session') after = 'end';
    }
    if (responses.length) this.send({ toolResponse: { functionResponses: responses } });
    if (after === 'end') this.wrapUp();
  }

  /** 等目前已排進喇叭的聲音播完再標示，不阻塞工具回應 */
  async pointWhenHeard(target) {
    this.marked = true;
    const token = ++this.pointSeq;
    await this.speaker.drained();
    if (token === this.pointSeq) this.on('point', target);
  }

  /** 下一節用新的連線，模型只會拿到那一節的教材 */
  async changeSection() {
    const gen = this.movingGen = ++this.gen; // 舊連線之後的訊息和斷線都不用再理
    try { await this.swap(gen); } finally { if (this.movingGen === gen) this.movingGen = 0; }
  }
  async swap(gen) {
    clearTimeout(this.moveTimer);
    this.ready = false; this.handle = null; // 續接代碼屬於上一節，不能帶過來
    await this.speaker.drained();
    if (gen !== this.gen) return;
    const { skip } = this.go; this.go = this.next = null; this.heard = ''; this.invited = false; // 先清掉，中途暫停再繼續時才不會換兩次
    let r;
    try { r = await this.api('tool', { id: this.id, name: 'next_section', args: { skip } }); }
    catch (e) { if (gen === this.gen) this.fail(e.message); return; }
    if (this.closing) return;
    const { result, lesson } = r, paused = gen !== this.gen; // 等的時候按了暫停：節已經換了，畫面也要換，但不要自己連線
    this.log(`工具 next_section ${result.error || ''}`);
    if (!paused) this.drop();
    this.offer(false); this.on('section'); this.on('lesson', lesson);
    if (paused) return;
    this.movingGen = 0;
    await this.open();
  }

  /** 使用者在畫面上點選 */
  async pick(question_id, choice) {
    const { result, lesson } = await this.api('answer', { id: this.id, question_id, choice });
    this.touch(); this.pointSeq++; this.said = 0; this.speaker.clear();
    this.on('lesson', lesson); this.on('graded', result);
    Object.assign(result, await this.mark());
    this.say(`【畫面】使用者點選作答。判定結果：${JSON.stringify(result)}`);
  }

  /** 文字輸入：不方便說話時用 */
  type(text) { this.touch(); this.go = null; this.heard = ''; this.pointSeq++; this.speaker.clear(); this.on('me', text); this.on('turn'); if (this.explicit()) return void this.move({ skip: false }, '打字說要進下一節').catch(e => this.fail(e.message)); this.say(text); }

  touch() { clearTimeout(this.idle); this.idle = setTimeout(() => { if (this.state === 'live') this.pause('5 分鐘沒有互動，已自動暫停'); }, this.idleMs); this.idle.unref?.(); }

  drop() {
    if (this.next && agrees(this.heard, this.invited)) this.go = this.next; // 已經同意換節，接回來再換
    else if (this.explicit()) this.go = { skip: false };
    this.next = null; this.echo = ''; clearTimeout(this.offerTimer); clearTimeout(this.moveTimer);
    this.gen++; this.pointSeq++; this.hushed = false; this.pointed = false; this.turnSaid = ''; this.shown = 0; this.leaks = 0; this.ready = false; this.leaving = false; this.busy = false; clearTimeout(this.idle); clearTimeout(this.timer);
    this.mic.stop();
    if (this.ws) { try { this.ws.close(1000); } catch { /* 已經關了 */ } this.ws = null; }
  }

  pause(detail) { this.drop(); this.speaker.clear(); this.setState('paused', detail); }
  resume() { this.retries = 0; return this.open({ resume: !!this.handle }); }

  reconnect() { const resume = !!this.handle; this.drop(); return this.open({ resume }); }

  lost(ev, { resumed }) {
    const wasReady = this.ready;
    this.drop();
    if (this.finishing) return void this.finish().catch(e => this.fail(e.message));
    if (ev.code === 1008 && /inactivity/i.test(ev.reason || '')) return this.setState('paused', '太久沒有聲音，連線已暫停');
    const why = `${ev.reason || '連線中斷'}（代碼 ${ev.code || '無'}）`;
    if (this.retries >= 3) return this.fail(why);
    this.retries++;
    if (!wasReady) {
      // 還沒接上就被拒絕：先放棄續接，再放棄選用設定
      if (resumed) this.handle = null; else if (!this.plain) this.plain = true; else return this.fail(why);
    }
    this.setState('connecting', '重新連線');
    this.timer = setTimeout(() => this.open({ resume: !!this.handle }), this.retryMs * this.retries);
  }

  fail(message) { this.drop(); this.speaker.clear(); this.setState('error', message); }

  /** 筆記已存，等家教道別完再關 */
  wrapUp() { this.finishing = true; this.timer = setTimeout(() => this.finish().catch(e => this.fail(e.message)), 12000); this.timer.unref?.(); }
  async finish() {
    if (this.closing) return;
    this.closing = true;
    let lesson;
    await this.flush();
    try { ({ lesson } = await this.api('end', { id: this.id })); } catch (e) { this.closing = false; throw e; }
    await this.speaker.drained();
    this.drop(); this.setState('ended'); this.on('ended', { ...lesson.ended, unsaved: this.lines.length });
  }
  /** 按「結束並存筆記」：不等模型，直接用目前的紀錄存 */
  async stop() { this.speaker.clear(); return this.finish(); }
}

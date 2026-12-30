// 一堂課的工具和連線。本機服務和網頁版都用這一份，兩邊的規則才會一致。
// x 是 { lesson, page, anims }：lesson 是 core-engine.mjs 的 Lesson，page 是教材頁的資料，anims 是空的 Map（動畫停在第幾步）。
import { evidencePoints, figParts, pointTarget, stepsShowing } from './core-page.mjs';
import { ToolError } from './core-engine.mjs';
import { buildSetup } from './core-prompt.mjs';
import { mintToken, liveUrl } from './core-gemini.mjs';

const READER_HOLD_MS = 10000; // 讀者自己操作動畫後，這段時間內家教不換步
const PLAY_LOST_MS = 60000; // 播放中每一步都會回報。這麼久沒有回報，代表頁面已經關掉或重新整理

/** 標出一處。是動畫時記下要停在哪一步，全部都對了才由 pointAt 寫進 x.anims */
function locate(x, sec, p, at, plans) {
  const b = sec.blocks[p.block - 1], fig = b?.type === 'fig' ? b.fig : null, anim = fig?.type === 'anim' ? fig : null;
  if (!fig || (p.step == null && p.move == null && p.part == null && p.from == null)) {
    if (p.step != null || p.move != null || p.part != null) throw new ToolError(`${at}〔${p.block}〕不是圖，不能指定第幾步或圖上的字`);
    return pointTarget(sec, p.block, p.from, p.to);
  }
  const key = `${x.lesson.section.n}:${p.block}`, seen = x.anims.get(key);
  // 指令的 4:2-4 用 from、to 送來：動畫是步數，其他圖是圖上的字。模型標一處時（at 是空的）多帶了行號就忽略，標整張圖
  let step = p.step ?? (anim ? p.from : null), until = p.until ?? (anim ? p.to : null);
  const part = p.part ?? (!anim && at && p.from != null ? `${p.from}${p.to != null ? `-${p.to}` : ''}` : null);
  if (!anim && (p.step != null || p.move != null)) throw new ToolError(`${at}〔${p.block}〕不是動畫，沒有步數`);
  if (p.move != null) {
    if (!['next', 'prev'].includes(p.move)) throw new ToolError('move 只能是 next 或 prev');
    step = (seen?.step ?? 1) + (p.move === 'next' ? 1 : -1); until = null;
    if (step < 1 || step > anim.steps.length) throw new ToolError(step < 1 ? `${at}動畫已經在第 1 步` : `${at}動畫已經在最後一步（第 ${anim.steps.length} 步）`);
  }
  if (step != null && !(Number.isInteger(step) && step >= 1 && step <= anim.steps.length)) throw new ToolError(`${at}這張動畫只有第 1 到 ${anim.steps.length} 步`);
  const target = pointTarget(sec, p.block, null, null, { step, until, part });
  if (!target) throw new ToolError(`${at}圖上找不到「${part}」。圖上的字：${[...new Set(figParts(fig).map(f => f.label))].join('、').slice(0, 400)}`);
  if (anim && target.parts) {
    // 那一步看不到的東西標了也沒有反應，要讓家教知道
    const lo = target.step ?? seen?.step ?? 1, hi = target.until ?? lo, on = stepsShowing(anim, target.parts);
    if (!on.some(n => n >= lo && n <= hi)) throw new ToolError(`${at}動畫第 ${lo} 步看不到「${part}」，它出現在第 ${on.join('、')} 步。先停在那一步再標`);
  }
  if (target.step) {
    // 讀者剛自己操作過就不換步，頁面改成顯示按鈕
    if (seen?.reader && !(seen.step === target.step && !seen.playing) && Date.now() - seen.at < (seen.playing ? PLAY_LOST_MS : READER_HOLD_MS)) target.held = seen.step;
    else plans.push([key, { step: target.until || target.step }]);
  }
  return target;
}

function pointAt(x, a) {
  const sec = x.page.sections[x.lesson.section.n - 1], plans = [];
  let targets;
  if (a.points !== undefined) {
    if (!Array.isArray(a.points) || a.points.length < 1 || a.points.length > 3) throw new ToolError('points 必須是 1 到 3 處的陣列');
    targets = a.points.map((p, i) => {
      if (!p || typeof p !== 'object') throw new ToolError(`第 ${i + 1} 處格式不正確`);
      const target = locate(x, sec, p, `第 ${i + 1} 處`, plans);
      if (!target) throw new ToolError(`第 ${i + 1} 處沒有這個編號（${p.block}）。請用這一節教材裡〔〕的編號。`);
      if (target.type === 'code' && p.from != null && !target.lines) throw new ToolError(`第 ${i + 1} 處的行號不在這個區塊`);
      return target;
    });
    const stepped = a.points.filter((_, i) => targets[i].step).map(p => p.block);
    if (new Set(stepped).size < stepped.length) throw new ToolError('同一張動畫一次只能停在一步。要講一小段，就給範圍，例如 4:2-4');
  } else {
    const target = locate(x, sec, a, '', plans);
    if (!target) throw new ToolError('沒有這個編號。請用這一節教材裡〔〕的編號。');
    targets = [target];
  }
  for (const [key, v] of plans) x.anims.set(key, v);
  return { target: targets[0], targets };
}

/** 讀者自己把這一節的動畫停在哪一步：[{ block, step }]，沒有就是 null */
export function readerView(x) {
  const out = [...x.anims].map(([key, v]) => [...key.split(':').map(Number), v]).filter(([n, , v]) => v.reader && n === x.lesson.section.n).map(([, block, v]) => ({ block, step: v.step }));
  return out.length ? out : null;
}

/** 標出依據所在的地方，最多 3 處。讀者正在看的動畫放第一個，畫面才不會捲離他看的地方。pointed、reader_view 是給家教看的 */
export function pointEvidence(x, evidence) {
  const found = evidencePoints(x.page.sections[x.lesson.section.n - 1], evidence), reader = found.length || x.lesson.upcoming ? readerView(x) : null; // 這一節講完了就不用管他停在哪
  const points = found.length && reader ? [...reader.filter(v => !found.some(p => p.block === v.block)).map(v => ({ block: v.block })), ...found].slice(0, 3) : found;
  const mark = points.length ? pointAt(x, { points }) : {};
  return { ...mark, pointed: points.map((p, i) => ({ ...p, ...(mark.targets[i].held && { held: mark.targets[i].held }) })), ...(reader && { reader_view: reader }) };
}

/** 讀者在頁面上自己操作動畫。follow：他按了「跳到家教講的第 n 步」，之後又由家教換步 */
export function viewing(x, { fig, step, playing = false, follow = false }) {
  const blocks = x.page.sections[x.lesson.section.n - 1].blocks, i = blocks.findIndex(b => b.type === 'fig' && b.fig.type === 'anim' && b.fig.id === fig);
  if (i < 0 || !Number.isInteger(step) || step < 1 || step > blocks[i].fig.steps.length) throw Object.assign(new Error('這一節沒有這張動畫，或沒有這一步'), { status: 400 });
  x.anims.set(`${x.lesson.section.n}:${i + 1}`, follow === true ? { step } : { step, reader: true, playing: playing === true, at: Date.now() });
}

/** 模型能呼叫的工具。endLesson(x, args) 由使用端提供，因為兩邊存筆記的地方不同 */
export function createTools(endLesson) {
  return {
    show_question: (x, a) => x.lesson.showQuestion(a),
    submit_answer: (x, a) => x.lesson.submitAnswer({ ...a, source: 'voice' }),
    next_section: (x, a) => x.lesson.nextSection(a),
    goto_section: (x, a) => x.lesson.gotoSection(a.section),
    defer_topic: (x, a) => x.lesson.deferTopic(a),
    end_session: (x, a) => ({ ...endLesson(x, a), directive: '筆記已經存好。說一句簡短的道別就停下來。' }),
    point_at: pointAt,
    // 由程式標出現在該講的地方，不靠模型記得標。只給程式用，不會告訴模型
    point_evidence: x => pointEvidence(x, x.lesson.evidence),
  };
}

/** 換一個新的短期 token，回傳連線需要的資料。400 可能是某個選用設定不被接受，拿掉後再試一次 */
export async function openLive({ cfg, x, plain = false, fetchImpl }) {
  const mint = p => mintToken({ cfg, setup: buildSetup({ lesson: x.lesson, page: x.page, cfg, plain: p }), ...(fetchImpl && { fetchImpl }) });
  const token = await mint(plain === true).catch(e => {
    if (e.googleStatus !== 400 || plain === true) throw e;
    console.warn(`${e.message}。改用最少設定再試一次。`);
    return mint(true);
  });
  return { url: liveUrl(cfg, token), model: `models/${cfg.model}`, lesson: x.lesson.snapshot() };
}

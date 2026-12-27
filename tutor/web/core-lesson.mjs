// 一堂課的工具和連線。本機服務和網頁版都用這一份，兩邊的規則才會一致。
// x 是 { lesson, page }：lesson 是 core-engine.mjs 的 Lesson，page 是教材頁的資料。
import { evidencePoints, pointTarget } from './core-page.mjs';
import { ToolError } from './core-engine.mjs';
import { buildSetup } from './core-prompt.mjs';
import { mintToken, liveUrl } from './core-gemini.mjs';

/** 模型能呼叫的工具。endLesson(x, args) 由使用端提供，因為兩邊存筆記的地方不同 */
export function createTools(endLesson) {
  const tools = {
    show_question: (x, a) => x.lesson.showQuestion(a),
    submit_answer: (x, a) => x.lesson.submitAnswer({ ...a, source: 'voice' }),
    next_section: (x, a) => x.lesson.nextSection(a),
    goto_section: (x, a) => x.lesson.gotoSection(a.section),
    defer_topic: (x, a) => x.lesson.deferTopic(a),
    end_session: (x, a) => ({ ...endLesson(x, a), directive: '筆記已經存好。說一句簡短的道別就停下來。' }),
    point_at: (x, a) => {
      const sec = x.page.sections[x.lesson.section.n - 1];
      if (a.points !== undefined) {
        if (!Array.isArray(a.points) || a.points.length < 1 || a.points.length > 3) {
          throw new ToolError('points 必須是 1 到 3 處的陣列');
        }
        const targets = a.points.map((p, i) => {
          if (!p || typeof p !== 'object') throw new ToolError(`第 ${i + 1} 處格式不正確`);
          const target = pointTarget(sec, p.block, p.from, p.to);
          if (!target) throw new ToolError(`第 ${i + 1} 處沒有這個編號（${p.block}）。請用這一節教材裡〔〕的編號。`);
          if (target.type === 'code' && p.from != null && !target.lines) {
            throw new ToolError(`第 ${i + 1} 處的行號不在這個區塊`);
          }
          return target;
        });
        return { target: targets[0], targets };
      }
      const target = pointTarget(sec, a.block, a.from, a.to);
      if (!target) throw new ToolError('沒有這個編號。請用這一節教材裡〔〕的編號。');
      return { target, targets: [target] };
    },
    // 由程式標出現在該講的地方，不靠模型記得標。只給程式用，不會告訴模型
    point_evidence: x => {
      const pointed = evidencePoints(x.page.sections[x.lesson.section.n - 1], x.lesson.evidence);
      return pointed.length ? { ...tools.point_at(x, { points: pointed }), pointed } : { pointed };
    },
  };
  return tools;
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

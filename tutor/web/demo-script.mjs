// 示範課的講稿（教材，各站自己寫）。題目、回應、答錯的說明和換個講法都用題庫的，這裡只寫開場、講解、收尾。
// 改講稿或 5-1 第 1 節的內容時要一起核對。測試會檢查這一節走得完、標示的位置都在。
export const SCRIPT = {
  bank: '05-sched/01-priority-numbers', section: 1,
  page: 'codestory/05-sched/01-priority-numbers.html',
  first: 'codestory/01-overview/01-one-image.html',
  hello: '這是示範課，帶你走完一小節。真的上課時我會用講的，這裡先用字幕。這一節要回答：兩個執行緒，排程器怎麼知道誰先。先猜一題，不計分。',
  teach: [
    { point: { block: 2, from: 262, to: 262 }, say: '看標出來的這一行。核心只問一件事：prio1 是不是小於 prio2。所以數字越小，優先級越高。' },
    { point: { block: 7 }, say: '再看這條數線，越往左越重要。這一章的範例程式叫 B7，裡面的 main 是 0，thread_a 和 thread_b 是 7，idle 是 15，所以 main 最重要，idle 排在最後。換你試一題。' },
  ],
  end: '這一節上完了。每一節都是這樣：先猜、再講，最後確認一次。真的上課時，你可以直接用說的回答，也可以隨時打斷我發問。',
};

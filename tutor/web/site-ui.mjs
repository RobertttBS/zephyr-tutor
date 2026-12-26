// 網頁版共用的小元件：API key 表單、下載檔案
import { clearKey, getKey, isRemembered, setKey } from './site-key.mjs';

export function download(name, text, type = 'text/markdown') {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** root 是網站根目錄的相對路徑；onChange 在存好或清除之後呼叫 */
export function keyForm({ root, onChange = () => {} }) {
  const f = document.createElement('form');
  f.className = 'tk';
  f.innerHTML = `
    <p class="tk-now" role="status"></p>
    <label class="tk-l" for="tk-key">你的 Gemini API key</label>
    <input id="tk-key" type="password" autocomplete="off" spellcheck="false" autocapitalize="off" aria-describedby="tk-msg">
    <label class="tk-c"><input type="checkbox"> 在這台裝置記住（共用電腦不要勾）</label>
    <p class="tk-err" id="tk-msg" role="alert"></p>
    <div class="tk-b"><button class="tq-btn main">儲存</button><button type="button" class="tq-btn" data-clear>清除 key</button>
      <a class="tq-btn" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">去申請 key</a></div>
    <p class="tk-n">上課時，你的聲音和文字會從瀏覽器直接送到 Google，費用算在你的帳號。<b>免費層的內容會被 Google 用來改進產品，也可能由真人審閱</b>，請不要說出個人資料。歐洲經濟區、瑞士和英國只能用付費層。使用者須滿 18 歲。<a href="${root}privacy.html" target="_blank">隱私說明</a></p>`;
  const $ = s => f.querySelector(s), input = $('#tk-key'), remember = $('.tk-c input'), err = $('.tk-err');
  const show = () => {
    const has = !!getKey();
    $('.tk-now').textContent = has ? `已經有 key，${isRemembered() ? '記在這台裝置' : '關掉這個分頁就會清除'}。` : '';
    $('.tk-now').hidden = !has; $('[data-clear]').hidden = !has;
    input.placeholder = has ? '貼上新的 key 來更換' : '貼在這裡';
    remember.checked = isRemembered();
  };
  f.addEventListener('submit', ev => {
    ev.preventDefault();
    err.textContent = setKey(input.value, remember.checked);
    if (err.textContent) { input.focus(); return; }
    input.value = ''; show(); onChange();
  });
  $('[data-clear]').addEventListener('click', () => { clearKey(); err.textContent = ''; show(); onChange(); });
  show();
  return f;
}

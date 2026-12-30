// 第 4 回：核心怎麼認得這個指標
const { P, r, F, SER } = require('./common');

// 圖用的小工具：text 和 box
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, label, ...o });
const B = (x, y, w, h, label, sub, tone) => ({ shape: 'box', x, y, w, h, ...(label && { label }), ...(sub && { sub }), ...(tone && { tone }) });
const L = { anchor: 'start' }, s = { size: 14 };
const BLD = {type:'tree',id:'bld',title:'先連結才知道位址，再連結才把表放進去',
  alt:'你的程式先連結成一個帶除錯資訊的 ELF（zephyr_pre1），腳本讀它寫出物件表。物件表和你的程式再一起連結成最後的韌體',width:390,height:262,
  legend:'B14 一共連結 3 次。更早的一次用來估物件表要留多大的空位，圖中省略。',
  items:{
   src:B(92,46,164,50,'你的程式','K_SEM_DEFINE(…)'),elf:B(300,46,166,50,'幾乎完整的 ELF','zephyr_pre1.elf'),
   py:B(300,134,166,50,'讀出型別和位址','gen_kobject_list.py'),
   tab:B(300,222,166,50,'物件表','B14：22 筆','accent'),fw:B(92,222,164,50,'最後的韌體','程式 + 物件表','ok'),
  },edges:{'src-elf':{from:'src',to:'elf'},'elf-py':{from:'elf',to:'py'},'py-tab':{from:'py',to:'tab'},'tab-fw':{from:'tab',to:'fw'},'src-fw':{from:'src',to:'fw',label:'最後一次連結'}},hot:['tab']};
const LOOK = {type:'anim',id:'look',title:'算一次格號，比一次位址',
  alt:'granted_sem 的位址算出一格，那一格的 name 相同，回傳那一筆。再拿 kernel_secret 的位址來查，算出的格子記著別的位址，比對不同，回傳 NULL',width:390,height:300,
  legend:'只畫 22 筆中的 3 筆，照實測的先後排。kernel_secret 算到哪一格是舉例；這次查詢依程式碼推得，沒有實測。',
  code:{cite:'build-user-app/zephyr/kobject_hash.c',lines:['unsigned int key = hash((const char *)&str, len);','const char *s = wordlist[key].name;','if (str == s)','return &wordlist[key];','return (struct k_object *) 0;']},
  items:{
   tb:B(288,138,186,236),tl:T(288,36,'物件表：每格記一個 name',s),
   s1:B(288,76,166,44,'0x20000948','semaphore'),s2:B(288,128,166,44,'0x20000938','semaphore'),s3:B(288,180,166,44,'0x20000c60','執行緒 alice'),s4:B(288,232,166,40,'……'),
   a:B(82,46,148,48,'0x20000938','alice 給的位址','accent'),h:B(82,128,148,44,'算出格號','hash'),
   c:B(82,204,148,44,'相同嗎？','比對 name'),
   rt:T(8,284,'回傳：',L),r:T(60,284,'還不知道',L),
  },
  edges:{'a-h':{from:'a',to:'h'},'h-s2':{from:'h',to:'s2'},'h-s3':{from:'h',to:'s3'},'c-s2':{from:'s2',to:'c'},'c-s3':{from:'s3',to:'c'}},
  hidden:['a-h','h-s2','h-s3','c-s2','c-s3'],
  steps:[
   {say:'alice 說「我要用 0x20000938」。核心還不知道那裡是什麼。',hot:['a']},
   {say:'用這個位址算出格號。一次就指到一格，其他格不用看。',line:0,show:['a-h','h-s2'],hot:['h','s2']},
   {say:'拿出那一格記的 name，和 alice 給的位址比。兩個相同。',line:2,hide:['a-h','h-s2'],show:['c-s2'],set:{c:{label:'相同',tone:'ok'}},hot:['c','s2']},
   {say:'查到了：回傳這一筆，裡面有型別和權限。',line:3,set:{r:{label:'granted_sem 的那一筆',tone:'ok'},s2:{tone:'ok'}},hot:['r']},
   {say:'換一個：alice 填 0x20000868，那是 kernel_secret，不是核心物件。',hide:['c-s2'],set:{a:{label:'0x20000868'},c:{label:'相同嗎？',tone:'plain'},s2:{tone:'plain'},r:{label:'還不知道',tone:'plain'}},hot:['a']},
   {say:'照樣算格號。算式不認得好壞，任何數字都算得出一個結果。',line:0,show:['a-h','h-s3'],hot:['h','s3']},
   {say:'比對那一格的 name：0x20000c60 和 0x20000868 不同。',line:2,hide:['a-h','h-s3'],show:['c-s3'],set:{c:{label:'不同',tone:'red'}},hot:['c','s3']},
   {say:'所以回傳 NULL，意思是「這個位址不是核心物件」。',line:4,set:{r:{label:'NULL',tone:'red'}},hot:['r']},
  ]};

P.chapter({ series: SER, n: 4 })
  .recall('上回說到，系統呼叫走到 <code>z_mrsh_k_sem_give</code>，它把參數 <code>0x20000938</code> 交給 <code>z_vrfy_k_sem_give</code>。這個數字是 alice 給的，可以是任何值。')

  // ── 1 ────────────────────────────────────────────────
  .section('先檢查，再動手', {
    goal: '看懂真正的工作前面，擋著哪一行檢查。',
    problem: '核心在特權模式，拿 alice 給的位址直接當 <code>struct k_sem</code> 用的話，alice 填 <code>kernel_secret</code> 的位址，就能借核心的手改它。所以使用之前，一定要先證明「這裡是一個 semaphore，而且你可以用」。' })
  .code({
    file: F.SEM, fn: 'static inline void z_vrfy_k_sem_give(struct k_sem *sem)', title: 'k_sem_give 的檢查函式',
    focus: {
      o: { has: 'K_OOPS(K_SYSCALL_OBJ(sem, K_OBJ_SEM));', refs: ['k-v'] },
      i: { has: 'z_impl_k_sem_give(sem);', refs: ['k-i'] },
    },
  })
  .p('<code>K_SYSCALL_OBJ</code> 回答「檢查有沒有失敗」，<code>K_OOPS</code> 在失敗時中止呼叫者（第 5 回）。通過了才輪到 <code>z_impl_k_sem_give</code>，也就是特權執行緒直接呼叫的那一個。下面巨集裡的 <code>k_object_validation_check</code> 會呼叫 <code>k_object_validate</code>（第 5 回）。展開 <code>K_SYSCALL_OBJ</code>，核心是這個巨集：')
  .code({
    file: F.SH, fn: '#define K_SYSCALL_IS_OBJ(ptr, type, init)', end: '"access denied")', title: '檢查分兩步：查到，再驗',
    focus: {
      f: { has: 'k_object_find((const void *)(ptr)),', refs: ['k-f'] },
      t: { has: '(type), (init)) == 0, "access denied")', refs: ['k-c'] },
    },
  })
  .fig({
    type: 'flow', id: 'chk', nodes: [
      { id: 'k-v', label: 'z_vrfy', sub: 'alice 給的位址', col: 0, row: 0, kind: 'code' },
      { id: 'k-f', label: 'k_object_find', sub: '本回', col: 1, row: 0, kind: 'mem' },
      { id: 'k-c', label: 'k_object_validate', sub: '第 5 回', col: 2, row: 0, kind: 'code' },
      { id: 'k-i', label: 'z_impl', sub: '真正做事', col: 3, row: 0, kind: 'ok' },
    ],
    edges: [ { from: 'k-v', to: 'k-f', kind: 'call' }, { from: 'k-f', to: 'k-c', kind: 'data' }, { from: 'k-c', to: 'k-i', kind: 'call' } ],
    caption: 'k_object_find 拿位址換回一筆「這個物件的資料」。',
  })
  .conclude('使用任何指標之前，z_vrfy 先用 k_object_find 找出它的資料，再用 k_object_validate 驗型別與權限。',
    { proof: 'GDB 停在 <code>k_object_validate</code>：<code>name=0x20000938 type=8 otype=8</code>（8 是 K_OBJ_SEM）（<code>verify/ch10-svc.gdb</code>）' })

  // ── 2 ────────────────────────────────────────────────
  .section('建置時先把物件列成表', {
    goal: '知道「哪些位址是核心物件」這份名單從哪裡來。',
    problem: '記憶體裡的位元組不會自己標明「我是 semaphore」。如果讓 user thread 自己登記，它可以說謊。可靠的來源是編譯出來的程式本身：<code>K_SEM_DEFINE</code> 宣告的變數在哪裡、什麼型別，除錯資訊裡全都有。' })
  .p('建置流程先把程式連結成一個幾乎完整的 ELF 檔（可執行檔格式）。Python 腳本讀它的 <b>DWARF</b>（除錯資訊：每個變數的型別與位址），挑出型別是核心物件的全域變數，寫成一張表；再把表編譯、連結進最後的韌體。',
     { cite: [['zephyr/CMakeLists.txt', 'elf file. More information in gen_kobject_list.py --help.'], [F.GK, 'if not elf.has_dwarf_info():']] })
  .p('下圖看物件表怎麼繞一圈回到韌體裡：')
  .fig(BLD)
  .p('表在韌體執行之前就做好了，user thread 沒有機會參與。連結這個 ELF 時就先留好空位，所以加進表之後，物件的位址不變。', { cite: ['zephyr/CMakeLists.txt', '# the same between linking zephyr_prebuilt.elf and zephyr.elf, as'] })
  .code({
    file: F.GK, fn: 'def write_gperf_table(fp, syms, objs, little_endian, static_begin, static_end):', end: 'fp.write(footer)',
    title: '寫表：每個物件一列（節錄）',
    from: 'for obj_addr, ko in objs.items():\n'.trim(), fromNear: 0, to: 'fp.write(f"\\", {{0}}, {obj_type}, {flags}, {{ .{tname} = {ko.data} }}\\n")',
    skip: [['if "CONFIG_64BIT" in syms:', 'fp.write("\\"")']],
    focus: {
      i: { has: 'initialized = static_begin <= obj_addr < static_end', refs: ['w-s1'] },
      f: { has: 'flags += " | K_OBJ_FLAG_INITIALIZED"', refs: ['w-s1'] },
    },
    note: '每一列是「位址、空白的權限位元、型別、旗標」。靜態宣告、落在指定範圍內的物件，一出生就標成已初始化。',
  })
  .p('產生出來的檔案在建置目錄裡。B14 有 22 筆：2 個 semaphore、5 個執行緒、3 塊堆疊，還有驅動裝置與 mutex。')
  .code({
    file: F.HASH, fn: '{(char *)0x0000000020000948, {0}, K_OBJ_SEM', end: '{(char *)0x0000000020000938, {0}, K_OBJ_SEM', title: '產生的表（節錄）',
    focus: { g: { has: '{(char *)0x0000000020000938, {0}, K_OBJ_SEM', refs: ['w-s1'] } },
    note: '<code>0x20000938</code> 是 <code>granted_sem</code>，<code>0x20000948</code> 是 <code>other_sem</code>。',
  })
  .fig({
    type: 'table', id: 'ent', title: '其中一筆 struct k_object（GDB，B14）',
    cols: ['欄位', 'granted_sem 那一筆'],
    rows: [
      { id: 'w-s1', cells: ['name（位址）', '<code>0x20000938</code>'] },
      { cells: ['perms（權限位元）', '<code>0x0001</code>（第 5 回）'] },
      { cells: ['type', '<code>8</code> = K_OBJ_SEM'] },
      { cells: ['flags', '<code>0x1</code> = 已初始化'] },
    ],
    caption: 'perms 在建置時是 0，開機後由程式設定。',
  })
  .conclude('核心物件的名單在建置時從除錯資訊產生，user thread 沒有機會偽造。',
    { proof: 'GDB 列出 <code>obj[8] addr=0x20000948 type=8</code>、<code>obj[9] addr=0x20000938 type=8</code>，表有 22 筆（<code>verify/ch10-kobj.gdb</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('用位址一次查到那一筆', {
    goal: '不管有幾個物件，查一個位址只要算一次、比一次。',
    problem: '每次系統呼叫都要查一次。逐一比對的話，物件越多越慢。可是名單在建置時就固定了，可以事先設計一個「位址 → 格號」的算式，保證不撞號。' })
  .p('這叫<b>完美雜湊</b>：雜湊是「用資料算出一個格號」，完美是指對這份固定名單沒有兩筆算到同一格。算式由工具 <code>gperf</code> 產生。', { cite: ['zephyr/CMakeLists.txt', '--multiple-iterations 10', 1361] })
  .code({
    file: F.HASH, fn: 'z_object_lookup ( const char *str,  size_t len)', end: '#line 44', title: '查表',
    focus: {
      h: { has: 'unsigned int key = hash((const char *)&str, len);', refs: ['look-h'] },
      c: { has: 'const char *s = wordlist[key].name;', refs: ['look-c'] },
      e: { has: 'if (str == s)', refs: ['look-c'] },
    },
  })
  .p('<code>hash</code> 拿位址的最低兩個位元組去查兩次小表再相加，得到格號；然後<b>比對那一格記的位址是否完全相同</b>。alice 亂填的數字就算算出某個格號，位址比不上，結果是 <code>NULL</code>。',
     { cite: [F.HASH, 'return asso_values[(unsigned char)str[1]] + asso_values[(unsigned char)str[0]];'] })
  .p('下圖查兩次：先給真的 semaphore，再給 <code>kernel_secret</code> 的位址。看是哪一步把假的擋下來：')
  .fig(LOOK)
  .p('擋下它的是'+r('look-c','比對')+'，不是算格號。格號也可能超出表的範圍，這時不用比對，直接回傳 <code>NULL</code>。', { cite: [F.HASH, 'if (key <= MAX_HASH_VALUE)'] })
  .p('<code>k_object_find</code> 在 B14 上就是這個查表函式的別名。<code>nm</code> 顯示兩者同一個位址 <code>0x000000c0</code>。',
     { cite: [F.HASH, '#ifndef CONFIG_DYNAMIC_OBJECTS'] })
  .p('B14 只查這張表。執行期建立物件的設定另有一條串列查找，在 <code>userspace.c</code>。', { cite: [F.UC, 'SYS_DLIST_FOR_EACH_CONTAINER(&obj_list, node, dobj_list) {'] })
  .aside('用 <code>k_object_alloc</code> 在執行期建立的物件，建置時不可能知道位址。只有開了 <code>CONFIG_DYNAMIC_OBJECTS</code> 才支援：這時 <code>k_object_find</code> 先查上面的表，查不到再走訪一條串列（<code>dlist</code>）逐一比對。這一版原始碼沒有用紅黑樹。B14 沒有開這個選項。', { title: '進階（可跳過）：執行期建立的物件', kind: 'deep' })
  .conclude('k_object_find 在 B14 是 gperf 產生的完美雜湊：算一次格號、比一次位址。',
    { proof: 'GDB：查到的 <code>ko</code> 的 <code>name=0x20000938</code>、<code>flags=0x1 perms=0x0001</code>（<code>verify/ch10-svc.gdb</code>）' })

  .verify('<p>同一個位址走完本回的兩站：<code>k_object_find(0x20000938)</code> 回傳的那一筆，型別是 semaphore、已初始化。</p>', { fig: {
    type: 'struct', id: 'vs', name: 'k_object_find 的結果（GDB，B14）',
    fields: [
      { id: 'f1', name: 'name', val: '0x20000938' }, { id: 'f2', name: 'type', val: '8 (K_OBJ_SEM)' }, { id: 'f3', name: 'flags', val: '0x1' }, { id: 'f4', name: 'perms', val: '0x0001', cls: 'hot' },
    ],
  } })
  .next('位址是真的 semaphore。最後一關：<b>alice</b> 可以用它嗎？答案藏在 <code>perms</code> 那兩個位元組。')
  .emit();

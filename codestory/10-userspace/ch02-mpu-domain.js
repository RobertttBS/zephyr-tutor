// 第 2 回：劃出它能碰的記憶體
const { P, r, F, SER } = require('./common');

// 圖用的小工具：text 和 box
const T = (x, y, label, o = {}) => ({ shape: 'text', x, y, label, ...o });
const B = (x, y, w, h, label, sub, tone) => ({ shape: 'box', x, y, w, h, ...(label && { label }), ...(sub && { sub }), ...(tone && { tone }) });
const L = { anchor: 'start' }, R = { anchor: 'end' }, s = { size: 14 };
const DOM = {type:'tree',id:'dom',title:'執行緒指向清單，清單指向記憶體',
  alt:'main 指向預設網域 k_mem_domain_default，它只列 libc 分割區 64 B。alice 和 bob 都指向 app_domain，它列 app_part 32 B 和 libc 64 B',width:390,height:270,
  legend:'上排箭頭是「屬於這個網域」，下排箭頭是「列出這一塊」。網域裡記的是分割區的起點、大小和權限。',
  items:{
   l1:T(8,20,'執行緒',{...L,size:14}),l2:T(100,98,'網域（清單）',{...L,size:14}),l3:T(236,200,'分割區',{size:14}),
   main:B(88,52,72,36,'main'),al:B(222,52,72,36,'alice'),bob:B(322,52,72,36,'bob'),
   def:B(88,144,162,48,'預設網域','k_mem_domain_default'),app:B(272,144,152,48,'app_domain','列 2 塊','accent'),
   libc:B(122,240,110,46,'libc','64 B'),part:B(300,240,110,46,'app_part','32 B','ok'),
  },edges:{'main-def':{from:'main',to:'def'},'al-app':{from:'al',to:'app'},'bob-app':{from:'bob',to:'app'},'def-libc':{from:'def',to:'libc'},'app-libc':{from:'app',to:'libc'},'app-part':{from:'app',to:'part'}},hot:['app']};
const SWP = {type:'anim',id:'swp',title:'換人就改寫 MPU，上一個人的範圍跟著收掉',
  alt:'左邊是 MPU 的 region 2、3、4，右邊是記憶體。main 執行時只指向 libc；alice 執行時指向 app_part、libc、alice_stack；換成 bob 時，region 4 改指 bob_stack。沒有任何一格指向 kernel_secret',width:390,height:330,
  legend:'只畫每次換人會改的 region 2–4；右邊不按位址排。綠色是現在開給非特權的記憶體。寫入順序和 bob 那一步依原始碼，沒有實測。',
  items:{
   who:B(195,24,240,36,'現在執行：main（特權）',null,'accent'),
   hl:T(68,72,'MPU 的格子',{size:14}),hr:T(296,72,'SRAM 裡的東西',{size:14}),
   r2:B(68,120,108,48,'region 2','libc'),r3:B(68,180,108,48,'region 3','停用','mute'),r4:B(68,240,108,48,'region 4','停用','mute'),
   app:B(296,104,170,36,'app_part'),libc:B(296,150,170,36,'libc',null,'ok'),as:B(296,212,170,36,'alice_stack'),bs:B(296,258,170,36,'bob_stack'),ks:B(296,304,170,36,'kernel_secret'),
  },
  edges:{'r2-libc':{from:'r2',to:'libc'},'r2-app':{from:'r2',to:'app'},'r3-libc':{from:'r3',to:'libc'},'r4-as':{from:'r4',to:'as'},'r4-bs':{from:'r4',to:'bs'}},
  hidden:['r2-app','r3-libc','r4-as','r4-bs'],
  steps:[
   {say:'main 在跑。它的網域只有 libc，所以只開 region 2。它有特權，靠固定的 region 1 就能碰整塊 SRAM。',hot:['r2']},
   {say:'要換成 alice。PendSV 照它的網域重寫 MPU：region 2 改成第一塊 app_part。',set:{who:{label:'正在換成：alice'},r2:{sub:'app_part'},app:{tone:'ok'},libc:{tone:'plain'}},hide:['r2-libc'],show:['r2-app'],hot:['r2','app']},
   {say:'第二塊是 libc，寫進 region 3。網域的清單到這裡寫完。',set:{r3:{sub:'libc',tone:'plain'},libc:{tone:'ok'}},show:['r3-libc'],hot:['r3','libc']},
   {say:'alice 是 user thread，再加一格：它自己的堆疊。',set:{r4:{sub:'alice_stack',tone:'plain'},as:{tone:'ok'}},show:['r4-as'],hot:['r4','as']},
   {say:'alice 在 user mode 只碰得到綠色的三塊。沒有一格指向 kernel_secret 和 bob_stack。',set:{who:{label:'現在執行：alice（非特權）'}},hot:['ks']},
   {say:'alice 結束，換回 main。region 2 寫回 libc，用不到的 region 3、4 停用。',set:{who:{label:'現在執行：main（特權）'},r2:{sub:'libc'},r3:{sub:'停用',tone:'mute'},r4:{sub:'停用',tone:'mute'},app:{tone:'plain'},as:{tone:'plain'}},hide:['r2-app','r3-libc','r4-as'],show:['r2-libc'],hot:['r2','r3','r4']},
   {say:'換成 bob。清單和 alice 相同，只有 region 4 不同：指向 bob 的堆疊，alice_stack 沒有開。',set:{who:{label:'現在執行：bob（非特權）'},r2:{sub:'app_part'},r3:{sub:'libc',tone:'plain'},r4:{sub:'bob_stack',tone:'plain'},app:{tone:'ok'},bs:{tone:'ok'}},hide:['r2-libc'],show:['r2-app','r3-libc','r4-bs'],hot:['r4','bs']},
  ]};
const OVER = {type:'timeline',id:'over',title:'一個位址落在幾格裡，看編號最大的那一格',
  alt:'橫軸是位址。shared_count 在 0x20000840，落在 region 2 和 region 1，看 region 2，准許。kernel_secret 在 0x20000868，只落在 region 1，不准',width:390,height:270,
  legend:'橫軸是位址，按比例；region 1 往兩邊都還很長。region 4（alice_stack）在更後面，沒有畫。「准」和「不准」是對非特權程式說的。',
  items:{
   a1:T(238,18,'shared_count',{...R,tone:'ok'}),a2:T(238,40,'0x20000840',{...R,...s}),
   b1:T(266,18,'kernel_secret',{...L,tone:'red'}),b2:T(266,40,'0x20000868',{...L,...s}),
   v1:{shape:'vline',x:228,y:134,h:164,tone:'ok'},v2:{shape:'vline',x:308,y:134,h:164,tone:'red'},
   n3:T(6,80,'region 3',{...L,...s}),n2:T(6,132,'region 2',{...L,...s}),n1:T(6,184,'region 1',{...L,...s}),
   r3:{shape:'bar',x:96,y:80,w:128,h:30,label:'libc：可讀寫'},r2:{shape:'bar',x:224,y:132,w:64,h:30,tone:'ok'},r2t:T(214,132,'app_part：可讀寫',{...R,...s}),
   r1:{shape:'bar',x:84,y:184,w:302,h:30,tone:'warn'},r1t:T(92,184,'整塊 SRAM：不准',{...L,...s}),
   o1:T(238,234,'看 region 2',{...R,...s}),o1b:T(238,256,'准',{...R,tone:'ok'}),o2:T(266,234,'看 region 1',{...L,...s}),o2b:T(266,256,'不准',{...L,tone:'red'}),
  },edges:{},hot:['r2','r1']};

P.chapter({ series: SER, n: 2 })
  .recall('上回說到，user thread 在執行你的函式之前會先放下特權。bob 寫 <code>kernel_secret</code> 被硬體擋下，alice 寫 <code>shared_count</code> 卻成功。')

  // ── 1 ────────────────────────────────────────────────
  .section('把要分享的變數集中成一塊', {
    goal: '讓要分享的變數排在一起，成為硬體能單獨開放的一段記憶體。',
    problem: '管權限的硬體叫 <b>MPU</b>（記憶體保護單元）。它不認識變數，只認得「一段位址範圍」，一段叫一個 <b>region</b>，數量很少。' +
      '這顆 CPU 只有 8 個。所以不能一個變數用一格，要先把同一群人用的變數<b>排成連續的一塊</b>。連結器決定變數的位址，怎麼叫它排在一起？' })
  .code({
    file: F.APP, fn: 'K_APPMEM_PARTITION_DEFINE(app_part);', end: 'volatile uint32_t kernel_secret = 42;', title: '範例宣告一個分割區',
    focus: {
      def: { has: 'K_APPMEM_PARTITION_DEFINE(app_part);', refs: ['m-app'] },
      sh:  { has: 'K_APP_BMEM(app_part) volatile uint32_t shared_count;', refs: ['m-app'] },
      sec: { has: 'volatile uint32_t kernel_secret = 42;', refs: ['m-sec'] },
    },
  })
  .p('<code>K_APP_BMEM(app_part)</code> 把變數放進名字帶 <code>app_part</code> 的 <b>section</b>（目的檔裡的一個分區，連結器以它為單位擺放）。<code>BMEM</code> 是「開機時清成 0」的那種，有初值的用 <code>K_APP_DMEM</code>。<code>K_APPMEM_PARTITION_DEFINE</code> 則建立一個 <code>struct k_mem_partition</code>，記這一塊的起點、大小和權限：')
  .code({
    file: F.AMD, fn: '#define K_APPMEM_PARTITION_DEFINE(name)', near: 116, title: 'K_APPMEM_PARTITION_DEFINE（節錄）',
    from: 'struct k_mem_partition name = {', to: '.attr = K_MEM_PARTITION_P_RW_U_RW', end: 'Z_APPMEM_PLACEHOLDER(name)',
    focus: { a: { has: '.attr = K_MEM_PARTITION_P_RW_U_RW', refs: ['m-app'] } },
    note: '<code>P_RW_U_RW</code>：特權（P）可讀寫，非特權（U）也可讀寫。行尾的反斜線表示巨集還沒結束。',
  })
  .p('連結器腳本是建置時產生的。它在每一塊的前後插入對齊指令，讓起點和大小符合 MPU 的限制。',
     { cite: ['build-user-app/zephyr/include/generated/app_smem_aligned.ld', 'z_data_smem_app_part_part_start = .;'] })
  .fig({
    type: 'memory', id: 'smem', title: 'B14 的 RAM 開頭（nm 讀到的位址）',
    regions: [
      { id: 'm-malloc', label: 'malloc 分割區', sub: '2048 B', w: 4, cls: 'dim' },
      { id: 'm-libc', label: 'libc 分割區', sub: '64 B', w: 3, cls: 'meta' },
      { id: 'm-app', label: 'app_part', sub: '32 B', w: 3, cls: 'data' },
      { id: 'm-gap', label: '…', w: 1, cls: 'dim' },
      { id: 'm-sec', label: 'kernel_secret', sub: '4 B', w: 3, cls: 'bad' },
    ],
    ptrs: [
      { id: 'p0', label: '0x20000000', at: 'm-malloc' },
      { id: 'p1', label: '0x20000800', at: 'm-libc' },
      { id: 'p2', label: '0x20000840', at: 'm-app' },
      { id: 'p3', label: '0x20000868', at: 'm-sec', side: 'bottom' },
    ],
    caption: '寬度不按比例。app_part 只放了一個 4 B 的 shared_count，仍占 32 B。kernel_secret 在分享區之外。',
  })
  .conclude('分享的變數集中在大小是 2 的次方的區塊裡：app_part 在 0x20000840，32 B；kernel_secret 在 0x20000868，不在裡面。',
    { proof: 'GDB：<code>part[0] start=0x20000840 size=0x20</code>（<code>verify/ch10-kobj.gdb</code>）；<code>nm</code>：<code>20000840 D shared_count</code>、<code>20000868 D kernel_secret</code>' })

  // ── 2 ────────────────────────────────────────────────
  .section('把區塊交給指定的執行緒', {
    goal: '讓 alice 和 bob 拿到同一份通行清單，main 用另一份。',
    problem: '有了區塊，還要說「誰能用」。Zephyr 把一組區塊叫做 <b>memory domain</b>（記憶體網域）：一份清單，裡面是幾個分割區；每個執行緒屬於剛好一個網域。怎麼建立清單、怎麼把執行緒放進去？' })
  .code({
    file: F.APP, fn: 'int main(void)', title: 'main 建網域、放執行緒（節錄）',
    from: 'struct k_mem_partition *parts[] = { &app_part, &z_libc_partition };', to: 'k_mem_domain_add_thread(&app_domain, &alice_thread);',
    skip: [['k_thread_create(&alice_thread', 'k_thread_name_set(&alice_thread, "alice");']],
    focus: {
      p: { has: 'struct k_mem_partition *parts[] = { &app_part, &z_libc_partition };', refs: ['dom-part'] },
      i: { has: 'k_mem_domain_init(&app_domain, ARRAY_SIZE(parts), parts);', refs: ['dom-app'] },
      a: { has: 'k_mem_domain_add_thread(&app_domain, &alice_thread);', refs: ['dom-al'] },
    },
  })
  .p('<code>z_libc_partition</code> 是 C 函式庫自己的全域變數那一塊，user thread 呼叫函式庫時需要它。<code>k_mem_domain_init</code> 把每個分割區的內容<b>複製</b>進網域的陣列：')
  .code({
    file: F.MD, fn: 'int k_mem_domain_init(struct k_mem_domain *domain, uint8_t num_parts,', title: 'k_mem_domain_init（節錄）',
    from: 'for (uint32_t i = 0U; i < num_parts; i++) {', to: 'domain->num_partitions++;', end: 'return ret;',
    focus: {
      chk: { has: 'CHECKIF(!check_add_partition(domain, parts[i])) {' },
      cp:  { has: 'domain->partitions[i] = *parts[i];', refs: ['dom-app'] },
    },
    note: '<code>check_add_partition</code> 拒絕大小是 0、和別塊重疊，或同時可寫又可執行的分割區。',
  })
  .p('沒有指定的執行緒，建立時沿用建立者的網域。main 在預設網域 <code>k_mem_domain_default</code>，裡面只有 libc 那一塊。', { cite: [F.MD, 'ret = add_thread_locked(parent->mem_domain_info.mem_domain, thread);'] })
  .p('下圖由上往下看：執行緒找到自己的網域，網域列出分割區。')
  .fig(DOM)
  .p('alice 和 bob 走到同一份清單，main 走到另一份。網域只是記在記憶體裡的清單。到這裡，硬體還什麼都不知道。')
  .conclude('alice 和 bob 屬於有 2 個分割區的 app_domain，main 留在預設網域。',
    { proof: 'GDB：<code>domain partitions=2 alice_domain_is_app=1 main_domain_is_default=1</code>（<code>verify/ch10-kobj.gdb</code>）' })

  // ── 3 ────────────────────────────────────────────────
  .section('換人時把清單寫進硬體', {
    goal: '看到 alice 執行時，MPU 裡實際開了哪些範圍。',
    problem: 'MPU 只有一套，執行緒卻有很多個。清單要在<b>換到某個執行緒的那一刻</b>寫進 MPU，上一個執行緒的範圍要收掉。' })
  .code({
    file: F.SW, fn: 'SECTION_FUNC(TEXT, z_arm_pendsv)', end: 'msr PSP, ip',
    title: 'PendSV 換人的尾段（ARMv7-M，節錄）',
    from: 'mov r0, r2 /* _current thread */',  to: 'msr CONTROL, r3', toNear: 315,
    
    focus: {
      b: { has: 'bl z_arm_configure_dynamic_mpu_regions', near: 305, refs: ['g-2'] },
      c: { has: 'msr CONTROL, r3', near: 315 },
    },
  })
  .p('<code>r2</code> 是新執行緒的 <code>struct k_thread</code> 指標。PendSV 先依它重寫 MPU，再依它的 <code>arch.mode</code> 設定特權等級。')
  .code({
    file: F.MPU, fn: 'void z_arm_configure_dynamic_mpu_regions(struct k_thread *thread)', title: '收集這個執行緒的範圍（節錄）',
    from: 'struct k_mem_domain *mem_domain = thread->mem_domain_info.mem_domain;', to: 'region_num++;', toNear: 261,
    end: 'num_partitions--;',
    focus: { d: { has: 'struct k_mem_domain *mem_domain', refs: ['g-2', 'g-3'] } },
  })
  .p('這段走過網域的分割區，一塊記一筆。接著，user thread 再多記一筆：<b>自己的堆疊</b>。')
  .code({
    file: F.MPU, fn: 'void z_arm_configure_dynamic_mpu_regions(struct k_thread *thread)', title: '加上 user stack，寫進硬體（節錄）',
    from: 'if (thread->arch.priv_stack_start) {', to: 'region_num++;', toNear: 283,
    focus: {
      s: { has: 'dynamic_regions[region_num].start = base;', refs: ['g-4'] },
      w: { has: 'dynamic_regions[region_num].attr = K_MEM_PARTITION_P_RW_U_RW;', refs: ['g-4'] },
    },
    note: '<code>priv_stack_start</code> 只有 user thread 不是 0。收集完後交給 <code>arm_core_mpu_configure_dynamic_mpu_regions</code> 寫進暫存器，剩下的 region 全部停用。',
  })
  .p('固定不變的範圍在開機時就設好，排在前兩格：整塊 flash 和整塊 SRAM。兩個範圍重疊時，<b>編號大的說了算</b>。', { cite: [['zephyr/arch/arm/core/mpu/arm_mpu_regions.c', 'MPU_REGION_ENTRY("SRAM_0",'], [F.MPU7, 'For ARM MPU, higher region number takes priority.']] })
  .p('下圖看換人時 region 2–4 怎麼變。注意每次換人之後，綠色的是哪幾塊：')
  .fig(SWP)
  .p('同一套格子，輪到誰就寫成誰的清單。把 alice 執行的那一刻停住，用 GDB 讀出來的完整內容是：')
  .fig({
    type: 'table', id: 'mpu', title: 'alice 執行時的 MPU（GDB 讀暫存器，B14）',
    cols: ['region', '範圍', '大小', '特權', '非特權（alice）'],
    rows: [
      { id: 'g-0', cells: ['0', 'flash <code>0x0</code>', '4 MB', '唯讀', '唯讀'] },
      { id: 'g-1', cells: ['1', 'SRAM <code>0x20000000</code>', '4 MB', '讀寫', '<b>不准</b>'], cls: 'bad' },
      { id: 'g-2', cells: ['2', 'app_part <code>0x20000840</code>', '32 B', '讀寫', '讀寫'], cls: 'ok' },
      { id: 'g-3', cells: ['3', 'libc <code>0x20000800</code>', '64 B', '讀寫', '讀寫'], cls: 'ok' },
      { id: 'g-4', cells: ['4', 'alice_stack <code>0x20002c00</code>', '1024 B', '讀寫', '讀寫'], cls: 'ok' },
      { id: 'g-5', cells: ['5–7', '停用', '—', '—', '—'], cls: 'dim' },
    ],
    caption: 'main 執行時只開到 region 2（libc 64 B）；它是特權模式，靠 region 1 就能讀寫整塊 SRAM。',
  })
  .aside('暫存器原始值（<code>verify/ch10-kobj.expected</code>）：<code>RASR</code> 的 bit 0 是啟用；bit 1–5 是大小欄位 S，大小 = 2^(S+1)；bit 24–26 是權限欄位 AP，1 = 只有特權可讀寫、3 = 兩者可讀寫、6 = 兩者唯讀。region 2 的 <code>RASR=0x130b0009</code>：S=4 所以是 32 B，AP=3。<code>MPU_TYPE=0x800</code> 表示有 8 個 region，<code>CTRL=0x5</code> 表示啟用，且沒有 region 涵蓋的位址只有特權能用。', { title: '進階（可跳過）：從暫存器讀出這張表', kind: 'deep' })
  .conclude('alice 的 MPU 開了 5 個 region，她能寫的只有 32 B、64 B、1024 B 三塊；其餘 SRAM 由 region 1 擋住。',
    { proof: 'GDB：<code>mpu alice [2] RBAR=0x20000842 RASR=0x130b0009</code> 到 <code>[4] RBAR=0x20002c04 RASR=0x130b0013</code>（<code>verify/ch10-kobj.gdb</code>）' })

  .verify('<p>拿上一回的兩個位址對照上面的 MPU 表。<code>0x20000868</code> 只落在 region 1，非特權不准，所以 bob 寫入時觸發 fault（<code>CFSR=0x82</code>）。<code>0x20000840</code> 落在 region 2（編號比 1 大），所以 alice 寫得進去。沿著兩條直線往下看：</p>', { fig: OVER })
  .next('alice 只碰得到這三塊，可是 semaphore 在核心的記憶體裡。那 <code>k_sem_give</code> 怎麼可能成功？下一回跟著它走進核心。')
  .emit();

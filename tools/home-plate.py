#!/usr/bin/env python3
"""產生首頁的插圖 tutor/site/skins/folio/{art,art-dark,still,still-dark}.svg。圖是程式畫的，沒有用到別人的素材。
   python3 tools/home-plate.py
一圈是 60 個 tick，三個環是三個週期執行緒：越外圈優先級越高，粗線是正在執行，細線是可以執行但在等 CPU，最內圈是 idle。
排程真的照「優先級最高的先跑」算出來，所以每一刻只有一個環是粗線。中間是風玫瑰，標紅的是西風（zephyr）。
讀者開了「減少動態效果」時，skin.css 改用不會動的 still。"""
import math, os, re
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../tutor/site/skins/folio')
N = 60; TASKS = [(10, 2), (15, 4), (30, 8)]  # (週期, 每次要跑幾個 tick)，優先級由高到低
f = lambda v: ('%.1f' % v).rstrip('0').rstrip('.')
pt = lambda r, a: (270 + r * math.sin(a), 270 - r * math.cos(a))  # 0 在正上方，順時針
at = lambda t: 2 * math.pi * t / N

def schedule():
    left = [0] * len(TASKS); run = []; ready = []
    for t in range(N):
        for i, (p, c) in enumerate(TASKS):
            if t % p == 0:
                assert left[i] == 0, '上一次還沒跑完，下一次就到了'
                left[i] = c
        now = next((i for i, x in enumerate(left) if x), len(TASKS))
        ready.append([i for i, x in enumerate(left) if x and i != now]); run.append(now)
        if now < len(TASKS): left[now] -= 1
    assert not any(left); return run, ready
def spans(on):
    out = []
    for t in range(N):
        if not on(t): continue
        if out and out[-1][1] == t: out[-1][1] = t + 1
        else: out.append([t, t + 1])
    return out
def arc(r, a, b, w, c, o=1):
    (x0, y0), (x1, y1) = pt(r, a), pt(r, b)
    return f'<path d="M{f(x0)} {f(y0)}A{f(r)} {f(r)} 0 {int(b - a > math.pi)} 1 {f(x1)} {f(y1)}" fill="none" stroke="{c}" stroke-width="{w}" stroke-opacity="{o}"/>'
def curl(x, y, sx, sy):  # 四個角的風
    return f'<g transform="translate({x} {y}) scale({sx} {sy})" fill="none" stroke="#INK" stroke-width="1.3" stroke-linecap="round"><path d="M0 62C22 60 52 52 56 30C58 14 40 8 34 20C30 29 40 34 45 28"/><path d="M0 72C34 70 66 58 68 26"/><path d="M62 0C60 22 52 52 30 56C14 58 8 40 20 34"/><path d="M10 82C44 78 70 64 78 34"/></g>'

run, ready = schedule(); R = [196, 172, 148, 126]
s = ['<rect x="8" y="8" width="524" height="524" fill="none" stroke="#INK"/><rect x="16" y="16" width="508" height="508" fill="none" stroke="#INK" stroke-width="4"/><rect x="26" y="26" width="488" height="488" fill="none" stroke="#INK"/>']
s += [curl(38, 38, 1, 1), curl(502, 38, -1, 1), curl(38, 502, 1, -1), curl(502, 502, -1, -1)]
for r, w in ((236, 3), (229, 1), (211, 1), (110, 1), (105, 2.5)): s.append(f'<circle cx="270" cy="270" r="{r}" fill="none" stroke="#INK" stroke-width="{w}"/>')
for t in range(N):
    a = at(t); r0 = 211; r1 = 229 if t % 5 == 0 else 220
    (x0, y0), (x1, y1) = pt(r0, a), pt(r1, a); s.append(f'<path d="M{f(x0)} {f(y0)}L{f(x1)} {f(y1)}" stroke="#INK" stroke-width="{2 if t % 5 == 0 else 1}"/>')
for i, r in enumerate(R):
    s.append(f'<circle cx="270" cy="270" r="{r}" fill="none" stroke="#INK" stroke-width=".7" stroke-dasharray="1 4"/>')
    if i < len(TASKS):
        s += [arc(r, at(a), at(b), 2, '#INK', .75) for a, b in spans(lambda t: i in ready[t])]
        for t in range(0, N, TASKS[i][0]):  # 每次到期的時刻
            x, y = pt(r, at(t)); s.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="3.4" fill="#BG" stroke="#INK" stroke-width="1.4"/>')
    s += [arc(r, at(a) + .012, at(b) - .012, 13 if i < len(TASKS) else 5, '#RED' if i == 0 else '#INK', 1 if i < len(TASKS) else .55) for a, b in spans(lambda t: run[t] == i)]
for k in range(16):  # 風玫瑰：長的四個主方位、四個斜向、八個小的
    a = k * math.pi / 8; L, w = (94, 15) if k % 4 == 0 else (66, 11) if k % 2 == 0 else (40, 6); west = k == 12
    tip = pt(L, a)
    for side in (-1, 1):
        x, y = pt(w, a + side * math.pi / (4 if k % 2 == 0 else 8)); c = '#RED' if west else '#INK'
        s.append((k % 4 == 0, k % 2 == 0, f'<path d="M270 270L{f(x)} {f(y)}L{f(tip[0])} {f(tip[1])}z" fill="{c if side > 0 else "#BG"}" stroke="{c}" stroke-width="1" stroke-linejoin="round"/>'))
rose = sorted([x for x in s if isinstance(x, tuple)], key=lambda x: (x[0], x[1])); s = [x for x in s if isinstance(x, str)] + [x[2] for x in rose]
s.append('<circle cx="270" cy="270" r="6" fill="#BG" stroke="#INK" stroke-width="2"/>')
s.append('<g data-run="1"><path d="M270 164V44" stroke="#RED" stroke-width="2.4"/><path d="M264 52L270 36L276 52z" fill="#RED"/><animateTransform attributeName="transform" type="rotate" from="0 270 270" to="360 270 270" dur="60s" repeatCount="indefinite"/></g>')
body = '\n'.join(s)
for name, colors in (('', {'#INK': '#3a2a1c', '#RED': '#8c1d18', '#BG': '#f5efe1'}), ('-dark', {'#INK': '#d9c6a0', '#RED': '#e9a08a', '#BG': '#1a1410'})):
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 540">\n{body}\n</svg>\n'
    for a, b in colors.items(): svg = svg.replace(a, b)
    open(f'{OUT}/art{name}.svg', 'w').write(svg)
    open(f'{OUT}/still{name}.svg', 'w').write(re.sub(r'<g data-run="1">.*?</g>\n', '', svg))

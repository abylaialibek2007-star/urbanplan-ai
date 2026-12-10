#!/usr/bin/env python3
"""Собирает статическую версию сайта для GitHub Pages в папку docs/.
На GitHub Pages нет сервера: нет ИИ (Claude), аккаунтов и формы отзывов.
Калькулятор заполняется из текста простым разбором в браузере, чат ищет по базе норм.
Запуск из корня проекта:  python3 scripts/build-pages.py"""
import shutil, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / 'public', ROOT / 'docs'
if OUT.exists(): shutil.rmtree(OUT)
shutil.copytree(SRC, OUT)
(OUT / '.nojekyll').write_text('')

def edit(name, pairs):
    p = OUT / name; s = p.read_text(encoding='utf-8')
    for a, b in pairs:
        if s.count(a) != 1: sys.exit(f'{name}: не найдено ровно один раз: {a[:60]!r}')
        s = s.replace(a, b)
    p.write_text(s, encoding='utf-8')

edit('index.html', [
    ("<script>document.documentElement.classList.add('locked')</script>",
     "<script>window.UP_STATIC=1;document.documentElement.classList.add('static')</script>"),
    ('<script src="auth.js"></script>\n', ''),
    ('✦ ЖИ-калькулятор: үйді сипаттап жазыңыз', '✦ Калькулятор: үйді сипаттап жазыңыз'),
    ('Үйіңіздің деректерін қарапайым сөзбен жазыңыз — ЖИ калькуляторды өзі толтырып, ҚР нормалары бойынша бірден тексереді. Немесе жоба файлын (PDF, DXF) салып, толық сараптама алыңыз.',
     'Үйіңіздің деректерін қарапайым сөзбен жазыңыз — калькулятор мәтіннен сандарды өзі тауып, ҚР нормалары бойынша бірден тексереді.'),
    ('✦ Үйді сипаттаңыз — ЖИ өзі толтырып, тексереді', '✦ Үйді сипаттаңыз — калькулятор өзі толтырып, тексереді'),
    ('Қазақша, орысша немесе ағылшынша, еркін түрде. Неғұрлым көп сан жазсаңыз, соғұрлым толық тексеріледі.',
     'Қазақша немесе орысша. Әр шаманы атымен және өлшем бірлігімен жазыңыз (мысалы: «өрт жолының ені 4 м»). Бұл нұсқада мәтінді ЖИ емес, қарапайым ережелер оқиды.'),
    ('id="fgo">ЖИ толтырып тексерсін</button>', 'id="fgo">Толтырып тексеру</button>'),
    ("b.disabled=false;b.textContent='ЖИ толтырып тексерсін'};", "b.disabled=false;b.textContent='Толтырып тексеру'};"),
    ('<span class="chip">Жеке аккаунт + Face ID</span>', '<span class="chip">Тіркелусіз</span>'),
])
# FAQ: убрать вопросы про аккаунт, код и ИИ-проверку файлов, добавить честный ответ
import re
p = OUT / 'index.html'; s = p.read_text(encoding='utf-8')
for q in ['Сайтқа кіру үшін тіркелу керек пе?', 'Кодты ұмытсам не болады?', 'Файлым қайда кетеді?', 'ЖИ-сарапшы қандай файлды оқиды?']:
    s, n = re.subn(r"\['" + re.escape(q) + r"','(?:[^'\\]|\\.)*'\],?\s*", '', s)
    if n != 1: sys.exit('FAQ не найден: ' + q)
s = s.replace("const FAQ=[", "const FAQ=[['Тіркелу керек пе? ЖИ қайда?','Бұл — серверсіз нұсқа (GitHub Pages): тіркелу жоқ, сайт бірден ашылады. Калькулятор мәтінді қарапайым ережелермен оқиды, ассистент 43 жазбалы база бойынша іздейді. Claude ЖИ-і, PDF/DXF сараптамасы және аккаунттар серверлі нұсқада жұмыс істейді.'],", 1)
p.write_text(s, encoding='utf-8')
# Форма отзывов работает только на Netlify
edit('index.html', [("html.static [data-ct=\"ai\"],html.static #userbtn{display:none!important}",
                     "html.static [data-ct=\"ai\"],html.static #userbtn,html.static #rform{display:none!important}")])
edit('sw.js', [("'./auth.js', ", ''), ("const VERSION = '", "const VERSION = 'gh-")])
print('docs/ готово:', sum(1 for _ in OUT.rglob('*') if _.is_file()), 'файлов')

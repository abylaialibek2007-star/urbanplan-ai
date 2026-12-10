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
     "<script>window.UP_STATIC=1;document.documentElement.classList.add('static')</script><script src=\"claude-ai.js\"></script>"),
    ('<script src="auth.js"></script>\n', ''),
    ('Үйіңіздің деректерін қарапайым сөзбен жазыңыз — ЖИ калькуляторды өзі толтырып, ҚР нормалары бойынша бірден тексереді. Немесе жоба файлын (PDF, DXF) салып, толық сараптама алыңыз.',
     'Үйіңіздің деректерін қарапайым сөзбен жазыңыз — ЖИ мәтіннен сандарды өзі тауып, ҚР нормалары бойынша бірден тексереді.'),
    ('Қазақша, орысша немесе ағылшынша, еркін түрде. Неғұрлым көп сан жазсаңыз, соғұрлым толық тексеріледі.',
     'Қазақша, орысша немесе ағылшынша, еркін түрде. Мәтінді ЖИ оқиды; ЖИ қолжетімсіз болса — қарапайым ережелер (онда әр шаманы атымен және бірлігімен жазыңыз).'),
    ('<span class="chip">Жеке аккаунт + Face ID</span>', '<span class="chip">Тіркелусіз</span>'),
])
# FAQ: убрать вопросы про аккаунт, код и ИИ-проверку файлов, добавить честный ответ
import re
p = OUT / 'index.html'; s = p.read_text(encoding='utf-8')
for q in ['Сайтқа кіру үшін тіркелу керек пе?', 'Кодты ұмытсам не болады?', 'Файлым қайда кетеді?', 'ЖИ-сарапшы қандай файлды оқиды?']:
    s, n = re.subn(r"\['" + re.escape(q) + r"','(?:[^'\\]|\\.)*'\],?\s*", '', s)
    if n != 1: sys.exit('FAQ не найден: ' + q)
s = s.replace("const FAQ=[", "const FAQ=[['Тіркелу керек пе? ЖИ қайда?','Бұл — серверсіз нұсқа (GitHub Pages): тіркелу жоқ, сайт бірден ашылады. ЖИ-калькулятор мен ЖИ-көмекші тегін ашық ЖИ қызметі (Pollinations) арқылы жұмыс істейді; ол уақытша қолжетімсіз болса, калькулятор мәтінді қарапайым ережелермен оқиды, ассистент 43 жазбалы база бойынша іздейді. PDF/DXF сараптамасы мен аккаунттар серверлі (Netlify + Claude) нұсқада.'],", 1)
p.write_text(s, encoding='utf-8')
# Форма отзывов работает только на Netlify
edit('index.html', [("html.static [data-ct=\"ai\"],html.static #userbtn{display:none!important}",
                     "html.static [data-ct=\"ai\"],html.static #userbtn,html.static #rform{display:none!important}")])
edit('sw.js', [("'./auth.js', ", ''), ("const VERSION = '", "const VERSION = 'gh-")])
print('docs/ готово:', sum(1 for _ in OUT.rglob('*') if _.is_file()), 'файлов')

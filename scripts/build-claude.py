"""Claude-артефакт нұсқасы: docs/ (статикалық) негізінде, ЖИ claude.ai «sample» мүмкіндігі арқылы.
Қолдану: python3 scripts/build-pages.py && python3 scripts/build-claude.py <шығыс бума>"""
import shutil, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1]).resolve()
if OUT.exists(): shutil.rmtree(OUT)
shutil.copytree(ROOT / 'docs', OUT, ignore=shutil.ignore_patterns('.nojekyll', 'auth.js', 'sw.js'))
shutil.copy(ROOT / 'public' / 'claude-ai.js', OUT / 'claude-ai.js')
p = OUT / 'index.html'; s = p.read_text(encoding='utf-8')
def rep(a, b):
    global s
    if s.count(a) != 1: sys.exit(f'не найдено ровно один раз: {a[:60]!r}')
    s = s.replace(a, b)
rep('<title>UrbanPlan AI</title>', '<title>UrbanPlan AI</title><meta name="claude:search" content="UrbanPlan AI — проверка жилых проектов по строительным нормам Казахстана. Опишите дом текстом, и ИИ заполнит калькулятор этажности, озеленения, пожарных разрывов и сейсмики. Каталог фасадов, справка по нормам РК и ИИ-помощник. Студенческий проект, интерфейс на казахском языке.">')
s = s.replace("navigator.serviceWorker.register('sw.js')", "Promise.reject()")
p.write_text(s, encoding='utf-8')
print('ok', OUT)

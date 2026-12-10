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
rep("document.documentElement.classList.add('static')</script>",
    "document.documentElement.classList.add('static')</script><script src=\"claude-ai.js\"></script>")
rep('<title>UrbanPlan AI</title>', '<title>UrbanPlan AI</title><meta name="claude:search" content="UrbanPlan AI — проверка жилых проектов по строительным нормам Казахстана. Опишите дом текстом, и ИИ заполнит калькулятор этажности, озеленения, пожарных разрывов и сейсмики. Каталог фасадов, справка по нормам РК и ИИ-помощник. Студенческий проект, интерфейс на казахском языке.">')
rep('калькулятор мәтіннен сандарды өзі тауып', 'ЖИ мәтіннен сандарды өзі тауып')
rep('✦ Калькулятор: үйді сипаттап жазыңыз', '✦ ЖИ-калькулятор: үйді сипаттап жазыңыз')
rep('✦ Үйді сипаттаңыз — калькулятор өзі толтырып, тексереді', '✦ Үйді сипаттаңыз — ЖИ өзі толтырып, тексереді')
rep('Бұл нұсқада мәтінді ЖИ емес, қарапайым ережелер оқиды.', 'Мәтінді Claude ЖИ оқиды; ЖИ қолжетімсіз болса — қарапайым ережелер.')
rep('id="fgo">Толтырып тексеру</button>', 'id="fgo">ЖИ толтырып тексерсін</button>')
rep("b.disabled=false;b.textContent='Толтырып тексеру'};", "b.disabled=false;b.textContent='ЖИ толтырып тексерсін'};")
rep("'Бұл — серверсіз нұсқа (GitHub Pages): тіркелу жоқ, сайт бірден ашылады. Калькулятор мәтінді қарапайым ережелермен оқиды, ассистент 43 жазбалы база бойынша іздейді. Claude ЖИ-і, PDF/DXF сараптамасы және аккаунттар серверлі нұсқада жұмыс істейді.'",
    "'Бұл нұсқа Claude ішінде ашылады: тіркелу жоқ. ЖИ-калькулятор мен ЖИ-көмекшіні Claude жүргізеді (алғашқы сұраудан кейін рұқсат сұрайды). ЖИ қолжетімсіз болса, калькулятор мәтінді қарапайым ережелермен оқиды, ассистент 43 жазбалы база бойынша іздейді. PDF/DXF сараптамасы мен аккаунттар серверлі нұсқада.'")
s = s.replace("navigator.serviceWorker.register('sw.js')", "Promise.reject()")
p.write_text(s, encoding='utf-8')
print('ok', OUT)

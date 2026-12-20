from pathlib import Path
from docx import Document
from docx.shared import Inches,Pt
from PIL import Image
from pptx import Presentation
from openpyxl import Workbook
import math,struct,wave
folder = Path(__file__).parent / 'fixtures'
folder.mkdir(exist_ok=True)
im = Image.new('RGB',(300,180),'#00856e')
for ext in ['png','jpg','webp','bmp','gif']:
    im.save(folder/f'photo.{ext}')
doc=Document()
doc.add_heading('Spring field notes', 0)
doc.add_paragraph('Selamat pagi! The quick brown fox jumps over the lazy dog.')
doc.add_paragraph('Résumé · 2026 – Málaga', style='List Bullet')
doc.add_picture(str(folder/'photo.png'),width=Inches(1.4))
table=doc.add_table(rows=2, cols=2,style='Table Grid')
for row, items in zip(table.rows,[['Subject','Hours'],['Physics','3']]):
    for col, value in zip(row.cells, items):
        col.text=value
doc.add_page_break()
doc.add_heading('Conclusion', 1)
doc.add_paragraph('This is page two.')
doc.save(folder/'notes.docx')
ppt=Presentation()
slide=ppt.slides.add_slide(ppt.slide_layouts[0])
slide.shapes.title.text='Weather report'
slide.placeholders[1].text='December 2026'
slide=ppt.slides.add_slide(ppt.slide_layouts[1])
slide.shapes.title.text='Storms'
slide.placeholders[1].text='Wind and rain'
ppt.save(folder/'slides.pptx')
wb=Workbook()
ws=wb.active
ws.append(['Subject','Score'])
ws.append(['Math',75])
ws.append(['Biology',90])
wb.save(folder/'grades.xlsx')
(folder/'data.csv').write_text('Subject,Score\n"Math, sets",75\nEnglish,99\n')
(folder/'data.json').write_text('[{"name":"Cat","age":2},{"name":"Dog","age":7}]')
(folder/'essay.txt').write_text('Draft 1\nOne & two < three\n\nFinal paragraph.')
with wave.open(str(folder/'tone.wav'),'wb') as f:
    f.setparams((1,2,44100,0,'NONE','NONE'))
    f.writeframes(b''.join(struct.pack('<h',int(4096*math.sin(2*math.pi*i*440/44100))) for i in range(44100)))

from pathlib import Path
from docx import Document
from docx.shared import Inches, Pt, Mm
from docx.enum.text import WD_ALIGN_PARAGRAPH as Align
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls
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

# Simulate a report with a dummy outline, an explicit frame and hard line breaks.
doc=Document()
normal=doc.styles['Normal']
normal.font.name='Times New Roman'
normal.font.size=Pt(12)
normal.paragraph_format.line_spacing=1.5
normal.paragraph_format.space_after=Pt(0)
s=doc.sections[0]
s.page_height=Mm(297)
s.page_width=Mm(210)
s.left_margin=s.right_margin=Mm(25)
def mark(line):
    p=doc.add_paragraph()
    p.alignment=Align.CENTER
    pic=p.add_run().add_picture(str(folder/'photo.png'),width=Inches(3))
    pic._inline.graphic.graphicData.pic.spPr.append(parse_xml('<a:ln '+nsdecls('a')+' '+line))
mark('/>')
p=doc.add_paragraph()
p.alignment=Align.CENTER
p.add_run('Annual Survey of Field Research Projects\nField Research Centre').bold=True
doc.add_page_break()
for i in range(3): doc.add_paragraph()
p=doc.add_paragraph()
p.add_run("Survey results").bold=True
sample="Volunteers compared several years of data to the records submitted for the study. Each result was checked for errors and missing entries. They reviewed the spending, days attended and number of trips for each participant. A small number of entries had to be corrected to match the original responses. Values were rounded to simplify the calculations. We also measured the average distance travelled to each destination."
p=doc.add_paragraph(sample+'\nShort final line.\n'+sample)
p.alignment=Align.JUSTIFY
mark('w="9525"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>')
doc.save(folder/'report.docx')

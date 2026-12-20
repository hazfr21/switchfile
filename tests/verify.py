"""Read actual browser downloads with independent libraries."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile
import csv
import json
import wave
import fitz
from PIL import Image
from docx import Document
from openpyxl import load_workbook

out = Path(__file__).parent / "out"


def text(name):
    return (out / name).read_text(encoding="utf-8")


def check_pdf(name, pages):
    with fitz.open(out / name) as doc:
        assert len(doc) == len(pages), name
        for expected, page in zip(pages, doc):
            assert expected in page.get_text(), (name, expected)
            if expected == "":
                assert page.get_images(), name


for filename in ["notes.pdf", "offline.pdf"]:
    check_pdf(filename, ["Selamat pagi!", "This is page two."])
    with fitz.open(out / filename) as doc:
        page = doc[0]
        assert page.get_images()
        assert all(v in page.get_text() for v in ["Résumé", "Málaga", "Physics"])
        assert page.get_pixmap().width > 500

check_pdf("slides.pdf", ["Weather report", "Storms"])
check_pdf("merged.pdf", ["Weather report", "Storms", "Spring field notes", "Conclusion"])
check_pdf("one.pdf", ["Conclusion"])
check_pdf("table.pdf", ["Math, sets"])
check_pdf("essay.pdf", ["One & two < three"])
check_pdf("grades.pdf", ["Biology"])
check_pdf("photos.pdf", ["", ""])
check_pdf("photo (2).pdf", [""])
with fitz.open(out / "rotate.pdf") as doc:
    assert len(doc) == 2 and all(p.rotation == 270 for p in doc)

for filename in ["word.txt", "word.md", "pdf.txt", "pdf.md", "offline.txt"]:
    assert "Selamat pagi!" in text(filename) and "Conclusion" in text(filename), filename
assert "Storms" in text("slides.md")
# Layout-preserving Word output can put text inside anchored shapes.
doc = Document(out / "returned.docx")
assert "Spring field notes" in doc.element.xml and "Conclusion" in doc.element.xml
assert "One & two < three" in Document(out / "text.docx").paragraphs[1].text

book = load_workbook(out / "converted.xlsx")
assert book.active["A2"].value == "Math, sets" and int(book.active["B3"].value) == 99
assert json.loads(text("grades.json"))[1] == {"Subject": "Biology", "Score": 90}
assert json.loads(text("table.json"))[0]["Subject"] == "Math, sets"
assert list(csv.reader(text("grades.csv").splitlines()))[1] == ["Math", "75"]
assert list(csv.reader(text("data.csv").splitlines()))[2] == ["Dog", "7"]
assert "Math, sets\t75" in text("data.tsv")

with ZipFile(out / "split.zip") as archive:
    assert len(archive.namelist()) == 2
    for name, expected in zip(sorted(archive.namelist()), ["Physics", "Conclusion"]):
        with fitz.open(stream=archive.read(name), filetype="pdf") as doc:
            assert len(doc) == 1 and expected in doc[0].get_text()

for filename, fmt in [("offline.zip", "JPEG"), ("pages.zip", "JPEG"), ("images.zip", "PNG")]:
    with ZipFile(out / filename) as archive:
        assert len(archive.namelist()) == 2
        for name in archive.namelist():
            with Image.open(BytesIO(archive.read(name))) as image:
                assert image.format == fmt and image.width > 900
                assert image.convert("L").getextrema()[0] < 150

for filename, fmt in [("out.jpg", "JPEG"), ("out.png", "PNG"), ("out.webp", "WEBP"), ("page.png", "PNG")]:
    with Image.open(out / filename) as image:
        assert image.format == fmt
        if filename != "page.png":
            assert image.size == (300, 180)
        assert image.getpixel((20, 20))[1] > 100

assert (out / "tone.mp3").read_bytes() == (out / "offline.mp3").read_bytes()
with wave.open(str(out / "decoded.wav"), "rb") as wav:
    assert wav.getframerate() == 44100 and 43000 < wav.getnframes() < 48000
    assert max(wav.readframes(wav.getnframes())) > 0
print("Verified PDF content, Office files, data, images, audio and archives.")

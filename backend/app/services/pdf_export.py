"""Question-bank PDF export (reportlab): topic -> marks sections, school watermark, Academia footer."""

import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer

MAX_QUESTIONS = 1000
MAX_STEM_CHARS = 4000
FOOTER_TEXT = "Powered by Academia"
_CTRL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")
_LETTERS = "ABCDEFGH"
_PRIORITY_RANK = {"High": 0, "Medium": 1, "Low": 2}

# Sentinels carry sub/superscript spans through XML escaping (turned into <sub>/<super> tags).
_SUP_O, _SUP_C, _SUB_O, _SUB_C = "\ue000", "\ue001", "\ue002", "\ue003"
_SENTINELS = re.compile("[\ue000-\ue003]")

# (regular, bold) candidates; the first pair that exists and covers Greek is used.
_FONT_CANDIDATES = [
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    ("/usr/share/fonts/dejavu/DejaVuSans.ttf", "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf"),
    ("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"),
    ("/usr/share/fonts/liberation/LiberationSans-Regular.ttf", "/usr/share/fonts/liberation/LiberationSans-Bold.ttf"),
    ("C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/arialbd.ttf"),
    ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/segoeuib.ttf"),
    ("/Library/Fonts/Arial.ttf", "/Library/Fonts/Arial Bold.ttf"),
]
_font_cache: tuple[str, str, bool] | None = None


def _load_font() -> tuple[str, str, bool]:
    """(regular, bold, is_unicode). Registers a system TTF with Greek coverage once; else Helvetica."""
    global _font_cache
    if _font_cache is not None:
        return _font_cache
    from pathlib import Path

    for reg, bold in _FONT_CANDIDATES:
        if not (Path(reg).is_file() and Path(bold).is_file()):
            continue
        try:
            pdfmetrics.registerFont(TTFont("AcademiaSans", reg))
            pdfmetrics.registerFont(TTFont("AcademiaSans-Bold", bold))
            cmap = pdfmetrics.getFont("AcademiaSans").face.charToGlyph
            if ord("Ω") not in cmap:
                continue
            pdfmetrics.registerFontFamily(
                "AcademiaSans", normal="AcademiaSans", bold="AcademiaSans-Bold",
                italic="AcademiaSans", boldItalic="AcademiaSans-Bold",
            )
            _font_cache = ("AcademiaSans", "AcademiaSans-Bold", True)
            return _font_cache
        except Exception:  # unreadable/unsupported font file: try the next candidate
            continue
    _font_cache = ("Helvetica", "Helvetica-Bold", False)
    return _font_cache


def _has_glyph(ch: str) -> bool:
    reg, _bold, uni = _load_font()
    if uni:
        return ord(ch) in pdfmetrics.getFont(reg).face.charToGlyph
    try:  # Helvetica uses WinAnsi
        ch.encode("cp1252")
        return True
    except UnicodeEncodeError:
        return False


def _sym(uni: str, ascii_: str) -> str:
    return uni if all(_has_glyph(c) for c in uni) else ascii_


_SYMBOLS = {
    "Omega": ("Ω", "Omega"), "omega": ("ω", "omega"), "mu": ("µ", "mu"), "pi": ("π", "pi"),
    "theta": ("θ", "theta"), "alpha": ("α", "alpha"), "beta": ("β", "beta"), "gamma": ("γ", "gamma"),
    "delta": ("δ", "delta"), "Delta": ("Δ", "Delta"), "lambda": ("λ", "lambda"), "sigma": ("σ", "sigma"),
    "Sigma": ("Σ", "Sigma"), "phi": ("φ", "phi"), "Phi": ("Φ", "Phi"), "epsilon": ("ε", "epsilon"),
    "rho": ("ρ", "rho"), "tau": ("τ", "tau"), "eta": ("η", "eta"), "times": ("×", "x"),
    "cdot": ("·", "."), "leq": ("≤", "<="), "le": ("≤", "<="), "geq": ("≥", ">="), "ge": ("≥", ">="),
    "neq": ("≠", "!="), "approx": ("≈", "~"), "infty": ("∞", "infinity"), "pm": ("±", "+/-"),
    "circ": ("°", " deg"), "degree": ("°", " deg"), "rightarrow": ("→", "->"), "to": ("→", "->"),
}
_SUPERS = dict(zip("0123456789+-n", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ"))
_SUBS = dict(zip("0123456789+-", "₀₁₂₃₄₅₆₇₈₉₊₋"))
_MATH = re.compile(r"\$\$([^$]+)\$\$|\$([^$\n]+)\$|\\\((.+?)\\\)|\\\[(.+?)\\\]", re.S)
_FRAC = re.compile(r"\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}")
_SQRT = re.compile(r"\\sqrt\s*\{([^{}]*)\}")
_WRAP = re.compile(r"\\(?:text|mathrm|mathbf|mathit|textbf|operatorname)\s*\{([^{}]*)\}")
_CMD = re.compile(r"\\([A-Za-z]+)")
_SCRIPT = re.compile(r"([\^_])(?:\{([^{}]*)\}|([A-Za-z0-9+\-]))")


def _script(m: re.Match) -> str:
    kind, body = m.group(1), m.group(2) if m.group(2) is not None else m.group(3)
    table = _SUPERS if kind == "^" else _SUBS
    if body and all(c in table for c in body):
        glyphs = "".join(table[c] for c in body)
        if all(_has_glyph(c) for c in glyphs):
            return glyphs
    o, c = (_SUP_O, _SUP_C) if kind == "^" else (_SUB_O, _SUB_C)
    return f"{o}{body}{c}"


def _commands(text: str) -> str:
    prev = None
    while prev != text:  # resolve nested wrappers/fractions from the inside out
        prev = text
        text = _WRAP.sub(r"\1", text)
        text = _FRAC.sub(r"(\1)/(\2)", text)
        text = _SQRT.sub(lambda m: f"{_sym('√', 'sqrt')}({m.group(1)})", text)
    text = re.sub(r"\\(?:left|right|displaystyle)\b", "", text)
    text = re.sub(r"\\[,;:!]", " ", text).replace("\\ ", " ")
    return _CMD.sub(lambda m: _sym(*_SYMBOLS[m.group(1)]) if m.group(1) in _SYMBOLS else m.group(0), text)


def latex_to_text(text: str) -> str:
    """Readable text for simple LaTeX: math delimiters stripped, common commands mapped to glyphs."""
    if "\\" not in text and "$" not in text and "^" not in text:
        return text

    def math(m: re.Match) -> str:
        inner = next(g for g in m.groups() if g is not None)
        return _SCRIPT.sub(_script, _commands(inner)).replace("{", "").replace("}", "")

    out = _MATH.sub(math, text)
    return _commands(out)


@dataclass
class PdfQuestion:
    stem: str
    marks: int
    chapter: str = ""
    topic: str = ""
    difficulty: str = ""
    options: list[str] | None = None
    correct_option: int | None = None
    important: bool = False
    importance: str | None = None  # 'High' | 'Medium' | 'Low' when known
    pyq_year: str | None = None


@dataclass
class PdfSpec:
    school_name: str
    title: str
    questions: list[PdfQuestion]
    subject: str | None = None
    class_level: int | None = None
    filters: dict[str, str] = field(default_factory=dict)
    include_answers: bool = False
    note: str | None = None


def _safe(text: object, limit: int = MAX_STEM_CHARS) -> str:
    """Escape for reportlab Paragraph markup; keep line breaks."""
    s = _CTRL.sub("", str(text if text is not None else ""))[:limit]
    s = latex_to_text(_SENTINELS.sub("", s))
    out = escape(s).replace("\r\n", "\n").replace("\n", "<br/>")
    return (
        out.replace(_SUP_O, "<super>").replace(_SUP_C, "</super>")
        .replace(_SUB_O, "<sub>").replace(_SUB_C, "</sub>")
    )


def _marks_label(marks: int) -> str:
    return f"{marks} mark" if marks == 1 else f"{marks} marks"


def _styles() -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    reg, bold, _uni = _load_font()
    return {
        "title": ParagraphStyle("t", parent=base["Title"], fontName=bold, fontSize=20, spaceAfter=6),
        "meta": ParagraphStyle("m", parent=base["Normal"], fontName=reg, fontSize=9.5, textColor=colors.HexColor("#475569"), spaceAfter=2),
        "chapter": ParagraphStyle("c", parent=base["Heading1"], fontName=bold, fontSize=15, spaceBefore=10, spaceAfter=4, keepWithNext=1),
        "topic": ParagraphStyle("tp", parent=base["Heading2"], fontName=bold, fontSize=12.5, spaceBefore=8, spaceAfter=3, keepWithNext=1),
        "marks": ParagraphStyle("mk", parent=base["Heading3"], fontName=bold, fontSize=10.5, textColor=colors.HexColor("#0f172a"), spaceBefore=6, spaceAfter=3, keepWithNext=1),
        "q": ParagraphStyle("q", parent=base["Normal"], fontName=reg, fontSize=10.5, leading=14, spaceAfter=2),
        "opt": ParagraphStyle("o", parent=base["Normal"], fontName=reg, fontSize=10, leading=13, leftIndent=18),
        "small": ParagraphStyle("s", parent=base["Normal"], fontName=reg, fontSize=8, textColor=colors.HexColor("#64748b"), leftIndent=18, spaceAfter=7),
    }


def _decorate(school_name: str):
    wm = _CTRL.sub("", school_name or "Academia").strip() or "Academia"
    reg, bold, _uni = _load_font()
    if not all(_has_glyph(c) for c in wm):
        wm = "".join(c for c in wm if _has_glyph(c)).strip() or "Academia"

    def on_page(canvas, doc) -> None:
        width, height = A4
        canvas.saveState()
        size = 64
        while size > 18 and canvas.stringWidth(wm, bold, size) > 520:
            size -= 4
        canvas.setFillColor(colors.HexColor("#94a3b8"))
        canvas.setFillAlpha(0.14)
        canvas.setFont(bold, size)
        canvas.translate(width / 2, height / 2)
        canvas.rotate(45)
        canvas.drawCentredString(0, 0, wm)
        canvas.restoreState()

        canvas.saveState()
        canvas.setFont(reg, 8.5)
        canvas.setFillColor(colors.HexColor("#475569"))
        canvas.drawCentredString(width / 2, 10 * mm, f"{FOOTER_TEXT}  |  Page {doc.page}")
        canvas.restoreState()

    return on_page


def _question_flowables(n: int, q: PdfQuestion, st: dict, include_answers: bool) -> list:
    tags = ""
    if q.important:
        label = f"IMPORTANT - {q.importance}" if q.importance in _PRIORITY_RANK else "IMPORTANT"
        tags += f' <font color="#b45309"><b>[{label}]</b></font>'
    if q.pyq_year:
        tags += f' <font color="#1d4ed8"><b>[PYQ {_safe(q.pyq_year, 16)}]</b></font>'
    out = [Paragraph(f"<b>{n}.</b> {_safe(q.stem)}{tags}", st["q"])]
    opts = [o for o in (q.options or []) if o is not None and str(o).strip()]
    for i, opt in enumerate(opts[: len(_LETTERS)]):
        out.append(Paragraph(f"{_LETTERS[i]}. {_safe(opt, 1000)}", st["opt"]))
    if include_answers and q.correct_option is not None and 0 <= q.correct_option < len(opts):
        out.append(Paragraph(f"<b>Answer:</b> {_LETTERS[q.correct_option]}", st["opt"]))
    small = " | ".join(x for x in (q.difficulty, q.chapter) if x)
    out.append(Paragraph(_safe(small, 300), st["small"]))
    return out


def build_question_bank_pdf(spec: PdfSpec) -> bytes:
    st = _styles()
    questions = spec.questions[:MAX_QUESTIONS]
    story: list = [Paragraph(_safe(spec.title, 200), st["title"]), Paragraph(_safe(spec.school_name, 200), st["meta"])]
    meta = []
    if spec.subject:
        meta.append(f"Subject: {spec.subject}")
    if spec.class_level:
        meta.append(f"Class: {spec.class_level}")
    meta.extend(f"{k}: {v}" for k, v in spec.filters.items() if v)
    meta.append(f"Questions: {len(questions)}")
    meta.append(f"Generated: {datetime.now(timezone.utc):%d %b %Y}")
    story.append(Paragraph(_safe(" | ".join(meta), 600), st["meta"]))
    if spec.note:
        story.append(Paragraph(f"<b>{_safe(spec.note, 200)}</b>", st["meta"]))
    if len(spec.questions) > MAX_QUESTIONS:
        story.append(Paragraph(f"Showing the first {MAX_QUESTIONS} of {len(spec.questions)} questions.", st["meta"]))
    story.append(Spacer(1, 6))

    ordered = sorted(
        questions,
        key=lambda q: (
            (q.chapter or "").lower(), (q.topic or "").lower(), q.marks,
            0 if q.important else 1, _PRIORITY_RANK.get(q.importance or "", 3) if q.important else 3, q.stem,
        ),
    )
    n = 0
    last_chapter = last_topic = last_marks = None
    for q in ordered:
        chapter, topic = (q.chapter or "General").strip(), (q.topic or "General").strip()
        if chapter != last_chapter:
            story.append(Paragraph(_safe(chapter, 200), st["chapter"]))
            last_chapter, last_topic, last_marks = chapter, None, None
        if topic != last_topic:
            story.append(Paragraph(f"Topic: {_safe(topic, 200)}", st["topic"]))
            last_topic, last_marks = topic, None
        if q.marks != last_marks:
            story.append(Paragraph(_marks_label(q.marks), st["marks"]))
            last_marks = q.marks
        n += 1
        story.append(KeepTogether(_question_flowables(n, q, st, spec.include_answers)))

    buf = BytesIO()
    on_page = _decorate(spec.school_name)
    doc = SimpleDocTemplate(
        buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=20 * mm,
        title=_CTRL.sub("", spec.title)[:200], author="Academia",
    )
    doc.build(story, onFirstPage=on_page, onLaterPages=on_page)
    return buf.getvalue()


def stamp_pdf_watermark(pdf_bytes: bytes, school_name: str) -> bytes:
    """Add a subtle school watermark and Academia footer to an uploaded PDF."""
    if not pdf_bytes.startswith(b"%PDF"):
        return pdf_bytes
    try:
        import pymupdf

        doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
        wm = (school_name or "Academia").strip()
        for idx, page in enumerate(doc, start=1):
            rect = page.rect
            center = pymupdf.Point(rect.width / 2, rect.height / 2)
            page.insert_text(
                pymupdf.Point(max(36, rect.width * 0.18), rect.height * 0.55),
                wm,
                fontsize=28,
                color=(0.58, 0.64, 0.72),
                fill_opacity=0.18,
                rotate=30,
            )
            page.insert_text(
                pymupdf.Point(rect.width / 2 - 75, rect.height - 18),
                f"{FOOTER_TEXT}  |  Page {idx}",
                fontsize=8.5,
                color=(0.28, 0.33, 0.41),
            )
            _ = center
        out = doc.tobytes(deflate=True)
        doc.close()
        return out
    except Exception:
        return pdf_bytes

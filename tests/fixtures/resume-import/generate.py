"""Generate fictional resume PDF fixtures for the import/OCR chain.

Usage (from this directory):  python3 generate.py
Outputs (all people, schools and employers are fictional):
  resume-text.pdf         text layer, 1 page (LibreOffice export, exact ToUnicode)
  resume-text-2p.pdf      text layer, 2 pages
  resume-text-browser.pdf  text layer printed by headless Chrome; its glyph-based
                          ToUnicode map turns 户 into 戶 and 页 into ⻚, which is
                          what browser/Canva "print to PDF" resumes look like
  resume-scanned.pdf      full-page scan image, no text layer, 1 page
  resume-mixed.pdf        page 1 text layer, page 2 scanned image
  resume-photo.pdf        harder scan: skew, noise, shadow, no text layer
  resume-encrypted.pdf    password-protected ("secret"), no readable text layer
  scan-en.jpg             English resume photo
  truth*.txt              ground truth for accuracy measurement
Requires: Pillow, Noto Sans CJK, LibreOffice (soffice) and a Chrome/Chromium headless binary.
"""
import os
import random
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT_REG = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
FONT_BOLD = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
CHROME_CANDIDATES = [
    os.path.expanduser(
        "~/.cache/ms-playwright/chromium_headless_shell-1259/"
        "chrome-headless-shell-linux64/chrome-headless-shell"
    ),
    "chromium",
    "google-chrome",
]

# (kind, text): kind is name / contact / section / sub / body / gap
RESUME = [
    ("name", "林知遥"),
    ("contact", "求职意向：数据分析师　|　上海　|　138-0000-0000　|　lin.zhiyao@example.com"),
    ("gap", ""),
    ("section", "教育背景"),
    ("sub", "2017.09 – 2021.06　虚构大学　信息管理与信息系统　本科"),
    ("body", "主修课程：数据库原理、统计学、数据可视化；GPA 3.6 / 4.0"),
    ("gap", ""),
    ("section", "工作经历"),
    ("sub", "2022.07 – 至今　虚构科技有限公司　数据分析师"),
    ("body", "负责电商平台日常数据监控，使用 SQL 拉取订单、用户与流量数据，搭建 12 张核心指标看板。"),
    ("body", "通过漏斗分析定位下单流程的流失环节，推动产品团队优化结算页，下单转化率从 3.8% 提升到 4.5%。"),
    ("body", "使用 Python（pandas）清洗日志数据，把周报制作时间从 6 小时缩短到 1 小时。"),
    ("sub", "2021.07 – 2022.06　虚构咨询公司　数据分析实习生"),
    ("body", "参与 3 个零售客户的会员体系分析项目，负责问卷数据清洗与描述性统计。"),
    ("body", "协助撰写分析报告，并使用 Tableau 制作可视化图表。"),
    ("gap", ""),
    ("section", "项目经历"),
    ("sub", "会员复购预测项目　2023.03 – 2023.09"),
    ("body", "整理 18 个月共 120 万条交易记录，构建 RFM 特征，用逻辑回归预测复购概率。"),
    ("body", "模型上线后，运营团队针对高概率用户发放优惠券，复购率提升约 6%。"),
    ("gap", ""),
    ("section", "专业技能"),
    ("body", "数据分析：SQL、Excel（数据透视表、函数）、Python（pandas、numpy）"),
    ("body", "数据可视化：Tableau、Power BI"),
    ("body", "统计基础：假设检验、回归分析、A/B 测试"),
    ("gap", ""),
    ("section", "证书与奖项"),
    ("body", "大学英语六级（CET-6）"),
    ("body", "2020 年全国大学生数学建模竞赛 省级二等奖"),
]
# Second-page continuation used by the 2-page fixtures.
RESUME_PAGE2 = [
    ("section", "自我评价"),
    ("body", "对数据敏感，习惯用数据验证假设；沟通表达清晰，能把分析结论讲给非技术同事。"),
    ("body", "英语可作为工作语言，能独立阅读英文行业报告。"),
]


def esc(text):
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def html(lines):
    body = []
    for kind, text in lines:
        if kind == "gap":
            body.append('<div class="gap"></div>')
        elif kind == "pagebreak":
            body.append('<div style="break-before: page"></div>')
        else:
            body.append(f'<p class="{kind}">{esc(text)}</p>')
    return f"""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
@page {{ size: A4; margin: 18mm 18mm 18mm 18mm; }}
html, body {{ margin: 0; padding: 0; }}
body {{ font-family: "Noto Sans CJK SC", "Noto Sans SC", sans-serif; color: #111; font-size: 10.5pt; line-height: 1.65; }}
p {{ margin: 0 0 2pt 0; }}
p.name {{ font-size: 21pt; font-weight: 700; margin-bottom: 3pt; }}
p.section {{ font-size: 13pt; font-weight: 700; margin-top: 8pt; border-bottom: 1px solid #333; padding-bottom: 1pt; }}
p.sub {{ font-weight: 700; margin-top: 3pt; }}
div.gap {{ height: 4pt; }}
</style></head><body>{''.join(body)}</body></html>"""


def image_html(image):
    """A single full-bleed page image with no text layer at all."""
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
@page {{ size: A4; margin: 0; }}
html, body {{ margin: 0; padding: 0; }}
img {{ width: 210mm; height: 297mm; display: block; }}
</style></head><body><img src="file://{image}"></body></html>"""


def lo_html(lines):
    """A4 page styled so LibreOffice Writer keeps one screen per page."""
    body = []
    for kind, text in lines:
        if kind == "gap":
            body.append('<p class="gap">&nbsp;</p>')
        elif kind == "pagebreak":
            body.append('<p style="page-break-before:always"></p>')
        else:
            body.append(f'<p class="{kind}">{esc(text)}</p>')
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
@page {{ size: 21cm 29.7cm; margin: 1.8cm; }}
body {{ font-family: "Noto Sans CJK SC"; font-size: 10.5pt; line-height: 150%; color: #111; }}
p {{ margin: 0 0 2pt 0; }}
p.name {{ font-size: 21pt; font-weight: bold; margin-bottom: 3pt; }}
p.section {{ font-size: 13pt; font-weight: bold; margin-top: 6pt; border-bottom: 1px solid #333; }}
p.sub {{ font-weight: bold; margin-top: 3pt; }}
p.gap {{ font-size: 2pt; line-height: 6pt; margin: 0; }}
</style></head><body>{''.join(body)}</body></html>"""


def libreoffice(sources, names, password=None):
    """HTML -> PDF through LibreOffice, one output file per source."""
    import shutil
    import tempfile

    soffice = shutil.which("soffice")
    if not soffice:
        raise SystemExit("LibreOffice (soffice) is required for the text-layer fixtures")
    with tempfile.TemporaryDirectory(dir=HERE) as work:
        args = []
        for index, source in enumerate(sources):
            src = os.path.join(work, f"source{index}.html")
            with open(src, "w", encoding="utf-8") as handle:
                handle.write(source)
            args.append(src)
        options = ""
        if password:
            options = (
                ':writer_pdf_Export:{"EncryptFile":{"type":"boolean","value":"true"},'
                '"DocumentOpenPassword":{"type":"string","value":"%s"}}' % password
            )
        subprocess.run(
            ["soffice", "--headless", f"--convert-to pdf{options}", "--outdir", work, *args],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=180,
        )
        for index, name in enumerate(names):
            os.replace(os.path.join(work, f"source{index}.pdf"), os.path.join(HERE, name))


def find_chrome():
    for candidate in CHROME_CANDIDATES:
        if os.path.sep in candidate:
            if os.path.exists(candidate):
                return candidate
        else:
            from shutil import which

            if which(candidate):
                return candidate
    raise SystemExit("No Chrome/Chromium headless binary found")


def print_to_pdf(chrome, html_text, out):
    src = out + ".html"
    with open(src, "w", encoding="utf-8") as handle:
        handle.write(html_text)
    subprocess.run(
        [
            chrome,
            "--headless",
            "--no-sandbox",
            "--disable-gpu",
            "--no-pdf-header-footer",
            "--print-to-pdf-no-header",
            f"--print-to-pdf={out}",
            f"file://{src}",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=120,
    )
    os.remove(src)


def render_scan(lines, dpi=200, skew=0.0, noise=0, shadow=False, blur=0.3, quality=82):
    """Rasterize the resume the way a scanner/phone camera would."""
    scale = dpi / 72.0
    width, height = round(8.27 * dpi), round(11.69 * dpi)
    margin = round(18 / 25.4 * dpi)
    paper = Image.new("RGB", (width, height), (250, 250, 247))
    draw = ImageDraw.Draw(paper)
    regular = ImageFont.truetype(FONT_REG, round(10.5 * scale), index=2)
    bold = ImageFont.truetype(FONT_BOLD, round(10.5 * scale), index=2)
    name_font = ImageFont.truetype(FONT_BOLD, round(21 * scale), index=2)
    section_font = ImageFont.truetype(FONT_BOLD, round(13 * scale), index=2)
    line_h = round(10.5 * scale * 1.65)
    y = margin
    for kind, text in lines:
        if kind == "gap":
            y += round(5 * scale)
            continue
        if kind == "name":
            draw.text((margin, y), text, font=name_font, fill=(17, 17, 17))
            y += round(27 * scale)
        elif kind == "section":
            y += round(8 * scale)
            draw.text((margin, y), text, font=section_font, fill=(17, 17, 17))
            y += round(17 * scale)
            draw.line(
                [(margin, y), (width - margin, y)], fill=(60, 60, 60), width=max(1, round(1.1 * scale))
            )
            y += round(5 * scale)
        else:
            font = bold if kind == "sub" else regular
            # Simple character-level wrapping at the right margin.
            line, lines_out = "", []
            for char in text:
                if draw.textlength(line + char, font=font) > width - 2 * margin:
                    lines_out.append(line)
                    line = char
                else:
                    line += char
            lines_out.append(line)
            for out_line in lines_out:
                draw.text((margin, y), out_line, font=font, fill=(22, 22, 22))
                y += line_h
            y += round(2.2 * scale)
    if noise:
        random.seed(7)
        pixels = paper.load()
        for _ in range(noise):
            x, y2 = random.randrange(width), random.randrange(height)
            value = random.randrange(90, 170)
            pixels[x, y2] = (value, value, value)
    if blur:
        paper = paper.filter(ImageFilter.GaussianBlur(blur))
    if skew:
        paper = paper.rotate(skew, resample=Image.BICUBIC, expand=False, fillcolor=(250, 250, 247))
    if shadow:
        shade = Image.new("L", (width, height), 0)
        shade_draw = ImageDraw.Draw(shade)
        shade_draw.polygon(
            [(width, 0), (width, height), (width * 0.62, height * 0.5)], fill=70
        )
        shade = shade.filter(ImageFilter.GaussianBlur(90))
        dark = Image.new("RGB", (width, height), (70, 72, 78))
        paper = Image.composite(dark, paper, shade.point(lambda v: int(v * 0.55)))
    return paper


def save_jpeg(image, path, quality):
    image.save(path, "JPEG", quality=quality, optimize=True, dpi=(200, 200))


def main():
    chrome = find_chrome()
    # Word-like exports carry an exact ToUnicode map; they must read verbatim.
    libreoffice(
        [lo_html(RESUME), lo_html(RESUME + [("pagebreak", "")] + RESUME_PAGE2)],
        ["resume-text.pdf", "resume-text-2p.pdf"],
    )
    # Browser printing maps glyphs back to Unicode and gets a few Han chars wrong.
    print_to_pdf(chrome, html(RESUME), os.path.join(HERE, "resume-text-browser.pdf"))
    libreoffice(
        ["<!doctype html><html><head><meta charset=\"utf-8\"></head>"
         "<body><p>Encrypted resume fixture</p></body></html>"],
        ["resume-encrypted.pdf"],
        password="secret",
    )

    clean = os.path.join(HERE, "scan-clean.jpg")
    save_jpeg(render_scan(RESUME), clean, 82)
    print_to_pdf(chrome, image_html(clean), os.path.join(HERE, "resume-scanned.pdf"))
    # Mixed: first page has a text layer, the second page is a scan.
    page2 = [("name", "林知遥")] + RESUME_PAGE2
    scanned2 = os.path.join(HERE, "scan-page2.jpg")
    save_jpeg(render_scan(page2), scanned2, 82)
    print_to_pdf(
        chrome,
        '<html><head><meta charset="utf-8"><style>@page{size:A4;margin:0}'
        "body{margin:0}img{width:210mm;height:297mm;display:block}"
        '.text{padding:18mm;font-family:"Noto Sans CJK SC";font-size:10.5pt;line-height:1.65}'
        "p{margin:0 0 2pt 0}</style></head><body>"
        '<div class="text">'
        + "".join(f"<p>{esc(t)}</p>" for _, t in RESUME if _ != "gap")
        + "</div>"
        f'<p style="margin:0;page-break-before:always"><img src="file://{scanned2}"></p>'
        "</body></html>",
        os.path.join(HERE, "resume-mixed.pdf"),
    )

    photo = os.path.join(HERE, "scan-photo.jpg")
    save_jpeg(
        render_scan(RESUME, skew=1.1, noise=9000, shadow=True, blur=0.6, quality=70), photo, 70
    )
    print_to_pdf(chrome, image_html(photo), os.path.join(HERE, "resume-photo.pdf"))

    with open(os.path.join(HERE, "truth.txt"), "w", encoding="utf-8") as handle:
        for kind, text in RESUME:
            if kind != "gap":
                handle.write(text + "\n")
    for name in sorted(os.listdir(HERE)):
        if name.endswith((".pdf", ".jpg")):
            print(f"{name:26s} {os.path.getsize(os.path.join(HERE, name)) / 1024:8.1f} KB")


if __name__ == "__main__":
    sys.exit(main())

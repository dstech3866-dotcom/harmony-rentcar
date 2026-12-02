"""Preserve the original designed Kakao preview; update only the Korean date."""
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo
from PIL import Image, ImageDraw, ImageFont
from urllib.request import Request, urlopen
from io import BytesIO
from kakao_photo import top_frame
import json
import re

ROOT = Path(__file__).resolve().parents[1]
now = datetime.now(ZoneInfo("Asia/Seoul"))
day = now.strftime("%Y-%m-%d")
weekday = "월화수목금토일"[now.weekday()]
label = f"{now.year}년 {now.month}월 {now.day}일 {weekday}요일"

# The admin-published artwork is authoritative. Never silently replace a selected
# color with the bundled purple artwork on a transient Supabase failure.
# Cache-bust both metadata and image requests and retry temporary network errors.
from time import sleep
from urllib.parse import quote
from urllib.error import HTTPError

base = "https://gaygechqnvehajmsnvfb.supabase.co/storage/v1/object/public/gallery/"
im = None
last_error = None
for attempt in range(1, 4):
    try:
        stamp = str(int(datetime.now(ZoneInfo("UTC")).timestamp() * 1000))
        request = Request(
            base + "inventory/kakao-preview.json?v=" + stamp,
            headers={"Cache-Control": "no-cache, no-store", "Pragma": "no-cache"},
        )
        with urlopen(request, timeout=20) as response:
            metadata = json.load(response)
        image_path = metadata.get("image", "")
        if not isinstance(image_path, str) or not image_path.startswith("inventory/kakao-preview/") or not image_path.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
            raise ValueError(f"Invalid admin-selected Kakao image path: {image_path!r}")
        image_request = Request(
            base + quote(image_path, safe="/") + "?v=" + stamp,
            headers={"Cache-Control": "no-cache, no-store", "Pragma": "no-cache"},
        )
        with urlopen(image_request, timeout=25) as response:
            image_bytes = response.read()
        with Image.open(BytesIO(image_bytes)) as loaded:
            loaded.verify()
        im = Image.open(BytesIO(image_bytes)).convert("RGB")
        print(f"Using admin-selected Kakao design: {image_path} ({len(image_bytes)} bytes)")
        break
    except Exception as exc:
        last_error = exc
        print(f"::warning::Admin Kakao artwork retrieval attempt {attempt}/3 failed: {exc}")
        if attempt < 3:
            sleep(4 * attempt)

if im is None:
    raise RuntimeError(
        "Admin-selected Kakao image could not be verified. "
        "Keeping the last published daily image instead of publishing the wrong color."
    ) from last_error

# Preserve the whole original design (including its bottom CTA) without covering it.
# Reserve a separate 96-pixel footer for the daily date inside 1200x630.
im = top_frame(im, metadata.get("kkomi"), now.weekday(), ROOT)
draw = ImageDraw.Draw(im)

font_candidates = [
    "/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
    "C:/Windows/Fonts/malgunbd.ttf",
]
font_path = next((p for p in font_candidates if Path(p).is_file()), None)
if not font_path:
    raise RuntimeError("Korean bold font unavailable (install fonts-nanum)")
font_size = 48
font = ImageFont.truetype(font_path, font_size)
date_text = f"{now.year}년 {now.month}월 {now.day}일"
weekday_text = f" {weekday}요일"
while font_size > 34 and draw.textlength(date_text + weekday_text, font=font) > 690:
    font_size -= 1
    font = ImageFont.truetype(font_path, font_size)

# Draw only in the reserved footer; never overprint the promotional button.
draw.rounded_rectangle((218, 542, 982, 620), radius=35, fill="#0a1a38")
first_width = draw.textlength(date_text, font=font)
second_width = draw.textlength(weekday_text, font=font)
left = 600 - (first_width + second_width) / 2
draw.text((left, 581), date_text, font=font, anchor="lm", fill="white")
draw.text((left + first_width, 581), weekday_text, font=font, anchor="lm", fill="#ffe600")

out = ROOT / "kakao-daily" / f"{day}.jpg"
out.parent.mkdir(parents=True, exist_ok=True)
# A revision marker binds the public JPEG to the exact saved configuration and KST day.
revision = re.sub(r"[^A-Za-z0-9]", "", str(metadata.get("updatedAt", "")))[:60]
comment = f"HARMONY-KAKAO:{day}:{revision}".encode("ascii")
im.save(out, quality=95, optimize=True, comment=comment)
# Stable Open Graph image URL; overwritten with the newest date each day.
im.save(out.parent / "latest.jpg", quality=95, optimize=True, comment=comment)
print(f"Created {out} from original design: {label}")

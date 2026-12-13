"""Optional stock preview portrait. Render after applying the weekday palette."""
from base64 import b64decode
from colorsys import hsv_to_rgb, rgb_to_hsv
from io import BytesIO
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

BACKDROPS = {"lavender": "#f1ecfb", "spring": "#e9f5eb", "summer": "#e7f4fa", "autumn": "#f7eee2", "winter": "#edf2fa"}

def trim_side_padding(art):
    """Trim only almost-white outer columns, with a fifteen-percent cap per side."""
    w, h = art.size
    px = art.load()
    white = lambda x: all(min(px[x,y]) >= 249 for y in range(0,h,3))
    cap = int(w*.15)
    left = right = 0
    while left < cap and white(left): left += 1
    while right < cap and white(w-1-right): right += 1
    return art.crop((left,0,w-right,h))

WEEKDAY_HUES = (168, 215, 268, 144, 345, 205, 186)

def weekday_color(art, weekday):
    target = WEEKDAY_HUES[weekday] / 360
    colors = {}
    def convert(rgb):
        if rgb not in colors:
            h, s, v = rgb_to_hsv(*(n / 255 for n in rgb))
            colors[rgb] = tuple(round(n * 255) for n in hsv_to_rgb(target, s, v)) if 175/360 <= h <= 255/360 and s >= .13 and v >= .22 else rgb
        return colors[rgb]
    output = Image.new('RGB', art.size)
    output.putdata([convert(rgb) for rgb in art.getdata()])
    return output

def _portrait(value, root):
    if not value:
        source = root / 'kakao-kkomi' / 'portrait.webp'
    else:
        prefix, _, encoded = value.partition(',')
        if prefix not in ('data:image/jpeg;base64','data:image/png;base64','data:image/webp;base64') or len(encoded) > 475000:
            raise ValueError('Invalid Kakao portrait source')
        source = BytesIO(b64decode(encoded, validate=True))
    with Image.open(source) as photo:
        if photo.width * photo.height > 12000000:
            raise ValueError('Kakao portrait exceeds pixel limit')
        return ImageOps.exif_transpose(photo).convert('RGB')

def top_frame(original, settings, weekday, root):
    settings = settings if isinstance(settings, dict) else {}
    art = original.resize((1017, 534), Image.Resampling.LANCZOS)
    if settings.get('visible') is True:
        art = trim_side_padding(art)
    if settings.get('weekdayColors') is True:
        art = weekday_color(art, weekday)
    canvas = Image.new('RGB', (1200, 630), 'white')
    if settings.get('visible') is not True:
        canvas.paste(art, ((1200-art.width)//2,0))
        return canvas

    width = min(340, max(180, int(settings.get('width', 280))))
    y = min(130, max(12, int(settings.get('top', 24))))
    left = settings.get('side') != 'right'
    px = 18 if left else 1182-width
    ImageDraw.Draw(canvas).rounded_rectangle((18,12,1181,521),radius=22,fill=BACKDROPS.get(settings.get('backdrop'),'#f1ecfb'))
    start, end = (px+width+5,1182) if left else (18,px-5)
    art = ImageOps.contain(art, (end-start,534), Image.Resampling.LANCZOS)
    canvas.paste(art, (start if left else end-art.width, (534-art.height)//2))
    slots = {} if settings.get('singlePhoto') else settings.get('photos') or {}
    slot = min(4, weekday) if settings.get('photoMode') == 'auto' else settings.get('photoSlot', 0)
    photo = _portrait(slots.get(str(slot)) or settings.get('photo'), root)
    scaled = ImageOps.contain(photo, (width,522-y), Image.Resampling.LANCZOS)
    mask=Image.new('L',scaled.size,0)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,scaled.width-1,scaled.height-1),radius=20,fill=255)
    canvas.paste(scaled,(px+(width-scaled.width)//2,y),mask)
    return canvas

"""Set the aligned reference photos and Blender renders on printable review sheets."""
from argparse import ArgumentParser
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont, ImageOps

sys.dont_write_bytecode = True
from review_views import VIEWS

parser = ArgumentParser()
for arg in ("photos", "gray", "paint", "output"):
    parser.add_argument(arg, type=Path)
parser.add_argument("--workshop", action="store_true", help="Use previous model renders in the middle column")
parser.add_argument("--refinement", choices=["paint", "gray"],
                    help="Compare the workshop refinement with the deployed model")
parser.add_argument("--components", choices=["paint", "gray"],
                    help="Compare the cockpit, side chassis and rear assembly with the previous version")
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)

FONT = Path("/usr/share/fonts/opentype/noto")
TEXT = "#192431"
TEXT_MUTED = "#526170"
GUTTER = 30
CELL_W = 700
FRAME_COLORS = "#dfe4ed"
HEIGHT = {"front": 512, "rear": 432, "sidephoto": 346, "topphoto": 446, "side": 335, "top": 335,
          "headon": 465, "profile": 420, "plan": 425, "back": 420,
          "cockpit": 530, "electrics": 505}


def font(size, bold=False):
    style = "Bold" if bold else "Regular"
    return ImageFont.truetype(str(FONT / f"NotoSansCJK-{style}.ttc"), size, index=1)


def images_for(view):
    params = VIEWS[view]
    with Image.open(args.photos / params["photo"]) as raw:
        photo = ImageOps.exif_transpose(raw).convert("RGB")
        # The front photograph's crop is extended above its top edge to retain the whole roll hoop.
        x0, y0, x1, y1 = params["crop"]
        crop = Image.new("RGB", (x1-x0, y1-y0), "#ced1d3")
        photo = photo.crop((x0, max(y0,0), x1, y1))
        crop.paste(photo, (0, max(0,-y0)))
    return [crop, Image.open(args.gray / f"{view}.png"), Image.open(args.paint / f"{view}.png")]


def sheet(views, title, caption, output):
    width = GUTTER * 4 + CELL_W * 3
    height = 200 + sum(HEIGHT[view]+70 for view in views)
    canvas = Image.new("RGB", (width,height), "#f2f4f8")
    draw = ImageDraw.Draw(canvas)
    draw.text((GUTTER,23), title, font=font(45, True), fill=TEXT)
    draw.text((GUTTER,89), caption, font=font(23), fill=TEXT_MUTED)
    is_comparison = args.workshop or args.refinement or args.components
    headings = ("실차 사진", "기존 게임 모델", "새 게임 모델") if is_comparison else (
        "기준 이미지", "회색 형상 검토", "최종 도색 모델")
    for j, label in enumerate(headings):
        x = GUTTER + (CELL_W+GUTTER)*j
        draw.text((x,147),label,font=font(28,True),fill=TEXT)
    y = 200
    for view in views:
        spec = VIEWS[view]
        label = f'{spec["label"]}  ·  {spec["photo"] if is_comparison else spec["source"]}'
        draw.text((GUTTER,y),label,font=font(23),fill=TEXT)
        y += 39
        for j, picture in enumerate(images_for(view)):
            x = GUTTER + (CELL_W+GUTTER)*j
            h = HEIGHT[view]
            draw.rounded_rectangle((x,y,x+CELL_W,y+h), radius=7, fill=FRAME_COLORS)
            picture = ImageOps.contain(picture, (CELL_W, h), Image.Resampling.LANCZOS)
            canvas.paste(picture, (x+(CELL_W-picture.width)//2, y+(h-picture.height)//2))
        y += HEIGHT[view]+31
    canvas.save(args.output / output, quality=92, optimize=True)


if args.components == "gray":
    sheet(("cockpit", "profile", "electrics", "topphoto"), "SCUD GCS-30 / 부품 메시 비교",
          "수정 전후 모델에 같은 회색 재질과 카메라를 적용해 형상과 위치를 비교했습니다.",
          "gcs30-components-geometry.jpg")
elif args.components == "paint":
    sheet(("cockpit", "profile", "sidephoto", "electrics", "topphoto"), "SCUD GCS-30 / 부품 정밀 비교",
          "기존 모델과 새 모델의 시점과 배율을 고정하고 실차 사진의 구도를 근사했습니다.",
          "gcs30-components-comparison.jpg")
elif args.refinement == "gray":
    sheet(("headon", "profile", "front"), "SCUD GCS-30 / 메시 형상 비교",
          "같은 조명과 회색 재질을 사용해 노즈 하단, 카울 높이와 패널 경계를 비교했습니다.",
          "gcs30-refined-geometry.jpg")
elif args.refinement == "paint":
    sheet(("headon", "profile", "plan", "front", "back"), "SCUD GCS-30 / 외형 정밀 비교",
          "실차 사진과 수정 전후 모델을 비교했습니다. 사진의 높이와 원근은 다를 수 있습니다.",
          "gcs30-refined-exterior.jpg")
    sheet(("cockpit", "electrics", "sidephoto", "topphoto"), "SCUD GCS-30 / 부품 정밀 비교",
          "운전석, 후방 전장함, 후방 지지대와 측면 패널을 비교했습니다.",
          "gcs30-refined-details.jpg")
elif args.workshop:
    sheet(("front", "headon", "profile", "plan", "back"), "SCUD GCS-30 / 실차 외형 비교",
          "모델 간 촬영 조건은 동일합니다. 실차 사진의 원근과 일부 잘린 구도는 근사했습니다.",
          "gcs30-workshop-exterior.jpg")
    sheet(("cockpit", "electrics", "topphoto", "sidephoto"), "SCUD GCS-30 / 실차 부품 비교",
          "운전석, 닫힌 후방 전장함, 카울 개방부와 측면 섀시를 비교했습니다.",
          "gcs30-workshop-details.jpg")
else:
    sheet(("front","sidephoto","topphoto","rear"), "SCUD GCS-30 / 실차 비교",
          "실차 사진의 바퀴 위치를 기준으로 촬영 각도와 원근을 근사했습니다.", "gcs30-photo-comparison.jpg")
    sheet(("side","top"), "SCUD GCS-30 / 정투영 비교",
          "제공된 콘셉트의 바퀴 중심에 맞춰 모델을 배치했습니다. 모델의 축거는 1,530 mm입니다.",
          "gcs30-orthographic.jpg")

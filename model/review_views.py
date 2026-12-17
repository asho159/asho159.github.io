"""Image registration in source pixels. Blender car axes are +X across, -Y front, +Z up."""

# Orthographic illustrations are registered on the wheel centres instead of
# stretching the car to the illustrated nose/tail. The high workshop photo
# is intentionally cropped by the original photographer.
VIEWS = {
    "side": dict(photo="IMG_4717.jpeg", label="정측면", source="제공 콘셉트 · IMG_4717",
                 crop=(982, 12, 1518, 242), size=(1536, 864),
                 ortho=("side", (1313, 180), 258 / 1.530)),
    "top": dict(photo="IMG_4717.jpeg", label="상단", source="제공 콘셉트 · IMG_4717",
                crop=(990, 245, 1511, 490), size=(1536, 864),
                ortho=("top", (1279, 370), 262 / 1.530)),
    "front": dict(photo="IMG_0038.jpeg", label="전방 사선", source="실차 주차장 · IMG_0038",
                  crop=(62, -22, 1485, 1050), size=(1536, 1152),
                  pose=(-1.9959483, .2681283, -.0251006, 4.8216203, -.128067, .08421, 3231.0191)),
    "rear": dict(photo="IMG_0041.jpeg", label="후방 사선", source="실차 주행 · IMG_0041",
                 crop=(448, 275, 1282, 778), size=(1536, 1024),
                 pose=(1.0410588, .0735302, -.0210456, 12.7338641, .2171823, -.1830169, 4713.8804)),
    "sidephoto": dict(photo="IMG_0039.jpeg", label="낮은 측면", source="실차 대회장 · IMG_0039",
                      crop=(167, 388, 1341, 910), size=(1536, 1152),
                      pose=(-.7222842, -.0546027, .0149456, 8.3264035, .210992, -.346879, 3386.4977)),
    "topphoto": dict(photo="IMG_4715.jpeg", label="상부 개방부", source="실차 작업실 · IMG_4715",
                     crop=(0, 248, 1460, 1152), size=(1536, 1152),
                     pose=(-.4837139, 1.1385539, .4317815, 1.5607308, .2249929, -.2171078, 820.4998)),
}

# Supplemental workshop and square-on views. Angles share the same datums as
# the game model, and the old and new meshes use precisely the same cameras.
WORKSHOP = {
    "headon": dict(photo="IMG_4712.jpeg", label="정면", crop=(160,8,1390,820),
                   eye=(0,-3.20,.63), focus=(0,-.72,.45), lens=51),
    "profile": dict(photo="IMG_4709.jpeg", label="정측면", crop=(0,40,1520,950),
                    eye=(5.9,0,.45), focus=(0,-.275,.48), width=2.93),
    "plan": dict(photo="IMG_4715.jpeg", label="상단", crop=(0,268,1460,1152),
                 eye=(0,-.30,5), focus=(0,-.30,0), width=2.85),
    "back": dict(photo="IMG_4708.jpeg", label="후면", crop=(0,225,1536,1152),
                 eye=(0,4.1,.53), focus=(0,.35,.46), width=1.9),
    "cockpit": dict(photo="IMG_4714.jpeg", label="운전석 상세", crop=(135,135,1440,1152),
                    eye=(0,.354,.700), focus=(0,-.277,.337), lens=27),
    "electrics": dict(photo="IMG_4708.jpeg", label="후방 전장부 상세", crop=(60,0,1495,1040),
                      eye=(.052,1.79,1.48), focus=(0,.58,.365), lens=41),
}
VIEWS.update(WORKSHOP)

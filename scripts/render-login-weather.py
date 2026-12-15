"""离线生成登录页演示短片。运行 python scripts/render-login-weather.py 即可重建。
仅生成时需要 numpy、opencv-python、av。海岸线取自本项目，天气和灯光为程序模拟。
"""
import json
from pathlib import Path
import sys

import av
import cv2 as cv
import numpy as np

PUBLIC = Path(__file__).resolve().parents[1] / "public"
W, H, FPS, DURATION = 1280, 720, 24, 18
rng = np.random.default_rng(831)
cv.setNumThreads(4)
y, x = np.indices((H, W), dtype=np.float32)
tau = np.pi * 2


def smooth(a, b, value):
    v = np.clip((value - a) / (b - a), 0, 1)
    return v * v * (3 - 2 * v)


def blur(field, sigma):
    return cv.GaussianBlur(field, (0, 0), sigma)


def color(field, rgb):
    return field[..., None] * np.asarray(rgb, np.float32)


def noise(u, v, size, layers=7):
    """在球面局部坐标上逐层叠加湍流。"""
    out = np.zeros_like(u)
    for i in range(layers):
        grain = rng.standard_normal((512, 512), dtype=np.float32)
        octave = cv.remap(grain, u / size, v / size, cv.INTER_CUBIC, borderMode=cv.BORDER_WRAP)
        out += octave * (0.72 ** i)
        size *= 0.5
    return out


def unit(v):
    v = np.asarray(v, np.float32)
    return v / np.linalg.norm(v)


# 正交投影。让台风眼落在画面左下方的西北太平洋，东亚沿海延伸到地平线。
R = 1120
X, Y = (x - 845) / R, (1326 - y) / R
edge = (1 - np.hypot(X, Y)) * R
Z = np.sqrt(np.maximum(0, 1 - X * X - Y * Y))
eye_x, eye_y = 458, 486
focus = unit([X[eye_y, eye_x], Y[eye_y, eye_x], Z[eye_y, eye_x]])
east = unit([focus[1], -focus[0], 0])
north = np.cross(focus, east)


def dot(axis):
    return X * axis[0] + Y * axis[1] + Z * axis[2]


u, v = dot(east) * R, -dot(north) * R
lat0 = np.deg2rad(np.float32(22))
lat = np.rad2deg(np.arcsin(np.clip(dot(focus * np.sin(lat0) + north * np.cos(lat0)), -1, 1)))
lon = 131 + np.rad2deg(np.arctan2(u / R, dot(focus * np.cos(lat0) - north * np.sin(lat0))))


def land_and_lights():
    # Natural Earth 的欧亚大陆轮廓在西非处分段。只栅格化镜头范围。
    coast = json.loads((PUBLIC / "ne_110m_coastline.geojson").read_text(encoding="utf8"))
    lines = [f["geometry"]["coordinates"] for f in coast["features"]]
    start, end = sorted((line for line in lines if line[0][0] == 180 or line[-1][0] == 180),
                        key=len, reverse=True)[:2]
    outlines = [start + end] + [line for line in lines if line[0] == line[-1]]
    mask = np.zeros((2200, 3200), np.uint8)
    for line in outlines:
        points = (np.array(line) - [40, -40]) * 20
        cv.fillPoly(mask, [points.astype(np.int32)], 255)
    coast = cv.remap(mask, (lon - 40) * 20, (lat + 40) * 20, cv.INTER_LINEAR) / 255.0
    land = blur(coast.astype(np.float32), 0.9)
    cities = [(116, 40), (121, 31), (114, 23), (120, 26), (118, 32), (114, 30),
              (104, 31), (107, 30), (121, 25), (121, 15), (127, 37), (130, 34),
              (136, 35), (140, 36), (141, 43), (110, 20), (106, 21), (101, 14)]
    lights = np.zeros_like(x)
    for lng, deg in cities:
        radius = (lon - lng) ** 2 + (lat - deg) ** 2
        lights += 0.68 * np.exp(-radius / 11) + 3 * np.exp(-radius / 0.34)
    spots = (rng.random(x.shape) < 0.14) * np.maximum(0, noise(x, y, 9, 4))
    lights = (spots * land * (lights + 0.06)).astype(np.float32)
    return land, blur(lights, 0.45) + blur(lights, 2) * 1.3 + blur(lights, 6)


def planet():
    land, lights = land_and_lights()
    haze = np.exp(-np.abs(edge) / 85)
    sun = np.exp(-((x - 714) / 165) ** 2)
    sky = color(np.ones_like(x), (3, 11, 29))
    dust = np.maximum(0, noise(x, y * 1.6, 165) + 1.8)
    sky += color((dust * 0.033 + 0.9) * np.exp(-np.abs(edge) / 225), (5, 35, 77))
    stars = np.zeros_like(x)
    for _ in range(930):
        cx, cy = int(rng.uniform(0, W)), int(rng.uniform(0, H))
        stars[cy, cx] = rng.uniform(0.06, 1.3)
    sky += color(blur(stars, 0.6) + blur(stars, 1.8), (174, 219, 255))
    relief = noise(u, v, 28, 6)
    base = color(land, (7, 19, 35)) + color(1 - land, (3, 24, 59))
    base += color((0.7 + land) * relief, (1.6, 2.7, 3.7))
    base += color(lights, (182, 120, 54))
    base += color(blur(land, 5) * (1 - land), (7, 44, 72))
    base += color(haze + sun * haze, (9, 74, 142))
    base += color(sun * np.exp(-np.abs(edge) / 49), (82, 58, 34))
    surface = color(smooth(-0.5, 0.5, edge), (1, 1, 1))
    base = sky * (1 - surface) + base * surface
    # 大气散射分层，向阳面的地平线更亮。
    atmosphere = color(np.exp(-np.abs(edge) / 44) * (1 + sun), (4, 43, 89))
    atmosphere += color(np.exp(-np.abs(edge) / 7), (32, 111, 171))
    atmosphere += color(np.exp(-np.abs(edge) / 1.6), (141, 191, 211))
    atmosphere += color(sun * np.exp(-np.abs(edge) / 24), (219, 136, 84))
    atmosphere += color(np.exp(-((x - 714) / 40) ** 2 - (edge / 6) ** 2), (244, 176, 105))
    return base, atmosphere


def cloud_texture():
    # 气旋眼墙、螺旋雨带和外围破碎云层。用密度的定向差分表现云顶受光。
    r = np.hypot(u, v)
    twist = 7.6 * np.exp(-r / 225)
    a = np.arctan2(v, u) - twist
    s, t = r * np.cos(a), r * np.sin(a)
    s += noise(s, t, 60, 5) * 5
    t += noise(s, t, 75, 5) * 6
    field = noise(s, t, 95, 8)
    bands = np.cos(3 * a + 0.013 * r) + 0.5 * np.cos(6 * a - 0.03 * r)
    storm = 2.4 * np.exp(-r / 155) + bands * np.exp(-r / 310)
    detail = noise(u, v, 12, 5)
    cloud = field * 0.52 + storm + detail * 0.18
    cloud += 2.3 * np.exp(-((r - 35) / 36) ** 2)
    density = smooth(0.12, 2.8, cloud) * smooth(12, 23, r + detail * 1.6)
    light = np.zeros_like(x)
    for scale in (1, 3, 9):
        h = blur(density, scale)
        light += h - np.roll(h, (scale, -scale), axis=(0, 1))
    value = density * (0.78 + 0.075 * detail) + 0.62 * light
    return np.clip(value, 0, 1.3)


def project(s, t):
    """从风暴的切平面投回可见半球。"""
    z = np.sqrt(np.maximum(0, R * R - s * s - t * t))
    return (845 + focus[0] * z + east[0] * s - north[0] * t,
            1326 - focus[1] * z - east[1] * s + north[1] * t)


def curve(start, mid, end):
    f = np.linspace(0, 1, 160)[:, None]
    return np.rint((1 - f)**2 * start + 2 * f * (1 - f) * mid + f**2 * end).astype(np.int32)


def line(layer, points, rgb):
    if len(points) > 1:
        cv.polylines(layer, [points], False, rgb, 1, cv.LINE_AA)


def beacon(layer, point, beat):
    cv.circle(layer, point, int(5 + 15 * beat), (20, 125 * (1 - beat), 170 * (1 - beat)), 1, cv.LINE_AA)
    cv.circle(layer, point, 4, (14, 137, 231), -1, cv.LINE_AA)
    cv.circle(layer, point, 2, (222, 255, 255), -1, cv.LINE_AA)


stations = [(75, 580), (226, 477), (262, 540), (414, 386), (536, 302), (723, 363)]
paths = [curve(stations[i], ((stations[i][0] + stations[j][0]) / 2,
                              min(stations[i][1], stations[j][1]) - height), stations[j])
         for i, j, height in [(0, 1, 52), (1, 3, 90), (1, 2, 22), (2, 3, 46),
                              (3, 4, 38), (4, 5, 88), (2, 5, 162), (3, 5, 53)]]
track = curve((eye_x, eye_y), (375, 381), (214, 408))


def observations(t):
    layer = np.zeros((H, W, 3), np.uint8)
    for i, path in enumerate(paths):
        line(layer, path, (13, 88, 149))
        pos = int(len(path) * ((t * 3 + i * 0.36) % 1))
        line(layer, path[max(0, pos - 19):pos], (31, 182, 237))
        cv.circle(layer, path[pos], 1, (215, 255, 255), -1, cv.LINE_AA)
    for i, point in enumerate(stations):
        beacon(layer, point, (t * 6 + i * 0.3) % 1)
    return layer


def winds(t):
    layer = np.zeros((H, W, 3), np.uint8)
    # 示意流线沿气旋的逆时针环流前进。
    radii = np.linspace(42, 376, 44)[:, None]
    a = np.linspace(0, tau, 300) - t * tau * (1.45 - radii / 450) + radii
    r = radii * (1 + 0.075 * np.sin(3 * a + radii / 130))
    arcs = np.stack(project(r * np.cos(a), r * np.sin(a)), axis=-1).round().astype(np.int32)
    for arc in arcs:
        for i in range(0, 300, 60):
            line(layer, arc[i:i+11], (31, 147, 187))
            line(layer, arc[i+10:i+26], (10, 63, 106))
    return layer


def forecast(t):
    layer = np.zeros((H, W, 3), np.uint8)
    n = min(159, max(2, int((t - 2/3) * 880 + 22)))
    for i in range(1, n, 2):
        cv.circle(layer, track[i], int(i * 0.29), (4, 36, 61), -1, cv.LINE_AA)
    for i in range(0, n, 7):
        line(layer, track[i:min(i + 5, n)], (83, 223, 255))
    for i in range(0, n, 38):
        beacon(layer, track[i], (t * 9 - i / 180) % 1)
    return layer


def frames(preview):
    surface, atmosphere = planet()
    base = np.clip(surface + atmosphere, 0, 255).astype(np.uint8)
    cloud = np.uint8(cloud_texture() * 190)
    intensity = smooth(0, 6, edge) * (0.75 + 0.25 * smooth(0, 100, edge))
    speed = np.exp(-np.hypot(u, v) / 285) * 1.65
    shade = 1 - 0.7 * smooth(526, H, y) * smooth(630, 90, x)
    shade = np.repeat(shade[..., None], 3, axis=2)

    def advect(phase):
        angle = phase * speed
        c, s = np.cos(angle), np.sin(angle)
        mx, my = project(u * c - v * s, u * s + v * c)
        return cv.remap(cloud, mx, my, cv.INTER_LINEAR, borderMode=cv.BORDER_REFLECT)

    for i in range(DURATION * FPS):
        if preview and i not in [0, 9 * FPS, 16 * FPS]:
            continue
        t = i / (DURATION * FPS)
        # 两个错开一周的平流场交叉淡化，让首尾位置与速度都连续。
        weight = t * t * (3 - 2 * t)
        clouds = cv.addWeighted(advect(t), 1 - weight, advect(t - 1), weight, 0)
        image = cv.add(base, np.uint8(color(clouds * intensity, (0.88, 1, 1))))
        scene = i // (6 * FPS)
        fade = float(smooth(5, 6, (i / FPS) % 6))
        layers = [observations, winds, forecast]
        for index, amount in [(scene, 1 - fade), ((scene + 1) % 3, fade)]:
            if amount > 0:
                overlay = layers[index](t)
                image = cv.addWeighted(image, 1, overlay, amount * 0.88, 0)
                image = cv.addWeighted(image, 1, blur(overlay, 3), amount * 1.4, 0)
        image = cv.multiply(image, shade, dtype=cv.CV_8U)
        yield i, image


def render():
    preview = "--preview" in sys.argv
    if not preview:
        video = av.open(str(PUBLIC / "weather-orbit.mp4"), "w", options={"movflags": "+faststart"})
        stream = video.add_stream("libx264", rate=FPS)
        stream.width, stream.height, stream.pix_fmt = 1152, 648, "yuv420p"
        stream.options = {"crf": "24", "preset": "slow", "g": str(6 * FPS)}
    for i, frame in frames(preview):
        if i == 0 or preview:
            filename = PUBLIC / "weather-orbit.webp" if i == 0 else Path(f"preview-{i}.webp")
            cv.imwrite(str(filename), frame[:, :, ::-1], [cv.IMWRITE_WEBP_QUALITY, 88])
        if not preview:
            frame = cv.resize(frame, (stream.width, stream.height), interpolation=cv.INTER_AREA)
            video.mux(stream.encode(av.VideoFrame.from_ndarray(frame, format="rgb24")))
    if not preview:
        video.mux(stream.encode())
        video.close()


if __name__ == "__main__":
    render()

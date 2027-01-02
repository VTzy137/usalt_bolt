import argparse
import collections
from concurrent.futures import ThreadPoolExecutor
import heapq
import json
import math
import random
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import numpy as np

parser = argparse.ArgumentParser(description="Dựng thế giới Hồ Tây và các cung 2026 từ bản trích xuất OpenStreetMap")
parser.add_argument("source", type=Path, help="Thư mục chứa các bản trích xuất Overpass")
parser.add_argument("--out", type=Path, default=Path("public/hotay"))
parser.add_argument("--download", action="store_true", help="Tải các bản trích xuất OpenStreetMap còn thiếu")
parser.add_argument("--overture", action="store_true", help="Dùng thêm mặt bằng nhà Overture Maps, cần DuckDB")
args = parser.parse_args()
d = args.source

def download_extracts():
    d.mkdir(parents=True, exist_ok=True)
    frame = "21.029,105.790,21.084,105.849"
    park = 'way[leisure~"^(park|garden|pitch)$"]'
    land = 'way[landuse~"^(forest|grass|cemetery|orchard|flowerbed|meadow)$"]'
    nature = 'way[natural~"^(wood|scrub|grassland|wetland)$"]'
    fixture_frame = "21.04,105.807,21.079,105.843"
    queries = {
        "roads": f'way[highway]["highway"!~"^(steps|proposed|construction|corridor|elevator|raceway)$"]({frame});out tags geom;',
        "water": f'(nwr[natural=water]({frame});nwr[waterway=riverbank]({frame}););out geom;',
        "green": f'({nature}({frame});{land}({frame});{park}({frame});node[natural=tree]({frame}););out geom;',
        "fixtures": f'(way[barrier~"^(guard_rail|railing|fence|wall|retaining_wall)$"]({fixture_frame});node[highway=street_lamp]({fixture_frame}););out tags geom;',
    }
    for i, (south, north) in enumerate([("21.033","21.050"), ("21.050","21.067"), ("21.067","21.082")]):
        for j, (west, east) in enumerate([("105.794","105.821"), ("105.821","105.842")]):
            queries[f"buildings{i}{j}"] = f"way[building]({south},{west},{north},{east});out tags geom;"

    def fetch(item):
        name, query = item
        target = d / f"{name}.json"
        if target.exists():
            return
        payload = urlencode({"data": "[out:json][timeout:100];" + query})
        for host in ("overpass-api.de", "overpass.private.coffee", "overpass.kumi.systems"):
            url = f"https://{host}/api/interpreter?{payload}"
            request = Request(url, headers={"User-Agent": "chay-di-3d map builder (OpenStreetMap attribution)"})
            try:
                with urlopen(request, timeout=110) as response:
                    raw = response.read()
                if not json.loads(raw).get("remark"):
                    target.write_bytes(raw)
                    print("OSM", name, host, flush=True)
                    return
            except (URLError, OSError, ValueError) as exc:
                print(name, host, exc, flush=True)
        raise RuntimeError(f"Không lấy được dữ liệu OSM cho {name}")

    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(fetch, queries.items()))

if args.download:
    download_extracts()

def read_overture():
    target = d / "overture.json"
    if target.exists():
        return json.loads(target.read_text())
    import duckdb

    release = "2026-12-16.0"
    source = f"s3://overturemaps-us-west-2/release/{release}/theme=buildings/type=building/*"
    db = duckdb.connect()
    db.execute("INSTALL httpfs; INSTALL spatial; LOAD httpfs; LOAD spatial; SET s3_region='us-west-2'")
    results = db.execute(f"""
        SELECT ST_AsGeoJSON(geometry), height, num_floors, coalesce(class, subtype)
        FROM read_parquet('{source}', hive_partitioning=true)
        WHERE bbox.xmin BETWEEN 105.802 AND 105.841 AND bbox.ymin BETWEEN 21.040 AND 21.083
        ORDER BY id
    """).fetchall()
    rows = []
    for geo, height, levels, kind in results:
        geometry = json.loads(geo)
        if geometry["type"] in ("Polygon", "MultiPolygon"):
            polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
            rows.extend([height, levels, kind, poly[0]] for poly in polygons if poly)
    target.write_text(json.dumps(rows, separators=(",", ":")), encoding="utf-8")
    return rows

def read(k):
    return json.loads((d/f'{k}.json').read_text())['elements']

def plot(lat, lon):
    return ((lon-105.804)*26000,(21.084-lat)*26000)

def geo(x, y):
    return (21.084-y/26000,105.804+x/26000)

def world(p):
    lat, lon = geo(*p)
    return ((lon-105.822)*111320*math.cos(math.radians(21.056)),(21.056-lat)*110700)

def plot_way(e):
    return [plot(p['lat'],p['lon']) for p in e.get('geometry',[])]

# Waypoints are in the coordinate grid of the open map. They record direction,
# alternate carriageways and turns transcribed from the organizer's diagrams.
start=[(385,232),(409,258)]
start_east=start+[(431,287),(451,293),(459,323),(474,338),(489,357)]
east_quangba=start_east+[(488,376),(459,391),(433,375),(388,399),(390,417),(403,435)]
hook=[(418,425),(435,421),(451,410)]
bay=[(383,444),(391,457),(410,469),(433,469),(463,456),(497,456),(505,472),
     (462,493),(412,516)]
shore_east=[(416,548),(447,556),(450,565),(425,574),(399,594),(380,610),(373,631),(382,661),(400,697),
            (423,707),(448,736),(484,709),(551,671),(575,648),(613,607),(634,581),(649,558),(659,552),
            (675,570),(708,592),(726,604),(706,611),(676,624),(650,661),(648,667),(662,678),
            (700,651),(715,645),(725,648),(744,640),(778,653)]
shore_south=[(790,669),(809,718),(839,780),(907,851),(916,872),(906,900),(892,918),(850,960),
             (839,1049),(801,1050),(772,1044),(736,1048),(708,1038),(682,1060),(625,1087),
             (581,1091),(568,1087),(557,1067),(531,1060),(510,1059),(491,1050),(454,1041),(408,1031),
             (369,1028),(334,1015),(290,1001),(267,958),(273,934),(257,906),(207,780),
             (191,744),(165,738),(160,719),(126,707)]
west=[(125,653),(128,632),(146,617),(139,593),(151,578),(160,550),(157,534),(170,498),(190,468),
      (191,452),(208,426),(221,388),(233,381),(255,343),(280,287),(295,265),(337,312),
      (354,302),(372,286),(409,258),(385,232)]
north_outer=[(132,627),(134,592),(134,560),(151,512),(167,471),(176,439),(187,402),(196,376),
             (212,325),(226,284),(244,242),(268,208),(290,176),(315,137),(342,100),(366,66)]
au_co=[(393,105),(423,151),(458,198),(501,233),(535,259),(555,281),(568,305),(575,349),(572,380),(579,411)]
five_out=start+[(431,287),(455,291),(467,321),(494,352),(514,375),(526,396),(552,411),(581,419),(585,459),
                 (552,474),(503,495),(478,516),(465,492),(439,504),(415,515)]
paths={
 '5k': five_out + list(reversed(bay[:-1])) + [(403,435)] + hook + [(403,435)] + list(reversed(east_quangba[:-1])),
 '15k': east_quangba + hook + [(403,435)] + bay + shore_east + shore_south + west,
 'hm': start + list(reversed(west[1:-2])) + north_outer + au_co + [(550,410),(526,396),(502,363),(488,371),(463,389),(433,375),(388,399),(403,435)] + bay + shore_east + shore_south + west,
}
# Treat the race network as undirected, since roads are closed to cars on race day.
roads=read('roads')
graph=collections.defaultdict(list)
locations=set()
def node(p): return tuple(round(v,3) for v in p)
for w in roads:
    if w['tags'].get('area')=='yes' or w['tags'].get('tunnel')=='yes':
        continue
    line = plot_way(w)
    dense = []
    for a,b in zip(line,line[1:]):
        n=math.ceil(math.dist(a,b)/4)
        dense.extend(tuple(x+(y-x)*i/n for x,y in zip(a,b)) for i in range(n))
    dense.extend(line[-1:])
    line=list(map(node,dense))
    for a,b in zip(line,line[1:]):
        if a==b: continue
        if max(a[0],b[0])<40 or min(a[0],b[0])>1040 or max(a[1],b[1])<20 or min(a[1],b[1])>1100:
            continue
        length=math.dist(a,b)
        graph[a].append((b,length,w))
        graph[b].append((a,length,w))
        locations.update((a,b))

def distance(a,b,p):
    dx=b[0]-a[0]; dy=b[1]-a[1]
    dot=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy or 1)
    k=max(0,min(1,dot))
    return math.hypot(p[0]-a[0]-k*dx,p[1]-a[1]-k*dy)

origin=min(locations, key=lambda p: math.dist(p, start[0]))
connected={origin}
queue=[origin]
for point in queue:
    for new,_,_ in graph[point]:
        if new not in connected:
            connected.add(new)
            queue.append(new)
locations=connected

bins=collections.defaultdict(list)
for x,y in sorted(graph):
    bins[math.floor(x/20),math.floor(y/20)].append((x,y))

join={'tags':{'highway':'connection'}}
for a in sorted(graph):
    i,j=map(lambda x:math.floor(x/20),a)
    for di in (-1,0,1):
        for dj in (-1,0,1):
            for b in bins[i+di,j+dj]:
                if b<=a:
                    continue
                span=math.dist(a,b)
                if span<5.6:
                    graph[a].append((b,span,join))
                    graph[b].append((a,span,join))

def nearest(p):
    i,j=map(lambda x:math.floor(x/20),p)
    local=[v for a in (-1,0,1) for b in (-1,0,1) for v in bins[i+a,j+b]]
    def weight(q):
        main=any(w['tags']['highway'] in ('primary','secondary','tertiary','residential','unclassified','primary_link','secondary_link','tertiary_link') and w['tags'].get('name') for _,_,w in graph[q])
        return math.dist(q,p)+(3.1 if not main else 0)
    return min(local or locations,key=weight)

def shortest(a,b):
    if a==b: return []
    todo=[(0,a)]; cost={a:0}; parent={}
    while todo:
        total,u=heapq.heappop(todo)
        if u==b:
            out=[]
            while u!=a:
                p,w=parent[u]
                out.append((p,u,w))
                u=p
            return out[::-1]
        if total>cost[u]: continue
        for v,l,w in graph[u]:
            kind=w['tags']['highway']
            bias=2.25 if kind in ('footway','service','path','track') else 1
            dist=distance(a,b,((u[0]+v[0])/2,(u[1]+v[1])/2))
            t=total+l*(bias+min(12,(dist/19)**1.18))+(14 if kind=='connection' else 0)
            if t<cost.get(v,math.inf):
                cost[v]=t;parent[v]=(u,w);heapq.heappush(todo,(t,v))
    raise ValueError((a,b))

def traces():
    out={}
    for k, guide in paths.items():
        edges=[]
        for a,b in zip(guide,guide[1:]):
            run=shortest(nearest(a),nearest(b))
            edges+=run
        out[k]=edges
    return out

# Tọa độ dùng chung cho mọi giải. Các mặt đứng thiếu chiều cao OSM dùng số tầng ước lượng.
ORIGIN = [21.056, 105.822]
rng = random.Random(2026)
main_names = {
    "Phố Nhật Chiêu", "Phố Vệ Hồ", "Đường Lạc Long Quân", "Đường Âu Cơ",
    "Đường Tô Ngọc Vân", "Ngõ 52 Đường Tô Ngọc Vân", "Phố Quảng Bá", "Phố Quảng Khánh",
    "Phố Quảng An", "Phố Từ Hoa", "Phố Yên Phụ", "Đường Thanh Niên", "Phố Nguyễn Đình Thi",
    "Phố Trích Sài", "Đường Xuân Diệu", "Đường Tây Hồ", "Phố Nguyễn Long",
}
# Fallbacks for places whose names/entrances do not appear in the OSM extract.
# Several names appear without accents or only as a footprint in the organizer's diagram.
places = [
    ("hotay-wheel", "Công viên nước Hồ Tây", (315, 239), 1.91),
    ("hotay-dragons", "Rồng Sứ Tây Hồ", plot(21.0687645, 105.8125750), 0.93),  # Giữa hai bệ trên ảnh Esri
    ("hotay-taosach", "Chùa Tảo Sách", plot(21.0682764, 105.8116905), -1.81),
    ("hotay-thiennien", "Chùa Thiên Niên", plot(21.06224,105.80978), 1.72),
    ("hotay-vongthi", "Chùa Võng Thị", plot(21.05277,105.81181), 1.15),
    ("hotay-phutayho", "Phủ Tây Hồ", (409, 741), 0.39),
    # Điểm tiếp cận nằm trên nhánh tây của Ngõ 50, trước dãy quán bên đường vào Phủ.
    ("", "Lối vào Phủ Tây Hồ", plot(21.0567028, 105.8203097), 0, 55),  # OSM 1370518271
    ("hotay-kimlien", "Chùa Kim Liên", (753, 662), 2.94),
    ("hotay-tranquoc", "Chùa Trấn Quốc", (861.1, 936.3), 1.89),
    ("hotay-chuvanan", "Trường Chu Văn An", (731, 1064), 2.95),
    ("hotay-quanthanh", "Đền Quán Thánh", (847, 1060), -1.23),
    ("", "Đầm sen Hồ Tây", (393, 244), 0),
    ("", "Thung lũng hoa Hồ Tây", plot(21.0743999, 105.8197632), 0),  # OSM 8318010619
    ("", "Hồ Quảng Bá", (499, 302), 0),
    ("", "Somerset West Point", plot(21.0667456, 105.826109), 0, 65),  # OSM 5447338021
    ("", "Hồ Trúc Bạch", (880, 1011), 0),
]
marks = [[model, name, *[round(v, 1) for v in world(p)], yaw, *view_distance]
         for model, name, p, yaw, *view_distance in places]

def signed_area(p):
    return sum(a[0]*b[1]-a[1]*b[0] for a,b in zip(p,p[1:]+p[:1]))/2

def pack(points):
    out=[]
    x=z=0
    for p in points:
        a,b=(round(v*10) for v in world(p))
        if (a,b)==(x,z) and out:
            continue
        out.extend((a-x,b-z))
        x,z=a,b
    return out

def center(p):
    return tuple(sum(v)/len(v) for v in zip(*p))

def number(tag, default):
    try:
        return float(str(tag).split(";")[0].strip().removesuffix("m").strip())
    except (ValueError, TypeError):
        return default

def profile(way):
    tags=way["tags"]
    kind=tags["highway"]
    defaults={
        "motorway":13, "trunk":13, "primary":12, "secondary":10, "tertiary":7.5,
        "residential":5.5, "unclassified":5, "living_street":4.5, "service":3.5,
        "pedestrian":4, "footway":1.8, "cycleway":2.4, "path":1.3, "track":2.4,
    }
    base=defaults.get(kind.removesuffix("_link"), 3.5)
    if tags.get("oneway") in ("yes","-1") and base>=7.5:
        base*=0.58
    width=max(0.8,min(28,number(tags.get("width"), number(tags.get("lanes"),base/3)*3)))
    surface=tags.get("surface","asphalt" if kind not in ("footway","path","pedestrian","track","cycleway") else "paved")
    style = 0 if surface in ("compacted","ground","sand","grass","dirt","gravel","unpaved") else 1 if surface in ("concrete","concrete:plates","paving_stones","sett","paved") else 3 if tags.get("sidewalk") in ("both","yes","left","right") else 2
    return width,style

def join_rings(parts):
    while parts:
        ring=parts.pop()
        while ring[0]!=ring[-1]:
            for i,p in enumerate(parts):
                if p[0]==ring[-1] or p[-1]==ring[-1]:
                    ring.extend((p if p[0]==ring[-1] else p[::-1])[1:])
                    parts.pop(i)
                    break
            else:
                break
        if ring[0]==ring[-1] and len(ring)>=4:
            yield ring

def contained(p, poly):
    x,y=p
    return sum((a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]
               for a,b in zip(poly,poly[1:]+poly[:1]))%2

def in_frame(p):
    return -115<p[0]<1090 and -35<p[1]<1220

water=[]; islands=[]; shorelines=[]; lotus_ponds=[]; wet_polygons=[]
skip_water_members=set()
water_data=read("water")
for e in water_data:
    if e["type"]!="relation" or e.get("tags",{}).get("name") in ("Sông Đuống",):
        continue
    for role, out in (("outer",water),("inner",islands)):
        members=[w for w in e.get("members",[]) if w["role"]==role and plot_way(w)]
        for ring in join_rings([plot_way(w) for w in members]):
            if any(map(in_frame,ring)) and abs(signed_area(ring))<1300000:
                out.append(pack(ring))
                if role=="outer":
                    wet_polygons.append(ring)
                if role=="outer" and e.get("tags",{}).get("name")=="Hồ Trúc Bạch":
                    shorelines.append(ring)
        skip_water_members.update(m["ref"] for m in members)
for e in water_data:
    poly=plot_way(e)
    if e["type"]=="way" and e["id"] not in skip_water_members and len(poly)>3 and poly[0]==poly[-1] and any(map(in_frame,poly)):
        water.append(pack(poly))
        wet_polygons.append(poly)
        if e["id"]==9635863:
            shorelines.append(poly)
        if e["id"] in (334314362, 1524588114, 1524588115):
            lotus_ponds.append(poly)
scene_roads=[]
for w in roads:
    p=plot_way(w)
    if len(p)<2 or not any(map(in_frame,p)) or w["tags"].get("area")=="yes" or w["tags"].get("tunnel")=="yes":
        continue
    wth, style=profile(w)
    scene_roads.append([round(wth*10), style, *pack(p)])

blocks=[]; occupied=collections.Counter(); seen=set()
footprints=collections.defaultdict(list)
gx=111
gz=126
ground_x=-2220; ground_z=-3260; ground_step=44
def footprint_cells(p):
    x0,y0=map(min,zip(*p)); x1,y1=map(max,zip(*p))
    return [(i,j) for i in range(math.floor(x0/14),math.floor(x1/14)+1)
            for j in range(math.floor(y0/14),math.floor(y1/14)+1)]

def add_coverage(p):
    for cell in footprint_cells(p):
        footprints[cell].append(p)

def landmark_model(p):
    radii=[12,6,7,7,7,11,8,12,22,10]
    tao_sach_bell = plot(21.0681803, 105.8121000)  # Mái tháp phía hồ trên ảnh Esri.
    return (math.dist(p, tao_sach_bell) * 4.15 < 6
            or any(model and math.dist(p,pos)*4.15<r for (model,_,pos,_),r in zip(places,radii)))

def mark_ground(p, area):
    bx,bz=world(p)
    occupied[int((bx-ground_x)/ground_step),int((bz-ground_z)/ground_step)]+=max(1,area/80)

for f in sorted(d.glob("buildings*.json")):
    for e in json.loads(f.read_text())["elements"]:
        if e["id"] in seen:
            continue
        seen.add(e["id"])
        p=plot_way(e)
        if len(p)<4 or p[0]!=p[-1]:
            continue
        origin=center(p[:-1])
        if not in_frame(origin):
            continue
        area=abs(signed_area(p))*17
        if area<7:
            continue
        add_coverage(p[:-1])
        mark_ground(origin, area)
        if e["id"] in (1218673074, 1230498822) or landmark_model(origin):
            continue
        tags=e["tags"]; building=tags["building"]
        levels=round(number(tags.get("building:levels"),number(tags.get("height"),0)/3 or (2 if area<48 else 3 if area<240 else 4)))
        style=3 if building in ("warehouse","industrial","shed") else 7 if building=="apartments" or levels>=6 else 6 if building in ("temple","religious") else 0
        roof=1 if style==6 or tags.get("roof:shape") in ("hipped","gabled") else rng.choice([6,7,7,8])
        paint=rng.choice([1,2,2,3,3,4,7])
        if e["id"] in (1117968183, 1117968184, 1230498818):
            levels,style,roof,paint=1,6,1,6
        blocks.append([max(1,min(42,levels)), style, paint, roof, *pack(p[:-1])])

if args.overture:
    # Bổ sung mặt bằng sát các phố chính nơi OSM còn thiếu nhà. Giữ mặt bằng OSM khi trùng.
    nearby = collections.defaultdict(list)
    for w in roads:
        if w["tags"].get("name","") not in main_names:
            continue
        path=plot_way(w)
        for a,b in zip(path,path[1:]):
            for cell in footprint_cells([(min(a[0],b[0])-31,min(a[1],b[1])-31),
                                         (max(a[0],b[0])+31,max(a[1],b[1])+31)]):
                nearby[cell].append((a,b))
    lakes = [(*map(min,zip(*p)),*map(max,zip(*p)),p) for p in wet_polygons]
    additional = 0
    for height, levels, kind, ring in read_overture():
        p = [plot(lat,lon) for lon,lat in ring[:-1]]
        if len(p)<3:
            continue
        origin = center(p)
        x,y = origin
        if not in_frame(origin) or landmark_model(origin):
            continue
        cell = (math.floor(x/14),math.floor(y/14))
        if not any(1.6 < distance(a,b,origin) < 30 for a,b in nearby[cell]):
            continue
        if any(x0<x<x1 and y0<y<y1 and contained(origin,poly) for x0,y0,x1,y1,poly in lakes):
            continue
        if any(contained(origin,old) or contained(center(old),p) or sum(contained(v,old) for v in p)>len(p)/2
               for tile in footprint_cells(p) for old in footprints[tile]):
            continue
        area = abs(signed_area(p))*17
        if area < 12:
            continue
        add_coverage(p)
        mark_ground(origin,area)
        fallback = 2 if area<47 else 3
        floors = round(number(levels,number(height,0)/3 or fallback))
        style = 3 if kind in ("shed","warehouse","industrial") else 7 if floors>=6 else 6 if kind=="religious" else 0
        roof = 1 if style==6 else rng.choice([1,6,7,7,8,8])
        blocks.append([max(1,min(42,floors)),style,rng.choice([1,2,2,3,3,4,7]),roof,*pack(p)])
        additional += 1
    print("Mặt bằng Overture bổ sung:", additional)

greens=[]; trees=[]
for e in read("green"):
    tags=e.get("tags",{})
    kind=tags.get("natural")
    if e["type"]=="node" and kind=="tree":
        p=plot(e["lat"],e["lon"])
        if in_frame(p):
            size=number(tags.get("height"),0)
            trees.extend((*[round(v*10) for v in world(p)],0 if size>=9 else 1 if size>=5 else (1 if rng.random()<0.22 else 2)))
        continue
    p=plot_way(e)
    if len(p)<4 or p[0]!=p[-1] or not any(map(in_frame,p)):
        continue
    greens.append([1 if kind=="wood" or tags.get("leisure")=="park" else 2,*pack(p)])
    # Chỉ ước lượng bụi thấp trong vùng được đánh dấu bụi, vườn hoặc bồn hoa.
    if kind!="scrub" and tags.get("leisure")!="garden" and tags.get("landuse")!="flowerbed":
        continue
    x0,y0=map(min,zip(*p)); x1,y1=map(max,zip(*p))
    for _ in range(min(80,round(abs(signed_area(p))/4))):
        q=(rng.uniform(x0,x1),rng.uniform(y0,y1))
        if contained(q,p):
            trees.extend((*[round(v*10) for v in world(q)],6))

ground="".join(str(min(9,round(occupied[i,j]*1.7))) for j in range(gz) for i in range(gx))
# Surveyed street lights and walls, plus estimates along roads marked lit=yes.
lamps=[]; signs=[]; walls=[]
for fixture in read("fixtures"):
    tags=fixture["tags"]
    if fixture["type"]=="node":
        x,z=world(plot(fixture["lat"],fixture["lon"]))
        lamps.extend((round(x*10),round(z*10),0))
    else:
        points=plot_way(fixture)
        if len(points)>1:
            kind=3 if tags.get("barrier")=="fence" else 2
            walls.append([kind,*pack(points)])
for w in roads:
    tags=w["tags"]; name=tags.get("name","")
    p=plot_way(w)
    if len(p)<2 or not any(map(in_frame,p)):
        continue
    half=profile(w)[0]/2
    if name in main_names and len(signs)<105 and abs(sum(math.dist(a,b) for a,b in zip(p,p[1:])))>19:
        a,b=map(world,p[:2])
        yaw=math.atan2(b[0]-a[0],b[1]-a[1])
        x=a[0]+math.sin(yaw)*7+math.cos(yaw)*(half+0.6)
        z=a[1]+math.cos(yaw)*7-math.sin(yaw)*(half+0.6)
        if name == "Phố Nhật Chiêu" and math.dist((x,z), (-535.9,-1771.8)) < 8:
            # Ở khúc cong sát Công viên nước, đặt biển mô phỏng lên lề phía đất.
            x,z = -527.4,-1779.8
        if not any(math.hypot(x-s[0]/10,z-s[1]/10)<47 for s in signs):
            signs.append([round(x*10),round(z*10),round(math.degrees(yaw)),name])
    if tags.get("lit")!="yes" or name not in main_names:
        continue
    arrived=0; next_lamp=22
    pts=list(map(world,p))
    for a,b in zip(pts,pts[1:]):
        dist=math.dist(a,b)
        while next_lamp<arrived+dist:
            k=(next_lamp-arrived)/dist
            dx=(b[0]-a[0])/dist; dz=(b[1]-a[1])/dist
            x=a[0]+dx*dist*k+dz*(half+0.7); z=a[1]+dz*dist*k-dx*(half+0.7)
            if not any(math.hypot(x-lamps[i]/10,z-lamps[i+1]/10)<19 for i in range(0,len(lamps),3)):
                lamps.extend((round(x*10),round(z*10),round(math.degrees(math.atan2(-dz,dx)))))
            next_lamp+=46
        arrived+=dist

# Lan can và hè đá nằm sát đường ven Hồ Tây, theo ảnh đối chiếu VnExpress.
shore_names = {
    "Phố Nhật Chiêu", "Phố Vệ Hồ", "Đường Lạc Long Quân", "Phố Trích Sài",
    "Phố Nguyễn Đình Thi", "Đường Thanh Niên", "Phố Yên Phụ", "Phố Từ Hoa",
    "Phố Quảng An", "Phố Quảng Khánh", "Phố Quảng Bá", "Phố Nguyễn Long",
}
shore_roads = collections.defaultdict(list)
for w in roads:
    name = w["tags"].get("name")
    if name not in shore_names or w["tags"].get("tunnel") == "yes":
        continue
    p = plot_way(w)
    for a, b in zip(p, p[1:]):
        row = (a, b, name, profile(w)[0])
        for i in range(math.floor((min(a[0], b[0])-9)/16), math.floor((max(a[0], b[0])+9)/16)+1):
            for j in range(math.floor((min(a[1], b[1])-9)/16), math.floor((max(a[1], b[1])+9)/16)+1):
                shore_roads[i, j].append(row)

paving = []
seats = []
thuy_su_access = plot(21.0642377, 105.8198765)  # Lối dạo OSM 1472332722 qua ranh nước.
# Lối 480826765 nối cầu nhỏ 1184128689 qua lan can mô phỏng.
quang_ba_pier_access = plot(21.0659624, 105.8210899)
# Mép ngoài bờ cỏ giữa Quảng Bá và Quảng Khánh, theo OSM 1469089121.
quang_khanh_grass_edge = {plot(21.0628201, 105.8200844), plot(21.0618141, 105.8202323)}

def shore_strip(pairs, style, side):
    if len(pairs) < 2:
        return
    # Các mẫu lan can quay mặt ra hồ, kể cả khi vành OSM đổi chiều.
    if side < 0:
        pairs = pairs[::-1]
    edge, inside = map(list, zip(*pairs))
    paving.append([style, *pack([point for pair in pairs for point in pair])])
    railing = [((a[0]*5+b[0])/6, (a[1]*5+b[1])/6) for a, b in pairs]
    for i, point in enumerate(edge[1:-1], start=1):
        if style != 5 or math.dist(point, thuy_su_access) > 1e-5:
            continue
        a = railing[i]
        ends = []
        for b in (railing[i-1], railing[i+1]):
            fraction = min(1, 0.30 / (math.dist(a, b) or 1))
            ends.append(tuple(u+(v-u)*fraction for u, v in zip(a, b)))
        walls.extend(([style, *pack([*railing[:i], ends[0]])], [style, *pack([ends[1], *railing[i+1:]])]))
        return
    if style == 5:
        for i, (a, b) in enumerate(zip(railing, railing[1:])):
            if distance(a, b, quang_ba_pier_access) > 0.09:
                continue
            length = math.dist(a, b)
            if length < 0.60:
                continue
            dx, dy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
            along = (quang_ba_pier_access[0] - a[0]) * dx + (quang_ba_pier_access[1] - a[1]) * dy
            if not 0.30 < along < length - 0.30:
                continue
            before, after = [(a[0] + (along + step) * dx, a[1] + (along + step) * dy) for step in (-0.30, 0.30)]
            walls.extend(([style, *pack([*railing[:i+1], before])], [style, *pack([after, *railing[i+1:]])]))
            return
    walls.append([style, *pack(railing)])

for outline in shorelines:
    side = 1 if signed_area(outline) > 0 else -1
    run = []
    style = 4
    traveled = next_seat = next_tree = 0
    for a, b in zip(outline, outline[1:]):
        if {a, b} == quang_khanh_grass_edge:
            shore_strip(run, style, side)
            run = []
            continue
        span = math.dist(a, b)
        if span < 0.025:
            continue
        ux = (b[0]-a[0])/span
        uy = (b[1]-a[1])/span
        normal = (side*uy, -side*ux)
        count = max(1, math.ceil(span/2.1))
        for i in range(count+1):
            q = (a[0]+ux*span*i/count, a[1]+uy*span*i/count)
            traveled += span/count if i else 0
            near = shore_roads[math.floor(q[0]/16), math.floor(q[1]/16)]
            dist, name, width = min(((distance(a,b,q),name,width) for a,b,name,width in near), default=(math.inf,"",0))
            margin = dist*4.1-width/2
            if dist > 7.5 or margin < 1.0:
                shore_strip(run, style, side)
                run = []
                continue
            typ = 4 if name in ("Phố Trích Sài","Phố Nguyễn Đình Thi","Đường Thanh Niên","Phố Từ Hoa") else 5
            if (len(run)>=23 or typ!=style) and run:
                shore_strip(run, style, side)
                run = run[-1:] if typ==style else []
            style = typ
            sidewalk = min(1.1, margin/4.15)
            run.append((q,(q[0]+sidewalk*normal[0],q[1]+sidewalk*normal[1])))
            if name == "Đường Thanh Niên" and margin > 4.0 and traveled > next_seat:
                x, z = world((q[0]+normal[0]*0.62,q[1]+normal[1]*0.62))
                yaw = math.degrees(math.atan2(normal[0],normal[1]))
                seats.extend((round(x*10), round(z*10), round(yaw)))
                next_seat = traveled+12
            # Bổ sung hàng phượng và bằng lăng tại đoạn Thanh Niên đối chiếu được trong ảnh.
            if name == "Đường Thanh Niên" and margin > 5.2 and traveled > next_tree and 914 < q[1] < 1042:
                x, z = world((q[0]+normal[0]*1.03,q[1]+normal[1]*1.03))
                if not any(math.hypot(x-trees[j]/10,z-trees[j+1]/10)<12 for j in range(0,len(trees),3)):
                    trees.extend((round(x*10), round(z*10), 1 if rng.random()<0.45 else 2))
                next_tree = traveled+rng.uniform(3.8,6.6)
    shore_strip(run, style, side)

lotus = []
for pond in lotus_ponds:
    left, top = map(min, zip(*pond))
    right, bottom = map(max, zip(*pond))
    for _ in range(min(2200, round(abs(signed_area(pond))*4))):
        p = (rng.uniform(left,right), rng.uniform(top,bottom))
        if contained(p, pond):
            lotus.extend(round(v*10) for v in world(p))

scene=dict(
    origin=ORIGIN, title="Hồ Tây", source="© OpenStreetMap contributors, Overture Maps Foundation • ODbL 1.0" if args.overture else "© OpenStreetMap contributors • ODbL 1.0",
    roads=scene_roads, water=water, islands=islands, green=greens, trees=trees,
    ground=dict(x=ground_x,z=ground_z,step=ground_step,nx=gx,nz=gz,data=ground),
    blocks=blocks, houses=[], boards=[], land=[], shorePaving=paving, medians=[], fill=[], walls=walls, poles=[], lights=[], spans=[],
    lamps=lamps, cars=[], signs=signs, marks=marks, seats=seats, lotus=lotus,
)

# Aid and U-turn positions read from the diagrams, then located on the proper pass.
# The final value is a nearby official kilometre used to distinguish shared sections.
controls={
    "5k": [("CP11",(469,508),2.0),("turn",(417,516),2.2),("CP12",(432,428),3.4),("turn",(451,410),3.5),("CP4",(479,375),4.4)],
    "15k":[("CP4",(479,375),0.9),("turn",(451,410),1.7),("CP5",(428,520),2.9),("CP6",(602,621),4.7),("CP7",(786,671),6.5),("CP8",(847,1017),8.3),("CP9",(372,1026),10.3),("CP10",(165,737),12.1),("CP1",(220,386),13.8)],
    "hm":[("CP1",(220,386),1.1),("CP2",(176,445),3.2),("CP3",(426,153),5.1),("CP4",(479,375),7.3),("CP5",(428,520),8.9),("CP6",(602,621),10.8),("CP7",(786,671),12.5),("CP8",(847,1017),14.4),("CP9",(372,1026),16.3),("CP10",(165,737),18.1),("CP1",(220,386),19.9)],
}
official={"5k":5000,"15k":15000,"hm":21097.5}
# Ở lượt đi qua Đầm Đông, tim Phố Quảng Bá (OSM 1296813969) gần như thẳng.
# Chốt hai đầu nằm trên tim phố để bỏ đoạn lượn vào ngõ 94, giữ mốc km ngoài đoạn.
QUANG_BA_APPROACH = {"5k": (3276, 3336), "15k": (1482, 1539)}
# Đoạn bờ hẹp ở Quảng Bá, Xóm Chùa và Quảng An, theo mép nước OSM 9635863 và ảnh Esri.
# Bốn mốc chuyển tiếp tính theo mét mô phỏng, nửa bề rộng tính theo dm.
NARROW_BANKS = {
    "5k": ((3045, 3057, 3138, 3156, 32), (3660, 3676, 3684, 3699, 11), (4334, 4344, 4347, 4358, 14)),
    "15k": ((631, 640, 643, 654, 14), (3618, 3651, 3774, 3822, 19), (4280, 4289, 4296, 4307, 35)),
    "hm": ((9762, 9795, 9918, 9966, 19), (10421, 10430, 10437, 10448, 35)),
}
routes={}
for key, edges in traces().items():
    # Remove accidental reversals from snapping near a junction. The turning chutes
    # in the diagrams are approximately 200 m long and must survive.
    filtered=[]
    for edge in edges:
        if filtered and edge[:2]==filtered[-1][:2][::-1]:
            indices=[i for i,v in enumerate(filtered) if v[0]==edge[1]]
            if indices and math.dist(edge[0],edge[1])<9:
                # Preserve declared U-turns.
                if not any(label=="turn" and math.dist(edge[0],p)<5 for label,p,_ in controls[key]):
                    filtered.pop()
                    continue
        filtered.append(edge)
    edges=filtered
    points=[edges[0][0]]+[e[1] for e in edges]
    coords=np.array([world(p) for p in points])
    chain=np.r_[0,np.cumsum(np.linalg.norm(np.diff(coords,axis=0),axis=1))]
    measured=float(chain[-1]); length=round(official[key]+0.001); factor=length/measured
    samples=np.array(list(range(0,length,3))+[length])/factor
    xy=np.column_stack([np.interp(samples,chain,coords[:,i]) for i in range(2)])
    # Keep all 3 m samples, including a rare duplicated point at a hairpin.
    q=np.rint(xy*10).astype(int)
    if key in QUANG_BA_APPROACH:
        first, last = (s // 3 for s in QUANG_BA_APPROACH[key])
        old_length = np.linalg.norm(np.diff(q[first:last + 1], axis=0), axis=1).sum()
        new_length = np.linalg.norm(q[last] - q[first])
        q[first:last + 1] = np.rint(np.linspace(q[first], q[last], last - first + 1))
        measured += (new_length - old_length) / 10
    packed=np.diff(q,axis=0,prepend=[[0,0]]).ravel().tolist()
    indexes=np.minimum(len(edges)-1,np.searchsorted(chain[1:],samples,side="right"))
    widths=[min(50,max(18,round(profile(edges[j][2])[0]*5))) for j in indexes]
    for i in range(1,len(widths)-1):
        if edges[indexes[i]][2]["tags"]["highway"]=="connection":
            widths[i]=max(widths[i-1],widths[i+1])
    for start, narrow_start, narrow_end, end, half_width in NARROW_BANKS.get(key, ()):
        for i in range(math.ceil(start / 3), end // 3 + 1):
            s = i * 3
            taper = min(1, (s - start) / (narrow_start - start), (end - s) / (end - narrow_end))
            widths[i] = round(widths[i] + (min(widths[i], half_width) - widths[i]) * taper)
    width="".join(chr(48+w) for w in widths)
    streets=[[0,"Đường Sen Hồ Tây"]]; last=""
    for j,(_,_,w) in enumerate(edges):
        name=w["tags"].get("name","")
        s=round(chain[j]*factor)
        if not name or name==last or name not in main_names or chain[j+1]-chain[j]<1:
            continue
        if math.dist(points[j],start[0])<30:
            name="Đường Sen Hồ Tây"
        if name!=streets[-1][1]:
            streets.append([s,name])
        last=w["tags"]["name"]
    features=[]
    for label, p, hint in controls[key]:
        x,z=world(p); nominal=samples*factor
        cost=np.hypot(xy[:,0]-x,xy[:,1]-z)+np.abs(nominal-hint*1000)*0.20
        idx=int(np.argmin(cost))
        features.append([int(nominal[idx]),label])
    features.sort()
    routes[key]=dict(length=length, distance=official[key], measured=round(measured), route=packed,
                     widths=width, streets=streets, features=features)
    print(f"{key}: {measured:.1f} m trên tim đường, {official[key]} m giải; {features}")
args.out.mkdir(parents=True,exist_ok=True)
for name,data in [("map",scene),*routes.items()]:
    (args.out/f"{name}.json").write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
print(f"{len(scene_roads)} đoạn đường, {len(water)} mặt nước, {len(blocks)} nhà, {len(trees)//3} cây và bụi")

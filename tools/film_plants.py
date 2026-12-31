"""
film_plants.py: what really grows beside a trail, for The Film to draw.
Used by build-film.py; it is not run by itself.

The Film first took its plants from the kind of country a hike is filed under, so
every "Desert" grew Joshua trees and every "Riparian Forest" grew redwoods, three
of them in Alaska. Danny asked for it to be true (31 December 2026).

So the plants come from iNaturalist, a public record of plants people photographed
and other people then identified. It is free and needs no account. We ask about
each square kilometre a trail crosses, and count only sightings two people agree
on, of plants that are growing wild ("research grade"), whose place is known to
within half a kilometre and has not been blurred to protect the plant. Without
that last rule Mist Falls had giant sequoias, from sightings pinned to the middle
of the national park by people standing somewhere else in it.

The Film draws SHAPES, not species: one pointed fir stands for spruce, fir, hemlock
and cedar alike. SHAPES says which plants each shape may stand for. A shape is
drawn on a hike only when something of that shape has been recorded beside that
very trail. Shrubs, grass and rock are drawn as before: they claim nothing.
"""
import json
import math
import re
import subprocess
import time

# scientific name, or its first word, to the shape that stands for it.
# None: too low to be a tree, whatever its relations are.
SHAPES = {
    "joshua": ["Yucca brevifolia", "Yucca jaegeriana"],
    "redwood": ["Sequoia", "Sequoiadendron", "Metasequoia"],
    "pine": ["Pinus"],
    "spruce": ["Picea", "Abies", "Pseudotsuga", "Tsuga", "Calocedrus", "Thuja", "Callitropsis"],
    "oak": ["Quercus", "Umbellularia", "Juglans", "Aesculus", "Arbutus", "Notholithocarpus", "Celtis",
            "Hesperocyparis"],
    "juniper": ["Juniperus", "Pinus monophylla", "Pinus californiarum", "Pinus edulis", "Pinus quadrifolia", "Quercus gambelii"],
    "sycamore": ["Platanus", "Populus", "Alnus", "Acer", "Betula", "Fraxinus", "Fagus", "Castanea", "Tilia"],
    "palm": ["Washingtonia"],
    "cholla": ["Cylindropuntia"],
    "yucca": ["Hesperoyucca", "Nolina", "Yucca", "Agave"],
    "reed": ["Typha", "Schoenoplectus", "Phragmites", "Juncus"],
    None: ["Juniperus communis", "Betula nana", "Betula glandulosa", "Alnus alnobetula", "Acer glabrum",
           "Acer circinatum", "Fraxinus dipetala", "Fraxinus anomala", "Quercus berberidifolia", "Quercus durata",
           "Quercus pacifica", "Quercus cornelius-mulleri", "Quercus john-tuckeri", "Quercus dumosa",
           "Quercus turbinella", "Quercus palmeri", "Quercus vacciniifolia"],
}
SHAPE_OF = {name: shape for shape, names in SHAPES.items() for name in names}
TREES = ("joshua", "redwood", "pine", "spruce", "oak", "juniper", "sycamore", "palm")
ACCENTS = ("cholla", "yucca")
# iNaturalist's own numbers for the plants above, so that one question covers them all
ASK = ("47785,1595253,49352,50185,58363,72257,47787,50822,47372,59567,69150,63573,54262,48257,48255,53723,48252,820904,"
       "47561,47574,325545,47851,48807,54495,53350,51046,69823,54858,49664,47566,53352,47727,49156,54806,"
       "49203,49186,54856,48686,47160,52643,64276")

CELL = 1.0              # kilometres. A trail is asked about square by square
KM = 111.32             # kilometres in a degree of latitude
FEW = 6                 # fewer sightings of trees than this, and we ask again a little wider
_asked = {}             # a square crossed by several hikes is asked about once a run


def fetch(url, form=None, waits=(5, 20, 60, 0)):
    """curl and not urllib, for the reason build-almanac.py gives: this Mac's own Python trusts no certificates."""
    command = ["curl", "-sf", "-m", "30", "-A", "trail-plants/1.0"]
    if form:
        command += ["--data-urlencode", form]
    for wait in waits:                                      # a refusal means "slower, please", so each wait is longer
        r = subprocess.run(command + [url], capture_output=True, text=True)
        try:
            return json.loads(r.stdout)
        except ValueError:
            time.sleep(wait)
    raise OSError(f"{url.split('/')[2]} did not answer")


def around(lat, lon, km, wild=True):
    """[[name, sightings], ...] of the plants above within `km` of a point: growing wild, or else planted."""
    key = (round(lat, 5), round(lon, 5), km, wild)
    if key not in _asked:
        begun = time.time()
        answer = fetch("https://api.inaturalist.org/v1/observations/species_counts?per_page=500"
                       f"&{'quality_grade=research' if wild else 'captive=true'}"
                       "&obscuration=none&acc_below_or_unknown=500"
                       f"&lat={lat:.5f}&lng={lon:.5f}&radius={km}&taxon_id={ASK}")
        _asked[key] = [[r["taxon"]["name"], r["count"]] for r in answer["results"]]
        time.sleep(max(0, 1.0 - (time.time() - begun)))     # they ask for no more than one question a second
    return _asked[key]


def squares(points):
    """The middle of every square kilometre a trail crosses."""
    found = {}
    for lat, lon, *_ in points:
        y = math.floor(lat * KM / CELL)
        across = math.cos(math.radians((y + .5) * CELL / KM)) * KM
        x = math.floor(lon * across / CELL)
        found[y, x] = ((y + .5) * CELL / KM, (x + .5) * CELL / across)
    return list(found.values())


def count(answers):
    """How many sightings each shape has. A plant too low to be drawn as a tree counts for nothing."""
    seen = {}
    for name, times in answers:
        words = name.split()
        shape = SHAPE_OF.get(" ".join(words[:2]), SHAPE_OF.get(words[0]))
        if " ".join(words[:2]) in SHAPES[None] or (words[0] == "Quercus" and len(words) == 1):
            continue
        if shape:
            seen[shape] = seen.get(shape, 0) + times
    return seen


def noted(hike):
    """The shape of the plant the hike's own field guide names, or None. "Dawn redwood (Metasequoia glyptostroboides)"."""
    latin = re.search(r"\(([A-Z][a-z]+) ([a-z]+)", hike.get("flora") or "")
    if not latin or " ".join(latin.groups()) in SHAPES[None]:
        return None
    return SHAPE_OF.get(" ".join(latin.groups()), SHAPE_OF.get(latin[1]))


def beside(points, hike):
    """
    {shape: how much of it}, from the sightings beside a trail. The numbers are
    square roots of the counts: people photograph a rare thing far more often than
    a common one, and nobody photographs the ten thousandth pine.
    """
    tundra = hike["primary_geography"] == "Tundra"          # which means there are no trees to speak of
    seen = count(a for lat, lon in squares(points) for a in around(lat, lon, .8))
    if sum(seen.get(s, 0) for s in TREES) < FEW and not tundra:     # hardly anybody goes there, so look further
        lat = sum(p[0] for p in points) / len(points)
        lon = sum(p[1] for p in points) / len(points)
        for shape, times in count(around(lat, lon, 4)).items():
            seen.setdefault(shape, times)
    # a few sightings among hundreds are a garden, a mistake, or too rare to stand for the place.
    # Better to leave out a tree that is there than to draw one that is not.
    enough = max(FEW if tundra else 2, sum(seen.values()) * .04)
    found = {s: n for s, n in seen.items() if n >= enough}
    # a plant the field guide names that nobody has seen growing wild there may have been planted: an arboretum
    shape = noted(hike)
    if shape and shape not in found:
        planted = count(a for lat, lon in squares(points) for a in around(lat, lon, .8, wild=False)).get(shape, 0)
        if planted + seen.get(shape, 0):
            found[shape] = planted + seen.get(shape, 0)
        else:
            print(f"  {hike['trail_id']}  its field guide names a {shape}, and nobody has recorded one there")
    return {s: round(math.sqrt(n)) for s, n in sorted(found.items(), key=lambda kv: -kv[1])}


def houses(points):
    """Whether there are houses along a trail, from OpenStreetMap: more than fifteen buildings a mile close by."""
    line = points[::max(1, len(points) // 60)]
    near = ",".join(f"{p[0]:.5f},{p[1]:.5f}" for p in line)
    question = f'data=[out:json][timeout:25];way["building"](around:150,{near});out count;'
    try:
        answer = fetch("https://overpass-api.de/api/interpreter", question, (5, 0))
    except OSError:                                         # it is often busy, and this one keeps the same map
        answer = fetch("https://overpass.private.coffee/api/interpreter", question, (5, 0))
    miles = sum(math.hypot((b[0] - a[0]) * KM, (b[1] - a[1]) * KM * math.cos(math.radians(a[0])))
                for a, b in zip(points, points[1:])) / 1.609
    return int(answer["elements"][0]["tags"]["total"]) > 15 * miles

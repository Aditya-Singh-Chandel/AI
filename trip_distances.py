"""Return-trip measurements for a basket. Only coordinates go to the configured router."""
from functools import lru_cache
from heapq import nsmallest
import math
import os

import httpx

from infrastructure import cached
from references import CENTRES, distance

ROAD_FACTOR = 1.3
DEFAULT_RATE = 500  # Editable planning assumption in paise per kilometre.


def public_counters(pin, origin, limit=3):
    if not origin:
        return [c for c in CENTRES if c["pin"] == pin][:limit]
    nearby = ((distance(origin, c["point"]), c["code"], c) for c in CENTRES if c.get("point"))
    located = [c for km, _, c in nsmallest(limit, (row for row in nearby if row[0] <= 25 or row[2]["pin"] == pin))]
    return (located + [c for c in CENTRES if c["pin"] == pin and not c.get("point")])[:limit]


def road_matrix(points):
    url = os.getenv("DAWAGHAR_OSRM_URL", "").strip().rstrip("/")
    if not url or len(points) < 2:
        return None
    coords = ";".join(f"{lon:.5f},{lat:.5f}" for lat, lon in points)
    def fetch():
        response = httpx.get(url + "/table/v1/driving/" + coords, params={"annotations":"distance"},
                             timeout=httpx.Timeout(2.5, connect=.8), follow_redirects=False, trust_env=False)
        if response.status_code not in (200, 400):
            response.raise_for_status()
        result = response.json()
        if result.get("code") == "NoTable":
            return {"distances":[[None] * len(points) for _ in points], "valid":[True] * len(points)}
        response.raise_for_status()
        matrix = result.get("distances")
        if result.get("code") != "Ok" or not isinstance(matrix, list) or len(matrix) != len(points):
            raise ValueError("Incomplete road matrix")
        if any(not isinstance(row, list) or len(row) != len(points) or any(
                d is not None and (type(d) not in (int, float) or not math.isfinite(d) or d < 0) for d in row) for row in matrix):
            raise ValueError("Invalid road distances")
        # An out-of-coverage coordinate can otherwise snap to a road hundreds of kilometres away.
        waypoints = result.get("sources", [])
        if len(waypoints) != len(points):
            raise ValueError("Missing road waypoints")
        valid = [isinstance(w,dict) and isinstance(w.get("distance"), (float,int)) and 0 <= w["distance"] <= 1000
                 for w in waypoints]
        return {"distances":matrix, "valid":valid}
    try:
        return cached("driving-distance-v1", url + "|" + coords, fetch, 3600)
    except (httpx.HTTPError, ValueError, TypeError, AttributeError):
        return None


class Distances:
    def __init__(self, origin, points, use_roads=True):
        self.origin = tuple(origin) if origin is not None else None
        known = {tuple(p) for p in points if p is not None and tuple(p) != self.origin}
        chosen = ([self.origin] + nsmallest(59, known, key=lambda p:(distance(self.origin,p),p))) if self.origin else []
        self.index = {p:i for i,p in enumerate(chosen)}
        self.roads = road_matrix(chosen) if use_roads else None

    def leg(self, start, end):
        if start is None or end is None:
            return None, "unknown"
        a, b = tuple(start), tuple(end)
        if a == b:
            return 0, "same_point"
        i, j = self.index.get(a), self.index.get(b)
        if self.roads and i is not None and j is not None and self.roads["valid"][i] and self.roads["valid"][j]:
            meters = self.roads["distances"][i][j]
            return (None, "unreachable") if meters is None else (round(meters), "road")
        return round(distance(a,b) * 1000 * ROAD_FACTOR), "estimate"


def tour_measurement(legs):
    methods = {m for _,m in legs}
    if "unreachable" in methods:
        method = "unreachable"
    elif "unknown" in methods:
        method = "unknown"
    elif "estimate" in methods and "road" in methods:
        method = "mixed"
    else:
        method = "estimate" if "estimate" in methods else "road" if "road" in methods else "same_point"
    values = [m for m,_ in legs]
    return {"legs_m":values, "distance_m":sum(values) if all(m is not None for m in values) else None,
            "distance_method":method}


def fare(meters, rate):
    return (meters * rate + 500) // 1000 if meters is not None else None


def route_planner(distances, shops):
    # The caches live for one quote. -1 represents the visitor's origin.
    points = {i:shop.get("point") for i,shop in enumerate(shops)}
    points[-1] = distances.origin
    @lru_cache(maxsize=8192)
    def leg(a, b):
        return distances.leg(points[a], points[b])
    def length(a, b):
        m = leg(a,b)[0]
        return m if m is not None else math.inf
    @lru_cache(maxsize=10000)
    def path(stops, end):
        rest = tuple(s for s in stops if s != end)
        if not rest:
            return length(-1,end), (end,)
        return min((cost + length(p,end), route + (end,)) for p in rest for cost,route in [path(rest,p)])
    def tour(stops):
        stops = tuple(sorted(stops))
        if len(stops) <= 8 and distances.origin:
            _, order = min((cost + length(end,-1), route) for end in stops for cost,route in [path(stops,end)])
        else:
            order, remaining = [], set(stops)
            while remaining:
                prev = order[-1] if order else -1
                nxt = min(remaining, key=lambda s:(length(prev,s),s))
                order.append(nxt)
                remaining.remove(nxt)
        legs = [leg(a,b) for a,b in zip((-1,*order),(*order,-1))]
        return {"stops":list(order), **tour_measurement(legs)}
    return tour

"""Compare purchasable quantities and the return journey for the citizen basket."""
from itertools import combinations
import math

from presentations import pack_size
from trip_distances import Distances, ROAD_FACTOR, fare, public_counters, route_planner, tour_measurement


def comparable_pack(item, original, candidate):
    if not item.whole_packs or candidate.get("code") == item.key or candidate.get("reference") == item.key:
        return True
    size = pack_size(original)
    return bool(size and size == pack_size(candidate))


def catalogue_generic(item, original, packs):
    choices = []
    for p in packs:
        size, mrp = pack_size(p), p.get("mrp")
        if mrp is None or not comparable_pack(item, original, p) or (not item.whole_packs and not size):
            continue
        count = item.units if item.whole_packs else (item.units + size - 1) // size
        choices.append({"code":p["code"], "name":p["name"], "pack":p["pack"], "size":size,
                        "price":mrp, "packs":count, "amount":mrp * count})
    return min(choices, key=lambda r:(r["amount"],r["packs"]*(r["size"] or 0),r["code"]), default=None)


def live_generic(offers):
    if not offers:
        return None
    shop, entry = min(offers, key=lambda pair:(pair[1]["amount"], pair[0]))
    return {"shop":shop, **{k:entry[k] for k in ("key","presentation","packs","pack","price","amount","observed")}}


def route_choices(stores, columns, tour, rate, excluded=()):
    if not columns:
        return [], True
    prices = [{i:s["lines"][i]["amount"] for i in columns if s["lines"][i]["status"]=="confirmed"}
              if index not in excluded else {} for index,s in enumerate(stores)]
    active = [i for i,p in enumerate(prices) if p]
    soonest = lambda s:(stores[s].get("km") is None,stores[s].get("km") or 0,s)
    best_for = {i:min((s for s in active if i in prices[s]), key=lambda s:(prices[s][i],soonest(s))) for i in columns}
    exact = len(active) <= 8
    if exact:
        candidates = active
    else:
        # Include all individual shops, the cheapest medicine allocation, a coverage-first
        # route, and every combination of eight shops drawn from price, coverage and proximity.
        ranks = [sorted(active,key=soonest),
                 sorted(active,key=lambda s:(-len(prices[s]),sum(prices[s].values()),soonest(s))),
                 sorted(active,key=lambda s:(-sum(v==s for v in best_for.values()),soonest(s)))]
        candidates = list(dict.fromkeys(s for row in zip(*ranks) for s in row))[:8]
    groups = {tuple(sorted(g)) for size in range(1,len(candidates)+1) for g in combinations(candidates,size)}
    groups.update((s,) for s in active)
    groups.add(tuple(sorted(set(best_for.values()))))
    if not exact:
        if len(active)<=32:
            groups.update(combinations(active,2))
        missing, collection = set(columns), []
        while missing:
            s = min(active,key=lambda s:(-len(missing.intersection(prices[s])),soonest(s)))
            collection.append(s)
            missing.difference_update(prices[s])
        groups.add(tuple(sorted(collection)))
    seen, plans = set(), []
    for group in sorted(groups,key=lambda g:(len(g),g)):
        available = {i:min((s for s in group if i in prices[s]),key=lambda s:(prices[s][i],s),default=None) for i in columns}
        if None in available.values():
            continue
        used = tuple(sorted(set(available.values())))
        if used in seen:
            continue
        seen.add(used)
        medicines = sum(prices[s][i] for i,s in available.items())
        allocation = [available.get(i) for i in range(len(stores[0]["lines"]))]
        plan = {**tour(used),"medicines":medicines,"allocation":allocation}
        cost = fare(plan["distance_m"],rate)
        plans.append({**plan,"travel":cost,"total":medicines+cost if cost is not None else None})
    def metric(p):
        return (p["medicines"], p["distance_m"] if p["distance_m"] is not None else math.inf, len(p["stops"]))
    # Preserve all candidates that can win on money, distance or stop count. A few other
    # one-shop results give people an alternative counter even when one dominates on price.
    ordered = sorted(plans,key=lambda p:(p["total"] is None,p["total"] or 0,*metric(p),p["stops"]))
    keep_singles = {tuple(p["stops"]) for p in [p for p in ordered if len(p["stops"])==1][:3]}
    options = []
    nondominated = []
    for p in sorted(ordered,key=lambda p:(metric(p),p["stops"])):
        m = metric(p)
        dominated = any(x<=m[0] and y<=m[1] and z<=m[2] for x,y,z in nondominated)
        if not dominated:
            nondominated.append(m)
        if not dominated or tuple(p["stops"]) in keep_singles:
            options.append(p)
    options.sort(key=lambda p:(p["total"] is None,p["total"] or 0,len(p["stops"]),metric(p),p["stops"]))
    return options, exact


def shopping_options(body, stores, origin, generics, sample):
    listed = [i for i,g in enumerate(generics) if g["catalogue"] and
              (not g["pharmacist_review"] or g["catalogue"]["code"]==body.items[i].key)]
    counters = public_counters(body.pin, origin, limit=12) if listed and not sample else []
    priced = {s for s,shop in enumerate(stores) if any(l["status"]=="confirmed" for l in shop["lines"])}
    points = [stores[s]["point"] for s in priced]
    distances = Distances(origin, points + [c.get("point") for c in counters], use_roads=not sample)
    blocked = {s for s in priced if "unreachable" in (distances.leg(origin, stores[s]["point"])[1],
                                                       distances.leg(stores[s]["point"], origin)[1])}
    def columns_for(indices):
        return [i for i in range(len(body.items)) if any(stores[s]["lines"][i]["status"]=="confirmed" for s in indices)]
    reachable = priced - blocked
    all_columns = columns_for(priced)
    reachable_columns = columns_for(reachable)
    columns = reachable_columns if reachable else all_columns
    blocked_lines = sorted(set(all_columns) - set(reachable_columns))
    rate = body.fare_per_km
    plans, exact = route_choices(stores, columns, route_planner(distances, stores), rate, blocked if reachable else ())
    amount = sum(generics[i]["catalogue"]["amount"] for i in listed)
    references = []
    if listed:
        for c in counters:
            point=c.get("point")
            route=tour_measurement([distances.leg(origin,point),distances.leg(point,origin)])
            travel = fare(route["distance_m"],rate)
            references.append({**c, **route, "medicines":amount, "travel":travel,
                               "total":amount+travel if travel is not None else None})
        references.sort(key=lambda c:(c["distance_m"] is None,c["distance_m"] or 0,c["code"]))
    return {"options":plans,"covered":columns,"unroutable_stores":sorted(blocked),"unroutable_lines":blocked_lines,
            "exhaustive":exact,"generic_lines":generics,
            "catalogue_lines":listed,"counters":references[:3],"rate":rate,"road_factor":ROAD_FACTOR,
            "origin_source":"gps" if body.latitude is not None else "pin" if origin else "unknown"}

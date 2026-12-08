"""Deterministic workflow for confirmed searches, programme questions and pickup checks."""
from functools import lru_cache
from typing import TypedDict

from fastapi import HTTPException
from langgraph.graph import START, END, StateGraph
from langgraph.runtime import Runtime
from langsmith import tracing_context
from knowledge_vectors import embedding, similarity
from presentations import alternatives, product, scheme_matches, signature
from references import read_data

GUIDES = read_data("scheme-guides.json")


class State(TypedDict, total=False):
    intent: str
    inputs: dict
    options: list
    result: dict


def public_options(key, db=None):
    p = product(key)
    if not p or p.get("retired"):
        raise HTTPException(422,"Choose a current medicine pack")
    comparison = alternatives(key)
    matches = comparison["packs"]
    edl = scheme_matches(signature(p),p)
    if db is not None:
        from public_catalogue import matching_packs
        indexed = matching_packs(db,p)
        if indexed is not None:
            matches = [entry for entry in indexed if entry["code"]!=key]
    packs = ([p] if p.get("code") and p.get("mrp") is not None else []) + matches
    # An MRP describes one named package, never a pharmacy stock observation.
    return {"key":key,"pm_pack":next(({"code":v["code"],"name":v["name"],"pack":v.get("pack"),"mrp":v["mrp"]}
                    for v in packs if v.get("mrp") is not None),None),
            "edl_exact":any(x["exact"] for x in edl),"edl_ingredient":bool(edl),
            "pharmacist_review":comparison["pharmacist_review"]}


@lru_cache(maxsize=8)
def guide_embedding(index):
    g = GUIDES[index]
    return embedding(" ".join(g[k] for k in ("title","hi_title","terms","en","hi")))


def retrieve(inputs, db=None):
    query = inputs["query"].strip()
    if not query:
        raise HTTPException(422,"Enter a scheme question")
    q = embedding(query)
    indices = range(len(GUIDES))
    scores = None
    if db is not None:
        from public_catalogue import ranked_guides, scheme_passage_scores
        scores = scheme_passage_scores(db, q[0], inputs)
        if scores is not None:
            indices = [i for i,g in enumerate(GUIDES) if g["id"] in scores]
        elif any(q[0]):
            stored = ranked_guides(db, q[0])
            if stored:
                indices = [i for key in stored for i,g in enumerate(GUIDES) if key==g["id"]]
    ranked = []
    for i in indices:
        g=GUIDES[i]
        if inputs["care"] not in g["care"] or g.get("card") not in (None,inputs["cover"]):
            continue
        if g.get("min_age") and inputs["age"]=="under70":
            continue
        doc=guide_embedding(i)
        if not q[1].keys() & doc[1].keys():
            continue
        score=similarity(q,doc,cosine=scores[g["id"]] if scores is not None else None)
        if score>=.065:
            ranked.append((score,g))
    return [{k:v for k,v in g.items() if k not in ("terms","care","card")} for _,g in sorted(
        ranked,key=lambda r:(-r[0],r[1]["id"]))[:3]]


def matches(expected,observed):
    seen = product(observed)
    if not 1<=len(expected)<=40 or not seen:
        raise HTTPException(422,"Check the confirmed presentations")
    result=[]
    for item in expected:
        original=product(item.key)
        if not original:
            raise HTTPException(422,"Unknown prescription item")
        a,b=signature(original),signature(seen)
        status="same_pack" if item.key==observed else "unverified" if not a or not b else "same_presentation" if a==b else "different"
        result.append({"key":item.key,"status":status,"pharmacist_review":alternatives(item.key)["pharmacist_review"]})
    return result


@lru_cache(maxsize=1)
def graph():
    from catalogue import quote
    pipeline = StateGraph(State,context_schema=dict)
    def resolve(state, runtime:Runtime):
        return {"options":[public_options(i.key,runtime.context["db"]) for i in runtime.context["basket"].items]}
    def compare(state, runtime:Runtime):
        ctx = runtime.context
        result = quote(ctx["db"],ctx["basket"],log=ctx["log"])
        result["public_options"] = state["options"]
        trips = result["trips"]
        complete = len(trips["covered"]) == len(result["items"])
        result["next_step"] = "pickup" if complete and any(
            option["distance_method"] != "unreachable" for option in trips["options"]) else "verify_stock"
        for option, line in zip(result["public_options"], trips["generic_lines"]):
            pack = line["catalogue"]
            if pack:
                option["pm_pack"] = {"code":pack["code"],"name":pack["name"],"pack":pack["pack"],"mrp":pack["price"]}
        return {"result":result}
    def strip(state, runtime:Runtime):
        return {"result":{"lines":matches(runtime.context["items"],state["inputs"]["observed"])}}
    def scheme(state, runtime:Runtime):
        return {"result":{"guides":retrieve(state["inputs"],runtime.context["db"])}}
    for name,fn in (("resolve",resolve),("compare",compare),("strip",strip),("schemes",scheme)):
        pipeline.add_node(name,fn)
    pipeline.add_conditional_edges(START,lambda state:state["intent"],{"discover":"resolve","strip":"strip","schemes":"schemes"})
    pipeline.add_edge("resolve","compare")
    for name in ("compare","strip","schemes"):
        pipeline.add_edge(name,END)
    return pipeline.compile()


def run(intent, inputs, **context):
    with tracing_context(enabled=False):
        return graph().invoke({"intent":intent,"inputs":inputs},context=context)["result"]

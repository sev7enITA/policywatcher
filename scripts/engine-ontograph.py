"""Check or regenerate the private report's scoped rule bundle with native OntoGraph."""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "research/ontograph/engine-report.json"
TARGET = ROOT / "src/lib/engine/ontologyRules.generated.json"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ontograph", required=True, type=Path, help="Trusted local OntoGraph checkout")
    parser.add_argument("--write", action="store_true", help="Regenerate the tracked candidate bundle")
    parser.add_argument("--vocabulary", type=Path, help="Write the native SKOS concept scheme to a new JSON-LD file")
    args = parser.parse_args()
    sys.path.insert(0, str(args.ontograph.resolve(strict=True)))
    from ontograph.model import consumer_bundle, digest, jsonld, validate

    model = validate(json.loads(MODEL.read_text(encoding="utf-8")))
    delivery = consumer_bundle(model, "engine-report")
    if not delivery["rules"]:
        raise SystemExit("Missing Engine 6 report rules")
    facts = {"task-status": str, "contract-recorded": bool, "artifact-recorded": bool, "inventory-matched": bool}
    for rule in delivery["rules"]:
        for key, value in (rule["applies"] | rule["requires"]).items():
            if type(value) is not facts.get(key):
                raise SystemExit(f"Unsupported report fact or value type: {key}")
    labels = {node["id"]: node["label"] for node in model["nodes"] if node["kind"] in {"field", "control"}}
    # Export the vocabulary of a candidate model. No registry activation or vote is implied.
    projection = jsonld(model, model["domain"], digest(model))
    vocabulary = {"@context": projection["@context"], "@graph": [
        entry for entry in projection["@graph"] if entry["@type"] in {"skos:ConceptScheme", "skos:Concept"}
    ]}
    concept_ids = {entry["@id"].rsplit(":", 1)[-1]: entry["@id"] for entry in vocabulary["@graph"]
                   if entry["@type"] == "skos:Concept"}
    concepts = {}
    for node in model["nodes"]:
        if node["kind"] == "concept":
            for alias in node.get("aliases", []):
                if alias.startswith("claim."):
                    if alias in concepts:
                        raise SystemExit(f"Ambiguous claim taxonomy alias: {alias}")
                    concepts[alias] = {"id": concept_ids[node["id"]], "label": node["label"]}
    bundle = {"labels": labels, "concepts": concepts, "modelSha256": digest(model), "deliverySha256": digest(delivery), "delivery": delivery}
    rendered = json.dumps(bundle, indent=2, ensure_ascii=False) + "\n"
    if args.write:
        TARGET.write_text(rendered, encoding="utf-8")
    elif TARGET.read_text(encoding="utf-8") != rendered:
        raise SystemExit("Ontology bundle differs from native OntoGraph output")
    if args.vocabulary:
        with args.vocabulary.open("x", encoding="utf-8") as stream:
            json.dump(vocabulary, stream, indent=2, ensure_ascii=False)
            stream.write("\n")
    print(json.dumps({"modelSha256": digest(model), "deliverySha256": digest(delivery),
                      "rules": len(delivery["rules"]), "validatedProbes": len(model["probes"])}))


if __name__ == "__main__":
    main()

"""Deterministic SYNTHETIC labelled papers. They only prove the harness runs; their scores say
nothing about real-world quality. Every paper_id starts with 'synthetic_'."""

from __future__ import annotations

import json
import random
from pathlib import Path

# subject -> chapter -> topic -> [(wording A, wording B)] (B is a rewording of A)
BANK: dict[str, dict[str, dict[str, list[tuple[str, str]]]]] = {
    "Physics": {
        "Electrostatics": {
            "Coulomb's law": [
                ("State Coulomb's law of force between two point charges.", "What does Coulomb's law say about the force between two point charges?"),
                ("Two charges of 3 microcoulomb are 2 cm apart in air. Calculate the force between them.", "Find the force between two 3 microcoulomb charges placed 2 cm apart in air."),
            ],
            "Gauss's law": [
                ("Derive the electric field of an infinitely long charged wire using Gauss's law.", "Using Gauss's law, obtain the field due to an infinite line of charge."),
                ("State Gauss's law in electrostatics.", "Write the statement of Gauss's law for electric flux."),
            ],
        },
        "Current Electricity": {
            "Ohm's law": [
                ("State Ohm's law and write its mathematical form.", "Write Ohm's law relating voltage, current and resistance."),
                ("A wire of resistance 10 ohm carries 2 A current. Find the potential difference across it.", "Find the voltage across a 10 ohm wire carrying a 2 A current."),
            ],
            "Kirchhoff's rules": [
                ("State Kirchhoff's junction rule and loop rule.", "What are Kirchhoff's current and voltage laws?"),
                ("Using Kirchhoff's rules find the current in each branch of the given network.", "Apply Kirchhoff's laws to determine the branch currents of the network shown."),
            ],
        },
    },
    "Chemistry": {
        "Solutions": {
            "Raoult's law": [
                ("State Raoult's law for solutions of volatile liquids.", "What is Raoult's law for a solution of two volatile liquids?"),
                ("Define an ideal solution and give one example.", "What is meant by an ideal solution? Give an example."),
            ],
            "Colligative properties": [
                ("Explain elevation of boiling point of a solution.", "Describe why the boiling point of a solution is elevated."),
                ("Calculate the molar mass of a solute from the depression in freezing point.", "Find the molar mass of a solute using the freezing point depression data."),
            ],
        },
        "Electrochemistry": {
            "Nernst equation": [
                ("Write the Nernst equation for a Daniell cell and explain the terms.", "Give the Nernst equation of the Daniell cell and explain each term."),
                ("Calculate the emf of the cell at 298 K using the Nernst equation.", "Using the Nernst equation, compute the cell emf at 298 K."),
            ],
            "Electrolysis": [
                ("State Faraday's laws of electrolysis.", "What are Faraday's two laws of electrolysis?"),
                ("How much charge is required to deposit 1 mole of copper from copper sulphate?", "Find the charge needed to deposit one mole of copper from copper sulphate solution."),
            ],
        },
    },
    "Mathematics": {
        "Calculus": {
            "Derivatives": [
                ("Find the derivative of sin x times cos x with respect to x.", "Differentiate sin x cos x with respect to x."),
                ("Prove that the derivative of x squared is 2x using first principles.", "Show from first principles that d by dx of x squared equals 2x."),
            ],
            "Integrals": [
                ("Evaluate the integral of x times e to the power x dx.", "Find the value of the integral of x e^x with respect to x."),
                ("Find the area under the curve y equals x squared between 0 and 3.", "Compute the area bounded by y equals x squared and the x axis from 0 to 3."),
            ],
        },
        "Probability": {
            "Bayes theorem": [
                ("State Bayes theorem and write its formula.", "Write the statement and formula of Bayes theorem."),
                ("A bag has 3 red and 2 black balls. Use Bayes theorem to find the probability the lost ball was red.", "Using Bayes theorem find the chance that the missing ball from a bag of 3 red and 2 black was red."),
            ],
            "Random variables": [
                ("Find the mean of a random variable that takes values 1, 2, 3 with equal probability.", "Compute the expected value of a random variable taking 1, 2 and 3 with equal chance."),
                ("Define a random variable and its probability distribution.", "What is a random variable? Define its probability distribution."),
            ],
        },
    },
}

MARKS = (1, 2, 3, 5)
DIFFICULTY = {1: "Easy", 2: "Easy", 3: "Medium", 5: "Hard"}


def _render(questions: list[dict], rng: random.Random) -> list[str]:
    """Paper text as a text layer would give it. ~8% of questions lose their number to mimic the
    layout failures real papers have, so the extraction score is not trivially 100%."""
    lines = ["CENTRAL BOARD SYNTHETIC EXAMINATION", "General instructions: all questions are compulsory.", "Section A"]
    for i, q in enumerate(questions, start=1):
        tag = f"[{q['marks']}]" if i % 2 else f"({q['marks']} marks)"
        if rng.random() < 0.08:
            lines.append(f"{q['text']} {tag}")  # unnumbered: the rules parser will merge it
        else:
            lines.append(f"{i}. {q['text']} {tag}")
        if i % 7 == 0:
            lines.append("Section B")
    return ["\n".join(lines[: len(lines) // 2]), "\n".join(lines[len(lines) // 2:])]


def make_paper(index: int, seed: int = 20240601) -> dict:
    rng = random.Random(seed + index)
    subject = list(BANK)[index % len(BANK)]
    chapters = BANK[subject]
    pool = [(ch, tp, pair) for ch, topics in chapters.items() for tp, pairs in topics.items() for pair in pairs]
    rng.shuffle(pool)
    chosen = pool[: rng.randint(6, 8)]
    questions: list[dict] = []
    for ch, tp, (a, _b) in chosen:
        marks = rng.choice(MARKS)
        questions.append({"text": a, "marks": marks, "chapter": ch, "topic": tp, "difficulty": DIFFICULTY[marks], "_pair": (a, _b)})
    pairs: list[list] = []
    # one reworded duplicate and one verbatim duplicate per paper
    ch, tp, (a, b) = chosen[0]
    questions.append({"text": b, "marks": questions[0]["marks"], "chapter": ch, "topic": tp, "difficulty": questions[0]["difficulty"], "_pair": (a, b)})
    pairs.append([0, len(questions) - 1, "reworded"])
    questions.append({**{k: v for k, v in questions[1].items()}})
    pairs.append([1, len(questions) - 1, "same"])
    for i in range(len(questions)):  # hard-ish negatives: neighbours with different topics
        j = (i + 2) % len(questions)
        if questions[i]["topic"] != questions[j]["topic"] and len(pairs) < 8:
            pairs.append([i, j, "different"])
    for q in questions:
        q.pop("_pair", None)
    for n, q in enumerate(questions, start=1):
        q["number"] = str(n)
    return {
        "paper_id": f"synthetic_{subject.lower()}_{index:02d}",
        "synthetic": True,
        "board": "CBSE" if index % 2 == 0 else "ICSE",
        "class_level": 12 if index % 3 else 10,
        "subject": subject,
        "pages": _render(questions, rng),
        "questions": questions,
        "duplicate_pairs": pairs,
    }


def make_papers(count: int = 20, seed: int = 20240601) -> list[dict]:
    return [make_paper(i, seed) for i in range(count)]


def write_papers(directory: str | Path, count: int = 20, seed: int = 20240601) -> list[Path]:
    root = Path(directory)
    root.mkdir(parents=True, exist_ok=True)
    out = []
    for paper in make_papers(count, seed):
        path = root / f"{paper['paper_id']}.json"
        path.write_text(json.dumps(paper, indent=2), encoding="utf-8")
        out.append(path)
    return out


if __name__ == "__main__":
    import sys

    target = sys.argv[1] if len(sys.argv) > 1 else "ai_engine/evaluation/fixtures/synthetic"
    print(f"wrote {len(write_papers(target))} synthetic papers to {target}")

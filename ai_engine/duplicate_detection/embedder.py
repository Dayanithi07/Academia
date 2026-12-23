"""384-d text embeddings that stay inside the lightweight worker budget.

Sentence Transformers is imported only when ``ACADEMIA_USE_TRANSFORMERS=1``.
The default hasher uses the standard library and matches ``Vector(384)``.
"""

from __future__ import annotations

import hashlib
import math
import os
import re

EMBEDDING_DIM = 384
_TOKEN = re.compile(r"[a-z0-9]+")


class TextEmbedder:
    """Embed question stems for duplicate detection."""

    def __init__(self, dim: int = EMBEDDING_DIM) -> None:
        self.dim = dim
        self._transformer: object | None = None

    def embed(self, text: str) -> list[float]:
        if os.getenv("ACADEMIA_USE_TRANSFORMERS") == "1":
            dense = self._sentence_transformer(text)
            if dense is not None:
                return dense
        return self._hash_embed(text)

    def _hash_embed(self, text: str) -> list[float]:
        vector = [0.0] * self.dim
        tokens = _TOKEN.findall(text.lower())
        if not tokens:
            return vector
        for token in tokens:
            digest = hashlib.blake2b(token.encode("utf-8"), digest_size=16).digest()
            bucket = int.from_bytes(digest[:4], "little") % self.dim
            sign = 1.0 if digest[4] % 2 == 0 else -1.0
            vector[bucket] += sign
        return _l2_normalize(vector)

    def _sentence_transformer(self, text: str) -> list[float] | None:
        try:
            if self._transformer is None:
                from sentence_transformers import SentenceTransformer

                self._transformer = SentenceTransformer("all-MiniLM-L6-v2")
            vector = self._transformer.encode(text, normalize_embeddings=True)  # type: ignore[attr-defined]
            values = [float(value) for value in vector]
        except Exception:
            return None
        if len(values) == self.dim:
            return values
        if len(values) > self.dim:
            return _l2_normalize(values[: self.dim])
        return _l2_normalize(values + [0.0] * (self.dim - len(values)))


def _l2_normalize(vector: list[float]) -> list[float]:
    norm = math.sqrt(sum(value * value for value in vector))
    if norm == 0.0:
        return vector
    return [value / norm for value in vector]

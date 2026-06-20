"""Base adapter for golden synthesis frameworks (DeepEval, future providers)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Sequence


@dataclass
class GoldenDraft:
    input: str
    expected_output: str
    context: list[str] = field(default_factory=list)
    source_file: str | None = None
    evaluation_criteria: list[str] = field(default_factory=list)


@dataclass
class SynthesisOptions:
    max_goldens_per_context: int = 2
    include_expected_output: bool = True
    source_files: list[str] | None = None


class BaseSynthesisAdapter(ABC):
    framework_id: str = "base"

    @abstractmethod
    def synthesize_from_contexts(
        self,
        contexts: Sequence[Sequence[str]],
        *,
        options: SynthesisOptions | None = None,
    ) -> list[GoldenDraft]:
        raise NotImplementedError

    def is_available(self) -> bool:
        return True

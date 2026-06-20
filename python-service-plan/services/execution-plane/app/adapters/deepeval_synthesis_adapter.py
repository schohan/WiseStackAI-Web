"""DeepEval Synthesizer adapter — optional when deepeval is installed."""

from __future__ import annotations

import importlib.util
from typing import Sequence

from .base_synthesis_adapter import BaseSynthesisAdapter, GoldenDraft, SynthesisOptions


class DeepEvalSynthesisAdapter(BaseSynthesisAdapter):
    framework_id = "deepeval"

    def is_available(self) -> bool:
        return importlib.util.find_spec("deepeval") is not None

    def synthesize_from_contexts(
        self,
        contexts: Sequence[Sequence[str]],
        *,
        options: SynthesisOptions | None = None,
    ) -> list[GoldenDraft]:
        if not self.is_available():
            raise RuntimeError("deepeval is not installed")

        from deepeval.synthesizer import Synthesizer  # type: ignore

        opts = options or SynthesisOptions()
        synthesizer = Synthesizer()
        goldens = synthesizer.generate_goldens_from_contexts(
            contexts=[list(c) for c in contexts],
            max_goldens_per_context=opts.max_goldens_per_context,
            include_expected_output=opts.include_expected_output,
            source_files=opts.source_files,
        )

        drafts: list[GoldenDraft] = []
        for i, golden in enumerate(goldens):
            source = opts.source_files[i] if opts.source_files and i < len(opts.source_files) else None
            drafts.append(
                GoldenDraft(
                    input=getattr(golden, "input", ""),
                    expected_output=getattr(golden, "expected_output", "") or "",
                    context=list(contexts[i % len(contexts)]) if contexts else [],
                    source_file=source,
                )
            )
        return drafts

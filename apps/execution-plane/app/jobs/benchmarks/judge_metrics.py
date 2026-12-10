"""LLM-judge scores: RAG claims and rubric criteria. One prompt template, structured verdicts."""

from __future__ import annotations

import json
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, Protocol

from app.contracts.schemas import ModelMeta
from app.jobs.benchmarks.citations import cited_sentences
from app.jobs.benchmarks.dataset_normalizer import (
    NormalizedRecord,
    retrieved_context_texts,
    user_query_text,
)

PROMPT_TEMPLATE_ID = "rag-claim-v1"
JUDGE_METRIC_IDS = frozenset(
    {
        "faithfulness",
        "factual_correctness",
        "answer_relevancy",
        "contextual_precision",
        "contextual_recall",
        "contextual_relevancy",
        "citation_accuracy",
        "rubric_score",
    }
)
RETRIEVER_METRIC_IDS = frozenset(
    {
        "contextual_precision",
        "contextual_recall",
        "contextual_relevancy",
    }
)


@dataclass(frozen=True)
class JudgeCompletion:
    text: str
    token_count: int


class JudgeCaller(Protocol):
    async def complete_text(self, *, system: str, user: str) -> JudgeCompletion: ...


def passages_for(record: NormalizedRecord) -> tuple[str, ...]:
    observed = retrieved_context_texts(record) or list(record.observed_contexts)
    presented = list(record.context) if record.kind == "rag" else []
    return tuple(observed or presented or record.reference_contexts)


def presented_chunks(record: NormalizedRecord) -> list[str]:
    """The chunks the model was shown, in the numbered order it saw them."""
    return retrieved_context_texts(record) or list(record.context)


def _parse_object(text: str) -> dict[str, Any]:
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("judge response was not JSON")
    parsed = json.loads(text[start : end + 1])
    if not isinstance(parsed, dict):
        raise TypeError("judge response was not an object")
    return parsed


def _claims_from(parsed: dict[str, Any]) -> list[str]:
    raw = parsed.get("claims")
    if not isinstance(raw, list):
        raise TypeError("judge claims missing")
    return [item.strip() for item in raw if isinstance(item, str) and item.strip()]


def _verdicts_from(parsed: dict[str, Any], expected: int) -> list[dict[str, Any]]:
    raw = parsed.get("verdicts")
    if not isinstance(raw, list) or len(raw) != expected:
        raise ValueError("judge verdicts did not match the claims")
    verdicts: list[dict[str, Any]] = []
    for row in raw:
        if not isinstance(row, dict) or not isinstance(row.get("supported"), bool):
            raise TypeError("judge verdict missing supported")
        verdicts.append(row)
    return verdicts


def _f1(precision: float, recall: float) -> float:
    if precision + recall == 0:
        return 0.0
    return round(2 * precision * recall / (precision + recall), 4)


def _contextual_precision(flags: list[bool]) -> float:
    relevant = 0
    weighted = 0.0
    for index, flag in enumerate(flags, start=1):
        if not flag:
            continue
        relevant += 1
        weighted += relevant / index
    if relevant == 0:
        return 0.0
    return round(weighted / relevant, 4)


class InferenceJudge:
    """One catalog model, called through InferenceClient.complete."""

    def __init__(self, inference: Any, judge: dict[str, Any]) -> None:
        model_id = str(judge.get("model_id") or "")
        self._inference = inference
        self._model = ModelMeta(
            model_id=model_id,
            display_name=str(judge.get("display_name") or model_id),
            provider_id=str(judge.get("provider_id") or "judge"),
            api_base_url=(
                judge.get("api_base_url") if isinstance(judge.get("api_base_url"), str) else None
            ),
            api_key=judge.get("api_key") if isinstance(judge.get("api_key"), str) else None,
            adapter=judge.get("adapter") if isinstance(judge.get("adapter"), str) else None,
            inference_id=(
                judge.get("inference_id") if isinstance(judge.get("inference_id"), str) else None
            ),
            provider_slug=(
                judge.get("provider_slug") if isinstance(judge.get("provider_slug"), str) else None
            ),
            hosting_only=[host for host in judge.get("hosting_only") or [] if isinstance(host, str)]
            or None,
        )
        raw_temperature = judge.get("temperature")
        self._temperature = (
            float(raw_temperature) if isinstance(raw_temperature, (int, float)) else 0.0
        )
        template = judge.get("prompt_template_id")
        self.template_id = (
            template if isinstance(template, str) and template else PROMPT_TEMPLATE_ID
        )

    async def complete_text(self, *, system: str, user: str) -> JudgeCompletion:
        complete = getattr(self._inference, "complete", None)
        if not callable(complete):
            raise TypeError("judge client cannot complete a prompt")
        response = await complete(
            inference_id=self._model.inference_id,
            adapter=self._model.adapter,
            api_key=self._model.api_key,
            api_base_url=self._model.api_base_url,
            provider_slug=self._model.provider_slug,
            prompt=f"{system}\n\n{user}",
            context=None,
            display_name=self._model.display_name,
            temperature=self._temperature,
            hosting_only=self._model.hosting_only,
        )
        return JudgeCompletion(
            text=response.text, token_count=int(getattr(response, "token_count", 0) or 0)
        )


async def _extract_claims(
    caller: JudgeCaller, text: str, template_id: str
) -> tuple[list[str], int]:
    system = (
        f"Template {template_id}. Extract atomic factual claims from the user text. "
        'Return JSON {"claims": ["..."]} and nothing else.'
    )
    response = await caller.complete_text(system=system, user=text)
    return _claims_from(_parse_object(response.text)), response.token_count


async def _judge_verdicts(
    caller: JudgeCaller,
    claims: list[str],
    evidence_text: str,
    template_id: str,
) -> tuple[list[dict[str, Any]], int]:
    system = (
        f"Template {template_id}. Decide whether each claim is supported by the evidence. "
        "Use only the evidence. Do not use outside knowledge. "
        'Return JSON {"verdicts": [{"claim": "...", "supported": true, "reason": "..."}]} '
        "with one item per claim, in the same order."
    )
    user = json.dumps({"claims": claims, "evidence": evidence_text})
    response = await caller.complete_text(system=system, user=user)
    return _verdicts_from(_parse_object(response.text), len(claims)), response.token_count


def _criterion_verdicts(parsed: dict[str, Any], expected: int) -> list[dict[str, Any]]:
    raw = parsed.get("verdicts")
    if not isinstance(raw, list) or len(raw) != expected:
        raise ValueError("judge verdicts did not match the criteria")
    verdicts: list[dict[str, Any]] = []
    for row in raw:
        if not isinstance(row, dict) or not isinstance(row.get("met"), bool):
            raise TypeError("judge verdict missing met")
        verdicts.append(row)
    return verdicts


def _not_scored(reason: str) -> dict[str, str]:
    return {"verdict": "not_scored", "reason": reason}


async def score_judge_metrics(
    *,
    record: NormalizedRecord,
    actual_output: str,
    metrics: list[str],
    caller: JudgeCaller,
    shared_passages: bool,
    template_id: str = PROMPT_TEMPLATE_ID,
    criteria: Sequence[str] = (),
) -> tuple[dict[str, float], dict[str, Any], int]:
    """Judge scores for one case. `criteria` are the dataset's own, checked on every case."""
    requested = [metric for metric in metrics if metric in JUDGE_METRIC_IDS]
    scores: dict[str, float] = {}
    evidence: dict[str, Any] = {"prompt_template_id": template_id, "metrics": {}}
    tokens = 0
    if not requested:
        return scores, evidence, tokens

    passages = list(passages_for(record))
    question = user_query_text(record)
    reference = record.reference or ""
    metric_evidence: dict[str, Any] = evidence["metrics"]

    if "faithfulness" in requested:
        if not actual_output.strip() or not passages:
            metric_evidence["faithfulness"] = _not_scored("missing answer or passages")
        else:
            claims, used = await _extract_claims(caller, actual_output, template_id)
            tokens += used
            if not claims:
                scores["faithfulness"] = 1.0
                metric_evidence["faithfulness"] = {"verdicts": [], "score": 1.0}
            else:
                verdicts, used = await _judge_verdicts(
                    caller, claims, "\n\n".join(passages), template_id
                )
                tokens += used
                supported = sum(1 for row in verdicts if row["supported"])
                score = round(supported / len(verdicts), 4)
                scores["faithfulness"] = score
                metric_evidence["faithfulness"] = {"verdicts": verdicts, "score": score}

    if "factual_correctness" in requested:
        if not actual_output.strip() or not reference.strip():
            metric_evidence["factual_correctness"] = _not_scored("missing answer or reference")
        else:
            answer_claims, used = await _extract_claims(caller, actual_output, template_id)
            tokens += used
            reference_claims, used = await _extract_claims(caller, reference, template_id)
            tokens += used
            if not answer_claims and not reference_claims:
                scores["factual_correctness"] = 1.0
                metric_evidence["factual_correctness"] = {"score": 1.0, "verdicts": []}
            else:
                answer_verdicts: list[dict[str, Any]] = []
                reference_verdicts: list[dict[str, Any]] = []
                if answer_claims:
                    answer_verdicts, used = await _judge_verdicts(
                        caller, answer_claims, reference, template_id
                    )
                    tokens += used
                if reference_claims:
                    reference_verdicts, used = await _judge_verdicts(
                        caller, reference_claims, actual_output, template_id
                    )
                    tokens += used
                precision = (
                    sum(1 for row in answer_verdicts if row["supported"]) / len(answer_verdicts)
                    if answer_verdicts
                    else 0.0
                )
                recall = (
                    sum(1 for row in reference_verdicts if row["supported"])
                    / len(reference_verdicts)
                    if reference_verdicts
                    else 0.0
                )
                score = _f1(precision, recall)
                scores["factual_correctness"] = score
                metric_evidence["factual_correctness"] = {
                    "score": score,
                    "precision": round(precision, 4),
                    "recall": round(recall, 4),
                    "answer_verdicts": answer_verdicts,
                    "reference_verdicts": reference_verdicts,
                }

    if "answer_relevancy" in requested:
        if not question.strip() or not actual_output.strip():
            metric_evidence["answer_relevancy"] = _not_scored("missing question or answer")
        else:
            system = (
                f"Template {template_id}. Decide whether the answer addresses the question. "
                "Use only the question and the answer. "
                'Return JSON {"relevant": true, "reason": "..."} and nothing else.'
            )
            user = json.dumps({"question": question, "answer": actual_output})
            response = await caller.complete_text(system=system, user=user)
            tokens += response.token_count
            parsed = _parse_object(response.text)
            if not isinstance(parsed.get("relevant"), bool):
                raise ValueError("judge relevancy missing relevant")
            score = 1.0 if parsed["relevant"] else 0.0
            scores["answer_relevancy"] = score
            metric_evidence["answer_relevancy"] = {
                "score": score,
                "relevant": parsed["relevant"],
                "reason": parsed.get("reason"),
            }

    if "citation_accuracy" in requested:
        cited = cited_sentences(actual_output)
        chunks = presented_chunks(record)
        if not cited:
            # Only answers to prompts that ask for citations are scored.
            metric_evidence["citation_accuracy"] = _not_scored("answer cites no chunks")
        elif not chunks:
            metric_evidence["citation_accuracy"] = _not_scored("missing chunks")
        else:
            items = [
                {
                    "sentence": row.sentence,
                    "cited_passages": [chunks[n - 1] for n in row.chunks if 1 <= n <= len(chunks)],
                }
                for row in cited
            ]
            # A citation to a chunk that does not exist cannot support anything.
            to_judge = [item for item in items if item["cited_passages"]]
            verdicts: list[dict[str, Any]] = []
            if to_judge:
                system = (
                    f"Template {template_id}. For each sentence, decide whether its cited passages "
                    "support it. Use only the cited passages. "
                    'Return JSON {"verdicts": [{"sentence": "...", "supported": true, "reason": "..."}]} '
                    "with one item per sentence, in the same order."
                )
                response = await caller.complete_text(
                    system=system, user=json.dumps({"sentences": to_judge})
                )
                tokens += response.token_count
                verdicts = _verdicts_from(_parse_object(response.text), len(to_judge))
            supported = sum(1 for row in verdicts if row["supported"])
            score = round(supported / len(items), 4)
            scores["citation_accuracy"] = score
            metric_evidence["citation_accuracy"] = {
                "score": score,
                "cited_sentences": len(items),
                "invalid_citations": len(items) - len(to_judge),
                "verdicts": verdicts,
            }

    if "rubric_score" in requested:
        # The dataset's criteria apply to every case; a case's own come after them.
        rubric = list(dict.fromkeys([*criteria, *record.rubric]))
        if not rubric:
            metric_evidence["rubric_score"] = _not_scored("no criteria")
        elif not actual_output.strip():
            metric_evidence["rubric_score"] = _not_scored("missing answer")
        else:
            system = (
                f"Template {template_id}. Decide whether the answer meets each criterion. "
                "Judge only what the answer itself says. A criterion it does not clearly meet is not met. "
                'Return JSON {"verdicts": [{"criterion": "...", "met": true, "reason": "..."}]} '
                "with one item per criterion, in the same order."
            )
            user = json.dumps({"question": question, "answer": actual_output, "criteria": rubric})
            response = await caller.complete_text(system=system, user=user)
            tokens += response.token_count
            verdicts = _criterion_verdicts(_parse_object(response.text), len(rubric))
            met = sum(1 for row in verdicts if row["met"])
            score = round(met / len(rubric), 4)
            scores["rubric_score"] = score
            metric_evidence["rubric_score"] = {
                "score": score,
                "met": met,
                "criteria": len(rubric),
                "verdicts": verdicts,
            }

    retriever = [metric for metric in requested if metric in RETRIEVER_METRIC_IDS]
    if retriever and shared_passages:
        for metric in retriever:
            metric_evidence[metric] = _not_scored("passages are shared across candidates")
    elif retriever and not passages:
        for metric in retriever:
            metric_evidence[metric] = _not_scored("missing passages")
    elif retriever:
        passage_flags: list[bool] = []
        if "contextual_precision" in retriever or "contextual_relevancy" in retriever:
            if not question.strip():
                for metric in ("contextual_precision", "contextual_relevancy"):
                    if metric in retriever:
                        metric_evidence[metric] = _not_scored("missing question")
            else:
                system = (
                    f"Template {template_id}. Decide whether each passage is relevant to the question."
                    "Use only the question and the passages. "
                    'Return JSON {"verdicts": [{"passage": 0, "relevant": true, "reason": "..."}]} '
                    "with one item per passage, in order."
                )
                user = json.dumps({"question": question, "passages": passages})
                response = await caller.complete_text(system=system, user=user)
                tokens += response.token_count
                parsed = _parse_object(response.text)
                rows = parsed.get("verdicts")
                if not isinstance(rows, list) or len(rows) != len(passages):
                    raise ValueError("judge passage verdicts did not match the passages")
                stored = []
                for row in rows:
                    if not isinstance(row, dict) or not isinstance(row.get("relevant"), bool):
                        raise TypeError("judge passage verdict missing relevant")
                    passage_flags.append(row["relevant"])
                    stored.append(row)
                if "contextual_relevancy" in retriever:
                    score = round(sum(1 for flag in passage_flags if flag) / len(passage_flags), 4)
                    scores["contextual_relevancy"] = score
                    metric_evidence["contextual_relevancy"] = {"verdicts": stored, "score": score}
                if "contextual_precision" in retriever:
                    score = _contextual_precision(passage_flags)
                    scores["contextual_precision"] = score
                    metric_evidence["contextual_precision"] = {"verdicts": stored, "score": score}
        if "contextual_recall" in retriever:
            if not reference.strip():
                metric_evidence["contextual_recall"] = _not_scored("missing reference")
            else:
                claims, used = await _extract_claims(caller, reference, template_id)
                tokens += used
                if not claims:
                    scores["contextual_recall"] = 1.0
                    metric_evidence["contextual_recall"] = {"verdicts": [], "score": 1.0}
                else:
                    verdicts, used = await _judge_verdicts(
                        caller, claims, "\n\n".join(passages), template_id
                    )
                    tokens += used
                    supported = sum(1 for row in verdicts if row["supported"])
                    score = round(supported / len(verdicts), 4)
                    scores["contextual_recall"] = score
                    metric_evidence["contextual_recall"] = {"verdicts": verdicts, "score": score}

    return scores, evidence, tokens

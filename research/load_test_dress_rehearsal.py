#!/usr/bin/env python3
"""
load_test_dress_rehearsal.py — Ngày 28: Diễn tập toàn hệ thống
================================================================

Mô phỏng 10 tài khoản đồng thời đi qua toàn bộ flow RCT:
  1. GET  /pretest/items
  2. POST /pretest/score     → submissionId
  3. POST /enrol             → participantToken
  4. GET  /words             → danh sách từ
  5. POST /review   × 20 từ (mỗi từ 1 retrieval attempt)
  6. GET  /posttest/items
  7. POST /posttest/submit

Kiểm tra:
  - 0 lỗi HTTP
  - Tất cả review log ghi đủ (không mất dòng)
  - Không timeout (mỗi request < 10s)
  - Chi phí thời gian tổng và p95/p99

Cách chạy:
  python research/load_test_dress_rehearsal.py --base-url http://localhost:3000 --concurrency 10
  python research/load_test_dress_rehearsal.py --base-url https://your-deploy.vercel.app --concurrency 5

Yêu cầu:
  pip install aiohttp  (Python 3.10+)

⚠️  Script tạo tài khoản test thật trong DB → chỉ chạy trên staging/test environment.
    Participant codes: T0001–T0010 (prefix "T" = test, tránh conflict với "P" thật).
"""

import argparse
import asyncio
import hashlib
import json
import random
import string
import sys
import time
from dataclasses import dataclass, field
from typing import Optional
from uuid import uuid4

try:
    import aiohttp
except ImportError:
    print("❌ Cần cài aiohttp: pip install aiohttp --break-system-packages")
    sys.exit(1)


# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

CONSENT_DOC_HASH = hashlib.sha256(b"test-consent-doc-v1").hexdigest()
CEFR_LEVELS = ["A2", "B1", "B2"]
RETRIEVAL_TYPES = [0, 1, 2, 3]
REQUEST_TIMEOUT = aiohttp.ClientTimeout(total=30)


@dataclass
class RequestLog:
    """Log mỗi request để phân tích sau."""
    participant: str
    step: str
    method: str
    url: str
    status: int
    elapsed_ms: float
    ok: bool
    error: Optional[str] = None


@dataclass
class ParticipantResult:
    """Kết quả tổng hợp cho 1 participant."""
    code: str
    token: Optional[str] = None
    enrol_arm: Optional[str] = None
    words_count: int = 0
    reviews_sent: int = 0
    reviews_ok: int = 0
    posttest_score: Optional[dict] = None
    requests: list = field(default_factory=list)
    errors: list = field(default_factory=list)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def make_participant_code(i: int) -> str:
    """T0001–T0010 — prefix T = test."""
    return f"T{i:04d}"


def fake_pretest_answers(items: list) -> dict:
    """Trả lời ngẫu nhiên pretest — chỉ cần format đúng."""
    return {item["id"]: random.randint(0, 3) for item in items}


def fake_review_body(word: dict, session_id: str, weights_version: str = "default") -> dict:
    """Tạo body cho POST /review."""
    d = random.choice(RETRIEVAL_TYPES)
    return {
        "clientEventId": str(uuid4()),
        "sessionId": session_id,
        "vocabularyId": word["id"],
        "word": word["word"],
        "retrievalType": d,
        "featureVector": [random.random() for _ in range(6)],
        "servedWeightsVersion": weights_version,
        "scheduledAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "servedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "elapsedMs": random.randint(2000, 15000),
        "recall": random.choice([0, 1]),
        "responseTimeMs": random.randint(1000, 12000),
        "quality": random.randint(1, 5),
    }


def fake_posttest_answers(words: list) -> dict:
    """Tạo answers object cho posttest submit — simplified."""
    answers = {}
    # Section 1: recall (MCQ) — pick random index 0–3 for each word
    for w in words[:20]:
        answers[w["id"]] = {
            "section": "recall",
            "picked": random.randint(0, 3),
        }
    # Section 2: cloze — type a random word
    for w in words[20:40]:
        answers[w["id"]] = {
            "section": "cloze",
            "typed": w.get("word", "test"),
        }
    # Section 3: context transfer — write a sentence
    for w in words[40:60]:
        answers[w["id"]] = {
            "section": "contextTransfer",
            "typed": f"This is a test sentence using {w.get('word', 'the word')} in context.",
        }
    return answers


# ---------------------------------------------------------------------------
# Core flow for one participant
# ---------------------------------------------------------------------------

async def run_participant(
    session: aiohttp.ClientSession,
    base_url: str,
    participant_idx: int,
    delay_between_reviews_ms: int = 500,
) -> ParticipantResult:
    """Chạy full flow cho 1 participant."""

    code = make_participant_code(participant_idx)
    result = ParticipantResult(code=code)
    api = base_url.rstrip("/") + "/api/research"

    async def do_request(step: str, method: str, url: str, **kwargs) -> Optional[dict]:
        """Wrapper log + error handling."""
        t0 = time.monotonic()
        log = RequestLog(
            participant=code, step=step, method=method, url=url,
            status=0, elapsed_ms=0, ok=False,
        )
        try:
            async with session.request(method, url, **kwargs) as resp:
                log.status = resp.status
                log.elapsed_ms = (time.monotonic() - t0) * 1000
                body = await resp.json()
                log.ok = resp.status < 400
                if not log.ok:
                    log.error = body.get("message", str(body))
                    result.errors.append(f"[{step}] {resp.status}: {log.error}")
                result.requests.append(log)
                return body if log.ok else None
        except Exception as e:
            log.elapsed_ms = (time.monotonic() - t0) * 1000
            log.error = str(e)
            result.errors.append(f"[{step}] Exception: {e}")
            result.requests.append(log)
            return None

    # === Step 1: GET pretest items ===
    items_resp = await do_request("pretest/items", "GET", f"{api}/pretest/items")
    if not items_resp:
        return result

    pretest_items = items_resp.get("items", [])

    # === Step 2: POST pretest score ===
    answers = fake_pretest_answers(pretest_items)
    score_resp = await do_request("pretest/score", "POST", f"{api}/pretest/score", json={
        "answers": answers,
        "completedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    })
    if not score_resp:
        return result

    submission_id = score_resp.get("submissionId", "")
    cefr_level = score_resp.get("cefrLevel", "B1")

    # === Step 3: POST enrol ===
    enrol_resp = await do_request("enrol", "POST", f"{api}/enrol", json={
        "participantCode": code,
        "cefrLevel": cefr_level,
        "consentSignedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "consentDocHash": CONSENT_DOC_HASH,
        "pretestSubmissionId": submission_id,
        "pretestCompletedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    })
    if not enrol_resp:
        return result

    token = enrol_resp.get("token", "")
    result.token = token
    result.enrol_arm = enrol_resp.get("condition", enrol_resp.get("arm", "unknown"))
    auth_headers = {"Authorization": f"Bearer {token}"}

    # === Step 4: GET words ===
    words_resp = await do_request("words", "GET", f"{api}/words", headers=auth_headers)
    if not words_resp:
        return result

    words = words_resp.get("words", [])
    result.words_count = len(words)

    # === Step 5: POST review × 20 words ===
    session_id = str(uuid4())
    review_words = words[:20] if len(words) >= 20 else words

    for i, word in enumerate(review_words):
        body = fake_review_body(word, session_id)
        resp = await do_request(
            f"review/{i+1}",
            "POST",
            f"{api}/review",
            json=body,
            headers=auth_headers,
        )
        result.reviews_sent += 1
        if resp:
            result.reviews_ok += 1

        # Simulate human think time
        if delay_between_reviews_ms > 0:
            await asyncio.sleep(delay_between_reviews_ms / 1000)

    # === Step 6: GET posttest items ===
    posttest_resp = await do_request(
        "posttest/items", "GET",
        f"{api}/posttest/items?form=immediate",
        headers=auth_headers,
    )

    # === Step 7: POST posttest submit ===
    posttest_answers = fake_posttest_answers(words)
    submit_resp = await do_request(
        "posttest/submit", "POST",
        f"{api}/posttest/submit",
        json={
            "testType": "posttest_immediate",
            "answers": posttest_answers,
            "administeredAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        },
        headers=auth_headers,
    )
    if submit_resp:
        result.posttest_score = submit_resp.get("scores")

    return result


# ---------------------------------------------------------------------------
# Orchestrator
# ---------------------------------------------------------------------------

async def run_load_test(base_url: str, concurrency: int, delay_ms: int):
    """Chạy N participant đồng thời."""

    print(f"\n{'='*60}")
    print(f"  DRESS REHEARSAL — Ngày 28")
    print(f"  Base URL:    {base_url}")
    print(f"  Concurrency: {concurrency}")
    print(f"  Review delay: {delay_ms}ms giữa mỗi từ")
    print(f"{'='*60}\n")

    t0 = time.monotonic()

    connector = aiohttp.TCPConnector(limit=concurrency * 2)
    async with aiohttp.ClientSession(timeout=REQUEST_TIMEOUT, connector=connector) as session:
        tasks = [
            run_participant(session, base_url, i + 1, delay_ms)
            for i in range(concurrency)
        ]
        results = await asyncio.gather(*tasks, return_exceptions=True)

    total_time = time.monotonic() - t0

    # === Report ===
    print(f"\n{'='*60}")
    print(f"  KẾT QUẢ TỔNG HỢP")
    print(f"{'='*60}\n")

    all_requests: list[RequestLog] = []
    total_errors = 0
    total_reviews_sent = 0
    total_reviews_ok = 0

    for r in results:
        if isinstance(r, Exception):
            print(f"  ❌ Exception: {r}")
            total_errors += 1
            continue

        p: ParticipantResult = r
        status = "✅" if not p.errors else "⚠️"
        arm = p.enrol_arm or "—"
        print(
            f"  {status} {p.code}: arm={arm}, "
            f"words={p.words_count}, "
            f"reviews={p.reviews_ok}/{p.reviews_sent}, "
            f"errors={len(p.errors)}"
        )
        if p.errors:
            for e in p.errors[:3]:
                print(f"       → {e}")
            if len(p.errors) > 3:
                print(f"       … +{len(p.errors)-3} more")

        all_requests.extend(p.requests)
        total_errors += len(p.errors)
        total_reviews_sent += p.reviews_sent
        total_reviews_ok += p.reviews_ok

    # Latency stats
    latencies = [r.elapsed_ms for r in all_requests if r.ok]
    error_requests = [r for r in all_requests if not r.ok]

    print(f"\n--- Thống kê ---")
    print(f"  Tổng thời gian:     {total_time:.1f}s")
    print(f"  Tổng requests:      {len(all_requests)}")
    print(f"  Thành công:         {len(latencies)}")
    print(f"  Lỗi:               {len(error_requests)}")
    print(f"  Reviews ghi OK:    {total_reviews_ok}/{total_reviews_sent}")

    if latencies:
        latencies.sort()
        print(f"\n  Latency (ms):")
        print(f"    min:  {latencies[0]:.0f}")
        print(f"    p50:  {latencies[len(latencies)//2]:.0f}")
        print(f"    p95:  {latencies[int(len(latencies)*0.95)]:.0f}")
        print(f"    p99:  {latencies[int(len(latencies)*0.99)]:.0f}")
        print(f"    max:  {latencies[-1]:.0f}")
        print(f"    mean: {sum(latencies)/len(latencies):.0f}")

    # Step-level breakdown
    step_latencies: dict[str, list[float]] = {}
    for r in all_requests:
        step = r.step.split("/")[0] if "/" in r.step else r.step
        step_latencies.setdefault(step, []).append(r.elapsed_ms)

    print(f"\n  Latency theo step (ms, mean / p95):")
    for step in ["pretest", "enrol", "words", "review", "posttest"]:
        vals = step_latencies.get(step, [])
        if vals:
            vals.sort()
            mean = sum(vals) / len(vals)
            p95 = vals[int(len(vals) * 0.95)] if len(vals) > 1 else vals[0]
            print(f"    {step:20s}  mean={mean:6.0f}  p95={p95:6.0f}  n={len(vals)}")

    # Slow requests (>5s)
    slow = [r for r in all_requests if r.elapsed_ms > 5000]
    if slow:
        print(f"\n  ⚠️  {len(slow)} request(s) > 5s:")
        for r in slow[:5]:
            print(f"    {r.participant} {r.step}: {r.elapsed_ms:.0f}ms ({r.status})")

    # Final verdict
    print(f"\n{'='*60}")
    if total_errors == 0 and total_reviews_ok == total_reviews_sent:
        print("  ✅ PASS — 0 lỗi, tất cả review log ghi đủ")
    else:
        print(f"  ❌ FAIL — {total_errors} lỗi, {total_reviews_sent - total_reviews_ok} review mất")
    print(f"{'='*60}\n")

    # Return exit code
    return 0 if total_errors == 0 else 1


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(
        description="Dress rehearsal load test — Ngày 28 DART-RCT"
    )
    parser.add_argument(
        "--base-url", "-u",
        default="http://localhost:3000",
        help="Base URL của Next.js app (default: http://localhost:3000)",
    )
    parser.add_argument(
        "--concurrency", "-c",
        type=int, default=10,
        help="Số participant đồng thời (default: 10)",
    )
    parser.add_argument(
        "--delay", "-d",
        type=int, default=500,
        help="Delay giữa mỗi review request (ms, default: 500 — mô phỏng human pace)",
    )
    args = parser.parse_args()

    exit_code = asyncio.run(run_load_test(args.base_url, args.concurrency, args.delay))
    sys.exit(exit_code)


if __name__ == "__main__":
    main()

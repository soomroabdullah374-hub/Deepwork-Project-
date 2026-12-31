"""The AI that writes Fin's words: Grok (xAI) or Claude (Anthropic).

  Calls in the phone app    Grok, or Claude when there is no Grok key
  Typed chat                Claude, or Grok when there is no Claude key
  Notes after a call        the same as typed chat
  Calls on the phone line   Claude only (fin_voice.py)

So one of the two keys is enough for the app and the website. A conversation is kept in a form of our own and turned
into what each provider expects when it is sent:

  {"role": "user", "text": "...", "notes": ["..."]}          what the caller said; notes come from the studio's own system
  {"role": "assistant", "text": "...", "calls": [Use], "raw": ...}
  {"role": "tools", "results": [(Use, "what the tool said", failed?)]}
"""
import json
import logging
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

import anthropic
import httpx

from ..config import get_settings

log = logging.getLogger("deepwork.llm")


class LLMError(Exception):
    """The AI could not be reached, or refused the request."""


@dataclass
class Use:
    """The model wants a tool to be run. `args` is None when what it wrote was not valid JSON."""
    id: str
    name: str
    args: dict | None
    written: str = "{}"


@dataclass
class Reply:
    text: str
    calls: list[Use] = field(default_factory=list)
    refused: bool = False
    cut: bool = False          # it ran into the length limit
    raw: Any = None            # Claude's own blocks, which have to go back to Claude unchanged


def for_calls() -> str:
    s = get_settings()
    return "grok" if s.xai_api_key else "claude" if s.anthropic_api_key else ""


def for_chat() -> str:
    s = get_settings()
    return "claude" if s.anthropic_api_key else "grok" if s.xai_api_key else ""


def problem(schema: dict, value: Any, at: str = "") -> str:
    """What is wrong with the values a model wrote for a tool, in words it can act on. Empty when they fit the schema."""
    kind = schema.get("type")
    if kind == "object":
        if not isinstance(value, dict):
            return f"{at or 'the input'} must be an object"
        for k in schema.get("required", []):
            if k not in value:
                return f"{(at + '.' if at else '') + k} is missing"
        for k, v in value.items():
            if k in schema.get("properties", {}):
                bad = problem(schema["properties"][k], v, (at + "." if at else "") + k)
                if bad:
                    return bad
    elif kind == "array":
        if not isinstance(value, list):
            return f"{at} must be a list"
        for i, v in enumerate(value):
            bad = problem(schema.get("items", {}), v, f"{at}[{i}]")
            if bad:
                return bad
    elif kind == "string" and not isinstance(value, str):
        return f"{at} must be text"
    elif kind == "integer" and (not isinstance(value, int) or isinstance(value, bool)):
        return f"{at} must be a whole number"
    if "enum" in schema and value not in schema["enum"]:
        return f"{at} must be one of: {', '.join(map(str, schema['enum']))}"
    return ""


# ---------------------------------------------------------------- one reply in a call, as it is written

async def stream(provider: str, system: str, messages: list[dict], tools: list[dict], on_text: Callable[[str], Awaitable[None]],
                 key: str = "") -> Reply:
    """The next reply. `on_text` gets the words as they are written, so they can be spoken straight away. `key` is the same
    for a whole call, which lets Grok reuse what it has already read."""
    if provider == "grok":
        return await _grok_stream(system, messages, tools, on_text, key)
    if provider == "claude":
        return await _claude_stream(system, messages, tools, on_text)
    raise LLMError("There is no AI key.")


_http: httpx.AsyncClient | None = None


def http() -> httpx.AsyncClient:
    """One client for the whole server, so requests reuse open connections."""
    global _http
    if _http is None or _http.is_closed:
        _http = httpx.AsyncClient(timeout=httpx.Timeout(30, connect=6), limits=httpx.Limits(max_keepalive_connections=20, keepalive_expiry=60))
    return _http


def _url() -> str:
    return get_settings().xai_url.rstrip("/") + "/chat/completions"


def _headers(key: str = "") -> dict:
    out = {"Authorization": f"Bearer {get_settings().xai_api_key}"}
    if key:
        out["x-grok-conv-id"] = key
    return out


def _grok_body(system: str, messages: list[dict], **more) -> dict:
    s = get_settings()
    out: list[dict] = [{"role": "system", "content": system}]
    for m in messages:
        if m["role"] == "user":
            notes = m.get("notes") or []
            before = "<from_the_studio>\n" + "\n".join(notes) + "\n</from_the_studio>\n" if notes else ""
            out.append({"role": "user", "content": before + m["text"]})
        elif m["role"] == "assistant":
            row: dict = {"role": "assistant", "content": m["text"] or None}
            if m.get("calls"):
                row["tool_calls"] = [{"id": u.id, "type": "function", "function": {"name": u.name, "arguments": u.written}} for u in m["calls"]]
            out.append(row)
        else:
            out += [{"role": "tool", "tool_call_id": u.id, "content": text} for u, text, _ in m["results"]]
    body = {"model": s.xai_model, "messages": out} | more
    if s.xai_reasoning and s.xai_model not in _plain:
        body["reasoning_effort"] = s.xai_reasoning
    return body


_plain: set[str] = set()


def _without_reasoning(r: httpx.Response, body: dict) -> bool:
    """Not every Grok model takes the "reasoning_effort" setting, and the ones that don't refuse the whole request. The
    setting is then left out for that model from now on, and the request can be sent again."""
    if r.status_code != 400 or "reasoning_effort" not in body or "reasoning" not in r.text.lower():
        return False
    log.warning("%s does not take reasoning_effort=%s: leaving it out", body["model"], body.pop("reasoning_effort"))
    _plain.add(body["model"])
    return True


def _said(r: httpx.Response) -> str:
    """The reason xAI gives for refusing a request, for the log."""
    try:
        d = r.json()
        e = d.get("error") if isinstance(d, dict) else d
        return str(e.get("message") if isinstance(e, dict) else e or d)[:300]
    except ValueError:
        return r.text[:300]


async def _grok_stream(system, messages, tools, on_text, key) -> Reply:
    body = _grok_body(system, messages, stream=True, max_completion_tokens=2000)
    if tools:
        body["tools"] = [{"type": "function", "function": {"name": t["name"], "description": t["description"], "parameters": t["input_schema"]}} for t in tools]
    text, parts, why = "", {}, ""
    try:
        async with http().stream("POST", _url(), json=body, headers=_headers(key)) as r:
            if r.status_code != 200:
                await r.aread()
                if _without_reasoning(r, body):
                    return await _grok_stream(system, messages, tools, on_text, key)
                raise LLMError(f"Grok answered {r.status_code}: {_said(r)}")
            async for line in r.aiter_lines():
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    break
                d = json.loads(data)
                if d.get("error"):
                    raise LLMError(f"Grok stopped: {str(d['error'])[:300]}")
                for ch in d.get("choices") or []:
                    delta = ch.get("delta") or {}
                    why = ch.get("finish_reason") or why
                    if delta.get("content"):
                        text += delta["content"]
                        await on_text(delta["content"])
                    for i, t in enumerate(delta.get("tool_calls") or []):
                        p = parts.setdefault(t.get("index", i), {"id": "", "name": "", "arguments": ""})
                        f = t.get("function") or {}
                        p["id"] = t.get("id") or p["id"]
                        p["name"] = f.get("name") or p["name"]
                        p["arguments"] += f.get("arguments") or ""
    except httpx.HTTPError as e:
        raise LLMError(f"Grok could not be reached: {e.__class__.__name__}") from e
    except ValueError as e:
        raise LLMError("Grok sent something unreadable") from e
    calls = []
    for i in sorted(parts):
        p = parts[i]
        try:
            args = json.loads(p["arguments"] or "{}")
        except ValueError:
            args = None
        good = isinstance(args, dict)
        calls.append(Use(p["id"] or f"call_{i}", p["name"], args if good else None, p["arguments"] or "{}" if good else "{}"))
    return Reply(text, calls, refused=why == "content_filter", cut=why == "length")


_claude: anthropic.AsyncAnthropic | None = None


def claude() -> anthropic.AsyncAnthropic:
    global _claude
    if _claude is None:
        _claude = anthropic.AsyncAnthropic(api_key=get_settings().anthropic_api_key, max_retries=2, timeout=45)
    return _claude


def _echo(content: list) -> list:
    """The assistant turn to send back to Claude. After a fallback to another model in the middle of a reply, blocks before
    the last `fallback` block other than text are left out (the fallback block itself stays where it was)."""
    idx = max((i for i, b in enumerate(content) if getattr(b, "type", "") == "fallback"), default=-1)
    if idx < 0:
        return list(content)
    return [b for i, b in enumerate(content) if i >= idx or getattr(b, "type", "") == "text"]


def _claude_messages(messages: list[dict]) -> list[dict]:
    out: list[dict] = []
    for m in messages:
        if m["role"] == "user":
            out.append({"role": "user", "content": m["text"]})
            if m.get("notes"):
                out.append({"role": "system", "content": "\n".join(m["notes"])})
        elif m["role"] == "assistant":
            # without Claude's own blocks, Grok wrote this reply and Claude is taking over from it
            blocks = m.get("raw") or [*([{"type": "text", "text": m["text"]}] if m["text"].strip() else []),
                                      *({"type": "tool_use", "id": u.id, "name": u.name, "input": u.args or {}} for u in m.get("calls") or [])]
            out.append({"role": "assistant", "content": blocks})
        else:
            out.append({"role": "user", "content": [{"type": "tool_result", "tool_use_id": u.id, "content": text} | ({"is_error": True} if bad else {})
                                                    for u, text, bad in m["results"]]})
    return out


async def _claude_stream(system, messages, tools, on_text) -> Reply:
    s = get_settings()
    extra = {"betas": ["server-side-fallback-2026-07-01"], "fallbacks": "default"} if s.anthropic_fallbacks else {}
    tries = 0
    while True:
        spoken = False
        try:
            async with claude().beta.messages.stream(
                model=s.anthropic_model, max_tokens=4000, system=system, tools=[{**t, "eager_input_streaming": True} for t in tools],
                messages=_claude_messages(messages), cache_control={"type": "ephemeral"}, output_config={"effort": s.anthropic_effort}, **extra,
            ) as st:
                async for ev in st:
                    if ev.type == "text" and ev.text:
                        spoken = True
                        await on_text(ev.text)
                msg = await st.get_final_message()
            break
        except anthropic.APIError as e:
            raise LLMError(f"Claude failed: {e.__class__.__name__}") from e
        except ValueError as e:   # tool input the SDK could not parse at all: ask again, unless something was already said
            tries += 1
            if spoken or tries > 2:
                raise LLMError("Claude wrote a tool call that could not be read") from e
    if msg.stop_reason == "refusal":
        return Reply("", refused=True)
    content = _echo(msg.content)
    text = "".join(b.text for b in content if getattr(b, "type", "") == "text")
    calls = [Use(b.id, b.name, b.input if isinstance(b.input, dict) else None, json.dumps(b.input, default=str))
             for b in content if getattr(b, "type", "") == "tool_use"]
    return Reply(text, calls, cut=msg.stop_reason == "max_tokens", raw=content)


# ---------------------------------------------------------------- answers in a fixed form, from Grok

def _form(name: str, schema: dict) -> dict:
    return {"response_format": {"type": "json_schema", "json_schema": {"name": name, "schema": schema, "strict": True}}}


def _read(d: Any) -> dict:
    """The JSON object in a chat completion."""
    try:
        choice = d["choices"][0]
        out = json.loads(choice["message"]["content"])
    except (KeyError, IndexError, TypeError, ValueError) as e:
        raise LLMError("Grok did not answer in the form that was asked for") from e
    if not isinstance(out, dict):
        raise LLMError("Grok did not answer in the form that was asked for")
    return out


async def grok_json(system: str, messages: list[dict], name: str, schema: dict) -> dict:
    """One answer that fits the schema, for typed chat."""
    body = _grok_body(system, messages, max_completion_tokens=4000, **_form(name, schema))
    try:
        r = await http().post(_url(), headers=_headers(), json=body, timeout=45)
        if _without_reasoning(r, body):
            r = await http().post(_url(), headers=_headers(), json=body, timeout=45)
    except httpx.HTTPError as e:
        raise LLMError(f"Grok could not be reached: {e.__class__.__name__}") from e
    if r.status_code != 200:
        raise LLMError(f"Grok answered {r.status_code}: {_said(r)}")
    return _read(r.json())


def _grok_json_now(system: str, text: str, name: str, schema: dict) -> dict:
    body = _grok_body(system, [{"role": "user", "text": text}], max_completion_tokens=8000, **_form(name, schema))
    for last in (False, True):
        try:
            r = httpx.post(_url(), headers=_headers(), json=body, timeout=120)
        except httpx.HTTPError as e:
            if last:
                raise LLMError(f"Grok could not be reached: {e.__class__.__name__}") from e
        else:
            if r.status_code == 200:
                return _read(r.json())
            if last or not (_without_reasoning(r, body) or r.status_code in (429, 500, 502, 503, 504)):
                raise LLMError(f"Grok answered {r.status_code}: {_said(r)}")
            if r.status_code == 400:
                continue   # it can go out again at once, without the setting that was refused
        time.sleep(3)
    raise LLMError("Grok did not answer")


def json_now(system: str, text: str, name: str, schema: dict) -> dict | None:
    """One answer that fits the schema, from a worker thread and with whichever AI is set up: used to write up a call once
    it is over. None when the AI declined."""
    if for_chat() == "grok":
        return _grok_json_now(system, text, name, schema)
    s = get_settings()
    client = anthropic.Anthropic(api_key=s.anthropic_api_key, max_retries=2, timeout=120)
    extra = {"betas": ["server-side-fallback-2026-07-01"], "fallbacks": "default"} if s.anthropic_fallbacks else {}
    resp = client.beta.messages.create(
        model=s.anthropic_model, max_tokens=16000, system=system, messages=[{"role": "user", "content": text}],
        output_config={"effort": "low", "format": {"type": "json_schema", "schema": schema}}, **extra)
    if resp.stop_reason == "refusal":
        return None
    try:
        out = json.loads("".join(b.text for b in resp.content if getattr(b, "type", "") == "text"))
    except ValueError as e:
        raise LLMError("Claude did not answer in the form that was asked for") from e
    return out if isinstance(out, dict) else None

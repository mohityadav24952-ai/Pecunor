"""The connection to the free AI model on Groq. One small class, so that tests can use a fake one."""

import logging
from typing import Protocol

import httpx

log = logging.getLogger("pecunor")
URL = "https://api.groq.com/openai/v1/chat/completions"
MAX_OUTPUT_TOKENS = 2000


class ModelError(Exception):
    """The message is safe to show to the user."""


class Model(Protocol):
    name: str

    def complete(self, system: str, data: str, schema: dict, seconds: float) -> tuple[str, int]:
        """The answer as JSON text, and the number of tokens used."""


class Groq:
    def __init__(self, key: str, name: str, transport: httpx.BaseTransport | None = None) -> None:
        self.name = name
        self._key = key
        self._transport = transport

    def complete(self, system: str, data: str, schema: dict, seconds: float) -> tuple[str, int]:
        body = {
            "model": self.name,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": data}],
            "response_format": {
                "type": "json_schema",
                "json_schema": {"name": "report", "strict": True, "schema": schema},
            },
            "max_completion_tokens": MAX_OUTPUT_TOKENS,
            "reasoning_effort": "low",
            "temperature": 0,
            "seed": 7,
        }
        try:
            with httpx.Client(timeout=seconds, transport=self._transport) as client:
                answer = client.post(URL, json=body, headers={"Authorization": f"Bearer {self._key}"})
        except httpx.TimeoutException:
            raise ModelError("The AI model took too long.") from None
        except httpx.HTTPError as error:
            # `from None` and the class name only: the full error could contain the request with the key.
            log.warning("model call failed: %s", type(error).__name__)
            raise ModelError("The AI model could not be reached.") from None
        if answer.status_code == 429:
            raise ModelError("The free limit of the AI model is used up for now.")
        if answer.status_code != 200:
            log.warning("model answered with status %d", answer.status_code)
            raise ModelError("The AI model gave an error.")
        try:
            result = answer.json()
            choice = result["choices"][0]
            text, tokens = choice["message"]["content"], int(result.get("usage", {}).get("total_tokens", 0))
        except (ValueError, KeyError, IndexError, TypeError):
            raise ModelError("The AI model gave an answer that cannot be read.") from None
        if choice.get("finish_reason") == "length" or not text:
            raise ModelError("The AI model gave an incomplete answer.")
        return text, tokens

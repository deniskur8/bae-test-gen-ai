"""Typed access to environment-driven settings."""

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    """LLM endpoint configuration loaded from environment variables."""

    llm_base_url: str
    llm_api_key: str
    llm_model: str

    @classmethod
    def from_env(cls) -> "Settings":
        """Load settings from os.environ. Raises RuntimeError if a required var is missing."""
        return cls(
            llm_base_url=_require("LLM_BASE_URL"),
            llm_api_key=_require("LLM_API_KEY"),
            llm_model=_require("LLM_MODEL"),
        )


def _require(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value

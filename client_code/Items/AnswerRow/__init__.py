from anvil import *

from ._anvil_designer import AnswerRowTemplate


class AnswerRow(AnswerRowTemplate):
    """Report: one audience question and how the answer went. item = {q, v}."""

    def __init__(self, **properties):
        super().__init__(**properties)

# Author: HumanlyInfinite
"""1.3 "AI Data Centers" content: inventory icons for the next-generation rack parts
(Advanced Processor, DDR5 RAM, AI GPU). Imported by build_assets.py."""
from __future__ import annotations

from pixlib import Canvas, rgb, shade

GOLD = rgb("e8c04a")
OUTLINE = rgb("101114")
VIOLET = rgb("8a4dff")
VIOLET_L = rgb("c9a8ff")
CYAN = rgb("3fe0ff")


def ic_advanced_processor(c: Canvas):
    """A larger chip with gold pins on all four sides, a violet die and a glowing core."""
    for i in range(3, 13):
        if i % 2:
            c.px(i, 1, GOLD); c.px(i, 14, GOLD); c.px(1, i, GOLD); c.px(14, i, GOLD)
    c.rect(2, 2, 12, 12, OUTLINE)
    c.rect(3, 3, 10, 10, rgb("2a2d33"))
    c.hline(3, 3, 10, rgb("4a4f58"))
    c.rect(5, 5, 6, 6, shade(VIOLET, -0.35))
    c.rect(6, 6, 4, 4, VIOLET)
    c.rect(7, 7, 2, 2, VIOLET_L)
    c.px(7, 7, rgb("ffffff"))
    c.px(4, 11, CYAN)  # pin-1 marker


def ic_ddr5_ram(c: Canvas):
    """A black DDR5 stick with a violet heat spreader, chips and gold contacts."""
    c.rect(0, 4, 16, 8, OUTLINE)
    c.rect(1, 5, 14, 6, rgb("1b1d22"))
    c.rect(1, 5, 14, 2, VIOLET)
    c.hline(1, 5, 14, VIOLET_L)
    for x in (2, 6, 10):
        c.rect(x, 7, 3, 2, rgb("3a3e46"))
    for x in range(2, 15, 2):
        c.px(x, 10, GOLD)
    c.px(8, 10, rgb("1b1d22"))  # key notch
    c.px(14, 6, CYAN)  # status LED


def ic_ai_gpu(c: Canvas):
    """A long black accelerator card with two fans, a violet light bar and a gold edge connector."""
    c.rect(0, 3, 16, 10, OUTLINE)
    c.rect(1, 4, 14, 8, rgb("1d2126"))
    c.hline(1, 4, 14, VIOLET)
    c.hline(1, 5, 14, shade(VIOLET, -0.4))
    for cx in (5, 11):
        c.circle(cx, 8, 2.6, rgb("3a3f48"))
        c.circle(cx, 8, 1.2, rgb("15171b"))
        c.px(cx, 8, VIOLET_L)
    c.hline(3, 12, 10, GOLD)
    c.px(14, 10, CYAN)


ICONS = {
    "advanced_processor": ic_advanced_processor,
    "ddr5_ram": ic_ddr5_ram,
    "ai_gpu": ic_ai_gpu,
}

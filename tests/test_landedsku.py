"""Golden formula, volumetric-weight trap, batch TSV/CSV, and HTTP API tests for LandedSKU."""

from __future__ import annotations

import io
import json
import math
import re
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

from landedsku.calculator import (
    DEFAULT_RATES,
    SkuInput,
    build_companion_xlsx,
    compute_chargeable_weight_kg,
    estimate_fba_size_tier,
    evaluate_batch_tsv_or_csv,
    evaluate_multipack_bundles,
    evaluate_order_cashflow,
    evaluate_promo_and_ads,
    evaluate_sku,
    solve_max_cost_rmb,
    solve_min_price_usd,
)
from landedsku.server import create_server

WEB_DIR = Path(__file__).resolve().parent.parent / "web"


class LandedSkuGoldenTest(unittest.TestCase):
    def test_volumetric_weight_trap_detection(self) -> None:
        # 35*28*18 / 5000 = 3.528 kg vs 0.35 kg actual -> massive dim-weight trap
        wt = compute_chargeable_weight_kg(350, 35, 28, 18, dim_divisor_cm=5000.0)
        self.assertTrue(wt["is_dim_trap"])
        self.assertAlmostEqual(wt["volumetric_kg"], 3.528, places=3)
        self.assertAlmostEqual(wt["chargeable_kg"], 3.528, places=3)

        # Compact item: 12*8*3 / 5000 = 0.0576 kg < 0.095 kg actual -> not a trap
        wt2 = compute_chargeable_weight_kg(95, 12, 8, 3, dim_divisor_cm=5000.0)
        self.assertFalse(wt2["is_dim_trap"])
        self.assertAlmostEqual(wt2["chargeable_kg"], 0.095, places=3)

    def test_dim_trap_sku_gets_kill_while_compact_sku_gets_go(self) -> None:
        trap = SkuInput("Plush Basket", cost_rmb=32, sell_price_usd=22.99, weight_g=350, length_cm=35, width_cm=28, height_cm=18)
        r_trap = evaluate_sku(trap)
        self.assertEqual(r_trap["overall_verdict"], "KILL")
        self.assertLess(r_trap["best_margin_pct"], 0.0)

        healthy = SkuInput("Cable Clips 6pk", cost_rmb=11, sell_price_usd=19.99, weight_g=95, length_cm=12, width_cm=8, height_cm=3)
        r_ok = evaluate_sku(healthy)
        self.assertEqual(r_ok["overall_verdict"], "GO")
        self.assertGreaterEqual(r_ok["best_margin_pct"], 20.0)
        self.assertEqual(len(r_ok["channels"]), 5)

    def test_tariff_override_directly_impacts_landed_cost(self) -> None:
        sku = SkuInput("Mug", cost_rmb=72, sell_price_usd=30, weight_g=300, length_cm=10, width_cm=10, height_cm=10)
        low_t = evaluate_sku(sku, overrides={"fx_rmb_per_usd": 7.2, "base_duty_pct": 0.0, "section301_tariff_pct": 0.0})
        high_t = evaluate_sku(sku, overrides={"fx_rmb_per_usd": 7.2, "base_duty_pct": 5.0, "section301_tariff_pct": 25.0})
        # COGS = $10.00 -> 30% tariff difference = $3.00 exact delta
        self.assertAlmostEqual(high_t["tariff_usd"] - low_t["tariff_usd"], 3.0, places=2)
        self.assertAlmostEqual(high_t["landed_cost_usd"] - low_t["landed_cost_usd"], 3.0, places=2)

    def test_batch_tsv_and_csv_parsing_skips_header_and_caps_50(self) -> None:
        tsv = (
            "SKU\tRMB\tUSD\tg\tL\tW\tH\n"
            "Item1\t11\t19.99\t95\t12\t8\t3\n"
            "Item2\t32\t22.99\t350\t35\t28\t18\n"
        )
        rows = evaluate_batch_tsv_or_csv(tsv)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["overall_verdict"], "GO")
        self.assertEqual(rows[1]["overall_verdict"], "KILL")

    def test_batch_skips_negative_cost_non_finite_and_caps_50_valid_skus(self) -> None:
        lines = [
            "SKU,RMB,USD,g,L,W,H",
            "",
            "NegCost,-5,19.99,95,12,8,3",
            "NanCost,NaN,19.99,95,12,8,3",
            "InfPrice,11,inf,95,12,8,3",
            "ZeroPrice,11,0,95,12,8,3",
            "NegPrice,11,-10,95,12,8,3",
            "InfWeight,11,19.99,inf,12,8,3",
            "ShortRow,11,19.99",
            '"Quoted, Widget",11,19.99,95,12,8,3',
        ]
        for idx in range(1, 56):
            lines.append(f"ValidSKU-{idx},11,19.99,95,12,8,3")
        rows = evaluate_batch_tsv_or_csv("\n".join(lines))
        self.assertEqual(len(rows), 50)
        self.assertEqual(rows[0]["sku_name"], "Quoted, Widget")
        self.assertEqual(rows[-1]["sku_name"], "ValidSKU-49")

    def test_js_syntax_hygiene_and_defaults_alignment(self) -> None:
        app_js_path = WEB_DIR / "app.js"
        raw_bytes = app_js_path.read_bytes()
        self.assertNotIn(b"\r", raw_bytes, "web/app.js must not contain raw CR bytes")
        self.assertNotIn(b"\t", raw_bytes, "web/app.js must use \\t escape instead of literal tabs")

        js_text = raw_bytes.decode("utf-8")
        self.assertIn(r"raw.split(/\r?\n/)", js_text)
        self.assertIn(r'lines.join("\n")', js_text)
        self.assertIn(r'].join("\n")', js_text)
        self.assertIn("URL.revokeObjectURL", js_text)

        # Verify no single-line string or regex literal is left unclosed at a physical newline
        for lineno, line in enumerate(js_text.splitlines(), start=1):
            stripped = line.strip()
            if stripped.startswith("/*") or stripped.startswith("//"):
                continue
            in_quote: str | None = None
            in_regex = False
            escaped = False
            prev_non_ws = ""
            i = 0
            while i < len(line):
                ch = line[i]
                if in_quote is not None:
                    if escaped:
                        escaped = False
                    elif ch == "\\":
                        escaped = True
                    elif ch == in_quote:
                        in_quote = None
                elif in_regex:
                    if escaped:
                        escaped = False
                    elif ch == "\\":
                        escaped = True
                    elif ch == "/":
                        in_regex = False
                elif ch == "/" and i + 1 < len(line) and line[i + 1] == "/":
                    break
                elif ch == "/" and prev_non_ws in ("", "(", "=", ",", ":", "!", "?", "[", "{", ";", "&", "|"):
                    in_regex = True
                elif ch in ('"', "'"):
                    in_quote = ch
                if not ch.isspace():
                    prev_non_ws = ch
                i += 1
            self.assertIsNone(
                in_quote,
                f"web/app.js line {lineno} has an unclosed {in_quote} string literal: {line}",
            )
            self.assertFalse(
                in_regex,
                f"web/app.js line {lineno} has an unclosed regex literal: {line}",
            )

        # Verify DEFAULTS in web/app.js matches calculator.DEFAULT_RATES
        m = re.search(r"const\s+DEFAULTS\s*=\s*\{([^}]+)\};", js_text, re.DOTALL)
        self.assertIsNotNone(m, "DEFAULTS object not found in web/app.js")
        js_defaults: dict[str, float] = {}
        for k, v in re.findall(r"([a-zA-Z0-9_]+)\s*:\s*([0-9.]+)", m.group(1)):
            js_defaults[k] = float(v)

        py_numeric_defaults = {
            k: float(v)
            for k, v in DEFAULT_RATES.items()
            if isinstance(v, (int, float))
        }
        self.assertEqual(js_defaults, py_numeric_defaults)

    def test_static_web_guardrails_zero_cdn_disclaimer_no_banned_words(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("https://", html)
        self.assertNotIn("http://", html)
        self.assertIn("Reference defaults as of 2026-11", html)
        for banned in ("CDK", "激活码", "卡密"):
            self.assertNotIn(banned, html)

    def test_sensitivity_heatmap_markup_and_js_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # HTML structure: container, channel selector, 5 channels, placement before disclaimer
        self.assertIn('id="sensitivityBody"', html)
        self.assertIn('id="sensitivityChannel"', html)
        for label in ("Amazon FBA", "TikTok Shop", "Temu", "Shopify", "Etsy"):
            self.assertIn(label, html)
        self.assertLess(html.index('id="channelBody"'), html.index('id="sensitivityBody"'))
        self.assertLess(html.index('id="sensitivityBody"'), html.index('class="disclaimer"'))

        # Guardrails still intact
        self.assertIn("Reference defaults as of 2026-11", html)
        self.assertNotIn("https://", html)
        self.assertNotIn("http://", html)
        for banned in ("CDK", "激活码", "卡密"):
            self.assertNotIn(banned, html)

        # JS wiring: reuses evaluateSku, styles.css palette vars, 5x5 grids, and #o301/#oRet click update
        self.assertIn("SENSITIVITY_TARIFFS = [0, 15, 25, 45, 60]", js)
        self.assertIn("SENSITIVITY_RETURNS = [2, 6, 10, 15, 20]", js)
        for token in (
            "sensitivityBody",
            "sensitivityChannel",
            "evaluateSku(sku, cellCfg)",
            "var(--go-soft)",
            "var(--go)",
            "var(--tune-soft)",
            "var(--tune)",
            "var(--kill-soft)",
            "var(--kill)",
            '"o301"',
            '"oRet"',
        ):
            self.assertIn(token, js)

    def test_sensitivity_5x5_matrix_strict_monotonicity(self) -> None:
        tariffs = (0.0, 15.0, 25.0, 45.0, 60.0)
        returns = (2.0, 6.0, 10.0, 15.0, 20.0)
        sku = SkuInput(
            "Folding Phone Stand",
            cost_rmb=24.0,
            sell_price_usd=24.99,
            weight_g=220.0,
            length_cm=16.0,
            width_cm=12.0,
            height_cm=6.0,
        )

        # Build 5x5 matrix using golden calculator
        grid: list[list[dict[str, object]]] = []
        for t in tariffs:
            row = []
            for r in returns:
                row.append(
                    evaluate_sku(
                        sku,
                        overrides={
                            "section301_tariff_pct": t,
                            "return_rate_pct": r,
                        },
                    )
                )
            grid.append(row)

        # Strict monotonicity for best channel and every individual channel
        channel_count = len(grid[0][0]["channels"])
        self.assertEqual(channel_count, 5)

        # 1. Increasing Section 301 tariff strictly lowers net margin (fixed return rate)
        for ri in range(len(returns)):
            for ti in range(len(tariffs) - 1):
                cur = grid[ti][ri]
                nxt = grid[ti + 1][ri]
                self.assertLess(nxt["best_margin_pct"], cur["best_margin_pct"])
                for ci in range(channel_count):
                    self.assertLess(
                        nxt["channels"][ci]["net_margin_pct"],
                        cur["channels"][ci]["net_margin_pct"],
                    )

        # 2. Increasing return rate strictly lowers net margin (fixed Section 301 tariff)
        for ti in range(len(tariffs)):
            for ri in range(len(returns) - 1):
                cur = grid[ti][ri]
                nxt = grid[ti][ri + 1]
                self.assertLess(nxt["best_margin_pct"], cur["best_margin_pct"])
                for ci in range(channel_count):
                    self.assertLess(
                        nxt["channels"][ci]["net_margin_pct"],
                        cur["channels"][ci]["net_margin_pct"],
                    )

    def test_reverse_min_price_closed_loop_all_5_channels_and_unreachable_bound(self) -> None:
        cfg = DEFAULT_RATES
        base_sku = SkuInput(
            "Folding Phone Stand",
            cost_rmb=24.0,
            sell_price_usd=24.99,
            weight_g=220.0,
            length_cm=16.0,
            width_cm=12.0,
            height_cm=6.0,
        )
        # Exact unrounded landed cost matching evaluate_sku / web/app.js
        cogs = base_sku.cost_rmb / float(cfg["fx_rmb_per_usd"])
        wt = compute_chargeable_weight_kg(
            base_sku.weight_g,
            base_sku.length_cm,
            base_sku.width_cm,
            base_sku.height_cm,
            dim_divisor_cm=float(cfg["dim_divisor_cm"]),
        )
        freight = float(wt["chargeable_kg"]) * float(cfg["freight_usd_per_kg"])
        tariff = cogs * ((float(cfg["base_duty_pct"]) + float(cfg["section301_tariff_pct"])) / 100.0)
        landed = cogs + freight + tariff + float(cfg["customs_clearance_usd"])

        channel_specs = [
            ("amazon_fba", float(cfg["amazon_referral_pct"]), float(cfg["amazon_fba_fulfillment_usd"]) + float(cfg["amazon_placement_and_storage_usd"])),
            ("tiktok_us", float(cfg["tiktok_referral_pct"]) + float(cfg["tiktok_affiliate_pct"]), float(cfg["tiktok_local_ship_usd"])),
            ("temu_semi", float(cfg["temu_semi_commission_pct"]), float(cfg["temu_local_ship_usd"])),
            ("shopify", float(cfg["shopify_payment_pct"]), float(cfg["shopify_payment_fixed_usd"]) + float(cfg["shopify_local_ship_usd"])),
            ("etsy", float(cfg["etsy_referral_pct"]) + float(cfg["etsy_payment_pct"]) + float(cfg["etsy_offsite_ad_pct"]), float(cfg["etsy_payment_fixed_usd"]) + float(cfg["etsy_local_ship_usd"])),
        ]

        for target_margin in (15.0, 20.0, 25.0, 30.0):
            base_res = evaluate_sku(base_sku, target_margin_pct=target_margin)
            self.assertEqual(base_res["target_margin_pct"], target_margin)
            for idx, (ch_key, var_rate, fixed_extra) in enumerate(channel_specs):
                min_price = solve_min_price_usd(
                    landed,
                    fixed_extra,
                    var_rate,
                    return_rate_pct=float(cfg["return_rate_pct"]),
                    target_ad_acos_pct=float(cfg["target_ad_acos_pct"]),
                    target_margin_pct=target_margin,
                )
                self.assertIsNotNone(min_price, f"{ch_key} should be achievable at {target_margin}%")
                assert min_price is not None
                self.assertGreater(min_price, 0.0)
                self.assertEqual(base_res["channels"][idx]["key"], ch_key)
                self.assertEqual(base_res["channels"][idx]["target_min_price_usd"], min_price)

                eval_sku = SkuInput(
                    base_sku.sku_name,
                    base_sku.cost_rmb,
                    min_price,
                    base_sku.weight_g,
                    base_sku.length_cm,
                    base_sku.width_cm,
                    base_sku.height_cm,
                )
                res = evaluate_sku(eval_sku, target_margin_pct=target_margin)
                ch = res["channels"][idx]
                self.assertEqual(ch["key"], ch_key)
                self.assertGreaterEqual(ch["net_margin_pct"], target_margin)
                self.assertLess(ch["net_margin_pct"] - target_margin, 0.25)

        # Unreachable target margin (e.g. 80%): denom <= 0.0001 -> None for all 5 channels
        unreachable_res = evaluate_sku(base_sku, target_margin_pct=80.0)
        self.assertEqual(unreachable_res["target_margin_pct"], 80.0)
        for idx, (ch_key, var_rate, fixed_extra) in enumerate(channel_specs):
            self.assertIsNone(
                solve_min_price_usd(
                    landed,
                    fixed_extra,
                    var_rate,
                    return_rate_pct=float(cfg["return_rate_pct"]),
                    target_ad_acos_pct=float(cfg["target_ad_acos_pct"]),
                    target_margin_pct=80.0,
                ),
                f"{ch_key} must be unreachable at 80% target margin",
            )
            self.assertIsNone(unreachable_res["channels"][idx]["target_min_price_usd"])

    def test_target_margin_reverse_pricing_markup_and_js_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # HTML controls, presets, and table header
        for token in (
            'id="fTargetMargin"',
            'min="0"',
            'max="95"',
            'step="1"',
            'value="20"',
            'data-target-margin="15"',
            'data-target-margin="20"',
            'data-target-margin="25"',
            'data-target-margin="30"',
            "目标最低价",
        ):
            self.assertIn(token, html)

        self.assertLess(html.index('id="fTargetMargin"'), html.index('id="channelBody"'))
        self.assertLess(html.index('id="channelBody"'), html.index('id="sensitivityBody"'))

        # Zero-CDN, disclaimer, and banned-word guardrails
        self.assertIn("Reference defaults as of 2026-11", html)
        self.assertNotIn("https://", html)
        self.assertNotIn("http://", html)
        for banned in ("CDK", "激活码", "卡密"):
            self.assertNotIn(banned, html)

        # JS reverse-pricing formula and apply-button wiring
        for token in (
            "function solveMinPriceUsd(landed, fixedExtra, varRatePct, cfg, targetMarginPct)",
            "denom <= 0.0001",
            "Math.ceil(((landed + fixedExtra) / denom) * 100 - 1e-9) / 100",
            "无法达成",
            "套用",
            '"fTargetMargin"',
            '"fPriceUsd"',
            "data-target-margin",
        ):
            self.assertIn(token, js)

    def test_platform_rate_inputs_reset_button_volkg_and_clearance_kpi(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        platform_rate_fields = [
            ("oAmzRef", "amazon_referral_pct"),
            ("oAmzFba", "amazon_fba_fulfillment_usd"),
            ("oAmzStore", "amazon_placement_and_storage_usd"),
            ("oTtRef", "tiktok_referral_pct"),
            ("oTtAff", "tiktok_affiliate_pct"),
            ("oTtShip", "tiktok_local_ship_usd"),
            ("oTemuComm", "temu_semi_commission_pct"),
            ("oTemuShip", "temu_local_ship_usd"),
            ("oShopPayPct", "shopify_payment_pct"),
            ("oShopPayFix", "shopify_payment_fixed_usd"),
            ("oShopShip", "shopify_local_ship_usd"),
            ("oEtsyRef", "etsy_referral_pct"),
            ("oEtsyPayPct", "etsy_payment_pct"),
            ("oEtsyPayFix", "etsy_payment_fixed_usd"),
            ("oEtsyAd", "etsy_offsite_ad_pct"),
            ("oEtsyShip", "etsy_local_ship_usd"),
        ]
        self.assertEqual(len(platform_rate_fields), 16)

        for input_id, rate_key in platform_rate_fields:
            self.assertTrue(input_id.startswith("o"))
            self.assertIn(f'id="{input_id}"', html)
            self.assertIn(
                f'{rate_key}: Math.max(0, numVal("{input_id}", DEFAULTS.{rate_key}))',
                js,
            )
            self.assertIn(f'["{input_id}", "{rate_key}"]', js)

        # Reset button DOM and JS wiring
        self.assertIn('id="btnResetRates"', html)
        self.assertIn("恢复 2026-11 默认费率", html)
        self.assertIn("function resetRates()", js)
        self.assertIn('document.getElementById("btnResetRates")', js)
        self.assertIn('btnResetRates.addEventListener("click", resetRates)', js)

        # Per-dimension Math.max(0, ...) for volKg matching landedsku/calculator.py
        self.assertIn(
            "const volKg = (Math.max(0, sku.length_cm) * Math.max(0, sku.width_cm) * Math.max(0, sku.height_cm)) / cfg.dim_divisor_cm;",
            js,
        )

        # Clearance fee included in evaluateSku return object and landed-cost KPI subtitle
        self.assertIn("clearance: cfg.customs_clearance_usd", js)
        self.assertIn(
            '"货 $" + r.cogs.toFixed(2) + " + 运 $" + r.freight.toFixed(2) + " + 税 $" + r.tariff.toFixed(2) + " + 清关 $" + r.clearance.toFixed(2)',
            js,
        )

    def test_logistics_presets_and_rate_profiles_markup_and_js_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # HTML controls: 4 logistics presets + local rate profile controls
        for token in (
            'data-logistics-preset="air_express"',
            'data-logistics-preset="air_cargo"',
            'data-logistics-preset="sea_ddp"',
            'data-logistics-preset="us_warehouse"',
            'id="presetProfileName"',
            'id="btnSaveProfile"',
            'id="savedProfileSelect"',
            'id="btnDeleteProfile"',
            'id="profileHint"',
        ):
            self.assertIn(token, html)

        # Placed inside custom rates <details> between oEtsyShip and btnResetRates
        self.assertLess(html.index('id="oEtsyShip"'), html.index('data-logistics-preset="air_express"'))
        self.assertLess(html.index('id="profileHint"'), html.index('id="btnResetRates"'))

        # Guardrails: zero CDN, as-of disclaimer, no banned marketplace words
        self.assertIn("Reference defaults as of 2026-11", html)
        self.assertNotIn("https://", html)
        self.assertNotIn("http://", html)
        for banned in ("CDK", "激活码", "卡密"):
            self.assertNotIn(banned, html)

        # JS wiring: LOGISTICS_PRESETS, try/catch localStorage wrapper, preset/profile handlers, skip presetProfileName
        for token in (
            "const LOGISTICS_PRESETS = {",
            "air_express:",
            "air_cargo:",
            "sea_ddp:",
            "us_warehouse:",
            "landedsku_rate_profiles_v1",
            "localStorage",
            "try {",
            "catch (_)",
            'el.id === "presetProfileName"',
            'document.getElementById("oDimDiv")',
            'document.getElementById("oFreight")',
            'document.getElementById("oClear")',
            'document.getElementById("btnSaveProfile")',
            'document.getElementById("savedProfileSelect")',
            'document.getElementById("btnDeleteProfile")',
            'document.getElementById("profileHint")',
        ):
            self.assertIn(token, js)

    def test_logistics_preset_air_express_to_sea_ddp_improves_dim_trap_sku(self) -> None:
        dim_trap_sku = SkuInput(
            "Plush Basket",
            cost_rmb=32.0,
            sell_price_usd=22.99,
            weight_g=350.0,
            length_cm=35.0,
            width_cm=28.0,
            height_cm=18.0,
        )
        air_res = evaluate_sku(
            dim_trap_sku,
            overrides={
                "dim_divisor_cm": 5000.0,
                "freight_usd_per_kg": 8.50,
                "customs_clearance_usd": 1.20,
            },
        )
        sea_res = evaluate_sku(
            dim_trap_sku,
            overrides={
                "dim_divisor_cm": 6000.0,
                "freight_usd_per_kg": 2.20,
                "customs_clearance_usd": 0.60,
            },
        )
        # Switching from air_express (/5000, $8.50/kg) to sea_ddp (/6000, $2.20/kg)
        # dramatically reduces freight & landed cost and strictly improves best net margin
        self.assertGreater(air_res["freight_usd"] - sea_res["freight_usd"], 20.0)
        self.assertLess(sea_res["landed_cost_usd"], air_res["landed_cost_usd"])
        self.assertGreater(sea_res["best_margin_pct"], air_res["best_margin_pct"])

    def test_negative_dimensions_do_not_produce_positive_volumetric_weight(self) -> None:
        wt_two_neg = compute_chargeable_weight_kg(100, -35, -28, 18, dim_divisor_cm=5000.0)
        self.assertEqual(wt_two_neg["volumetric_kg"], 0.0)
        self.assertAlmostEqual(wt_two_neg["actual_kg"], 0.1, places=4)
        self.assertAlmostEqual(wt_two_neg["chargeable_kg"], 0.1, places=4)
        self.assertFalse(wt_two_neg["is_dim_trap"])

        wt_one_neg = compute_chargeable_weight_kg(100, 35, -28, 18, dim_divisor_cm=5000.0)
        self.assertEqual(wt_one_neg["volumetric_kg"], 0.0)
        self.assertAlmostEqual(wt_one_neg["chargeable_kg"], 0.1, places=4)

    def test_non_finite_inputs_and_invalid_overrides_raise_value_error(self) -> None:
        for bad in (float("nan"), float("inf"), float("-inf")):
            with self.assertRaises(ValueError):
                compute_chargeable_weight_kg(bad, 10, 10, 10)
            with self.assertRaises(ValueError):
                compute_chargeable_weight_kg(100, bad, 10, 10)
            with self.assertRaises(ValueError):
                compute_chargeable_weight_kg(100, 10, 10, 10, dim_divisor_cm=bad)

            with self.assertRaises(ValueError):
                evaluate_sku(SkuInput("BadCost", bad, 20.0, 100, 10, 10, 10))
            with self.assertRaises(ValueError):
                evaluate_sku(SkuInput("BadPrice", 10.0, bad, 100, 10, 10, 10))
            with self.assertRaises(ValueError):
                evaluate_sku(SkuInput("BadDim", 10.0, 20.0, 100, 10, bad, 10))
            with self.assertRaises(ValueError):
                evaluate_sku(
                    SkuInput("BadOverride", 10.0, 20.0, 100, 10, 10, 10),
                    overrides={"freight_usd_per_kg": bad},
                )

        sku = SkuInput("Valid", 10.0, 20.0, 100, 10, 10, 10)
        for bad_overrides in (["not-a-dict"], "not-a-dict", 123):
            with self.assertRaises(ValueError):
                evaluate_sku(sku, overrides=bad_overrides)  # type: ignore[arg-type]

        with self.assertRaises(ValueError):
            evaluate_sku(sku, overrides={"fx_rmb_per_usd": "not-a-number"})

        for empty_or_header in ("", "SKU,RMB,USD,g,L,W,H\n"):
            with self.assertRaises(ValueError):
                evaluate_batch_tsv_or_csv(empty_or_header, overrides={"fx_rmb_per_usd": "bad"})
            with self.assertRaises(ValueError):
                evaluate_batch_tsv_or_csv(empty_or_header, overrides={"freight_usd_per_kg": float("nan")})
            with self.assertRaises(ValueError):
                evaluate_batch_tsv_or_csv(empty_or_header, overrides=["not-a-dict"])  # type: ignore[arg-type]

    def test_negative_base_duty_does_not_offset_section301_and_rates_clamped_non_negative(self) -> None:
        sku = SkuInput("Mug", cost_rmb=72.0, sell_price_usd=30.0, weight_g=300, length_cm=10, width_cm=10, height_cm=10)
        neg_base = evaluate_sku(
            sku,
            overrides={
                "fx_rmb_per_usd": 7.2,
                "base_duty_pct": -10.0,
                "section301_tariff_pct": 25.0,
                "freight_usd_per_kg": -5.0,
                "amazon_referral_pct": -15.0,
                "amazon_fba_fulfillment_usd": -4.0,
                "amazon_placement_and_storage_usd": -1.0,
            },
        )
        zero_base = evaluate_sku(
            sku,
            overrides={
                "fx_rmb_per_usd": 7.2,
                "base_duty_pct": 0.0,
                "section301_tariff_pct": 25.0,
                "freight_usd_per_kg": 0.0,
                "amazon_referral_pct": 0.0,
                "amazon_fba_fulfillment_usd": 0.0,
                "amazon_placement_and_storage_usd": 0.0,
            },
        )
        # Negative base_duty_pct must clamp to 0 and NOT offset section301_tariff_pct (stays 25.0%, $2.50 on $10 COGS)
        self.assertEqual(neg_base["total_tariff_pct"], 25.0)
        self.assertAlmostEqual(neg_base["tariff_usd"], 2.50, places=2)
        self.assertEqual(neg_base["freight_usd"], 0.0)
        self.assertEqual(neg_base["channels"][0]["platform_fee_usd"], 0.0)
        self.assertEqual(neg_base["channels"][0]["fulfillment_usd"], 0.0)
        self.assertEqual(neg_base, zero_base)

    def test_batch_import_dragdrop_filter_sort_and_row_inspect_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # HTML controls: hidden file input, import trigger, summary bar, filters, sort, action column
        for token in (
            'type="file" id="batchFileInput" accept=".csv,.tsv,.txt"',
            'id="btnImportCsv"',
            "导入 CSV/TSV",
            'id="batchSummaryBar"',
            'id="batchSummaryStats"',
            'data-batch-filter="ALL"',
            'data-batch-filter="GO"',
            'data-batch-filter="TUNE"',
            'data-batch-filter="KILL"',
            'id="batchSort"',
            "录入顺序",
            "最高净利率降序",
            "#batchInput.drag-over",
            ".batch-inspect",
            "<th>操作</th>",
        ):
            self.assertIn(token, html)

        self.assertLess(html.index('id="batchSummaryBar"'), html.index('id="batchBody"'))

        # Guardrails regression
        self.assertIn("Reference defaults as of 2026-11", html)
        self.assertNotIn("https://", html)
        self.assertNotIn("http://", html)
        for banned in ("CDK", "激活码", "卡密"):
            self.assertNotIn(banned, html)

        # JS wiring: FileReader + BOM strip, drag/drop, summary/filter/sort, exportCsv sync, row inspect backfill
        for token in (
            "new FileReader()",
            'reader.readAsText(file, "utf-8")',
            r'replace(/^\uFEFF/, "")',
            '"dragover"',
            '"dragleave"',
            '"drop"',
            '"drag-over"',
            '"btnImportCsv"',
            '"batchFileInput"',
            '"batchSummaryStats"',
            "抛重陷阱 ",
            "data-batch-filter",
            '"batchSort"',
            "function getVisibleBatchRows()",
            "const rows = getVisibleBatchRows();",
            'inspectBtn.className = "batch-inspect"',
            'inspectBtn.textContent = "分析"',
            "r.input = inputSku;",
            'document.getElementById("fName").value = inp.sku_name;',
            'document.getElementById("fCostRmb").value = String(inp.cost_rmb);',
            'document.getElementById("fPriceUsd").value = String(inp.sell_price_usd);',
            'document.getElementById("fWeightG").value = String(inp.weight_g);',
            'document.getElementById("fL").value = String(inp.length_cm);',
            'document.getElementById("fW").value = String(inp.width_cm);',
            'document.getElementById("fH").value = String(inp.height_cm);',
            'behavior: "smooth"',
        ):
            self.assertIn(token, js)

    def test_batch_utf8_bom_csv_and_tsv_compatibility(self) -> None:
        bom_csv = (
            "\uFEFFSKU名称,拿货RMB,售价USD,实重g,长cm,宽cm,高cm\n"
            "磁吸理线扣6件套,11,19.99,95,12,8,3\n"
            "毛绒猫咪收纳篮(抛重坑),32,22.99,350,35,28,18\n"
        )
        rows = evaluate_batch_tsv_or_csv(bom_csv)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["sku_name"], "磁吸理线扣6件套")
        self.assertEqual(rows[0]["overall_verdict"], "GO")
        self.assertEqual(rows[1]["sku_name"], "毛绒猫咪收纳篮(抛重坑)")
        self.assertEqual(rows[1]["overall_verdict"], "KILL")
        self.assertTrue(rows[1]["weight"]["is_dim_trap"])

        bom_tsv = (
            "\uFEFFSKU\tRMB\tUSD\tg\tL\tW\tH\n"
            "CompactClip\t11\t19.99\t95\t12\t8\t3\n"
        )
        tsv_rows = evaluate_batch_tsv_or_csv(bom_tsv)
        self.assertEqual(len(tsv_rows), 1)
        self.assertEqual(tsv_rows[0]["sku_name"], "CompactClip")
        self.assertEqual(tsv_rows[0]["overall_verdict"], "GO")

    def test_batch_headerless_bom_and_leading_plaintext_tsv_lines(self) -> None:
        headerless_bom_csv = (
            "\uFEFF磁吸理线扣6件套,11,19.99,95,12,8,3\n"
            "毛绒收纳篮,32,22.99,350,35,28,18\n"
        )
        csv_rows = evaluate_batch_tsv_or_csv(headerless_bom_csv)
        self.assertEqual(len(csv_rows), 2)
        self.assertEqual(csv_rows[0]["sku_name"], "磁吸理线扣6件套")
        self.assertFalse(csv_rows[0]["sku_name"].startswith("\ufeff"))
        self.assertEqual(csv_rows[1]["sku_name"], "毛绒收纳篮")

        headerless_bom_tsv = (
            "\uFEFFCompactClip\t11\t19.99\t95\t12\t8\t3\n"
            "PlushBasket\t32\t22.99\t350\t35\t28\t18\n"
        )
        tsv_rows = evaluate_batch_tsv_or_csv(headerless_bom_tsv)
        self.assertEqual(len(tsv_rows), 2)
        self.assertEqual(tsv_rows[0]["sku_name"], "CompactClip")
        self.assertFalse(tsv_rows[0]["sku_name"].startswith("\ufeff"))
        self.assertEqual(tsv_rows[1]["sku_name"], "PlushBasket")

        leading_note_tsv = (
            "\uFEFF2026年11月选品初筛清单\n"
            "导出自 1688 采购表\n"
            "\n"
            "SKU\tRMB\tUSD\tg\tL\tW\tH\n"
            "LeadClip\t11\t19.99\t95\t12\t8\t3\n"
            "LeadBasket\t32\t22.99\t350\t35\t28\t18\n"
        )
        note_rows = evaluate_batch_tsv_or_csv(leading_note_tsv)
        self.assertEqual(len(note_rows), 2)
        self.assertEqual(note_rows[0]["sku_name"], "LeadClip")
        self.assertEqual(note_rows[0]["overall_verdict"], "GO")
        self.assertEqual(note_rows[1]["sku_name"], "LeadBasket")
        self.assertEqual(note_rows[1]["overall_verdict"], "KILL")

    def test_local_http_server_endpoints(self) -> None:
        srv = create_server("127.0.0.1", 0)
        port = srv.server_address[1]
        th = threading.Thread(target=srv.serve_forever, daemon=True)
        th.start()
        try:
            base = f"http://127.0.0.1:{port}"
            with urllib.request.urlopen(f"{base}/", timeout=5) as r:
                self.assertEqual(r.status, 200)
                self.assertIn("LandedSKU", r.read().decode("utf-8"))

            # GET /api/defaults
            with urllib.request.urlopen(f"{base}/api/defaults", timeout=5) as r:
                self.assertEqual(r.status, 200)
                d = json.loads(r.read().decode("utf-8"))
                self.assertTrue(d["ok"])
                self.assertEqual(d["defaults"]["as_of"], DEFAULT_RATES["as_of"])

            # POST /api/evaluate valid
            req = urllib.request.Request(
                f"{base}/api/evaluate",
                data=json.dumps({
                    "sku_name": "Clips",
                    "cost_rmb": 11,
                    "sell_price_usd": 19.99,
                    "weight_g": 95,
                    "length_cm": 12,
                    "width_cm": 8,
                    "height_cm": 3,
                }).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=5) as r:
                d = json.loads(r.read().decode("utf-8"))
                self.assertTrue(d["ok"])
                self.assertEqual(d["result"]["overall_verdict"], "GO")

            # POST /api/evaluate valid with optional target_margin_pct
            req_margin = urllib.request.Request(
                f"{base}/api/evaluate",
                data=json.dumps({
                    "sku_name": "Clips",
                    "cost_rmb": 11,
                    "sell_price_usd": 19.99,
                    "weight_g": 95,
                    "length_cm": 12,
                    "width_cm": 8,
                    "height_cm": 3,
                    "target_margin_pct": 25.0,
                }).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req_margin, timeout=5) as r:
                d = json.loads(r.read().decode("utf-8"))
                self.assertTrue(d["ok"])
                self.assertEqual(d["result"]["target_margin_pct"], 25.0)
                self.assertTrue(
                    all(ch["target_min_price_usd"] is not None for ch in d["result"]["channels"])
                )

            # POST /api/batch valid with optional limit
            batch_req = urllib.request.Request(
                f"{base}/api/batch",
                data=json.dumps({
                    "raw_text": "SKU,RMB,USD,g,L,W,H\nItem1,11,19.99,95,12,8,3\nItem2,12,21.99,100,12,8,3\n",
                    "limit": 1,
                }).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(batch_req, timeout=5) as r:
                d = json.loads(r.read().decode("utf-8"))
                self.assertTrue(d["ok"])
                self.assertEqual(d["count"], 1)
                self.assertEqual(d["rows"][0]["sku_name"], "Item1")
                self.assertEqual(d["rows"][0]["overall_verdict"], "GO")

            # Non-object JSON body -> 400 JSON on both /api/evaluate and /api/batch
            for endpoint in ("/api/evaluate", "/api/batch"):
                bad_req = urllib.request.Request(
                    f"{base}{endpoint}",
                    data=json.dumps(["not", "an", "object"]).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    urllib.request.urlopen(bad_req, timeout=5)
                with ctx.exception as err:
                    self.assertEqual(err.code, 400)
                    err_body = json.loads(err.read().decode("utf-8"))
                    self.assertEqual(err_body, {"ok": False, "error": "JSON body must be an object"})

            # Invalid overrides and boolean numeric inputs -> 400 JSON on /api/evaluate
            for bad_eval_payload in (
                {
                    "sku_name": "Clips",
                    "cost_rmb": 11,
                    "sell_price_usd": 19.99,
                    "overrides": ["invalid"],
                },
                {
                    "sku_name": "BoolCost",
                    "cost_rmb": True,
                    "sell_price_usd": 19.99,
                },
                {
                    "sku_name": "BoolWeight",
                    "cost_rmb": 11,
                    "sell_price_usd": 19.99,
                    "weight_g": False,
                },
                {
                    "sku_name": "BoolMargin",
                    "cost_rmb": 11,
                    "sell_price_usd": 19.99,
                    "target_margin_pct": True,
                },
                {
                    "sku_name": "NanMargin",
                    "cost_rmb": 11,
                    "sell_price_usd": 19.99,
                    "target_margin_pct": "nan",
                },
                {
                    "sku_name": "BadMargin",
                    "cost_rmb": 11,
                    "sell_price_usd": 19.99,
                    "target_margin_pct": "not-a-number",
                },
            ):
                bad_eval_req = urllib.request.Request(
                    f"{base}/api/evaluate",
                    data=json.dumps(bad_eval_payload).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    urllib.request.urlopen(bad_eval_req, timeout=5)
                with ctx.exception as err:
                    self.assertEqual(err.code, 400)
                    self.assertFalse(json.loads(err.read().decode("utf-8"))["ok"])

            # Invalid overrides -> 400 JSON on /api/batch (including empty or header-only raw_text)
            for bad_payload in (
                {"raw_text": "Item1,11,19.99,95,12,8,3", "overrides": ["invalid"]},
                {"raw_text": "Item1,11,19.99,95,12,8,3", "overrides": {"fx_rmb_per_usd": "bad"}},
                {"raw_text": "", "overrides": {"fx_rmb_per_usd": "bad"}},
                {"raw_text": "SKU,RMB,USD,g,L,W,H\n", "overrides": {"freight_usd_per_kg": "nan"}},
                {"raw_text": "", "overrides": ["invalid"]},
                {"raw_text": 12345},
                {"raw_text": ["Item1,11,19.99,95,12,8,3"]},
                {"raw_text": {"text": "Item1,11,19.99,95,12,8,3"}},
                {"raw_text": True},
                {"raw_text": "Item1,11,19.99,95,12,8,3", "limit": True},
                {"raw_text": "Item1,11,19.99,95,12,8,3", "limit": "5"},
            ):
                bad_batch = urllib.request.Request(
                    f"{base}/api/batch",
                    data=json.dumps(bad_payload).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    urllib.request.urlopen(bad_batch, timeout=5)
                with ctx.exception as err:
                    self.assertEqual(err.code, 400)
                    self.assertFalse(json.loads(err.read().decode("utf-8"))["ok"])

            # Path traversal interception
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(f"{base}/../landedsku/calculator.py", timeout=5)
            with ctx.exception as err:
                self.assertIn(err.code, (400, 404))
        finally:
            srv.shutdown()
            srv.server_close()

    def test_cost_breakdown_markup_order_and_js_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # HTML structure: container, channel selector, bar, legend, deficit banner, diagnosis
        for token in (
            'id="costBreakdownSection"',
            'id="breakdownChannel"',
            'id="breakdownBar"',
            'id="breakdownDeficit"',
            'id="breakdownLegend"',
            'id="breakdownDiagnosis"',
            "跟随最优渠道",
        ):
            self.assertIn(token, html)

        # DOM order: #kpiRow < #costBreakdownSection < #targetMarginBar < #fTargetMargin < #channelBody < #sensitivityBody < .disclaimer
        self.assertLess(html.index('id="kpiRow"'), html.index('id="costBreakdownSection"'))
        self.assertLess(html.index('id="costBreakdownSection"'), html.index('id="targetMarginBar"'))
        self.assertLess(html.index('id="fTargetMargin"'), html.index('id="channelBody"'))
        self.assertLess(html.index('id="channelBody"'), html.index('id="sensitivityBody"'))
        self.assertLess(html.index('id="sensitivityBody"'), html.index('class="disclaimer"'))

        # Guardrails intact
        self.assertIn("Reference defaults as of 2026-11", html)
        self.assertNotIn("https://", html)
        self.assertNotIn("http://", html)
        for banned in ("CDK", "激活码", "卡密"):
            self.assertNotIn(banned, html)

        # JS wiring: renderCostBreakdown, renderSingle call, channel change event, non-negative widths, trap advice
        for token in (
            "function renderCostBreakdown(result)",
            "renderCostBreakdown(r);",
            'document.getElementById("breakdownChannel")',
            'breakdownChannel.addEventListener("change", renderSingle)',
            'document.getElementById("breakdownBar")',
            'document.getElementById("breakdownLegend")',
            'document.getElementById("breakdownDiagnosis")',
            "拿货 COGS",
            "头程运费",
            "关税与清关",
            "平台佣金与尾程",
            "退货预提",
            "广告预算",
            "单件净利",
            "Math.max(0, (seg.amount / denom) * 100)",
            "建议压缩外箱尺寸或切至美森海派降低头程",
        ):
            self.assertIn(token, js)

    def test_cost_breakdown_identity_profit_and_dim_trap_loss_scenarios(self) -> None:
        scenarios = [
            (
                "dim_trap_loss",
                SkuInput("Plush Basket", cost_rmb=32.0, sell_price_usd=22.99, weight_g=350.0, length_cm=35.0, width_cm=28.0, height_cm=18.0),
                True,
            ),
            (
                "healthy_compact_profit",
                SkuInput("Cable Clips 6pk", cost_rmb=11.0, sell_price_usd=19.99, weight_g=95.0, length_cm=12.0, width_cm=8.0, height_cm=3.0),
                False,
            ),
        ]

        for label, sku, expect_loss in scenarios:
            res = evaluate_sku(sku)
            self.assertEqual(len(res["channels"]), 5, label)
            if expect_loss:
                self.assertTrue(res["weight"]["is_dim_trap"])
                self.assertEqual(res["overall_verdict"], "KILL")
            else:
                self.assertFalse(res["weight"]["is_dim_trap"])
                self.assertEqual(res["overall_verdict"], "GO")

            for ch in res["channels"]:
                cogs = res["cogs_usd"]
                freight = res["freight_usd"]
                tariff = res["tariff_usd"]
                clearance = res["clearance_usd"]
                fee = ch["platform_fee_usd"]
                ship = ch["fulfillment_usd"]
                ret = ch["return_allowance_usd"]
                ad = ch["ad_spend_usd"]
                net = ch["net_profit_usd"]
                sell_price = res["sell_price_usd"]

                total = cogs + freight + tariff + clearance + fee + ship + ret + ad + net
                self.assertLessEqual(
                    abs(total - sell_price),
                    0.02,
                    f"{label} / {ch['key']}: sum {total:.4f} != sell_price {sell_price:.4f}",
                )

                if expect_loss:
                    self.assertLess(net, 0.0, f"{label} / {ch['key']} expected net loss")
                    cost_parts = {
                        "cogs": cogs,
                        "freight": freight,
                        "tariff_clear": tariff + clearance,
                        "platform_ship": fee + ship,
                        "ret": ret,
                        "ad": ad,
                    }
                    top_killer = max(cost_parts, key=lambda k: cost_parts[k])
                    self.assertEqual(top_killer, "freight", f"{label} / {ch['key']} top killer should be freight")
                else:
                    self.assertGreater(net, 0.0, f"{label} / {ch['key']} expected positive net profit")

    def test_teardown_drawer_markup_and_js_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # HTML controls: topbar button, drawer container, backdrop, close, 5 filters, batch import, list
        for token in (
            'id="btnTeardownDrawer"',
            'id="teardownDrawer"',
            'id="teardownBackdrop"',
            'id="btnCloseTeardown"',
            'data-teardown-filter="ALL"',
            'data-teardown-filter="GO"',
            'data-teardown-filter="TUNE"',
            'data-teardown-filter="KILL"',
            'data-teardown-filter="TRAP"',
            'id="btnTeardownToBatch"',
            'id="teardownList"',
        ):
            self.assertIn(token, html)

        # Drawer placement: trigger inside .topbar; drawer after .wrap and before <script src="app.js">
        self.assertLess(html.index('class="topbar"'), html.index('id="btnTeardownDrawer"'))
        self.assertLess(html.index('id="btnTeardownDrawer"'), html.index('id="singleSkuSection"'))
        self.assertLess(html.index('id="batchBody"'), html.index('id="teardownDrawer"'))
        self.assertLess(html.index('id="teardownDrawer"'), html.index('<script src="app.js"></script>'))

        # Existing single-SKU DOM order strictly preserved
        self.assertLess(html.index('id="kpiRow"'), html.index('id="costBreakdownSection"'))
        self.assertLess(html.index('id="costBreakdownSection"'), html.index('id="targetMarginBar"'))
        self.assertLess(html.index('id="targetMarginBar"'), html.index('id="fTargetMargin"'))
        self.assertLess(html.index('id="fTargetMargin"'), html.index('id="channelBody"'))
        self.assertLess(html.index('id="channelBody"'), html.index('id="sensitivityBody"'))
        self.assertLess(html.index('id="sensitivityBody"'), html.index('class="disclaimer"'))

        # Guardrails: zero CDN, as-of disclaimer, no banned marketplace keywords
        self.assertIn("Reference defaults as of 2026-11", html)
        self.assertNotIn("https://", html)
        self.assertNotIn("http://", html)
        for banned in ("CDK", "激活码", "卡密"):
            self.assertNotIn(banned, html)
            self.assertNotIn(banned, js)

        # JS wiring: NICHE_TEARDOWNS, live evaluateSku, drawer open/close/Esc, single backfill, batch TSV import
        for token in (
            "const NICHE_TEARDOWNS = [",
            "function openTeardownDrawer()",
            "function closeTeardownDrawer()",
            "function loadTeardownToSingle(item)",
            "function importTeardownsToBatch()",
            "function renderTeardownDrawer()",
            "const res = evaluateSku(item, cfg);",
            "renderTeardownDrawer();",
            '"btnTeardownDrawer"',
            '"btnCloseTeardown"',
            '"teardownBackdrop"',
            '"btnTeardownToBatch"',
            "data-teardown-filter",
            '"Escape"',
            "载入单品试算",
            '"batchSection"',
            "runBatch();",
        ):
            self.assertIn(token, js)

    def test_niche_teardowns_golden_validation_and_coverage(self) -> None:
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")
        m = re.search(r"const\s+NICHE_TEARDOWNS\s*=\s*(\[[\s\S]*?\]);", js)
        self.assertIsNotNone(m, "NICHE_TEARDOWNS array not found in web/app.js")
        assert m is not None
        teardowns = json.loads(m.group(1))
        self.assertIsInstance(teardowns, list)
        self.assertEqual(len(teardowns), 10)

        expected_niches = {
            "宠物用品",
            "家居收纳",
            "美妆工具",
            "手机配件",
            "厨房小工具",
            "健身瑜伽",
            "母婴便携",
            "车载收纳",
            "户外露营",
            "桌面办公",
        }
        seen_niches: set[str] = set()
        verdicts: set[str] = set()
        trap_count = 0
        tsv_lines = ["SKU名称\t拿货RMB\t售价USD\t实重g\t长cm\t宽cm\t高cm"]

        for item in teardowns:
            for field in (
                "niche",
                "sku_name",
                "cost_rmb",
                "sell_price_usd",
                "weight_g",
                "length_cm",
                "width_cm",
                "height_cm",
                "note",
            ):
                self.assertIn(field, item)
            self.assertTrue(isinstance(item["niche"], str) and item["niche"].strip())
            self.assertTrue(isinstance(item["sku_name"], str) and item["sku_name"].strip())
            self.assertTrue(isinstance(item["note"], str) and len(item["note"].strip()) >= 8)
            seen_niches.add(item["niche"])

            sku = SkuInput(
                sku_name=item["sku_name"],
                cost_rmb=float(item["cost_rmb"]),
                sell_price_usd=float(item["sell_price_usd"]),
                weight_g=float(item["weight_g"]),
                length_cm=float(item["length_cm"]),
                width_cm=float(item["width_cm"]),
                height_cm=float(item["height_cm"]),
            )
            res = evaluate_sku(sku)
            self.assertEqual(len(res["channels"]), 5)
            self.assertIn(res["overall_verdict"], ("GO", "TUNE", "KILL"))
            verdicts.add(res["overall_verdict"])
            if res["weight"]["is_dim_trap"]:
                trap_count += 1
            tsv_lines.append(
                f"{item['sku_name']}\t{item['cost_rmb']}\t{item['sell_price_usd']}\t"
                f"{item['weight_g']}\t{item['length_cm']}\t{item['width_cm']}\t{item['height_cm']}"
            )

        self.assertEqual(seen_niches, expected_niches)
        self.assertIn("GO", verdicts)
        self.assertIn("TUNE", verdicts)
        self.assertIn("KILL", verdicts)
        self.assertGreaterEqual(trap_count, 2)

        batch_rows = evaluate_batch_tsv_or_csv("\n".join(tsv_lines))
        self.assertEqual(len(batch_rows), 10)
        self.assertEqual([r["sku_name"] for r in batch_rows], [item["sku_name"] for item in teardowns])

    def test_print_one_pager_and_mobile_responsive_rules(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        css = (WEB_DIR / "styles.css").read_text(encoding="utf-8")

        # 1. Print trigger button & .no-print semantic classes in web/index.html
        for token in (
            'id="btnPrintReport"',
            'type="button"',
            'window.print()',
            'class="topbar-actions no-print"',
            '<details class="no-print"',
            'class="tm-group no-print"',
            'class="card no-print" id="batchSection"',
            'class="td-drawer no-print" id="teardownDrawer"',
        ):
            self.assertIn(token, html)

        # Print button sits inside .topbar before #singleSkuSection
        self.assertLess(html.index('class="topbar"'), html.index('id="btnPrintReport"'))
        self.assertLess(html.index('id="btnPrintReport"'), html.index('id="singleSkuSection"'))
        # styles.css must load after inline <style> so @media print & mobile overrides take precedence
        self.assertLess(html.index("</style>"), html.index('<link rel="stylesheet" href="styles.css" />'))

        # 2. @media print rules in web/styles.css
        print_idx = css.find("@media print")
        self.assertNotEqual(print_idx, -1, "@media print block missing from web/styles.css")
        print_block = css[print_idx:]
        for token in (
            "print-color-adjust: exact",
            "-webkit-print-color-adjust: exact",
            "break-inside: avoid",
            "#batchSection",
            ".no-print",
            "#FFFFFF",
            ".disclaimer",
        ):
            self.assertIn(token, print_block)
        # Outer .card wrapper (#singleSkuSection) must not have break-inside: avoid to prevent blank first page
        break_match = re.search(r"([^{]+)\{[^}]*break-inside:\s*avoid", print_block)
        self.assertIsNotNone(break_match)
        assert break_match is not None
        self.assertNotIn(".card", break_match.group(1))

        # 3. Mobile responsive breakpoints (<=640px and <=420px for 390px viewports) in web/styles.css
        self.assertIn("@media (max-width: 640px)", css)
        self.assertIn("@media (max-width: 420px)", css)
        for token in (
            ".wrap",
            ".topbar",
            ".grid-inputs",
            ".kpi-row",
            ".lp-input",
            ".lp-select",
            ".hm-select",
            ".tbl-wrap",
            "minmax(0, 1fr)",
        ):
            self.assertIn(token, css)

        # 4. Guardrails: zero external CDNs, as-of disclaimer, no banned marketplace words
        self.assertIn("Reference defaults as of 2026-11", html)
        for content in (html, css):
            self.assertNotIn("https://", content)
            self.assertNotIn("http://", content)
            for banned in ("CDK", "激活码", "卡密"):
                self.assertNotIn(banned, content)

    def test_frontend_batch_delimiter_hint_reset_rates_and_profile_proto_guard(self) -> None:
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # 1. detectBatchDelimiter helper & runBatch usage + 50-row truncation/skip hint wiring
        for token in (
            "function detectBatchDelimiter(lines)",
            'if (stripped.includes("\\t")) return "\\t";',
            'if (stripped.includes(",")) return ",";',
            'raw.split(/\\r?\\n/).filter(ln => ln.trim() !== "")',
            "const delim = detectBatchDelimiter(lines);",
            "let skippedCount = 0;",
            "let truncated = false;",
            "if (lastBatchRows.length >= 50)",
            "truncated = true;",
            "50 行上限",
            "setBatchHint(",
        ):
            self.assertIn(token, js)

        # Ensure loadBatchFile still sets imported filename hint after runBatch()
        load_file_idx = js.index("function loadBatchFile(file)")
        load_file_block = js[load_file_idx : load_file_idx + 600]
        self.assertLess(load_file_block.index("runBatch();"), load_file_block.index('setBatchHint("已导入文件："'))

        # Verify backend consistency for leading plaintext note TSV
        leading_note_tsv = (
            "2026年11月选品清单\n"
            "SKU\tRMB\tUSD\tg\tL\tW\tH\n"
            "ClipA\t11\t19.99\t95\t12\t8\t3\n"
            "BasketB\t32\t22.99\t350\t35\t28\t18\n"
        )
        rows = evaluate_batch_tsv_or_csv(leading_note_tsv)
        self.assertEqual(len(rows), 2)
        self.assertEqual([r["sku_name"] for r in rows], ["ClipA", "BasketB"])
        self.assertEqual(rows[0]["overall_verdict"], "GO")
        self.assertEqual(rows[1]["overall_verdict"], "KILL")

        # 2. resetRates() clears #savedProfileSelect, syncs logistics presets, and updates #profileHint
        reset_idx = js.index("function resetRates()")
        reset_end = js.index("function setProfileHint(msg)", reset_idx)
        reset_block = js[reset_idx:reset_end]
        for token in (
            'document.getElementById("savedProfileSelect")',
            'sel.value = "";',
            "syncLogisticsPresetButtons();",
            'setProfileHint("已恢复 2026-11 默认费率。");',
        ):
            self.assertIn(token, reset_block)

        # 3. applySavedProfile(name) guards against prototype keys like "__proto__"
        apply_idx = js.index("function applySavedProfile(name)")
        apply_end = js.index("function deleteSavedProfile()", apply_idx)
        apply_block = js[apply_idx:apply_end]
        self.assertIn("Object.prototype.hasOwnProperty.call(profiles, name)", apply_block)
        self.assertLess(
            apply_block.index("Object.prototype.hasOwnProperty.call(profiles, name)"),
            apply_block.index("const profile = profiles[name];"),
        )

    def test_bilingual_toggle_i18n_alignment_storage_and_guardrails(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # 1. #btnLangToggle placement inside .topbar-actions, type="button", no-print class, default text
        btn_match = re.search(
            r'<button\b[^>]*\bid="btnLangToggle"[^>]*>([^<]+)</button>',
            html,
        )
        self.assertIsNotNone(btn_match, "#btnLangToggle button not found in web/index.html")
        assert btn_match is not None
        btn_tag = btn_match.group(0)
        self.assertIn('type="button"', btn_tag)
        self.assertIn("no-print", btn_tag)
        self.assertEqual(btn_match.group(1).strip(), "EN / 中文")

        topbar_actions_idx = html.index('class="topbar-actions no-print"')
        btn_idx = html.index('id="btnLangToggle"')
        single_idx = html.index('id="singleSkuSection"')
        self.assertLess(topbar_actions_idx, btn_idx)
        self.assertLess(btn_idx, single_idx)

        # Static HTML remains Chinese by default
        self.assertIn('<html lang="zh-CN">', html)
        self.assertIn("1. 单 SKU 快速止损试算（零后端纯离线计算）", html)

        # 2. localStorage key "landedsku_lang_v1" with try/catch graceful fallback
        self.assertIn('const LANG_STORAGE_KEY = "landedsku_lang_v1";', js)
        for fn_name in ("function loadSavedLang()", "function saveLang(lang)"):
            fn_idx = js.index(fn_name)
            fn_block = js[fn_idx : fn_idx + 350]
            self.assertIn("try {", fn_block)
            self.assertIn("window.localStorage", fn_block)
            self.assertIn("LANG_STORAGE_KEY", fn_block)
            self.assertIn("catch (_)", fn_block)

        # Language synchronization wiring & dynamic EN labels
        for token in (
            "function applyLanguage(lang, persist)",
            "document.documentElement.lang",
            "document.title = t(",
            'querySelectorAll("[data-i18n]")',
            'querySelectorAll("[data-i18n-placeholder]")',
            '"No Breakeven"',
            '"Unreachable"',
            '"Apply"',
            '"Inspect"',
            '"Load to Calculator"',
        ):
            self.assertIn(token, js)

        # 3. Parse I18N dictionary and verify zh/en key sets are identical and cover all HTML data-i18n keys
        i18n_match = re.search(r"const\s+I18N\s*=\s*(\{[\s\S]*?\n  \});", js)
        self.assertIsNotNone(i18n_match, "I18N object not found in web/app.js")
        assert i18n_match is not None
        i18n_data = json.loads(i18n_match.group(1))
        self.assertEqual(set(i18n_data.keys()), {"zh", "en"})

        zh_keys = set(i18n_data["zh"].keys())
        en_keys = set(i18n_data["en"].keys())
        self.assertEqual(zh_keys, en_keys, f"Mismatched I18N keys: {zh_keys ^ en_keys}")
        self.assertGreaterEqual(len(zh_keys), 70)

        for lang_code in ("zh", "en"):
            for k, v in i18n_data[lang_code].items():
                self.assertIsInstance(v, str, f"I18N.{lang_code}.{k} must be a string")
                self.assertTrue(v.strip(), f"I18N.{lang_code}.{k} must not be empty")

        html_i18n_keys = set(re.findall(r'data-i18n="([^"]+)"', html))
        html_ph_keys = set(re.findall(r'data-i18n-placeholder="([^"]+)"', html))
        self.assertGreaterEqual(len(html_i18n_keys), 60)
        self.assertGreaterEqual(len(html_ph_keys), 2)
        self.assertTrue(
            html_i18n_keys.issubset(zh_keys),
            f"Missing data-i18n keys in I18N: {html_i18n_keys - zh_keys}",
        )
        self.assertTrue(
            html_ph_keys.issubset(zh_keys),
            f"Missing data-i18n-placeholder keys in I18N: {html_ph_keys - zh_keys}",
        )

        # 4. Bilingual disclaimers preserve Reference defaults as of 2026-11 and non-tax/customs/legal advice
        zh_disc = i18n_data["zh"]["disclaimer"]
        en_disc = i18n_data["en"]["disclaimer"]
        self.assertIn("Reference defaults as of 2026-11", zh_disc)
        self.assertIn("税务", zh_disc)
        self.assertIn("报关", zh_disc)
        self.assertIn("法律", zh_disc)
        self.assertIn("Reference defaults as of 2026-11", en_disc)
        self.assertIn("tax", en_disc.lower())
        self.assertIn("customs", en_disc.lower())
        self.assertIn("legal", en_disc.lower())

        # 5. NICHE_TEARDOWNS_EN covers all 10 SKUs in NICHE_TEARDOWNS
        td_match = re.search(r"const\s+NICHE_TEARDOWNS\s*=\s*(\[[\s\S]*?\]);", js)
        self.assertIsNotNone(td_match)
        assert td_match is not None
        teardowns = json.loads(td_match.group(1))
        self.assertEqual(len(teardowns), 10)

        td_en_match = re.search(r"const\s+NICHE_TEARDOWNS_EN\s*=\s*(\{[\s\S]*?\n  \});", js)
        self.assertIsNotNone(td_en_match, "NICHE_TEARDOWNS_EN object not found in web/app.js")
        assert td_en_match is not None
        teardowns_en = json.loads(td_en_match.group(1))

        expected_sku_names = {item["sku_name"] for item in teardowns}
        self.assertEqual(set(teardowns_en.keys()), expected_sku_names)
        for sku_key, en_entry in teardowns_en.items():
            for field in ("niche", "sku_name", "note"):
                self.assertIn(field, en_entry, f"Missing {field} in NICHE_TEARDOWNS_EN[{sku_key}]")
                self.assertTrue(
                    isinstance(en_entry[field], str) and en_entry[field].strip(),
                    f"Empty {field} in NICHE_TEARDOWNS_EN[{sku_key}]",
                )

        # 6. Zero external URLs and zero banned keywords across HTML and JS
        for content in (html, js):
            self.assertNotIn("https://", content)
            self.assertNotIn("http://", content)
            for banned in ("CDK", "激活码", "卡密"):
                self.assertNotIn(banned, content)

    def test_csv_formula_injection_tsv_comma_note_proto_guard_and_batch_hint_order(self) -> None:
        # 1. Backend TSV parsing when leading note line contains commas
        comma_note_tsv = (
            "导出时间: 2026-11-30, 汇率: 7.20, 仅作初筛参考\n"
            "SKU\tRMB\tUSD\tg\tL\tW\tH\n"
            "ClipOne\t11\t19.99\t95\t12\t8\t3\n"
            "BasketTwo\t32\t22.99\t350\t35\t28\t18\n"
        )
        rows = evaluate_batch_tsv_or_csv(comma_note_tsv)
        self.assertEqual(len(rows), 2)
        self.assertEqual([r["sku_name"] for r in rows], ["ClipOne", "BasketTwo"])
        self.assertEqual(rows[0]["overall_verdict"], "GO")
        self.assertEqual(rows[1]["overall_verdict"], "KILL")

        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # 2. Frontend detectBatchDelimiter prioritizes 6+ separator rows before fallback
        det_idx = js.index("function detectBatchDelimiter(lines)")
        det_end = js.index("function runBatch()", det_idx)
        det_block = js[det_idx:det_end]
        self.assertIn('stripped.split("\\t").length - 1 >= 6', det_block)
        self.assertIn('stripped.split(",").length - 1 >= 6', det_block)
        self.assertLess(
            det_block.index('stripped.split("\\t").length - 1 >= 6'),
            det_block.index('if (stripped.includes("\\t")) return "\\t";'),
        )
        self.assertLess(
            det_block.index('stripped.split(",").length - 1 >= 6'),
            det_block.index('if (stripped.includes(",")) return ",";'),
        )

        # 3. exportCsv neutralizes formula injection via sanitizeCsvCell
        san_idx = js.index("function sanitizeCsvCell(val)")
        exp_idx = js.index("function exportCsv()", san_idx)
        exp_end = js.index("function openTeardownDrawer()", exp_idx)
        san_block = js[san_idx:exp_idx]
        exp_block = js[exp_idx:exp_end]
        for token in (
            "raw.trimStart()",
            r"/^[\t\r]/.test(raw)",
            r"/^[=+\-@]/.test(trimmed)",
            '"\'" + raw',
            'safe.replace(/"/g, \'""\')',
        ):
            self.assertIn(token, san_block)
        self.assertIn("sanitizeCsvCell(r.sku_name)", exp_block)
        self.assertIn("sanitizeCsvCell(localizeChannelName(r.best.name))", exp_block)

        # 4. saveCurrentProfile blocks prototype pollution keys
        self.assertIn('new Set(["__proto__", "constructor", "prototype"])', js)
        save_idx = js.index("function saveCurrentProfile()")
        save_end = js.index("function applySavedProfile(name)", save_idx)
        save_block = js[save_idx:save_end]
        self.assertIn("RESERVED_PROFILE_NAMES.has(name)", save_block)
        self.assertLess(
            save_block.index("RESERVED_PROFILE_NAMES.has(name)"),
            save_block.index("profiles[name] = snapshot;"),
        )

        # 5. Rate edits, logistics presets, and 5x5 heatmap clicks clear #savedProfileSelect
        self.assertIn("function clearSelectedProfile()", js)
        preset_idx = js.index("function applyLogisticsPreset(key)")
        preset_end = js.index("function renderProfileOptions(selectedName)", preset_idx)
        self.assertIn("clearSelectedProfile();", js[preset_idx:preset_end])

        hm_idx = js.index("function renderSensitivityHeatmap(sku, cfg, baseResult)")
        hm_end = js.index("function renderSingle()", hm_idx)
        self.assertIn("clearSelectedProfile();", js[hm_idx:hm_end])

        dom_idx = js.index('document.addEventListener("DOMContentLoaded"')
        dom_block = js[dom_idx:]
        self.assertIn('if (el.id && el.id.startsWith("o")) {\n          clearSelectedProfile();', dom_block)

        # 6. importTeardownsToBatch and #btnBatchSample call runBatch() before setBatchHint(...)
        td_idx = js.index("function importTeardownsToBatch()")
        td_end = js.index("function renderTeardownDrawer()", td_idx)
        td_block = js[td_idx:td_end]
        self.assertLess(td_block.index("runBatch();"), td_block.index("setBatchHint("))
        self.assertIn("lastBatchRows.length", td_block)

        sample_idx = js.index('document.getElementById("btnBatchSample").addEventListener("click"')
        sample_end = js.index('document.getElementById("btnRunBatch").addEventListener("click"', sample_idx)
        sample_block = js[sample_idx:sample_end]
        self.assertLess(sample_block.index("runBatch();"), sample_block.index('setBatchHint("Loaded '))
        self.assertLess(sample_block.rindex("runBatch();"), sample_block.index('setBatchHint("已载入 '))

    def test_build_companion_xlsx_structure_rates_formulas_alignment_and_security(self) -> None:
        skus = [
            SkuInput("Cable Clips 6pk", 11.0, 19.99, 95.0, 12.0, 8.0, 3.0),
            SkuInput("Plush Basket (Dim Trap)", 32.0, 22.99, 350.0, 35.0, 28.0, 18.0),
            SkuInput("Folding Phone Stand", 24.0, 24.99, 220.0, 16.0, 12.0, 6.0),
        ]
        overrides = {"freight_usd_per_kg": 9.25, "section301_tariff_pct": 30.0}
        xlsx_bytes = build_companion_xlsx(skus, overrides=overrides, target_margin_pct=25.0)

        # 1. Valid ZIP, exact 7 macro-free OOXML parts, zero macros/vbaProject
        buf = io.BytesIO(xlsx_bytes)
        self.assertTrue(zipfile.is_zipfile(buf))
        with zipfile.ZipFile(buf, "r") as zf:
            self.assertIsNone(zf.testzip())
            names = set(zf.namelist())
            expected_parts = {
                "[Content_Types].xml",
                "_rels/.rels",
                "xl/workbook.xml",
                "xl/_rels/workbook.xml.rels",
                "xl/styles.xml",
                "xl/worksheets/sheet1.xml",
                "xl/worksheets/sheet2.xml",
            }
            self.assertEqual(names, expected_parts)
            for name in names:
                self.assertNotIn("vba", name.lower())
                self.assertNotIn("macro", name.lower())
                self.assertFalse(name.lower().endswith(".bin"))

            # 2. All XML parts well-formed via ElementTree.fromstring
            parsed: dict[str, ET.Element] = {}
            raw_xml: dict[str, str] = {}
            for name in sorted(names):
                xml_str = zf.read(name).decode("utf-8")
                raw_xml[name] = xml_str
                parsed[name] = ET.fromstring(xml_str)
                for banned in ("CDK", "激活码", "卡密"):
                    self.assertNotIn(banned, xml_str)

        # Macro-free content type check
        self.assertIn(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
            raw_xml["[Content_Types].xml"],
        )
        self.assertNotIn("macroEnabled", raw_xml["[Content_Types].xml"])

        # 3. Workbook sheet names: Rates and SKU_Matrix
        ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        wb_sheets = [el.attrib["name"] for el in parsed["xl/workbook.xml"].findall(".//s:sheet", ns)]
        self.assertEqual(wb_sheets, ["Rates", "SKU_Matrix"])

        # 4. Rates sheet: all 24 editable rates + target_margin_pct + disclaimer
        sheet1 = parsed["xl/worksheets/sheet1.xml"]
        s1_cells: dict[str, str] = {}
        for c in sheet1.findall(".//s:c", ns):
            ref = c.attrib["r"]
            t_el = c.find(".//s:t", ns)
            v_el = c.find("s:v", ns)
            if t_el is not None and t_el.text is not None:
                s1_cells[ref] = t_el.text
            elif v_el is not None and v_el.text is not None:
                s1_cells[ref] = v_el.text

        s1_all_text = " ".join(s1_cells.values())
        self.assertIn("Reference defaults as of 2026-11", s1_all_text)
        self.assertIn("not tax, customs, or legal advice", s1_all_text)

        rate_keys_in_sheet: dict[str, float] = {}
        for row_num in range(4, 29):
            key = s1_cells.get(f"A{row_num}")
            val_str = s1_cells.get(f"C{row_num}")
            self.assertIsNotNone(key)
            self.assertIsNotNone(val_str)
            assert key is not None and val_str is not None
            rate_keys_in_sheet[key] = float(val_str)

        numeric_default_keys = {k for k, v in DEFAULT_RATES.items() if isinstance(v, (int, float))}
        self.assertEqual(len(numeric_default_keys), 24)
        self.assertEqual(set(rate_keys_in_sheet.keys()), numeric_default_keys | {"target_margin_pct"})
        self.assertAlmostEqual(rate_keys_in_sheet["freight_usd_per_kg"], 9.25, places=4)
        self.assertAlmostEqual(rate_keys_in_sheet["section301_tariff_pct"], 30.0, places=4)
        self.assertAlmostEqual(rate_keys_in_sheet["target_margin_pct"], 25.0, places=4)

        # 5. SKU_Matrix sheet: formulas referencing Rates!$C$... + cached values aligned with evaluate_sku
        sheet2 = parsed["xl/worksheets/sheet2.xml"]
        s2_cells: dict[str, ET.Element] = {c.attrib["r"]: c for c in sheet2.findall(".//s:c", ns)}

        for idx, sku in enumerate(skus, start=2):
            expected = evaluate_sku(sku, overrides=overrides, target_margin_pct=25.0)
            # Check formulas exist, have no leading '=', and reference Rates!$C$
            for col in ("H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U"):
                cell = s2_cells[f"{col}{idx}"]
                f_el = cell.find("s:f", ns)
                v_el = cell.find("s:v", ns)
                self.assertIsNotNone(f_el, f"Cell {col}{idx} missing <f>")
                self.assertIsNotNone(v_el, f"Cell {col}{idx} missing <v>")
                assert f_el is not None and f_el.text is not None
                self.assertFalse(f_el.text.startswith("="), f"OOXML <f> must not start with '=': {f_el.text}")

            # Verify key formula constructs and Rates!$C$ references
            self.assertIn("Rates!$C$", s2_cells[f"H{idx}"].find("s:f", ns).text or "")
            self.assertIn("MAX(", s2_cells[f"J{idx}"].find("s:f", ns).text or "")
            self.assertIn("IF(", s2_cells[f"K{idx}"].find("s:f", ns).text or "")
            self.assertIn("Rates!$C$", s2_cells[f"L{idx}"].find("s:f", ns).text or "")
            self.assertIn("Rates!$C$", s2_cells[f"M{idx}"].find("s:f", ns).text or "")
            self.assertIn("Rates!$C$", s2_cells[f"N{idx}"].find("s:f", ns).text or "")
            for ch_col in ("O", "P", "Q", "R", "S"):
                self.assertIn("Rates!$C$", s2_cells[f"{ch_col}{idx}"].find("s:f", ns).text or "")
            self.assertIn("MAX(", s2_cells[f"T{idx}"].find("s:f", ns).text or "")
            self.assertIn("IF(", s2_cells[f"U{idx}"].find("s:f", ns).text or "")

            # Verify cached values align with evaluate_sku within <= $0.01 / 0.1%
            self.assertAlmostEqual(float(s2_cells[f"H{idx}"].find("s:v", ns).text), expected["cogs_usd"], delta=0.01)
            self.assertAlmostEqual(float(s2_cells[f"I{idx}"].find("s:v", ns).text), float(expected["weight"]["volumetric_kg"]), delta=0.001)
            self.assertAlmostEqual(float(s2_cells[f"J{idx}"].find("s:v", ns).text), float(expected["weight"]["chargeable_kg"]), delta=0.001)
            self.assertEqual(
                s2_cells[f"K{idx}"].find("s:v", ns).text,
                "DIM_TRAP" if expected["weight"]["is_dim_trap"] else "OK",
            )
            self.assertAlmostEqual(float(s2_cells[f"L{idx}"].find("s:v", ns).text), expected["freight_usd"], delta=0.01)
            self.assertAlmostEqual(float(s2_cells[f"M{idx}"].find("s:v", ns).text), expected["tariff_usd"], delta=0.01)
            self.assertAlmostEqual(float(s2_cells[f"N{idx}"].find("s:v", ns).text), expected["landed_cost_usd"], delta=0.01)
            for ch_idx, ch_col in enumerate(("O", "P", "Q", "R", "S")):
                self.assertAlmostEqual(
                    float(s2_cells[f"{ch_col}{idx}"].find("s:v", ns).text),
                    expected["channels"][ch_idx]["net_margin_pct"],
                    delta=0.1,
                )
            self.assertAlmostEqual(float(s2_cells[f"T{idx}"].find("s:v", ns).text), expected["best_margin_pct"], delta=0.1)
            self.assertEqual(s2_cells[f"U{idx}"].find("s:v", ns).text, expected["overall_verdict"])

    def test_build_companion_xlsx_formula_injection_and_xml_escaping(self) -> None:
        dangerous_names = [
            "=CMD|' /C calc'!A0",
            "+1+1",
            "-2+3",
            "@SUM(A1:A2)",
            "\t=HYPERLINK(\"http://evil\")",
            "\r+1+2",
            "Mug <A&B> \"Deluxe\" 'Pro'",
        ]
        skus = [
            SkuInput(name, 11.0, 19.99, 95.0, 12.0, 8.0, 3.0)
            for name in dangerous_names
        ]
        xlsx_bytes = build_companion_xlsx(skus)
        with zipfile.ZipFile(io.BytesIO(xlsx_bytes), "r") as zf:
            sheet2 = ET.fromstring(zf.read("xl/worksheets/sheet2.xml").decode("utf-8"))

        ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        s2_cells = {c.attrib["r"]: c for c in sheet2.findall(".//s:c", ns)}

        for idx, raw_name in enumerate(dangerous_names, start=2):
            t_el = s2_cells[f"A{idx}"].find(".//s:t", ns)
            self.assertIsNotNone(t_el)
            assert t_el is not None and t_el.text is not None
            if raw_name[0] in ("=", "+", "-", "@", "\t", "\r"):
                self.assertTrue(
                    t_el.text.startswith("'"),
                    f"Expected leading single-quote neutralization for {raw_name!r}, got {t_el.text!r}",
                )
            else:
                self.assertEqual(t_el.text, raw_name)

    def test_cli_export_xlsx_end_to_end_and_serve_help_regression(self) -> None:
        repo_root = Path(__file__).resolve().parent.parent
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)

            # 1. Default 5 built-in sample SKUs
            out_default = tmp / "nested" / "companion_default.xlsx"
            proc1 = subprocess.run(
                [sys.executable, "-m", "landedsku", "export-xlsx", "--out", str(out_default)],
                cwd=str(repo_root),
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc1.returncode, 0, proc1.stderr)
            self.assertIn("5", proc1.stdout)
            self.assertIn(str(out_default), proc1.stdout)
            self.assertTrue(out_default.is_file())

            with zipfile.ZipFile(out_default, "r") as zf:
                sheet2 = ET.fromstring(zf.read("xl/worksheets/sheet2.xml").decode("utf-8"))
            ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
            rows = sheet2.findall(".//s:sheetData/s:row", ns)
            # 1 header row + 5 built-in sample SKUs
            self.assertEqual(len(rows), 6)

            # 2. Custom --input CSV and --target-margin
            in_csv = tmp / "skus.csv"
            in_csv.write_text(
                "SKU,RMB,USD,g,L,W,H\n"
                "ClipAlpha,11,19.99,95,12,8,3\n"
                "BasketBeta,32,22.99,350,35,28,18\n",
                encoding="utf-8",
            )
            out_custom = tmp / "companion_custom.xlsx"
            proc2 = subprocess.run(
                [
                    sys.executable,
                    "-m",
                    "landedsku",
                    "export-xlsx",
                    "--input",
                    str(in_csv),
                    "--out",
                    str(out_custom),
                    "--target-margin",
                    "28.5",
                ],
                cwd=str(repo_root),
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc2.returncode, 0, proc2.stderr)
            self.assertIn("2", proc2.stdout)
            self.assertTrue(out_custom.is_file())

            with zipfile.ZipFile(out_custom, "r") as zf:
                sheet1 = ET.fromstring(zf.read("xl/worksheets/sheet1.xml").decode("utf-8"))
                sheet2_custom = ET.fromstring(zf.read("xl/worksheets/sheet2.xml").decode("utf-8"))
            s1_c28 = {c.attrib["r"]: c for c in sheet1.findall(".//s:c", ns)}["C28"].find("s:v", ns)
            self.assertIsNotNone(s1_c28)
            assert s1_c28 is not None and s1_c28.text is not None
            self.assertAlmostEqual(float(s1_c28.text), 28.5, places=2)
            self.assertEqual(len(sheet2_custom.findall(".//s:sheetData/s:row", ns)), 3)

            # 3. Verify existing serve subcommand remains intact
            proc_serve = subprocess.run(
                [sys.executable, "-m", "landedsku", "serve", "--help"],
                cwd=str(repo_root),
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_serve.returncode, 0, proc_serve.stderr)
            self.assertIn("--host", proc_serve.stdout)
            self.assertIn("--port", proc_serve.stdout)

    def test_logistics_compare_cards_markup_i18n_and_js_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # DOM presence and strict ordering: #sensitivitySection < #sensitivityBody < #logisticsCompareSection < #logisticsCompareGrid < .disclaimer
        for token in (
            'id="logisticsCompareSection"',
            'id="logisticsCompareGrid"',
            'data-i18n="lcTitle"',
            'data-i18n="lcSub"',
            ".lc-grid",
            ".lc-card",
            ".lc-active",
            ".lc-best-tag",
            "@media (max-width: 640px)",
            "@media (max-width: 420px)",
            "@media print",
        ):
            self.assertIn(token, html)

        self.assertLess(html.index('id="sensitivitySection"'), html.index('id="logisticsCompareSection"'))
        self.assertLess(html.index('id="sensitivityBody"'), html.index('id="logisticsCompareSection"'))
        self.assertLess(html.index('id="logisticsCompareSection"'), html.index('id="logisticsCompareGrid"'))
        self.assertLess(html.index('id="logisticsCompareGrid"'), html.index('class="disclaimer"'))

        # Guardrails: zero CDN, disclaimer, no banned marketplace words
        self.assertIn("Reference defaults as of 2026-11", html)
        self.assertNotIn("https://", html)
        self.assertNotIn("http://", html)
        for banned in ("CDK", "激活码", "卡密"):
            self.assertNotIn(banned, html)

        # JS wiring: renderLogisticsComparison reuses LOGISTICS_PRESETS, evaluateSku, and applyLogisticsPreset
        for token in (
            "function renderLogisticsComparison(sku, cfg, baseResult)",
            "renderLogisticsComparison(sku, cfg, r);",
            'const presetKeys = ["air_express", "air_cargo", "sea_ddp", "us_warehouse"];',
            "const res = evaluateSku(sku, presetCfg);",
            "applyLogisticsPreset(key);",
        ):
            self.assertIn(token, js)

        # I18N.zh and I18N.en key parity including lcTitle & lcSub
        m_i18n = re.search(r"const\s+I18N\s*=\s*(\{.*?\n  \});", js, re.DOTALL)
        self.assertIsNotNone(m_i18n, "I18N dictionary not found in web/app.js")
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        self.assertIn("lcTitle", i18n_data["zh"])
        self.assertIn("lcSub", i18n_data["zh"])

    def test_logistics_4_presets_dim_trap_strict_margin_improvement(self) -> None:
        dim_trap_sku = SkuInput(
            "Plush Basket",
            cost_rmb=32.0,
            sell_price_usd=22.99,
            weight_g=350.0,
            length_cm=35.0,
            width_cm=28.0,
            height_cm=18.0,
        )
        presets = [
            ("air_express", {"dim_divisor_cm": 5000.0, "freight_usd_per_kg": 8.50, "customs_clearance_usd": 1.20}),
            ("air_cargo", {"dim_divisor_cm": 6000.0, "freight_usd_per_kg": 6.20, "customs_clearance_usd": 1.00}),
            ("sea_ddp", {"dim_divisor_cm": 6000.0, "freight_usd_per_kg": 2.20, "customs_clearance_usd": 0.60}),
            ("us_warehouse", {"dim_divisor_cm": 6000.0, "freight_usd_per_kg": 1.40, "customs_clearance_usd": 0.45}),
        ]
        results = [evaluate_sku(dim_trap_sku, overrides=ov) for _, ov in presets]
        for idx in range(len(results) - 1):
            cur = results[idx]
            nxt = results[idx + 1]
            self.assertLess(nxt["freight_usd"], cur["freight_usd"])
            self.assertLess(nxt["landed_cost_usd"], cur["landed_cost_usd"])
            self.assertGreater(nxt["best_margin_pct"], cur["best_margin_pct"])

    def test_best_channel_breaks_rounded_margin_tie_using_unrounded_margin(self) -> None:
        # Amazon FBA = 19.96% (rounds to 20.0%, TUNE) vs TikTok Shop (US) = 20.04% (rounds to 20.0%, GO)
        sku = SkuInput("TieBreaker SKU", cost_rmb=0.0, sell_price_usd=100.0, weight_g=0.0, length_cm=0.0, width_cm=0.0, height_cm=0.0)
        res = evaluate_sku(
            sku,
            overrides={
                "customs_clearance_usd": 0.0,
                "return_rate_pct": 0.0,
                "target_ad_acos_pct": 0.0,
                "amazon_referral_pct": 80.04,
                "amazon_fba_fulfillment_usd": 0.0,
                "amazon_placement_and_storage_usd": 0.0,
                "tiktok_referral_pct": 79.96,
                "tiktok_affiliate_pct": 0.0,
                "tiktok_local_ship_usd": 0.0,
                "temu_semi_commission_pct": 90.0,
                "temu_local_ship_usd": 0.0,
                "shopify_payment_pct": 90.0,
                "shopify_payment_fixed_usd": 0.0,
                "shopify_local_ship_usd": 0.0,
                "etsy_referral_pct": 90.0,
                "etsy_payment_pct": 0.0,
                "etsy_payment_fixed_usd": 0.0,
                "etsy_offsite_ad_pct": 0.0,
                "etsy_local_ship_usd": 0.0,
            },
        )
        amz = res["channels"][0]
        tt = res["channels"][1]
        self.assertEqual(amz["net_margin_pct"], 20.0)
        self.assertEqual(amz["verdict"], "TUNE")
        self.assertEqual(tt["net_margin_pct"], 20.0)
        self.assertEqual(tt["verdict"], "GO")
        self.assertEqual(res["best_channel"], "TikTok Shop (US)")
        self.assertEqual(res["overall_verdict"], "GO")

    def test_batch_tsv_unclosed_quote_does_not_swallow_following_rows(self) -> None:
        tsv = (
            "SKU\tRMB\tUSD\tg\tL\tW\tH\n"
            '"12寸 LED 补光灯\t15\t24.99\t200\t18\t12\t5\n'
            "磁吸理线扣6件套\t11\t19.99\t95\t12\t8\t3\n"
            "桌面手机支架\t18\t25.99\t210\t16\t10\t4\n"
        )
        rows = evaluate_batch_tsv_or_csv(tsv)
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[0]["sku_name"], '"12寸 LED 补光灯')
        self.assertEqual(rows[1]["sku_name"], "磁吸理线扣6件套")
        self.assertEqual(rows[2]["sku_name"], "桌面手机支架")

    def test_zero_cost_solve_min_price_clamps_to_one_cent_and_lang_switch_clears_hints(self) -> None:
        min_price = solve_min_price_usd(
            0.0,
            0.0,
            10.0,
            return_rate_pct=6.0,
            target_ad_acos_pct=15.0,
            target_margin_pct=20.0,
        )
        self.assertEqual(min_price, 0.01)
        assert min_price is not None
        closed_loop = evaluate_sku(
            SkuInput("Free Sample", cost_rmb=0.0, sell_price_usd=min_price, weight_g=0.0, length_cm=0.0, width_cm=0.0, height_cm=0.0),
            overrides={
                "customs_clearance_usd": 0.0,
                "amazon_fba_fulfillment_usd": 0.0,
                "amazon_placement_and_storage_usd": 0.0,
                "tiktok_local_ship_usd": 0.0,
                "temu_local_ship_usd": 0.0,
                "shopify_payment_fixed_usd": 0.0,
                "shopify_local_ship_usd": 0.0,
                "etsy_payment_fixed_usd": 0.0,
                "etsy_local_ship_usd": 0.0,
            },
        )
        self.assertEqual(closed_loop["sell_price_usd"], 0.01)

        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")
        for token in (
            "Math.ceil(((landed + fixedExtra) / denom) * 100 - 1e-9) / 100",
            "Math.max(0.01, rawMin)",
            'setProfileHint("")',
            'setBatchHint("")',
            '"折叠桌面手机支架"',
            '"Foldable Desk Phone Stand"',
        ):
            self.assertIn(token, js)

    def test_solve_max_cost_rmb_closed_loop_all_5_channels_and_validation(self) -> None:
        cfg = DEFAULT_RATES
        base_sku = SkuInput(
            "Folding Phone Stand",
            cost_rmb=24.0,
            sell_price_usd=29.99,
            weight_g=220.0,
            length_cm=16.0,
            width_cm=12.0,
            height_cm=6.0,
        )
        fx = float(cfg["fx_rmb_per_usd"])
        wt = compute_chargeable_weight_kg(
            base_sku.weight_g,
            base_sku.length_cm,
            base_sku.width_cm,
            base_sku.height_cm,
            dim_divisor_cm=float(cfg["dim_divisor_cm"]),
        )
        freight = float(wt["chargeable_kg"]) * float(cfg["freight_usd_per_kg"])
        clearance = float(cfg["customs_clearance_usd"])
        total_tariff = float(cfg["base_duty_pct"]) + float(cfg["section301_tariff_pct"])
        channel_specs = [
            ("amazon_fba", float(cfg["amazon_referral_pct"]), float(cfg["amazon_fba_fulfillment_usd"]) + float(cfg["amazon_placement_and_storage_usd"])),
            ("tiktok_us", float(cfg["tiktok_referral_pct"]) + float(cfg["tiktok_affiliate_pct"]), float(cfg["tiktok_local_ship_usd"])),
            ("temu_semi", float(cfg["temu_semi_commission_pct"]), float(cfg["temu_local_ship_usd"])),
            ("shopify", float(cfg["shopify_payment_pct"]), float(cfg["shopify_payment_fixed_usd"]) + float(cfg["shopify_local_ship_usd"])),
            ("etsy", float(cfg["etsy_referral_pct"]) + float(cfg["etsy_payment_pct"]) + float(cfg["etsy_offsite_ad_pct"]), float(cfg["etsy_payment_fixed_usd"]) + float(cfg["etsy_local_ship_usd"])),
        ]

        for target_margin in (15.0, 20.0, 25.0):
            base_res = evaluate_sku(base_sku, target_margin_pct=target_margin)
            for idx, (ch_key, var_rate, fixed_extra) in enumerate(channel_specs):
                max_cost = solve_max_cost_rmb(
                    base_sku.sell_price_usd,
                    freight,
                    clearance,
                    fixed_extra,
                    var_rate,
                    fx_rmb_per_usd=fx,
                    total_tariff_pct=total_tariff,
                    return_rate_pct=float(cfg["return_rate_pct"]),
                    target_ad_acos_pct=float(cfg["target_ad_acos_pct"]),
                    target_margin_pct=target_margin,
                )
                self.assertIsNotNone(max_cost, f"{ch_key} should have achievable max cost at {target_margin}%")
                assert max_cost is not None
                self.assertGreaterEqual(max_cost, 0.0)
                self.assertEqual(base_res["channels"][idx]["key"], ch_key)
                self.assertEqual(base_res["channels"][idx]["target_max_cost_rmb"], max_cost)

                closed_sku = SkuInput(
                    base_sku.sku_name,
                    cost_rmb=max_cost,
                    sell_price_usd=base_sku.sell_price_usd,
                    weight_g=base_sku.weight_g,
                    length_cm=base_sku.length_cm,
                    width_cm=base_sku.width_cm,
                    height_cm=base_sku.height_cm,
                )
                re_res = evaluate_sku(closed_sku, target_margin_pct=target_margin)
                self.assertGreaterEqual(re_res["channels"][idx]["net_margin_pct"], target_margin)
                self.assertLess(re_res["channels"][idx]["net_margin_pct"] - target_margin, 0.25)

        # Validation: non-finite or bool inputs raise ValueError
        for bad in (float("nan"), float("inf"), float("-inf"), True):
            with self.assertRaises(ValueError):
                solve_max_cost_rmb(
                    bad, 1.0, 1.0, 4.0, 15.0,
                    fx_rmb_per_usd=7.2, total_tariff_pct=30.0,
                    return_rate_pct=6.0, target_ad_acos_pct=15.0, target_margin_pct=20.0,
                )
            with self.assertRaises(ValueError):
                solve_max_cost_rmb(
                    25.0, 1.0, 1.0, 4.0, 15.0,
                    fx_rmb_per_usd=bad, total_tariff_pct=30.0,
                    return_rate_pct=6.0, target_ad_acos_pct=15.0, target_margin_pct=20.0,
                )

    def test_dim_trap_max_cost_unreachable_and_safe_height_compression(self) -> None:
        trap = SkuInput(
            "Plush Basket",
            cost_rmb=32.0,
            sell_price_usd=22.99,
            weight_g=350.0,
            length_cm=35.0,
            width_cm=28.0,
            height_cm=18.0,
        )
        res_trap = evaluate_sku(trap, target_margin_pct=20.0)
        self.assertTrue(res_trap["weight"]["is_dim_trap"])
        for ch in res_trap["channels"]:
            self.assertIsNone(ch["target_max_cost_rmb"])

        safe_h = res_trap["weight"]["max_safe_height_cm"]
        self.assertIsNotNone(safe_h)
        assert safe_h is not None
        # floor((0.35 * 5000) / (35 * 28) * 10) / 10 = floor(17.857) / 10 = 1.7
        self.assertAlmostEqual(safe_h, 1.7, places=2)

        compressed = SkuInput(
            trap.sku_name,
            cost_rmb=trap.cost_rmb,
            sell_price_usd=trap.sell_price_usd,
            weight_g=trap.weight_g,
            length_cm=trap.length_cm,
            width_cm=trap.width_cm,
            height_cm=safe_h,
        )
        res_comp = evaluate_sku(compressed, target_margin_pct=20.0)
        self.assertFalse(res_comp["weight"]["is_dim_trap"])
        self.assertLessEqual(
            float(res_comp["weight"]["volumetric_kg"]),
            float(res_comp["weight"]["actual_kg"]),
        )
        self.assertLess(res_comp["freight_usd"], res_trap["freight_usd"])
        self.assertLess(res_comp["landed_cost_usd"], res_trap["landed_cost_usd"])
        self.assertGreater(res_comp["best_margin_pct"], res_trap["best_margin_pct"])

        # Zero length or width returns None for max_safe_height_cm
        wt_zero = compute_chargeable_weight_kg(350.0, 0.0, 28.0, 18.0, dim_divisor_cm=5000.0)
        self.assertIsNone(wt_zero["max_safe_height_cm"])
        wt_zero_w = compute_chargeable_weight_kg(350.0, 35.0, 0.0, 18.0, dim_divisor_cm=5000.0)
        self.assertIsNone(wt_zero_w["max_safe_height_cm"])

    def test_supplier_negotiation_and_box_slimming_js_and_i18n_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # Guardrails: zero CDN, disclaimer, no banned marketplace words
        self.assertIn("Reference defaults as of 2026-11", html)
        self.assertNotIn("https://", html)
        self.assertNotIn("http://", html)
        for banned in ("CDK", "激活码", "卡密"):
            self.assertNotIn(banned, html)
            self.assertNotIn(banned, js)

        # JS formula & dynamic card wiring
        for token in (
            "function solveMaxCostRmb(price, freight, clearance, fixedExtra, varRatePct, cfg, targetMarginPct)",
            "Math.floor(maxCogsUsd * cfg.fx_rmb_per_usd * 100 + 1e-9) / 100",
            "const safeHeightCm = (sku.length_cm > 0 && sku.width_cm > 0)",
            "dimFreightSaveUsd",
            "function renderSupplierNegotiation(sku, cfg, result, targetMarginPct)",
            'sec.id = "supplierNegSection"',
            'document.getElementById("sensitivitySection")',
            "sensSec.parentNode.insertBefore(sec, sensSec)",
            'document.getElementById("fCostRmb")',
            'document.getElementById("fH")',
            "renderSupplierNegotiation(sku, cfg, r, targetMarginPct);",
            "有余量 +¥",
            "¥0 拿货仍亏，须先降运费/提价",
            "套用安全盒高",
        ):
            self.assertIn(token, js)

        # I18N.zh and I18N.en key parity including negotiation keys
        m_i18n = re.search(r"const\s+I18N\s*=\s*(\{.*?\n  \});", js, re.DOTALL)
        self.assertIsNotNone(m_i18n, "I18N dictionary not found in web/app.js")
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        for key in (
            "negTitle",
            "negSub",
            "negThChannel",
            "negThMaxCost",
            "negThGap",
            "negThAction",
            "negApply",
            "negApplyHeight",
            "negUnreachable",
        ):
            self.assertIn(key, i18n_data["zh"])
            self.assertIn(key, i18n_data["en"])

    def test_batch_offline_xlsx_export_markup_i18n_zip_and_ooxml_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # 1. HTML button markup & strict placement immediately after #btnExportCsv
        btn_csv_markup = '<button class="btn" type="button" id="btnExportCsv" data-i18n="btnExportCsv">导出 UTF-8 CSV</button>'
        btn_xlsx_markup = '<button class="btn" type="button" id="btnExportXlsx" data-i18n="btnExportXlsx">导出公式版 .xlsx</button>'
        self.assertIn(btn_csv_markup, html)
        self.assertIn(btn_xlsx_markup, html)
        self.assertLess(html.index('id="batchSection"'), html.index(btn_csv_markup))
        self.assertLess(html.index(btn_csv_markup), html.index(btn_xlsx_markup))
        self.assertLess(html.index(btn_xlsx_markup), html.index('id="batchInput"'))

        # 2. Zero external URLs, disclaimer, and zero banned words across HTML and JS
        self.assertIn("Reference defaults as of 2026-11", html)
        for content in (html, js):
            self.assertNotIn("https://", content)
            self.assertNotIn("http://", content)
            for banned in ("CDK", "激活码", "卡密"):
                self.assertNotIn(banned, content)

        # 3. I18N.zh and I18N.en parity including btnExportXlsx
        m_i18n = re.search(r"const\s+I18N\s*=\s*(\{.*?\n  \});", js, re.DOTALL)
        self.assertIsNotNone(m_i18n, "I18N dictionary not found in web/app.js")
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        self.assertEqual(i18n_data["zh"]["btnExportXlsx"], "导出公式版 .xlsx")
        self.assertTrue(i18n_data["en"]["btnExportXlsx"].strip())

        # 4. Pure JS CRC-32 + ZIP STORE packer and 7 macro-free OOXML parts
        for token in (
            "const CRC32_TABLE =",
            "0xEDB88320",
            "function crc32Bytes(bytes)",
            "function packZipStore(entries)",
            "new TextEncoder()",
            "new Uint8Array(",
            "new DataView(",
            "0x04034b50",
            "0x02014b50",
            "0x06054b50",
            '"[Content_Types].xml"',
            '"_rels/.rels"',
            '"xl/workbook.xml"',
            '"xl/_rels/workbook.xml.rels"',
            '"xl/styles.xml"',
            '"xl/worksheets/sheet1.xml"',
            '"xl/worksheets/sheet2.xml"',
            '<sheet name="Rates" sheetId="1" r:id="rId1"/>',
            '<sheet name="SKU_Matrix" sheetId="2" r:id="rId2"/>',
            "Reference defaults as of 2026-11",
            "not tax, customs, or legal advice",
            '"target_margin_pct"',
            "Rates!$C$",
            "function stripXmlIllegalChars(text)",
            "function sanitizeXlsxText(value)",
            "function escapeXmlText(text)",
            "function xlsxInlineStrCell(ref, text, style, sanitize)",
            "function xlsxFormulaNumCell(ref, formula, cachedValue, style)",
            "function xlsxFormulaStrCell(ref, formula, cachedValue, style)",
            "function buildXlsxBytes(rows, cfg, targetMarginPct)",
            "function exportXlsx()",
            "const rows = getVisibleBatchRows();",
            '"landedsku_go_kill_matrix.xlsx"',
            '"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"',
            'document.getElementById("btnExportXlsx")',
            'btnExportXlsx.addEventListener("click", exportXlsx)',
        ):
            self.assertIn(token, js)

        # Macro-free guardrail in JS
        for macro_token in ("vbaProject", "macroEnabled", ".xlsm"):
            self.assertNotIn(macro_token, js)

        # 5. Verify XLSX_RATE_SPECS in web/app.js covers all 24 numeric DEFAULT_RATES keys
        m_specs = re.search(r"const\s+XLSX_RATE_SPECS\s*=\s*\[(.*?)\n  \];", js, re.DOTALL)
        self.assertIsNotNone(m_specs, "XLSX_RATE_SPECS not found in web/app.js")
        assert m_specs is not None
        js_spec_keys = re.findall(r'\[\s*"([a-z0-9_]+)"\s*,', m_specs.group(1))
        py_numeric_keys = [k for k, v in DEFAULT_RATES.items() if isinstance(v, (int, float))]
        self.assertEqual(len(js_spec_keys), 24)
        self.assertEqual(js_spec_keys, py_numeric_keys)

    def test_order_cashflow_closed_loop_and_channel_selection(self) -> None:
        healthy = SkuInput(
            "Cable Clips 6pk",
            cost_rmb=11.0,
            sell_price_usd=19.99,
            weight_g=95.0,
            length_cm=12.0,
            width_cm=8.0,
            height_cm=3.0,
        )
        sku_res = evaluate_sku(healthy)
        best_cf_none = evaluate_order_cashflow(healthy, order_qty=300)
        best_cf_best = evaluate_order_cashflow(healthy, order_qty=300, channel_key="best")
        self.assertEqual(best_cf_none, best_cf_best)
        self.assertEqual(best_cf_none["channel"], sku_res["best_channel"])
        self.assertEqual(best_cf_none["order_qty"], 300)
        self.assertTrue(best_cf_none["recoverable"])
        self.assertIsNotNone(best_cf_none["breakeven_units"])
        self.assertIsNotNone(best_cf_none["breakeven_sellthrough_pct"])
        self.assertIsNotNone(best_cf_none["cash_on_cash_roi_pct"])

        # Component sum matches upfront landed capital within rounding tolerance ($0.02)
        parts_sum = (
            best_cf_none["factory_cogs_usd"]
            + best_cf_none["freight_total_usd"]
            + best_cf_none["duty_clearance_total_usd"]
        )
        self.assertAlmostEqual(parts_sum, best_cf_none["upfront_landed_capital_usd"], delta=0.02)

        # Closed-loop breakeven check across all 5 channels and multiple MOQ tiers
        cfg = DEFAULT_RATES
        fx = float(cfg["fx_rmb_per_usd"])
        cogs_usd = healthy.cost_rmb / fx
        wt = compute_chargeable_weight_kg(
            healthy.weight_g,
            healthy.length_cm,
            healthy.width_cm,
            healthy.height_cm,
            dim_divisor_cm=float(cfg["dim_divisor_cm"]),
        )
        freight_usd = float(wt["chargeable_kg"]) * float(cfg["freight_usd_per_kg"])
        tariff_usd = cogs_usd * ((float(cfg["base_duty_pct"]) + float(cfg["section301_tariff_pct"])) / 100.0)
        landed_usd = cogs_usd + freight_usd + tariff_usd + float(cfg["customs_clearance_usd"])
        ret_allow = healthy.sell_price_usd * (float(cfg["return_rate_pct"]) / 100.0)
        ad_spend = healthy.sell_price_usd * (float(cfg["target_ad_acos_pct"]) / 100.0)

        ch_fees = {
            "amazon_fba": (
                healthy.sell_price_usd * (float(cfg["amazon_referral_pct"]) / 100.0),
                float(cfg["amazon_fba_fulfillment_usd"]) + float(cfg["amazon_placement_and_storage_usd"]),
            ),
            "tiktok_us": (
                healthy.sell_price_usd * ((float(cfg["tiktok_referral_pct"]) + float(cfg["tiktok_affiliate_pct"])) / 100.0),
                float(cfg["tiktok_local_ship_usd"]),
            ),
            "temu_semi": (
                healthy.sell_price_usd * (float(cfg["temu_semi_commission_pct"]) / 100.0),
                float(cfg["temu_local_ship_usd"]),
            ),
            "shopify": (
                healthy.sell_price_usd * (float(cfg["shopify_payment_pct"]) / 100.0) + float(cfg["shopify_payment_fixed_usd"]),
                float(cfg["shopify_local_ship_usd"]),
            ),
            "etsy": (
                healthy.sell_price_usd * ((float(cfg["etsy_referral_pct"]) + float(cfg["etsy_payment_pct"]) + float(cfg["etsy_offsite_ad_pct"])) / 100.0)
                + float(cfg["etsy_payment_fixed_usd"]),
                float(cfg["etsy_local_ship_usd"]),
            ),
        }

        for qty in (100, 300, 500, 1000):
            upfront_exact = landed_usd * qty
            for ch_key, (pf, fulf) in ch_fees.items():
                cf = evaluate_order_cashflow(healthy, order_qty=qty, channel_key=ch_key)
                self.assertEqual(cf["channel_key"], ch_key)
                self.assertEqual(cf["order_qty"], qty)
                self.assertTrue(cf["recoverable"])
                be_u = cf["breakeven_units"]
                self.assertIsNotNone(be_u)
                assert be_u is not None
                self.assertGreaterEqual(be_u, 1)
                self.assertLessEqual(be_u, qty)

                unit_contrib_exact = healthy.sell_price_usd - pf - fulf - ret_allow - ad_spend
                self.assertGreaterEqual(be_u * unit_contrib_exact, upfront_exact - 1e-6)
                self.assertLess((be_u - 1) * unit_contrib_exact, upfront_exact)
                self.assertAlmostEqual(
                    cf["breakeven_sellthrough_pct"],
                    round((be_u / qty) * 100.0, 1),
                    places=1,
                )

        # Zero upfront capital edge case -> cash_on_cash_roi_pct is None, breakeven_units == 0
        free_sku = SkuInput("Free Sample", cost_rmb=0.0, sell_price_usd=20.0, weight_g=0.0, length_cm=0.0, width_cm=0.0, height_cm=0.0)
        free_cf = evaluate_order_cashflow(free_sku, order_qty=100, overrides={"customs_clearance_usd": 0.0})
        self.assertEqual(free_cf["upfront_landed_capital_usd"], 0.0)
        self.assertIsNone(free_cf["cash_on_cash_roi_pct"])
        self.assertEqual(free_cf["breakeven_units"], 0)
        self.assertEqual(free_cf["breakeven_sellthrough_pct"], 0.0)
        self.assertTrue(free_cf["recoverable"])

    def test_order_cashflow_dim_trap_unrecoverable_and_validation(self) -> None:
        trap = SkuInput(
            "Plush Basket",
            cost_rmb=32.0,
            sell_price_usd=22.99,
            weight_g=350.0,
            length_cm=35.0,
            width_cm=28.0,
            height_cm=18.0,
        )
        cf_trap = evaluate_order_cashflow(trap, order_qty=300)
        self.assertFalse(cf_trap["recoverable"])
        self.assertLess(cf_trap["total_net_profit_usd"], 0.0)
        self.assertLess(cf_trap["total_net_profit_rmb"], 0.0)
        self.assertIsNotNone(cf_trap["cash_on_cash_roi_pct"])
        assert cf_trap["cash_on_cash_roi_pct"] is not None
        self.assertLess(cf_trap["cash_on_cash_roi_pct"], 0.0)
        # Positive unit contribution < unit landed cost => breakeven_units > order_qty
        self.assertIsNotNone(cf_trap["breakeven_units"])
        assert cf_trap["breakeven_units"] is not None
        self.assertGreater(cf_trap["breakeven_units"], 300)

        # Negative unit contribution (unit_contribution_usd <= 0.01) => breakeven_units is None
        cf_neg_contrib = evaluate_order_cashflow(
            trap,
            order_qty=300,
            overrides={"target_ad_acos_pct": 85.0},
            channel_key="amazon_fba",
        )
        self.assertLessEqual(cf_neg_contrib["unit_contribution_usd"], 0.01)
        self.assertIsNone(cf_neg_contrib["breakeven_units"])
        self.assertIsNone(cf_neg_contrib["breakeven_sellthrough_pct"])
        self.assertFalse(cf_neg_contrib["recoverable"])

        # Invalid order_qty values raise ValueError
        for bad_qty in (0, -1, -300, True, False, 100.5, "300", None):
            with self.assertRaises(ValueError):
                evaluate_order_cashflow(trap, order_qty=bad_qty)  # type: ignore[arg-type]

        # Unknown or non-string channel_key raises ValueError
        for bad_ch in ("walmart", "", "AMAZON_FBA", 123):
            with self.assertRaises(ValueError):
                evaluate_order_cashflow(trap, order_qty=300, channel_key=bad_ch)  # type: ignore[arg-type]

    def test_order_cashflow_js_formula_dom_and_i18n_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # Guardrails: zero external URLs, disclaimer intact, no banned marketplace words
        self.assertIn("Reference defaults as of 2026-11", html)
        for content in (html, js):
            self.assertNotIn("https://", content)
            self.assertNotIn("http://", content)
            for banned in ("CDK", "激活码", "卡密"):
                self.assertNotIn(banned, content)

        # JS formula & dynamic DOM wiring before #logisticsCompareSection
        for token in (
            "function evaluateOrderCashflow(sku, cfg, orderQty, channelMode)",
            "function ensureOrderCashflowSection()",
            "function renderOrderCashflow(sku, cfg, result)",
            "renderOrderCashflow(sku, cfg, r);",
            'sec.id = "orderCashflowSection"',
            'sec.className = "cb-box"',
            'document.getElementById("logisticsCompareSection")',
            "logSec.parentNode.insertBefore(sec, logSec)",
            'qtyInput.id = "fOrderQty"',
            'qtyInput.value = "300"',
            "[100, 300, 500, 1000]",
            'presetGroup.className = "tm-group no-print"',
            'sel.id = "orderCashflowChannel"',
            '"amazon_fba"',
            '"tiktok_us"',
            '"temu_semi"',
            '"shopify"',
            '"etsy"',
            "const unitContributionUsd = res.price - ch.fee - ch.ship - ch.ret - ch.ad;",
            "Math.ceil(upfrontLandedCapitalUsd / unitContributionUsd - 1e-9)",
            "const recoverable = breakevenUnits !== null && breakevenUnits <= qty;",
            "cb-diag-kill",
        ):
            self.assertIn(token, js)

        # I18N.zh and I18N.en key parity including order cashflow keys
        m_i18n = re.search(r"const\s+I18N\s*=\s*(\{.*?\n  \});", js, re.DOTALL)
        self.assertIsNotNone(m_i18n, "I18N dictionary not found in web/app.js")
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        for key in (
            "cfTitle",
            "cfSub",
            "cfQtyLabel",
            "cfKpiCapital",
            "cfKpiBreakeven",
            "cfKpiNetProfit",
            "cfKpiRoi",
            "cfUnrecoverable",
            "cfUnitSuffix",
        ):
            self.assertIn(key, i18n_data["zh"])
            self.assertIn(key, i18n_data["en"])
            self.assertTrue(i18n_data["zh"][key].strip())
            self.assertTrue(i18n_data["en"][key].strip())

    def test_order_cashflow_unrounded_volumetric_weight_alignment(self) -> None:
        """Verify Python evaluate_order_cashflow matches JS unrounded chargeKg within <= $0.01 at high MOQ."""
        cases = [
            (
                "yoga_mat_air_6000",
                SkuInput(
                    "加厚TPE防滑瑜伽垫",
                    cost_rmb=38.0,
                    sell_price_usd=29.99,
                    weight_g=850.0,
                    length_cm=62.0,
                    width_cm=14.0,
                    height_cm=14.0,
                ),
                {"dim_divisor_cm": 6000.0, "freight_usd_per_kg": 6.20},
                (300, 500, 1000),
            ),
            (
                "fractional_dims_5000",
                SkuInput(
                    "Fractional Box SKU",
                    cost_rmb=18.5,
                    sell_price_usd=24.99,
                    weight_g=120.0,
                    length_cm=15.5,
                    width_cm=12.5,
                    height_cm=7.5,
                ),
                {"dim_divisor_cm": 5000.0, "freight_usd_per_kg": 8.50},
                (300, 1000),
            ),
        ]

        for label, sku, overrides, qtys in cases:
            cfg = dict(DEFAULT_RATES)
            cfg.update(overrides)
            fx = float(cfg["fx_rmb_per_usd"])
            # Mirror web/app.js evaluateSku + evaluateOrderCashflow unrounded IEEE-754 math
            js_cogs = sku.cost_rmb / fx
            js_actual_kg = max(0.0, sku.weight_g) / 1000.0
            js_vol_kg = (
                max(0.0, sku.length_cm) * max(0.0, sku.width_cm) * max(0.0, sku.height_cm)
            ) / float(cfg["dim_divisor_cm"])
            js_charge_kg = max(js_actual_kg, js_vol_kg)
            # Confirm volumetric weight is non-terminating/truncated at 4 decimals
            self.assertNotAlmostEqual(js_charge_kg, round(js_charge_kg, 4), places=7, msg=label)

            js_freight = js_charge_kg * float(cfg["freight_usd_per_kg"])
            js_tariff = js_cogs * ((float(cfg["base_duty_pct"]) + float(cfg["section301_tariff_pct"])) / 100.0)
            js_clearance = float(cfg["customs_clearance_usd"])
            js_landed = js_cogs + js_freight + js_tariff + js_clearance
            js_ret = sku.sell_price_usd * (float(cfg["return_rate_pct"]) / 100.0)
            js_ad = sku.sell_price_usd * (float(cfg["target_ad_acos_pct"]) / 100.0)
            js_amz_fee = sku.sell_price_usd * (float(cfg["amazon_referral_pct"]) / 100.0)
            js_amz_ship = float(cfg["amazon_fba_fulfillment_usd"]) + float(cfg["amazon_placement_and_storage_usd"])
            js_unit_contrib = sku.sell_price_usd - js_amz_fee - js_amz_ship - js_ret - js_ad
            js_unit_net = js_unit_contrib - js_landed

            for qty in qtys:
                cf = evaluate_order_cashflow(sku, order_qty=qty, overrides=overrides, channel_key="amazon_fba")
                js_freight_total = js_freight * qty
                js_upfront_usd = js_landed * qty
                js_upfront_rmb = js_upfront_usd * fx
                js_total_net_usd = js_unit_net * qty
                js_total_net_rmb = js_total_net_usd * fx
                js_be = (
                    max(0, math.ceil(js_upfront_usd / js_unit_contrib - 1e-9))
                    if js_unit_contrib > 0.01
                    else None
                )

                self.assertLessEqual(abs(cf["freight_total_usd"] - js_freight_total), 0.01, f"{label} qty={qty}")
                self.assertLessEqual(abs(cf["upfront_landed_capital_usd"] - js_upfront_usd), 0.01, f"{label} qty={qty}")
                self.assertLessEqual(abs(cf["upfront_landed_capital_rmb"] - js_upfront_rmb), 0.01, f"{label} qty={qty}")
                self.assertLessEqual(abs(cf["total_net_profit_usd"] - js_total_net_usd), 0.01, f"{label} qty={qty}")
                self.assertLessEqual(abs(cf["total_net_profit_rmb"] - js_total_net_rmb), 0.01, f"{label} qty={qty}")
                self.assertEqual(cf["breakeven_units"], js_be, f"{label} qty={qty}")

    def test_batch_channel_selector_trap_filter_and_add_single_to_batch_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # Guardrails: zero external URLs, disclaimer intact, no banned marketplace words
        self.assertIn("Reference defaults as of 2026-11", html)
        for content in (html, js):
            self.assertNotIn("https://", content)
            self.assertNotIn("http://", content)
            for banned in ("CDK", "激活码", "卡密"):
                self.assertNotIn(banned, content)

        # HTML controls: TRAP filter button, batchChannel select with best + 0..4, btnAddSingleToBatch
        for token in (
            'class="batch-filter" data-batch-filter="TRAP" data-i18n="tdFilterTrap"',
            'id="batchChannel" class="hm-select"',
            'value="best" selected data-i18n="optBestChannel"',
            '<option value="0">Amazon FBA</option>',
            '<option value="1">TikTok Shop (US)</option>',
            '<option value="2" data-i18n="chTemu">',
            '<option value="3">Shopify DTC</option>',
            '<option value="4" data-i18n="chEtsy">',
            'id="btnAddSingleToBatch"',
            'data-i18n="btnAddSingleToBatch"',
        ):
            self.assertIn(token, html)

        # DOM order constraints
        self.assertLess(html.index('id="singleSkuSection"'), html.index('id="asOfBadge"'))
        self.assertLess(html.index('id="asOfBadge"'), html.index('id="btnAddSingleToBatch"'))
        self.assertLess(html.index('id="btnAddSingleToBatch"'), html.index('id="batchSection"'))
        self.assertLess(html.index('id="batchSection"'), html.index('id="btnExportCsv"'))
        self.assertLess(html.index('id="btnExportCsv"'), html.index('id="btnExportXlsx"'))
        self.assertLess(html.index('id="btnExportXlsx"'), html.index('id="batchInput"'))
        self.assertLess(html.index('id="batchSummaryBar"'), html.index('data-batch-filter="TRAP"'))
        self.assertLess(html.index('data-batch-filter="TRAP"'), html.index('id="batchChannel"'))
        self.assertLess(html.index('id="batchChannel"'), html.index('id="batchSort"'))
        self.assertLess(html.index('id="batchSummaryBar"'), html.index('id="batchBody"'))

        # JS wiring: getBatchRowChannel, TRAP filter, channel-aware render/sort/export, addSingleToBatch
        for token in (
            "function getBatchRowChannel(row)",
            'document.getElementById("batchChannel")',
            'batchFilter === "TRAP"',
            "lastBatchRows.filter(r => Boolean(r.isDimTrap))",
            "getBatchRowChannel(r).verdict === batchFilter",
            "getBatchRowChannel(b).margin - getBatchRowChannel(a).margin",
            "function addSingleToBatch()",
            "if (validCount >= 50)",
            'batchChannelEl.addEventListener("change", renderBatchTable)',
            'btnAddSingleToBatch.addEventListener("click", addSingleToBatch)',
        ):
            self.assertIn(token, js)

        # I18N.zh and I18N.en key parity including new keys
        m_i18n = re.search(r"const\s+I18N\s*=\s*(\{.*?\n  \});", js, re.DOTALL)
        self.assertIsNotNone(m_i18n, "I18N dictionary not found in web/app.js")
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        for key in (
            "btnAddSingleToBatch",
            "batchChannelLabel",
            "tdFilterTrap",
            "optBestChannel",
            "chTemu",
            "chEtsy",
        ):
            self.assertIn(key, i18n_data["zh"])
            self.assertIn(key, i18n_data["en"])
            self.assertTrue(i18n_data["zh"][key].strip())
            self.assertTrue(i18n_data["en"][key].strip())

    def test_mild_dim_kpi_safe_height_guard_bilingual_xlsx_and_mobile_pill_wrap(self) -> None:
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")
        css = (WEB_DIR / "styles.css").read_text(encoding="utf-8")

        # 1. Default SKU (220g, 16x12x6cm) is mild dim weight (volKg > actualKg, not is_dim_trap)
        default_sku = SkuInput(
            sku_name="折叠桌面手机支架",
            cost_rmb=18.0,
            sell_price_usd=19.99,
            weight_g=220.0,
            length_cm=16.0,
            width_cm=12.0,
            height_cm=6.0,
        )
        default_res = evaluate_sku(default_sku)
        self.assertGreater(default_res["weight"]["volumetric_kg"], default_res["weight"]["actual_kg"])
        self.assertFalse(default_res["weight"]["is_dim_trap"])

        # renderSingle() distinguishes 3 states for Chargeable vs Actual KPI subtext
        render_single_idx = js.index("function renderSingle()")
        render_single_block = js[render_single_idx:render_single_idx + 2200]
        for token in (
            "r.isDimTrap",
            "r.volKg > r.actualKg",
            "Mild dim weight: billed by vol (actual ",
            "轻度抛重：按体积重计费（实重 ",
            "Actual weight (no dim penalty)",
            "实重计费（无抛重惩罚）",
        ):
            self.assertIn(token, render_single_block)

        # 2. renderSupplierNegotiation() guards safeHeightCm > 0 before rendering apply button
        neg_idx = js.index("function renderSupplierNegotiation(")
        neg_end = js.index("function renderSensitivityHeatmap(", neg_idx)
        neg_block = js[neg_idx:neg_end]
        self.assertIn("if (result.safeHeightCm > 0)", neg_block)
        self.assertIn("if (hInput && result.safeHeightCm > 0)", neg_block)
        self.assertIn("Safe height cannot be applied", neg_block)
        self.assertIn("当前无法套用安全盒高", neg_block)
        self.assertLess(neg_block.index("if (result.safeHeightCm > 0)"), neg_block.index('dataset.applySafeHeight = "true"'))

        # 3a. buildXlsxBytes() outputs English SKU_Matrix headers in EN mode and Chinese in ZH mode
        xlsx_idx = js.index("function buildXlsxBytes(")
        xlsx_block = js[xlsx_idx:xlsx_idx + 4500]
        for token in (
            'const isEn = currentLang === "en";',
            '["B", "Cost RMB"]',
            '["C", "Price USD"]',
            '["D", "Weight g"]',
            '["I", "Vol kg"]',
            '["J", "Charge kg"]',
            '["K", "Dim Risk"]',
            '["L", "Freight USD"]',
            '["M", "Tariff USD"]',
            '["N", "Landed USD"]',
            '["O", "Amazon FBA Margin %"]',
            '["B", "拿货RMB"]',
            '["O", "Amazon FBA净利率(%)"]',
            '["U", "综合裁决"]',
        ):
            self.assertIn(token, xlsx_block)

        # 3b. applyLanguage() translates both top demo preset SKU names bidirectionally
        lang_idx = js.index("function applyLanguage(")
        lang_end = js.index("function numVal(", lang_idx)
        lang_block = js[lang_idx:lang_end]
        for token in (
            "毛绒猫咪收纳篮（典型抛重坑）",
            "Plush Cat Laundry Basket (Dim Trap)",
            "磁吸硅胶数据线理线扣6件套",
            "Magnetic Silicone Cable Clips 6-Pack",
        ):
            self.assertIn(token, lang_block)

        # 4. @media (max-width: 640px) wraps .cb-head .pill to prevent 390px overflow
        m640_idx = css.index("@media (max-width: 640px)")
        m420_idx = css.index("@media (max-width: 420px)", m640_idx)
        m640_block = css[m640_idx:m420_idx]
        self.assertIn(".cb-head .pill", m640_block)
        self.assertIn("white-space: normal", m640_block)
        self.assertIn("line-height: 1.35", m640_block)
        self.assertIn("max-width: 100%", m640_block)

    def test_promo_and_ads_monotonicity_closed_loop_discount_and_cpc_roas_consistency(self) -> None:
        healthy = SkuInput(
            "Magnetic Cable Clips 6pk",
            cost_rmb=11.0,
            sell_price_usd=19.99,
            weight_g=95.0,
            length_cm=12.0,
            width_cm=8.0,
            height_cm=3.0,
        )

        # 1. Strict monotonicity across promo discount tiers for all 5 channels
        tiers = (0.0, 10.0, 15.0, 20.0, 30.0)
        tier_results = [
            evaluate_promo_and_ads(healthy, promo_discount_pct=d, conversion_rate_pct=10.0, target_margin_pct=20.0)
            for d in tiers
        ]
        for idx in range(len(tiers) - 1):
            cur = tier_results[idx]
            nxt = tier_results[idx + 1]
            self.assertLess(nxt["promo_price_usd"], cur["promo_price_usd"])
            self.assertEqual(len(cur["channels"]), 5)
            for ci in range(5):
                self.assertLess(nxt["channels"][ci]["net_profit_usd"], cur["channels"][ci]["net_profit_usd"])
                self.assertLess(nxt["channels"][ci]["net_margin_pct"], cur["channels"][ci]["net_margin_pct"])

        # 2. Closed-loop max_safe_discount_pct: plugging back yields net_profit_usd >= -$0.01
        base = tier_results[0]
        for ci, ch in enumerate(base["channels"]):
            max_disc = ch["max_safe_discount_pct"]
            self.assertIsNotNone(max_disc, f"{ch['key']} should have a safe discount")
            assert max_disc is not None
            self.assertGreater(max_disc, 0.0)
            self.assertLessEqual(max_disc, 90.0)

            check = evaluate_promo_and_ads(healthy, promo_discount_pct=max_disc, conversion_rate_pct=10.0)
            self.assertGreaterEqual(check["channels"][ci]["net_profit_usd"], -0.01)

            if max_disc + 0.1 <= 90.0:
                over = evaluate_promo_and_ads(healthy, promo_discount_pct=round(max_disc + 0.1, 1), conversion_rate_pct=10.0)
                self.assertLessEqual(over["channels"][ci]["net_profit_usd"], 0.0)

        # 3. Mathematical consistency between breakeven_cpc_usd, breakeven_acos_pct, breakeven_roas & target_cpc_usd
        for cvr in (5.0, 8.0, 10.0, 15.0):
            res = evaluate_promo_and_ads(
                healthy,
                promo_discount_pct=10.0,
                conversion_rate_pct=cvr,
                target_margin_pct=20.0,
            )
            promo_price = healthy.sell_price_usd * 0.9
            for ch in res["channels"]:
                be_roas = ch["breakeven_roas"]
                be_acos = ch["breakeven_acos_pct"]
                be_cpc = ch["breakeven_cpc_usd"]
                self.assertIsNotNone(be_roas)
                self.assertIsNotNone(be_acos)
                self.assertIsNotNone(be_cpc)
                assert be_roas is not None and be_acos is not None and be_cpc is not None
                # breakeven_acos_pct ~= 100 / breakeven_roas
                self.assertLessEqual(abs(be_acos - (100.0 / be_roas)), 0.15)
                # breakeven_cpc_usd ~= (promo_price / breakeven_roas) * (cvr / 100)
                expected_be_cpc = (promo_price / be_roas) * (cvr / 100.0)
                self.assertLessEqual(abs(be_cpc - expected_be_cpc), 0.02)
                if ch["target_acos_pct"] is not None:
                    self.assertIsNotNone(ch["target_cpc_usd"])
                    assert ch["target_cpc_usd"] is not None
                    self.assertLessEqual(ch["target_acos_pct"], be_acos)
                    self.assertLessEqual(ch["target_cpc_usd"], be_cpc)

        # 4. Unrounded volumetric weight alignment with JS formula (<= $0.01)
        frac_sku = SkuInput(
            "Fractional Box",
            cost_rmb=18.5,
            sell_price_usd=28.99,
            weight_g=120.0,
            length_cm=15.5,
            width_cm=12.5,
            height_cm=7.5,
        )
        ov = {"dim_divisor_cm": 6000.0, "freight_usd_per_kg": 6.20}
        res_frac = evaluate_promo_and_ads(
            frac_sku,
            promo_discount_pct=15.0,
            conversion_rate_pct=8.0,
            overrides=ov,
            target_margin_pct=15.0,
        )
        cfg = dict(DEFAULT_RATES)
        cfg.update(ov)
        js_cogs = frac_sku.cost_rmb / float(cfg["fx_rmb_per_usd"])
        js_vol = (15.5 * 12.5 * 7.5) / 6000.0
        js_landed = (
            js_cogs
            + max(0.12, js_vol) * 6.20
            + js_cogs * ((float(cfg["base_duty_pct"]) + float(cfg["section301_tariff_pct"])) / 100.0)
            + float(cfg["customs_clearance_usd"])
        )
        js_promo_price = frac_sku.sell_price_usd * 0.85
        js_amz_pre_ad = (
            js_promo_price
            - js_landed
            - js_promo_price * (float(cfg["amazon_referral_pct"]) / 100.0)
            - (float(cfg["amazon_fba_fulfillment_usd"]) + float(cfg["amazon_placement_and_storage_usd"]))
            - js_promo_price * (float(cfg["return_rate_pct"]) / 100.0)
        )
        js_amz_net = js_amz_pre_ad - js_promo_price * (float(cfg["target_ad_acos_pct"]) / 100.0)
        amz = res_frac["channels"][0]
        self.assertLessEqual(abs(amz["net_profit_usd"] - js_amz_net), 0.01)
        self.assertLessEqual(abs((amz["breakeven_cpc_usd"] or 0.0) - (js_amz_pre_ad * 0.08)), 0.01)

    def test_promo_and_ads_dim_trap_none_and_validation(self) -> None:
        trap = SkuInput(
            "Plush Basket",
            cost_rmb=32.0,
            sell_price_usd=22.99,
            weight_g=350.0,
            length_cm=35.0,
            width_cm=28.0,
            height_cm=18.0,
        )
        res_trap = evaluate_promo_and_ads(trap, promo_discount_pct=0.0, conversion_rate_pct=10.0)
        self.assertEqual(res_trap["overall_verdict"], "KILL")
        for ch in res_trap["channels"]:
            self.assertEqual(ch["verdict"], "KILL")
            self.assertIsNone(ch["breakeven_roas"])
            self.assertIsNone(ch["breakeven_acos_pct"])
            self.assertIsNone(ch["target_acos_pct"])
            self.assertIsNone(ch["breakeven_cpc_usd"])
            self.assertIsNone(ch["target_cpc_usd"])
            self.assertIsNone(ch["max_safe_discount_pct"])

        # denom <= 0.0001 -> max_safe_discount_pct is None
        healthy = SkuInput("Clips", cost_rmb=11.0, sell_price_usd=19.99, weight_g=95.0, length_cm=12.0, width_cm=8.0, height_cm=3.0)
        res_high_acos = evaluate_promo_and_ads(healthy, overrides={"target_ad_acos_pct": 95.0})
        for ch in res_high_acos["channels"]:
            self.assertIsNone(ch["max_safe_discount_pct"])

        # Invalid promo_discount_pct raises ValueError
        for bad_disc in (-0.1, 90.1, 100.0, True, False, float("nan"), float("inf"), float("-inf"), "10%"):
            with self.assertRaises(ValueError):
                evaluate_promo_and_ads(healthy, promo_discount_pct=bad_disc)  # type: ignore[arg-type]

        # Invalid conversion_rate_pct raises ValueError
        for bad_cvr in (0.0, 0.05, -5.0, 100.1, True, False, float("nan"), float("inf"), float("-inf"), "bad"):
            with self.assertRaises(ValueError):
                evaluate_promo_and_ads(healthy, conversion_rate_pct=bad_cvr)  # type: ignore[arg-type]

        # Invalid target_margin_pct raises ValueError
        for bad_tm in (True, False, float("nan"), float("inf")):
            with self.assertRaises(ValueError):
                evaluate_promo_and_ads(healthy, target_margin_pct=bad_tm)  # type: ignore[arg-type]

    def test_promo_and_ads_js_dom_i18n_and_zero_cdn_guardrails(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        app_js_bytes = (WEB_DIR / "app.js").read_bytes()
        self.assertNotIn(b"\r", app_js_bytes)
        self.assertNotIn(b"\t", app_js_bytes)
        js = app_js_bytes.decode("utf-8")

        # Guardrails: zero external URLs, disclaimer intact, no banned marketplace words
        self.assertIn("Reference defaults as of 2026-11", html)
        for content in (html, js):
            self.assertNotIn("https://", content)
            self.assertNotIn("http://", content)
            for banned in ("CDK", "激活码", "卡密"):
                self.assertNotIn(banned, content)

        # JS formula & dynamic DOM wiring before #orderCashflowSection
        for token in (
            "function evaluatePromoAndAds(sku, cfg, promoDiscountPct, cvrPct, targetMarginPct)",
            "function ensurePromoAdsSection()",
            "function renderPromoAndAds(sku, cfg, targetMarginPct)",
            "renderPromoAndAds(sku, cfg, targetMarginPct);",
            'sec.id = "promoAdsSection"',
            'sec.className = "cb-box"',
            'document.getElementById("orderCashflowSection")',
            "cfSec.parentNode.insertBefore(sec, cfSec)",
            'discInput.id = "fPromoDiscount"',
            "[0, 10, 15, 20, 30]",
            'discPresets.className = "tm-group no-print"',
            'cvrInput.id = "fAdCvr"',
            "[5, 8, 10, 15]",
            'cvrPresets.className = "tm-group no-print"',
            'diag.id = "promoAdsDiag"',
            "maxSafeDiscountPct",
            "breakevenCpcUsd",
            "targetCpcUsd",
        ):
            self.assertIn(token, js)

        # I18N.zh and I18N.en key parity including promo & ads keys
        m_i18n = re.search(r"const\s+I18N\s*=\s*(\{.*?\n  \});", js, re.DOTALL)
        self.assertIsNotNone(m_i18n, "I18N dictionary not found in web/app.js")
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        for key in (
            "paTitle",
            "paSub",
            "paDiscountLabel",
            "paCvrLabel",
            "paThChannel",
            "paThPromoPrice",
            "paThPromoMargin",
            "paThBeCpc",
            "paThTargetCpc",
            "paThMaxDiscount",
            "paNoBreakeven",
            "paTargetUnreachable",
            "paAlreadyLoss",
        ):
            self.assertIn(key, i18n_data["zh"])
            self.assertIn(key, i18n_data["en"])
            self.assertTrue(i18n_data["zh"][key].strip())
            self.assertTrue(i18n_data["en"][key].strip())

    def test_offline_share_link_summary_copy_and_workspace_draft_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        app_js_bytes = (WEB_DIR / "app.js").read_bytes()
        self.assertNotIn(b"\r", app_js_bytes)
        self.assertNotIn(b"\t", app_js_bytes)
        js = app_js_bytes.decode("utf-8")

        # Guardrails: zero external URLs, disclaimer intact, no banned words
        self.assertIn("Reference defaults as of 2026-11", html)
        for content in (html, js):
            self.assertNotIn("https://", content)
            self.assertNotIn("http://", content)
            for banned in ("CDK", "激活码", "卡密"):
                self.assertNotIn(banned, content)

        # HTML buttons, hint container, and DOM order preservation
        for token in (
            'id="btnCopyShareLink"',
            'id="btnCopySummary"',
            'id="singleActionHint"',
            'aria-live="polite"',
            'data-i18n="btnCopyShareLink"',
            'data-i18n="btnCopySummary"',
        ):
            self.assertIn(token, html)

        self.assertLess(html.index('id="asOfBadge"'), html.index('id="btnAddSingleToBatch"'))
        self.assertLess(html.index('id="btnAddSingleToBatch"'), html.index('id="btnCopyShareLink"'))
        self.assertLess(html.index('id="btnCopyShareLink"'), html.index('id="btnCopySummary"'))
        self.assertLess(html.index('id="btnCopySummary"'), html.index('id="singleActionHint"'))
        self.assertLess(html.index('id="btnExportCsv"'), html.index('id="btnExportXlsx"'))

        # JS wiring: share snapshot codec, clipboard fallback, prototype guard, draft persistence, summary
        for token in (
            'const WORKSPACE_DRAFT_STORAGE_KEY = "landedsku_workspace_draft_v1";',
            'const SHARE_HASH_PREFIX = "#s=";',
            "function encodeShareSnapshot(snapshot)",
            "function decodeShareSnapshot(token)",
            "function sanitizeSnapshot(raw)",
            "function copyShareLink()",
            "function buildExecutiveSummary()",
            "function copyExecutiveSummary()",
            "function saveWorkspaceDraft()",
            "function loadWorkspaceDraft()",
            'window.location.href.split("#")[0]',
            "navigator.clipboard.writeText",
            'document.execCommand("copy")',
            "RESERVED_PROFILE_NAMES.has(key)",
            'document.getElementById("btnCopyShareLink")',
            'document.getElementById("btnCopySummary")',
            "window.localStorage.setItem(WORKSPACE_DRAFT_STORAGE_KEY",
            "window.localStorage.getItem(WORKSPACE_DRAFT_STORAGE_KEY)",
        ):
            self.assertIn(token, js)

        # Effective behavioral checks on copyShareLink and buildExecutiveSummary bodies
        m_share = re.search(
            r"function copyShareLink\(\)\s*\{(.*?)\n  \}",
            js,
            re.DOTALL,
        )
        self.assertIsNotNone(m_share, "copyShareLink() not found in web/app.js")
        assert m_share is not None
        share_body = m_share.group(1)
        self.assertIn("window.history.replaceState", share_body)
        self.assertIn("window.location.hash = nextHash", share_body)

        m_summary = re.search(
            r"function buildExecutiveSummary\(\)\s*\{(.*?)\n  \}",
            js,
            re.DOTALL,
        )
        self.assertIsNotNone(m_summary, "buildExecutiveSummary() not found in web/app.js")
        assert m_summary is not None
        summary_body = m_summary.group(1)
        # evaluateSku() returns best.beRoas as string ("2.35x" or "无法保本"), never call .toFixed on it
        self.assertNotIn("best.beRoas.toFixed", summary_body)
        self.assertIn('best.beRoas === "无法保本"', summary_body)
        self.assertIn('"No Breakeven"', summary_body)
        # Reuse best.maxCostRmb directly from evaluateSku() instead of duplicating solveMaxCostRmb()
        self.assertIn("best.maxCostRmb", summary_body)
        self.assertNotIn("solveMaxCostRmb(", summary_body)

        # I18N.zh and I18N.en key parity including new share/summary keys
        m_i18n = re.search(r"const\s+I18N\s*=\s*(\{.*?\n  \});", js, re.DOTALL)
        self.assertIsNotNone(m_i18n, "I18N dictionary not found in web/app.js")
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        for key in (
            "btnCopyShareLink",
            "btnCopySummary",
            "shareLinkCopied",
            "shareLinkFailed",
            "shareRestored",
            "summaryCopied",
            "summaryCopyFailed",
        ):
            self.assertIn(key, i18n_data["zh"])
            self.assertIn(key, i18n_data["en"])
            self.assertTrue(i18n_data["zh"][key].strip())
            self.assertTrue(i18n_data["en"][key].strip())

    def test_batch_channel_headers_trap_label_negative_net_and_add_feedback(self):
        js = Path("web/app.js").read_text(encoding="utf-8")

        # 1. I18N keys for channel-aware batch headers and sort option
        m_i18n = re.search(r"const\s+I18N\s*=\s*(\{.*?\n  \});", js, re.DOTALL)
        self.assertIsNotNone(m_i18n)
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        for key in (
            "sortChannelMarginDesc",
            "batchThChannel",
            "batchThChannelMargin",
            "batchThChannelVerdict",
        ):
            self.assertIn(key, i18n_data["zh"])
            self.assertIn(key, i18n_data["en"])
            self.assertTrue(i18n_data["zh"][key].strip())
            self.assertTrue(i18n_data["en"][key].strip())

        # syncBatchChannelLabels() wired into renderBatchTable()
        m_sync = re.search(r"function syncBatchChannelLabels\(\)\s*\{(.*?)\n  \}", js, re.DOTALL)
        self.assertIsNotNone(m_sync)
        assert m_sync is not None
        sync_body = m_sync.group(1)
        for token in (
            'batchThBestCh',
            'batchThChannel',
            'batchThBestMargin',
            'batchThChannelMargin',
            'batchThVerdict',
            'batchThChannelVerdict',
            'sortMarginDesc',
            'sortChannelMarginDesc',
        ):
            self.assertIn(token, sync_body)

        m_batch = re.search(r"function renderBatchTable\(\)\s*\{(.*?)\n  \}", js, re.DOTALL)
        self.assertIsNotNone(m_batch)
        assert m_batch is not None
        batch_body = m_batch.group(1)
        self.assertIn("syncBatchChannelLabels();", batch_body)

        # 2. formatFilterLabel() prevents raw TRAP enum leak in batch & teardown empty states
        m_fmt_filter = re.search(r"function formatFilterLabel\(filterCode\)\s*\{(.*?)\n  \}", js, re.DOTALL)
        self.assertIsNotNone(m_fmt_filter)
        assert m_fmt_filter is not None
        fmt_filter_body = m_fmt_filter.group(1)
        self.assertIn('"TRAP"', fmt_filter_body)
        self.assertIn('"Dim Trap"', fmt_filter_body)
        self.assertIn('"抛重陷阱"', fmt_filter_body)
        self.assertIn('"ALL"', fmt_filter_body)

        self.assertIn("formatFilterLabel(batchFilter)", batch_body)
        self.assertNotIn("(" + '" + batchFilter + "', batch_body)
        self.assertNotIn("（" + '" + batchFilter + "', batch_body)

        m_td = re.search(r"function renderTeardownDrawer\(\)\s*\{(.*?)\n  \}", js, re.DOTALL)
        self.assertIsNotNone(m_td)
        assert m_td is not None
        td_body = m_td.group(1)
        self.assertIn("formatFilterLabel(teardownFilter)", td_body)
        self.assertNotIn('(" + teardownFilter + ")', td_body)
        self.assertNotIn('（" + teardownFilter + "）', td_body)

        # 3. Negative net profit formatted as "-$XX.XX" via fmtMoney("$", ..., 2)
        m_single = re.search(r"function renderSingle\(\)\s*\{(.*?)\n  \}", js, re.DOTALL)
        self.assertIsNotNone(m_single)
        assert m_single is not None
        single_body = m_single.group(1)
        self.assertIn('fmtMoney("$", r.best.net, 2)', single_body)
        self.assertIn('fmtMoney("$", c.net, 2)', single_body)
        self.assertNotIn('"Net $" + r.best.net.toFixed(2)', single_body)
        self.assertNotIn('"净利 $" + r.best.net.toFixed(2)', single_body)
        self.assertNotIn('"$" + c.net.toFixed(2)', single_body)

        m_hm = re.search(r"function renderSensitivityHeatmap\(sku, cfg, baseResult\)\s*\{(.*?)\n  \}", js, re.DOTALL)
        self.assertIsNotNone(m_hm)
        assert m_hm is not None
        hm_body = m_hm.group(1)
        self.assertIn('fmtMoney("$", ch.net, 2)', hm_body)
        self.assertNotIn('"Net $" + ch.net.toFixed(2)', hm_body)
        self.assertNotIn('"净利 $" + ch.net.toFixed(2)', hm_body)

        # 4. addSingleToBatch() button feedback timer & stale batchFilter auto-reset
        m_flash = re.search(r"function flashAddBatchButton\(label\)\s*\{(.*?)\n  \}", js, re.DOTALL)
        self.assertIsNotNone(m_flash)
        assert m_flash is not None
        flash_body = m_flash.group(1)
        self.assertIn("clearTimeout(addBatchBtnTimer)", flash_body)
        self.assertIn('t("btnAddSingleToBatch")', flash_body)

        m_add = re.search(r"function addSingleToBatch\(\)\s*\{(.*?)\n  \}", js, re.DOTALL)
        self.assertIsNotNone(m_add)
        assert m_add is not None
        add_body = m_add.group(1)
        self.assertIn('batchFilter !== "ALL"', add_body)
        self.assertIn("!getVisibleBatchRows().includes(addedRow)", add_body)
        self.assertIn('batchFilter = "ALL";', add_body)
        self.assertIn("renderBatchTable();", add_body)
        self.assertIn("flashAddBatchButton(", add_body)
        self.assertIn("setSingleActionHint(", add_body)

    def test_multipack_bundles_fulfillment_dilution_monotonicity_and_js_alignment(self) -> None:
        compact_low_aov = SkuInput(
            "Silicone Brush Cleaner",
            cost_rmb=9.5,
            sell_price_usd=12.99,
            weight_g=80.0,
            length_cm=12.0,
            width_cm=8.0,
            height_cm=2.0,
        )

        # 1. Fixed fulfillment & clearance dilution lifts net margin for 2/3/4-pack over 1-pack
        res = evaluate_multipack_bundles(
            compact_low_aov,
            bundle_discount_pct=10.0,
            extra_fulfillment_usd_per_unit=0.60,
        )
        self.assertEqual(len(res["bundles"]), 4)
        self.assertEqual([b["pack_qty"] for b in res["bundles"]], [1, 2, 3, 4])
        self.assertEqual(res["bundles"][0]["margin_delta_pp"], 0.0)
        self.assertGreater(res["best_pack_qty"], 1)
        for b in res["bundles"][1:]:
            self.assertGreater(b["net_margin_pct"], res["bundles"][0]["net_margin_pct"])
            self.assertGreater(b["margin_delta_pp"], 0.0)
            self.assertGreater(b["unit_net_profit_usd"], res["bundles"][0]["unit_net_profit_usd"])

        # 2. Monotonicity across bundle_discount_pct (0% > 10% > 15% > 20%) for n >= 2
        disc_tiers = (0.0, 10.0, 15.0, 20.0)
        disc_results = [
            evaluate_multipack_bundles(
                compact_low_aov,
                bundle_discount_pct=d,
                extra_fulfillment_usd_per_unit=0.60,
                channel_key="amazon_fba",
            )
            for d in disc_tiers
        ]
        for idx in range(len(disc_tiers) - 1):
            cur = disc_results[idx]
            nxt = disc_results[idx + 1]
            # 1-pack unaffected by bundle discount
            self.assertEqual(cur["bundles"][0]["pack_price_usd"], nxt["bundles"][0]["pack_price_usd"])
            for bi in (1, 2, 3):
                self.assertLess(nxt["bundles"][bi]["pack_price_usd"], cur["bundles"][bi]["pack_price_usd"])
                self.assertLess(nxt["bundles"][bi]["net_profit_usd"], cur["bundles"][bi]["net_profit_usd"])
                self.assertLess(nxt["bundles"][bi]["net_margin_pct"], cur["bundles"][bi]["net_margin_pct"])

        # 3. Monotonicity across extra_fulfillment_usd_per_unit (0.0 > 0.60 > 1.50) for n >= 2
        extra_tiers = (0.0, 0.60, 1.50)
        extra_results = [
            evaluate_multipack_bundles(
                compact_low_aov,
                bundle_discount_pct=10.0,
                extra_fulfillment_usd_per_unit=e,
                channel_key="tiktok_us",
            )
            for e in extra_tiers
        ]
        for idx in range(len(extra_tiers) - 1):
            cur = extra_results[idx]
            nxt = extra_results[idx + 1]
            self.assertEqual(cur["bundles"][0]["fulfillment_usd"], nxt["bundles"][0]["fulfillment_usd"])
            for bi in (1, 2, 3):
                self.assertGreater(nxt["bundles"][bi]["fulfillment_usd"], cur["bundles"][bi]["fulfillment_usd"])
                self.assertLess(nxt["bundles"][bi]["net_profit_usd"], cur["bundles"][bi]["net_profit_usd"])

        # 4. All 5 channels + "best" work and add (n-1)*extra_ship to local fulfillment
        base_fulfill_map = {
            "amazon_fba": float(DEFAULT_RATES["amazon_fba_fulfillment_usd"]) + float(DEFAULT_RATES["amazon_placement_and_storage_usd"]),
            "tiktok_us": float(DEFAULT_RATES["tiktok_local_ship_usd"]),
            "temu_semi": float(DEFAULT_RATES["temu_local_ship_usd"]),
            "shopify": float(DEFAULT_RATES["shopify_local_ship_usd"]),
            "etsy": float(DEFAULT_RATES["etsy_local_ship_usd"]),
        }
        for ch_key, base_ship in base_fulfill_map.items():
            ch_res = evaluate_multipack_bundles(
                compact_low_aov,
                bundle_discount_pct=10.0,
                extra_fulfillment_usd_per_unit=0.75,
                channel_key=ch_key,
            )
            self.assertEqual(ch_res["channel_key"], ch_key)
            for b in ch_res["bundles"]:
                expected_ship = round(base_ship + (b["pack_qty"] - 1) * 0.75, 2)
                self.assertAlmostEqual(b["fulfillment_usd"], expected_ship, places=2)

        best_res = evaluate_multipack_bundles(compact_low_aov, channel_key="best")
        none_res = evaluate_multipack_bundles(compact_low_aov, channel_key=None)
        self.assertEqual(best_res, none_res)

        # 5. Unrounded volumetric weight alignment with JS formula (<= $0.01) across 1/2/3/4 packs
        frac_sku = SkuInput(
            "Fractional Box",
            cost_rmb=14.5,
            sell_price_usd=18.99,
            weight_g=115.0,
            length_cm=15.5,
            width_cm=12.5,
            height_cm=4.5,
        )
        ov = {"dim_divisor_cm": 6000.0, "freight_usd_per_kg": 6.20}
        py_res = evaluate_multipack_bundles(
            frac_sku,
            overrides=ov,
            bundle_discount_pct=12.0,
            extra_fulfillment_usd_per_unit=0.65,
            channel_key="shopify",
        )
        cfg = dict(DEFAULT_RATES)
        cfg.update(ov)
        fx = float(cfg["fx_rmb_per_usd"])
        for b in py_res["bundles"]:
            n = b["pack_qty"]
            js_price = frac_sku.sell_price_usd if n == 1 else max(0.01, round(frac_sku.sell_price_usd * n * 0.88, 2))
            js_vol = (15.5 * 12.5 * (4.5 * n)) / 6000.0
            js_actual = (115.0 * n) / 1000.0
            js_charge = max(js_actual, js_vol)
            js_cogs = (14.5 * n) / fx
            js_freight = js_charge * 6.20
            js_tariff = js_cogs * ((float(cfg["base_duty_pct"]) + float(cfg["section301_tariff_pct"])) / 100.0)
            js_landed = js_cogs + js_freight + js_tariff + float(cfg["customs_clearance_usd"])
            js_fee = js_price * (float(cfg["shopify_payment_pct"]) / 100.0) + float(cfg["shopify_payment_fixed_usd"])
            js_ship = float(cfg["shopify_local_ship_usd"]) + (n - 1) * 0.65
            js_ret = js_price * (float(cfg["return_rate_pct"]) / 100.0)
            js_ad = js_price * (float(cfg["target_ad_acos_pct"]) / 100.0)
            js_net = js_price - js_landed - js_fee - js_ship - js_ret - js_ad

            self.assertLessEqual(abs(b["landed_cost_usd"] - js_landed), 0.01)
            self.assertLessEqual(abs(b["net_profit_usd"] - js_net), 0.01)
            self.assertLessEqual(abs(b["unit_net_profit_usd"] - (js_net / n)), 0.01)

    def test_multipack_bundles_shortest_side_stacking_dim_trap_and_zero_dim(self) -> None:
        # Shortest side is height (3cm)
        sku_h = SkuInput("Flat Box", cost_rmb=12.0, sell_price_usd=19.99, weight_g=100.0, length_cm=20.0, width_cm=15.0, height_cm=3.0)
        res_h = evaluate_multipack_bundles(sku_h)
        self.assertEqual([b["pack_dims_cm"] for b in res_h["bundles"]], [
            [20.0, 15.0, 3.0],
            [20.0, 15.0, 6.0],
            [20.0, 15.0, 9.0],
            [20.0, 15.0, 12.0],
        ])
        # Vol = 20*15*3/5000 = 0.18 kg > 0.10*1.15 -> triggers dim trap on all packs
        for b in res_h["bundles"]:
            self.assertTrue(b["is_dim_trap"])

        # Shortest side is length (3cm)
        sku_l = SkuInput("L-Short", cost_rmb=12.0, sell_price_usd=19.99, weight_g=200.0, length_cm=3.0, width_cm=15.0, height_cm=20.0)
        res_l = evaluate_multipack_bundles(sku_l, pack_sizes=(1, 3))
        self.assertEqual(res_l["bundles"][1]["pack_dims_cm"], [9.0, 15.0, 20.0])

        # Shortest side is width (4cm)
        sku_w = SkuInput("W-Short", cost_rmb=12.0, sell_price_usd=19.99, weight_g=200.0, length_cm=15.0, width_cm=4.0, height_cm=12.0)
        res_w = evaluate_multipack_bundles(sku_w, pack_sizes=(1, 2))
        self.assertEqual(res_w["bundles"][1]["pack_dims_cm"], [15.0, 8.0, 12.0])

        # Zero dimension edge case: volume stays 0, shortest positive side still scales
        sku_zero = SkuInput("ZeroDim", cost_rmb=10.0, sell_price_usd=15.99, weight_g=100.0, length_cm=12.0, width_cm=0.0, height_cm=5.0)
        res_z = evaluate_multipack_bundles(sku_zero, pack_sizes=(1, 2, 4))
        self.assertEqual(res_z["bundles"][1]["pack_dims_cm"], [12.0, 0.0, 10.0])
        self.assertEqual(res_z["bundles"][2]["pack_dims_cm"], [12.0, 0.0, 20.0])
        for b in res_z["bundles"]:
            self.assertFalse(b["is_dim_trap"])
            self.assertAlmostEqual(b["chargeable_kg"], round((100.0 * b["pack_qty"]) / 1000.0, 4), places=4)

    def test_multipack_bundles_invalid_parameters_raise_value_error(self) -> None:
        valid_sku = SkuInput("Valid", cost_rmb=11.0, sell_price_usd=19.99, weight_g=95.0, length_cm=12.0, width_cm=8.0, height_cm=3.0)

        for bad_sizes in ((), [], (0,), (-2,), (True,), (False,), (1, 2.5), "12", b"12", 123):
            with self.assertRaises(ValueError):
                evaluate_multipack_bundles(valid_sku, pack_sizes=bad_sizes)  # type: ignore[arg-type]

        for bad_disc in (-0.1, 60.1, 100.0, True, False, float("nan"), float("inf"), float("-inf"), "10%"):
            with self.assertRaises(ValueError):
                evaluate_multipack_bundles(valid_sku, bundle_discount_pct=bad_disc)  # type: ignore[arg-type]

        for bad_extra in (-0.01, -5.0, True, False, float("nan"), float("inf"), float("-inf"), "bad"):
            with self.assertRaises(ValueError):
                evaluate_multipack_bundles(valid_sku, extra_fulfillment_usd_per_unit=bad_extra)  # type: ignore[arg-type]

        for bad_ch in ("", "unknown", "walmart", 123, True):
            with self.assertRaises(ValueError):
                evaluate_multipack_bundles(valid_sku, channel_key=bad_ch)  # type: ignore[arg-type]

        for bad_tm in (True, False, float("nan"), float("inf")):
            with self.assertRaises(ValueError):
                evaluate_multipack_bundles(valid_sku, target_margin_pct=bad_tm)  # type: ignore[arg-type]

        with self.assertRaises(ValueError):
            evaluate_multipack_bundles(SkuInput("ZeroPrice", 10.0, 0.0, 100.0, 10.0, 10.0, 5.0))
        with self.assertRaises(ValueError):
            evaluate_multipack_bundles(SkuInput("NegCost", -1.0, 19.99, 100.0, 10.0, 10.0, 5.0))

    def test_multipack_bundles_js_dom_i18n_and_zero_cdn_guardrails(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        app_js_bytes = (WEB_DIR / "app.js").read_bytes()
        self.assertNotIn(b"\r", app_js_bytes)
        self.assertNotIn(b"\t", app_js_bytes)
        js = app_js_bytes.decode("utf-8")

        # Guardrails: zero external URLs, disclaimer intact, no banned marketplace words
        self.assertIn("Reference defaults as of 2026-11", html)
        for content in (html, js):
            self.assertNotIn("https://", content)
            self.assertNotIn("http://", content)
            for banned in ("CDK", "激活码", "卡密"):
                self.assertNotIn(banned, content)

        # JS formula & dynamic DOM wiring inserted before #logisticsCompareSection
        for token in (
            "function evaluateMultipackBundles(sku, cfg, bundleDiscountPct, extraFulfillUsd, channelMode, targetMarginPct)",
            "function ensureMultipackSection()",
            "function renderMultipackBundles(sku, cfg, targetMarginPct)",
            "renderMultipackBundles(sku, cfg, targetMarginPct);",
            'sec.id = "multipackSection"',
            'sec.className = "cb-box"',
            'const logSec = document.getElementById("logisticsCompareSection");',
            "logSec.parentNode.insertBefore(sec, logSec);",
            'discInput.id = "fBundleDiscount"',
            "[0, 10, 15, 20]",
            'discPresets.className = "tm-group no-print"',
            'extraInput.id = "fBundleExtraShip"',
            'sel.id = "multipackChannel"',
            'tdAct.className = "no-print"',
            "applyBtn.dataset.applyMultipack = String(b.packQty);",
            'fmtMoney("$", b.netProfitUsd, 2)',
            'fmtMoney("$", b.unitNetProfitUsd, 2)',
        ):
            self.assertIn(token, js)

        # Verify apply button in renderMultipackBundles backfills single-SKU inputs without touching rate inputs
        m_mp = re.search(r"function renderMultipackBundles\(sku, cfg, targetMarginPct\)\s*\{(.*?)\n  \}", js, re.DOTALL)
        self.assertIsNotNone(m_mp, "renderMultipackBundles() not found in web/app.js")
        assert m_mp is not None
        mp_body = m_mp.group(1)
        for field_id in ('"fName"', '"fCostRmb"', '"fPriceUsd"', '"fWeightG"', '"fL"', '"fW"', '"fH"'):
            self.assertIn(field_id, mp_body)
        for rate_id in ('"oFx"', '"oAmzFba"', '"oTtShip"', '"oClear"'):
            self.assertNotIn(rate_id, mp_body)

        # I18N.zh and I18N.en key parity including all multipack keys
        m_i18n = re.search(r"const\s+I18N\s*=\s*(\{.*?\n  \});", js, re.DOTALL)
        self.assertIsNotNone(m_i18n, "I18N dictionary not found in web/app.js")
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        for key in (
            "mpTitle",
            "mpSub",
            "mpDiscountLabel",
            "mpExtraShipLabel",
            "mpThPack",
            "mpThPrice",
            "mpThDims",
            "mpThLanded",
            "mpThNet",
            "mpThMargin",
            "mpThVerdict",
            "mpThAction",
            "mpApply",
            "mpDimTrap",
            "mpBestTag",
            "mpBaseTag",
        ):
            self.assertIn(key, i18n_data["zh"])
            self.assertIn(key, i18n_data["en"])
            self.assertTrue(i18n_data["zh"][key].strip())
            self.assertTrue(i18n_data["en"][key].strip())

    def test_issue52_regression_negative_money_share_promo_lang_hint_and_badge(self) -> None:
        js_src = (WEB_DIR / "app.js").read_text(encoding="utf-8")
        html_src = (WEB_DIR / "index.html").read_text(encoding="utf-8")

        # 1. Negative money formatting in buildExecutiveSummary & fmtMoney -0.00 guard
        self.assertIn('fmtMoney("$", best.net, 2)', js_src)
        self.assertNotIn('"Net $" + best.net.toFixed(2)', js_src)
        self.assertNotIn('"单件净利 $" + best.net.toFixed(2)', js_src)
        self.assertIn("0.5 * Math.pow(10, -digits)", js_src)

        # 2. Share link & draft persistence for promoDiscount and adCvr + DOM order
        m_collect = re.search(r"function collectWorkspaceSnapshot\(\) \{(.*?)\n  \}", js_src, re.S)
        self.assertIsNotNone(m_collect)
        assert m_collect is not None
        collect_body = m_collect.group(1)
        self.assertIn("fPromoDiscount", collect_body)
        self.assertIn("fAdCvr", collect_body)
        self.assertIn("promoDiscount:", collect_body)
        self.assertIn("adCvr:", collect_body)

        m_sanitize = re.search(r"function sanitizeSnapshot\(raw\) \{(.*?)\n  \}", js_src, re.S)
        self.assertIsNotNone(m_sanitize)
        assert m_sanitize is not None
        sanitize_body = m_sanitize.group(1)
        self.assertIn("raw.promoDiscount", sanitize_body)
        self.assertIn("raw.adCvr", sanitize_body)
        self.assertIn("promoDiscount: promoDiscount", sanitize_body)
        self.assertIn("adCvr: adCvr", sanitize_body)

        m_encode = re.search(r"function encodeShareSnapshot\(snapshot\) \{(.*?)\n  \}", js_src, re.S)
        self.assertIsNotNone(m_encode)
        assert m_encode is not None
        encode_body = m_encode.group(1)
        self.assertIn("payload.promoDiscount", encode_body)
        self.assertIn("payload.adCvr", encode_body)

        m_apply = re.search(r"function applyWorkspaceSnapshot\(snapshot\) \{(.*?)\n  \}", js_src, re.S)
        self.assertIsNotNone(m_apply)
        assert m_apply is not None
        apply_body = m_apply.group(1)
        idx_oc = apply_body.find("ensureOrderCashflowSection()")
        idx_pa = apply_body.find("ensurePromoAdsSection()")
        self.assertGreater(idx_oc, -1)
        self.assertGreater(idx_pa, idx_oc)
        self.assertIn('setVal("fOrderQty", snapshot.orderQty)', apply_body)
        self.assertIn('setVal("fPromoDiscount"', apply_body)
        self.assertIn('setVal("fAdCvr"', apply_body)

        # 3. applyLanguage clears singleActionHint
        m_lang = re.search(r"function applyLanguage\(lang, persist\) \{(.*?)\n  \}", js_src, re.S)
        self.assertIsNotNone(m_lang)
        assert m_lang is not None
        self.assertIn('setSingleActionHint("")', m_lang.group(1))

        # 4. Promo badge uses 1 decimal place matching diagnostics
        m_promo = re.search(r"function renderPromoAndAds\(sku, cfg, targetMarginPct\) \{(.*?)\n  \}", js_src, re.S)
        self.assertIsNotNone(m_promo)
        assert m_promo is not None
        promo_body = m_promo.group(1)
        self.assertIn("pa.promoDiscountPct.toFixed(1)", promo_body)
        self.assertNotIn("pa.promoDiscountPct.toFixed(0)", promo_body)

        # 5. Zero CDN & bilingual key parity guard
        self.assertNotRegex(html_src, r'<script[^>]+src=["\']https?://')
        self.assertNotRegex(html_src, r'<link[^>]+href=["\']https?://')
        m_i18n = re.search(r"const I18N = (\{.*?\n  \});", js_src, re.S)
        self.assertIsNotNone(m_i18n)
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))

    def test_ab_baseline_pin_compare_restore_i18n_and_guardrails(self) -> None:
        html_src = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        js_src = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        # 1. HTML controls & strict DOM order
        self.assertIn('id="btnPinBaseline"', html_src)
        self.assertIn('data-i18n="btnPinBaseline"', html_src)
        self.assertIn('id="baselineCompareBar"', html_src)
        self.assertIn('class="ab-bar" id="baselineCompareBar" hidden aria-live="polite"', html_src)

        order_tokens = [
            'id="asOfBadge"',
            'id="btnAddSingleToBatch"',
            'id="btnCopyShareLink"',
            'id="btnCopySummary"',
            'id="btnPinBaseline"',
            'id="singleActionHint"',
            'id="baselineCompareBar"',
            'class="grid-inputs"',
            'id="kpiRow"',
            'id="costBreakdownSection"',
            'class="disclaimer"',
        ]
        positions = [html_src.find(tok) for tok in order_tokens]
        for tok, pos in zip(order_tokens, positions):
            self.assertGreater(pos, -1, f"Missing token in index.html: {tok}")
        self.assertEqual(positions, sorted(positions), "DOM order violated in index.html")

        # 2. CSS responsive & print compatibility
        self.assertIn(".ab-bar", html_src)
        self.assertIn(".ab-metrics", html_src)
        self.assertIn(".ab-delta-good", html_src)
        self.assertIn(".ab-delta-bad", html_src)

        # 3. JS state, pin, compare, restore, clear & event binding
        for sym in [
            "let pinnedBaseline = null;",
            "function pinBaseline()",
            "function restoreBaseline()",
            "function clearBaseline()",
            "function renderBaselineCompare(r)",
            "renderBaselineCompare(r);",
            'document.getElementById("btnPinBaseline")',
            'btnRestore.id = "btnRestoreBaseline"',
            'btnClear.id = "btnClearBaseline"',
            'fmtMoney("$", pinnedBaseline.bestNet, 2)',
            'fmtMoney("$", r.best.net, 2)',
            "RATE_INPUT_MAP.forEach",
        ]:
            self.assertIn(sym, js_src, f"Missing JS symbol: {sym}")

        # 4. I18N parity for new keys
        m_i18n = re.search(r"const I18N = (\{.*?\n  \});", js_src, re.S)
        self.assertIsNotNone(m_i18n)
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        for key in [
            "btnPinBaseline",
            "abTitle",
            "abLanded",
            "abChargeKg",
            "abBestNet",
            "abBestMargin",
            "btnRestoreBaseline",
            "btnClearBaseline",
            "abPinnedHint",
            "abRestoredHint",
            "abClearedHint",
            "abUnchanged",
        ]:
            self.assertIn(key, i18n_data["zh"])
            self.assertIn(key, i18n_data["en"])

        # 5. Zero CDN, no banned keywords, 2026-11 disclaimer preserved
        self.assertNotRegex(html_src, r'<script[^>]+src=["\']https?://')
        self.assertNotRegex(html_src, r'<link[^>]+href=["\']https?://')
        self.assertIn("Reference defaults as of 2026-11", html_src)
        for banned in ("CDK", "激活码", "卡密"):
            self.assertNotIn(banned, html_src)
            self.assertNotIn(banned, js_src)

    def test_fba_size_tier_boundaries_dim_weight_139_monotonicity_and_downgrade_hints(self) -> None:
        # 1. Exact Small Standard upper boundary: 15 x 12 x 0.75 in, 1 lb -> actual weight only
        ss_max = estimate_fba_size_tier(453.59237, 38.1, 30.48, 1.905)
        self.assertEqual(ss_max["tier_key"], "small_standard")
        self.assertEqual(ss_max["tier_label"], "Small Standard")
        self.assertFalse(ss_max["uses_dim_weight"])
        self.assertEqual(ss_max["overflow_reasons"], [])
        self.assertAlmostEqual(ss_max["longest_in"], 15.0, places=2)
        self.assertAlmostEqual(ss_max["median_in"], 12.0, places=2)
        self.assertAlmostEqual(ss_max["shortest_in"], 0.75, places=2)
        self.assertAlmostEqual(ss_max["length_plus_girth_in"], 15.0 + 2.0 * (12.0 + 0.75), places=2)
        self.assertAlmostEqual(ss_max["actual_lb"], 1.0, places=4)
        self.assertAlmostEqual(ss_max["actual_oz"], 16.0, places=2)
        self.assertAlmostEqual(ss_max["est_fba_fee_usd"], 3.65, places=2)
        self.assertAlmostEqual(ss_max["fee_delta_usd"], round(3.65 - DEFAULT_RATES["amazon_fba_fulfillment_usd"], 2), places=2)
        self.assertFalse(ss_max["is_underestimated"])
        self.assertEqual(ss_max["as_of"], "2026-11")

        # 2. Large Standard triggered solely by shortest side > 0.75 in -> downgrade hint to <=1.9cm
        ls_thin = estimate_fba_size_tier(200.0, 15.0, 12.0, 2.5)
        self.assertEqual(ls_thin["tier_key"], "large_standard")
        self.assertEqual(ls_thin["overflow_reasons"], ["shortest_gt_0.75in"])
        self.assertFalse(ls_thin["uses_dim_weight"])
        self.assertIn("≤1.9cm", ls_thin["downgrade_hint_zh"])
        self.assertIn("Small Standard", ls_thin["downgrade_hint_zh"])
        self.assertIn("≤1.9cm", ls_thin["downgrade_hint_en"])
        self.assertIn("Small Standard", ls_thin["downgrade_hint_en"])

        # 3. Large Standard /139 volumetric weight billing (plush basket: 35x28x18cm, 350g)
        ls_dim = estimate_fba_size_tier(350.0, 35.0, 28.0, 18.0)
        expected_dim_lb = ((35.0 / 2.54) * (28.0 / 2.54) * (18.0 / 2.54)) / 139.0
        self.assertEqual(ls_dim["tier_key"], "large_standard")
        self.assertTrue(ls_dim["uses_dim_weight"])
        self.assertAlmostEqual(ls_dim["dim_weight_lb"], expected_dim_lb, places=4)
        self.assertAlmostEqual(ls_dim["billable_lb"], expected_dim_lb, places=4)
        self.assertGreater(ls_dim["est_fba_fee_usd"], DEFAULT_RATES["amazon_fba_fulfillment_usd"] + 0.50)
        self.assertTrue(ls_dim["is_underestimated"])

        # Exact Large Standard upper boundary: 18 x 14 x 8 in, 20 lb
        ls_max = estimate_fba_size_tier(20.0 * 453.59237, 45.72, 35.56, 20.32)
        self.assertEqual(ls_max["tier_key"], "large_standard")
        self.assertAlmostEqual(ls_max["est_fba_fee_usd"], 12.36, places=2)

        # 4. Large Bulky (exceeds Large Standard dims, within 59x33x33 in, L+Girth<=130 in, <=50 lb)
        lb_sku = estimate_fba_size_tier(2000.0, 50.0, 30.0, 25.0)
        self.assertEqual(lb_sku["tier_key"], "large_bulky")
        self.assertEqual(lb_sku["tier_label"], "Large Bulky")
        self.assertIn("longest_gt_18in", lb_sku["overflow_reasons"])
        self.assertIn("shortest_gt_8in", lb_sku["overflow_reasons"])
        self.assertTrue(lb_sku["uses_dim_weight"])
        self.assertTrue(lb_sku["is_underestimated"])
        self.assertIn("Large Standard", lb_sku["downgrade_hint_zh"])

        # 5. Extra-Large via L+Girth > 130 in (even though each side <= 59x33x33 and weight <= 50 lb)
        xl_girth = estimate_fba_size_tier(5000.0, 120.0, 60.0, 60.0)
        self.assertEqual(xl_girth["tier_key"], "extra_large")
        self.assertEqual(xl_girth["tier_label"], "Extra-Large")
        self.assertGreater(xl_girth["length_plus_girth_in"], 130.0)
        self.assertEqual(xl_girth["overflow_reasons"], ["length_plus_girth_gt_130in"])
        self.assertIn("Large Bulky", xl_girth["downgrade_hint_zh"])

        # Extra-Large via weight > 50 lb
        xl_heavy = estimate_fba_size_tier(25000.0, 40.0, 30.0, 20.0)
        self.assertEqual(xl_heavy["tier_key"], "extra_large")
        self.assertIn("weight_gt_50lb", xl_heavy["overflow_reasons"])

        # 6. is_underestimated boundary at exactly $0.50 vs $0.51
        exact_half = estimate_fba_size_tier(100.0, 10.0, 8.0, 1.0, current_fba_fee_usd=ss_max["est_fba_fee_usd"] - 0.50)
        self.assertFalse(exact_half["is_underestimated"])
        over_half = estimate_fba_size_tier(453.59237, 38.1, 30.48, 1.905, current_fba_fee_usd=3.14)
        self.assertAlmostEqual(over_half["fee_delta_usd"], 0.51, places=2)
        self.assertTrue(over_half["is_underestimated"])

        # 7. Monotonicity across weights in all 4 tiers
        ss_fees = [estimate_fba_size_tier(g, 15.0, 10.0, 1.0)["est_fba_fee_usd"] for g in (30, 100, 200, 320, 450)]
        self.assertEqual(ss_fees, sorted(ss_fees))
        self.assertGreater(ss_fees[-1], ss_fees[0])

        ls_fees = [estimate_fba_size_tier(g, 15.0, 10.0, 5.0)["est_fba_fee_usd"] for g in (100, 300, 700, 1500, 5000, 9000)]
        self.assertEqual(ls_fees, sorted(ls_fees))
        self.assertGreater(ls_fees[-1], ls_fees[0])

        lb_fees = [estimate_fba_size_tier(g, 50.0, 20.0, 10.0)["est_fba_fee_usd"] for g in (1000, 5000, 10000, 20000)]
        self.assertEqual(lb_fees, sorted(lb_fees))
        self.assertGreater(lb_fees[-1], lb_fees[0])

        xl_fees = [estimate_fba_size_tier(g, 160.0, 20.0, 20.0)["est_fba_fee_usd"] for g in (5000, 22000, 28000, 40000, 75000)]
        self.assertEqual(xl_fees, sorted(xl_fees))
        self.assertGreater(xl_fees[-1], xl_fees[0])

        # 8. DEFAULT_RATES and evaluate_sku default behavior untouched
        self.assertEqual(DEFAULT_RATES["amazon_fba_fulfillment_usd"], 4.25)
        res = evaluate_sku(SkuInput("Compact", 11.0, 19.99, 95.0, 12.0, 8.0, 3.0))
        self.assertEqual(res["channels"][0]["fulfillment_usd"], 4.70)

    def test_fba_size_tier_invalid_inputs_raise_value_error(self) -> None:
        # Zero dimensions and zero weight are valid non-negative inputs
        zero_res = estimate_fba_size_tier(0.0, 0.0, 0.0, 0.0, current_fba_fee_usd=0.0)
        self.assertEqual(zero_res["tier_key"], "small_standard")
        self.assertAlmostEqual(zero_res["est_fba_fee_usd"], 3.06, places=2)

        for bad in (-0.01, -10.0, True, False, float("nan"), float("inf"), float("-inf"), "bad", None):
            with self.assertRaises(ValueError):
                estimate_fba_size_tier(bad, 10.0, 10.0, 5.0)  # type: ignore[arg-type]
            with self.assertRaises(ValueError):
                estimate_fba_size_tier(100.0, bad, 10.0, 5.0)  # type: ignore[arg-type]
            with self.assertRaises(ValueError):
                estimate_fba_size_tier(100.0, 10.0, bad, 5.0)  # type: ignore[arg-type]
            with self.assertRaises(ValueError):
                estimate_fba_size_tier(100.0, 10.0, 10.0, bad)  # type: ignore[arg-type]
            with self.assertRaises(ValueError):
                estimate_fba_size_tier(100.0, 10.0, 10.0, 5.0, current_fba_fee_usd=bad)  # type: ignore[arg-type]

    def test_fba_size_tier_python_js_alignment_dom_i18n_and_guardrails(self) -> None:
        html_src = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        app_js_bytes = (WEB_DIR / "app.js").read_bytes()
        self.assertNotIn(b"\r", app_js_bytes)
        self.assertNotIn(b"\t", app_js_bytes)
        js_src = app_js_bytes.decode("utf-8")

        # 1. Extract JS tier tables & constants and verify exact <=$0.01 alignment with Python
        m_ss = re.search(r"const FBA_SMALL_STANDARD_OZ_TIERS = (\[[\s\S]*?\]);", js_src)
        m_ls = re.search(r"const FBA_LARGE_STANDARD_LB_TIERS = (\[[\s\S]*?\]);", js_src)
        self.assertIsNotNone(m_ss)
        self.assertIsNotNone(m_ls)
        assert m_ss is not None and m_ls is not None
        js_ss_tiers = json.loads(m_ss.group(1))
        js_ls_tiers = json.loads(m_ls.group(1))

        def js_eval_fba(w_g: float, l_cm: float, w_cm: float, h_cm: float, cur_fee: float = 4.25) -> dict[str, object]:
            dims = sorted((l_cm / 2.54, w_cm / 2.54, h_cm / 2.54), reverse=True)
            longest, median, shortest = dims
            l_girth = longest + 2.0 * (median + shortest)
            actual_lb = w_g / 453.59237
            dim_lb = (longest * median * shortest) / 139.0
            eps = 1e-9
            if longest <= 15.0 + eps and median <= 12.0 + eps and shortest <= 0.75 + eps and actual_lb <= 1.0 + eps:
                tier = "small_standard"
                bill = actual_lb
                fee = js_ss_tiers[-1][1]
                for lim, val in js_ss_tiers:
                    if bill * 16.0 <= lim + eps:
                        fee = val
                        break
            elif longest <= 18.0 + eps and median <= 14.0 + eps and shortest <= 8.0 + eps and actual_lb <= 20.0 + eps:
                tier = "large_standard"
                bill = max(actual_lb, dim_lb)
                fee = None
                for lim, val in js_ls_tiers:
                    if bill <= lim + eps:
                        fee = val
                        break
                if fee is None:
                    fee = round(6.92 + 0.08 * max(0, math.ceil((bill - 3.0) * 4.0 - eps)), 2)
            elif longest <= 59.0 + eps and median <= 33.0 + eps and shortest <= 33.0 + eps and l_girth <= 130.0 + eps and actual_lb <= 50.0 + eps:
                tier = "large_bulky"
                bill = max(actual_lb, dim_lb)
                fee = round(9.61 + 0.38 * max(0, math.ceil(bill - 1.0 - eps)), 2)
            else:
                tier = "extra_large"
                bill = max(actual_lb, dim_lb)
                if bill <= 50.0 + eps:
                    fee = round(26.33 + 0.38 * max(0, math.ceil(bill - 1.0 - eps)), 2)
                elif bill <= 70.0 + eps:
                    fee = round(45.70 + 0.75 * max(0, math.ceil(bill - 51.0 - eps)), 2)
                elif bill <= 150.0 + eps:
                    fee = round(61.50 + 0.75 * max(0, math.ceil(bill - 71.0 - eps)), 2)
                else:
                    fee = round(194.95 + 0.19 * max(0, math.ceil(bill - 151.0 - eps)), 2)
            return {"tier_key": tier, "est_fba_fee_usd": round(fee, 2), "fee_delta_usd": round(fee - cur_fee, 2)}

        samples = [
            (45.0, 12.0, 8.0, 1.5, 4.25),          # Small Standard <=2oz
            (400.0, 38.0, 30.0, 1.9, 4.25),        # Small Standard ~14.1oz
            (200.0, 15.0, 12.0, 3.0, 4.25),        # Large Standard actual wt
            (350.0, 35.0, 28.0, 18.0, 4.25),       # Large Standard /139 dim wt
            (2000.0, 50.0, 30.0, 25.0, 4.25),      # Large Bulky /139 dim wt
            (10000.0, 160.0, 30.0, 20.0, 4.25),    # Extra-Large <=50lb
            (28000.0, 160.0, 30.0, 20.0, 4.25),    # Extra-Large 50-70lb
            (45000.0, 160.0, 30.0, 20.0, 4.25),    # Extra-Large 70-150lb
            (75000.0, 160.0, 30.0, 20.0, 4.25),    # Extra-Large >150lb
        ]
        for w_g, l_cm, w_cm, h_cm, cur_fee in samples:
            py_res = estimate_fba_size_tier(w_g, l_cm, w_cm, h_cm, current_fba_fee_usd=cur_fee)
            js_res = js_eval_fba(w_g, l_cm, w_cm, h_cm, cur_fee)
            self.assertEqual(py_res["tier_key"], js_res["tier_key"])
            self.assertLessEqual(abs(py_res["est_fba_fee_usd"] - float(js_res["est_fba_fee_usd"])), 0.01)
            self.assertLessEqual(abs(py_res["fee_delta_usd"] - float(js_res["fee_delta_usd"])), 0.01)

        # 2. JS function signatures, DOM injection, #oAmzFba apply button & batch sync wiring
        for token in (
            "const FBA_CM_PER_IN = 2.54;",
            "const FBA_G_PER_LB = 453.59237;",
            "const FBA_DIM_DIVISOR_IN = 139.0;",
            "function lookupFbaReferenceFee(tierKey, billableLb)",
            "function estimateFbaSizeTier(sku, currentFbaFeeUsd)",
            "function ensureFbaSizeTierSection()",
            "function renderFbaSizeTier(sku, cfg)",
            'sec.id = "fbaSizeTierSection"',
            'sec.className = "cb-box"',
            'const negSec = document.getElementById("supplierNegSection");',
            'applyBtn.id = "btnApplyFbaFee"',
            'applyBtn.className = "tm-apply no-print"',
            'const fbaInput = document.getElementById("oAmzFba");',
            "fbaInput.value = est.estFbaFeeUsd.toFixed(2);",
            "clearSelectedProfile();",
            "renderFbaSizeTier(sku, cfg);",
        ):
            self.assertIn(token, js_src, f"Missing JS token: {token}")

        # Verify renderFbaSizeTier runs before renderSupplierNegotiation inside renderSingle()
        rs_idx = js_src.index("function renderSingle()")
        rs_end = js_src.index("function splitRow(", rs_idx)
        rs_body = js_src[rs_idx:rs_end]
        self.assertLess(
            rs_body.index("renderFbaSizeTier(sku, cfg);"),
            rs_body.index("renderSupplierNegotiation(sku, cfg, r, targetMarginPct);"),
        )

        # Verify apply button triggers clearSelectedProfile(), renderSingle(), and runBatch()
        rf_idx = js_src.index("function renderFbaSizeTier(sku, cfg)")
        rf_end = js_src.index("function renderSupplierNegotiation(", rf_idx)
        rf_body = js_src[rf_idx:rf_end]
        for tok in ('document.getElementById("oAmzFba")', "clearSelectedProfile();", "renderSingle();", "runBatch();"):
            self.assertIn(tok, rf_body)

        # 3. I18N.zh and I18N.en parity + 2026-11 & non-official disclaimer
        m_i18n = re.search(r"const I18N = (\{.*?\n  \});", js_src, re.S)
        self.assertIsNotNone(m_i18n)
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        for key in (
            "fbaTitle",
            "fbaSub",
            "fbaKpiTier",
            "fbaKpiDims",
            "fbaKpiWeight",
            "fbaKpiFee",
            "fbaApplyFee",
            "fbaTierSmallStandard",
            "fbaTierLargeStandard",
            "fbaTierLargeBulky",
            "fbaTierExtraLarge",
            "fbaDisclaimer",
        ):
            self.assertIn(key, i18n_data["zh"])
            self.assertIn(key, i18n_data["en"])
            self.assertTrue(i18n_data["zh"][key].strip())
            self.assertTrue(i18n_data["en"][key].strip())
        self.assertIn("Reference defaults as of 2026-11", i18n_data["zh"]["fbaDisclaimer"])
        self.assertIn("Reference defaults as of 2026-11", i18n_data["en"]["fbaDisclaimer"])

        # 4. Zero external CDN/URLs and zero banned marketplace keywords
        self.assertIn("Reference defaults as of 2026-11", html_src)
        for content in (html_src, js_src):
            self.assertNotIn("https://", content)
            self.assertNotIn("http://", content)
            for banned in ("CDK", "激活码", "卡密"):
                self.assertNotIn(banned, content)


    def test_frameless_desktop_terminal_shell_and_updater_valid(self):
        root = Path(__file__).resolve().parent.parent
        conf = json.loads((root / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8"))
        self.assertEqual(conf["build"]["frontendDist"], "../web")
        self.assertTrue(conf["app"]["withGlobalTauri"])
        self.assertFalse(conf["app"]["windows"][0]["decorations"])
        self.assertTrue(conf["bundle"]["createUpdaterArtifacts"])
        self.assertGreater(len(conf["plugins"]["updater"]["pubkey"]), 40)
        for rel_icon in conf["bundle"]["icon"]:
            self.assertTrue((root / "src-tauri" / rel_icon).is_file(), f"Missing icon: {rel_icon}")

        caps = json.loads((root / "src-tauri" / "capabilities" / "default.json").read_text(encoding="utf-8"))
        self.assertIn("core:window:allow-start-dragging", caps["permissions"])
        self.assertIn("updater:default", caps["permissions"])

        shell_js = (root / "web" / "desktop-shell.js").read_text(encoding="utf-8")
        shell_css = (root / "web" / "desktop-shell.css").read_text(encoding="utf-8")
        html = (root / "web" / "index.html").read_text(encoding="utf-8")
        for tok in ('data-nav-view="single"', 'data-nav-view="risk"', 'data-nav-view="sim"', 'data-nav-view="batch"', 'desktop-shell.css', 'desktop-shell.js'):
            self.assertIn(tok, html)

        # Scheme A URL guardrail: CSS/HTML/app.js keep 0 http(s)://; desktop-shell.js allows ONLY this repo's GitHub URLs
        self.assertNotIn("http://", shell_css)
        self.assertNotIn("https://", shell_css)
        self.assertNotIn("http://", shell_js)
        found_urls = re.findall(r"https://[^\s\"'`<>\\)]+", shell_js)
        self.assertTrue(found_urls, "desktop-shell.js should reference this repo's GitHub release URLs")
        allowed_prefixes = (
            "https://github.com/huangqianyi0615/landedsku",
            "https://api.github.com/repos/huangqianyi0615/landedsku",
        )
        for url in found_urls:
            self.assertTrue(
                url.startswith(allowed_prefixes),
                f"Disallowed external URL in web/desktop-shell.js: {url}",
            )
        for cdn_token in ("cdn.", "unpkg.com", "jsdelivr", "googleapis", "cdnjs", "cloudflare"):
            self.assertNotIn(cdn_token, shell_js.lower())

    def test_workbench_view_switching_topbar_icon_sidebar_i18n_and_search_input_guard(self):
        root = Path(__file__).resolve().parent.parent
        html_src = (root / "web" / "index.html").read_text(encoding="utf-8")
        js_src = (root / "web" / "app.js").read_text(encoding="utf-8")

        # 1. switchWorkbenchView helper & cross-view switching in inspectBatchRow, loadTeardownToSingle, pinBaseline
        sw_idx = js_src.index("function switchWorkbenchView(viewName)")
        sw_end = js_src.index("function pinBaseline()", sw_idx)
        sw_body = js_src[sw_idx:sw_end]
        self.assertIn('[data-nav-view="', sw_body)
        self.assertIn("navBtn.click()", sw_body)
        self.assertIn('document.getElementById("appShell")', sw_body)
        self.assertIn('shell.setAttribute("data-view", viewName)', sw_body)

        for fn_start, fn_next in (
            ("function pinBaseline()", "function restoreBaseline()"),
            ("function inspectBatchRow(row)", "function formatFilterLabel("),
            ("function loadTeardownToSingle(item)", "function importTeardownsToBatch()"),
        ):
            idx = js_src.index(fn_start)
            end = js_src.index(fn_next, idx)
            body = js_src[idx:end]
            self.assertIn('switchWorkbenchView("single")', body, f"Missing switchWorkbenchView in {fn_start}")

        # copyShareLink & copyExecutiveSummary sync hint to #batchHint when in batch view
        for fn_start, fn_next in (
            ("function copyShareLink()", "function buildExecutiveSummary()"),
            ("function copyExecutiveSummary()", 'document.addEventListener("DOMContentLoaded"'),
        ):
            idx = js_src.index(fn_start)
            end = js_src.index(fn_next, idx)
            body = js_src[idx:end]
            self.assertIn('shell.getAttribute("data-view") === "batch"', body, f"Missing batch view check in {fn_start}")
            self.assertIn("setBatchHint(", body, f"Missing setBatchHint in {fn_start}")

        # 2. #btnTeardownDrawer keeps SVG icon by placing data-i18n on inner <span>
        btn_m = re.search(r'<button[^>]*id="btnTeardownDrawer"[^>]*>(.*?)</button>', html_src, re.S)
        self.assertIsNotNone(btn_m)
        assert btn_m is not None
        btn_open_tag = btn_m.group(0).split(">", 1)[0]
        self.assertNotIn('data-i18n=', btn_open_tag)
        self.assertIn('<svg class="ico ico-sm"', btn_m.group(1))
        self.assertIn('<span data-i18n="btnTeardownDrawer">', btn_m.group(1))

        # Sidebar i18n attributes in HTML and parity in I18N.zh / I18N.en
        self.assertIn('id="sbSearchInput"', html_src)
        self.assertIn('data-i18n-placeholder="sbSearchPlaceholder"', html_src)
        sidebar_keys = (
            "sbSearchPlaceholder",
            "sbGroupTerminal",
            "sbGroupQuick",
            "sbNavSingle",
            "sbTagSingle",
            "sbNavRisk",
            "sbTagRisk",
            "sbNavSim",
            "sbTagSim",
            "sbNavBatch",
            "sbTagBatch",
            "sbQuickTeardown",
            "sbQuickSummary",
            "sbQuickShare",
            "sbQuickBaseline",
            "sbFootRates",
            "sbFootOffline",
        )
        for key in sidebar_keys:
            if key == "sbSearchPlaceholder":
                self.assertIn(f'data-i18n-placeholder="{key}"', html_src)
            else:
                self.assertIn(f'data-i18n="{key}"', html_src)

        m_i18n = re.search(r"const I18N = (\{.*?\n  \});", js_src, re.S)
        self.assertIsNotNone(m_i18n)
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        for key in sidebar_keys:
            self.assertIn(key, i18n_data["zh"])
            self.assertIn(key, i18n_data["en"])
            self.assertTrue(i18n_data["zh"][key].strip())
            self.assertTrue(i18n_data["en"][key].strip())

        # 3. Global input listener skips both presetProfileName and sbSearchInput
        dom_idx = js_src.index('document.addEventListener("DOMContentLoaded"')
        dom_body = js_src[dom_idx:dom_idx + 600]
        self.assertIn('el.id === "presetProfileName" || el.id === "sbSearchInput"', dom_body)

        # 4. Guardrails: no external URLs, no banned keywords, no literal Tab/CR in web/app.js
        self.assertNotIn("\t", js_src)
        self.assertNotIn("\r", js_src)
        for content in (html_src, js_src):
            self.assertNotIn("http://", content)
            self.assertNotIn("https://", content)
            for banned in ("CDK", "激活码", "卡密"):
                self.assertNotIn(banned, content)

    def test_dark_mode_semantic_tokens_tabular_nums_and_cross_view_print(self) -> None:
        css_src = (WEB_DIR / "styles.css").read_text(encoding="utf-8")

        # 1. body.dark semantic palette tokens
        m_dark = re.search(r"body\.dark\s*\{([^}]+)\}", css_src, re.S)
        self.assertIsNotNone(m_dark, "body.dark semantic variable block missing in web/styles.css")
        assert m_dark is not None
        dark_block = m_dark.group(1)
        for token in (
            "--go:",
            "--go-soft:",
            "--tune:",
            "--tune-soft:",
            "--kill:",
            "--kill-soft:",
            "--accent:",
        ):
            self.assertIn(token, dark_block)

        # 2. body.dark component surface/border adaptations
        for selector in (
            "body.dark .cb-diag.cb-diag-go",
            "body.dark .cb-diag.cb-diag-tune",
            "body.dark .cb-diag.cb-diag-kill",
            "body.dark .cb-deficit",
            "body.dark .td-trap-pill",
            "body.dark .lc-card",
            "body.dark .lc-card.lc-best",
            "body.dark .ab-item",
            "body.dark .tm-apply",
            "body.dark .batch-inspect",
            "body.dark .tm-preset",
            "body.dark .lp-btn",
            "body.dark .batch-filter",
            "body.dark .td-filter",
            "body.dark #batchInput.drag-over",
        ):
            self.assertIn(selector, css_src)

        # 2b. Dark mode drag-over !important overrides (beats desktop-shell.css textarea#batchInput !important)
        m_drag = re.search(r"body\.dark\s+#batchInput\.drag-over\s*\{([^}]+)\}", css_src, re.S)
        self.assertIsNotNone(m_drag, "body.dark #batchInput.drag-over rule missing")
        assert m_drag is not None
        drag_block = m_drag.group(1)
        self.assertRegex(drag_block, r"border-color:[^;]+!important")
        self.assertRegex(drag_block, r"background:[^;]+!important")

        # 2c. Dark mode active & hover states preserved against body.dark base specificity
        m_lc_active = re.search(r"body\.dark\s+\.lc-card\.lc-active\s*\{([^}]+)\}", css_src, re.S)
        self.assertIsNotNone(m_lc_active, "body.dark .lc-card.lc-active rule missing")
        assert m_lc_active is not None
        self.assertIn("border-color: var(--accent)", m_lc_active.group(1))
        self.assertIn("background: var(--bg)", m_lc_active.group(1))

        m_lc_hover = re.search(r"body\.dark\s+\.lc-card:hover\s*\{([^}]+)\}", css_src, re.S)
        self.assertIsNotNone(m_lc_hover, "body.dark .lc-card:hover rule missing")
        assert m_lc_hover is not None
        self.assertIn("border-color: var(--accent)", m_lc_hover.group(1))

        for hover_sel in (
            "body.dark .tm-apply:hover",
            "body.dark .batch-inspect:hover",
            "body.dark .lp-btn:hover",
        ):
            self.assertIn(hover_sel, css_src)
        self.assertLess(
            css_src.index("body.dark .lp-btn:hover"),
            css_src.index("body.dark .lp-btn.lp-active"),
        )

        # 3. tabular-nums alignment discipline
        m_tab = re.search(
            r"\.mono\s*,\s*\.kpi-val\s*,\s*table td\s*,\s*\.hm-pct\s*,\s*\.lc-margin\s*\{[^}]*font-variant-numeric:\s*tabular-nums",
            css_src,
            re.S,
        )
        self.assertIsNotNone(m_tab, "tabular-nums rule missing for core numeric selectors")

        # 4. @media print cross-view high-specificity overrides
        print_idx = css_src.index("@media print")
        print_block = css_src[print_idx:]
        for selector in (
            "body #appShell[data-view] #singleSkuSection",
            "body #appShell[data-view] #costBreakdownSection",
            "body #appShell[data-view] #targetMarginBar",
            "body #appShell[data-view] #singleSkuSection > .tbl-wrap",
        ):
            self.assertIn(selector, print_block)
        self.assertIn("display: block !important;", print_block)

        # 5. Guardrails: zero external URLs & mobile zero-overflow preserved
        self.assertNotIn("http://", css_src)
        self.assertNotIn("https://", css_src)
        self.assertIn("overflow-x: clip", css_src)
        self.assertIn("@media (max-width: 640px)", css_src)
        self.assertIn("@media (max-width: 420px)", css_src)

    def test_snapstudio_standard_rust_commands_and_version_alignment(self) -> None:
        root = Path(__file__).resolve().parent.parent
        conf = json.loads((root / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8"))
        cargo_toml = (root / "src-tauri" / "Cargo.toml").read_text(encoding="utf-8")
        lib_rs = (root / "src-tauri" / "src" / "lib.rs").read_text(encoding="utf-8")
        shell_js = (root / "web" / "desktop-shell.js").read_text(encoding="utf-8")

        # Version 0.2.0 aligned across Tauri conf, Cargo.toml, and desktop-shell.js
        self.assertEqual(conf["version"], "0.2.0")
        self.assertIn('version = "0.2.0"', cargo_toml)
        self.assertIn('const DEFAULT_APP_VERSION = "0.2.0";', shell_js)

        # Windows passive update installMode & real pubkey/endpoints retained
        updater_cfg = conf["plugins"]["updater"]
        self.assertEqual(updater_cfg["windows"]["installMode"], "passive")
        self.assertGreater(len(updater_cfg["pubkey"]), 80)
        self.assertEqual(
            updater_cfg["endpoints"],
            ["https://github.com/huangqianyi0615/landedsku/releases/latest/download/latest.json"],
        )

        # Zero newly added Cargo dependencies
        self.assertNotIn("tauri-plugin-shell", cargo_toml)
        self.assertNotIn("tauri-plugin-opener", cargo_toml)

        # Rust commands, DesktopMeta, strict allowlist, Windows CREATE_NO_WINDOW flag, 8 handlers
        for token in (
            "struct DesktopMeta",
            "repo_slug: &'static str",
            "releases_url: &'static str",
            "pages_url: &'static str",
            "fn get_desktop_meta(app: AppHandle) -> DesktopMeta",
            "fn open_external_url(url: String) -> Result<(), String>",
            '"huangqianyi0615/landedsku"',
            '"https://github.com/huangqianyi0615/landedsku/releases"',
            '"https://huangqianyi0615.github.io/landedsku/"',
            '"https://github.com/huangqianyi0615/landedsku"',
            '"https://huangqianyi0615.github.io/landedsku"',
            "std::os::windows::process::CommandExt",
            ".creation_flags(0x08000000)",
            'Command::new("cmd")',
            'Command::new("open")',
            'Command::new("xdg-open")',
            "ch.is_control()",
            "ch.is_whitespace()",
        ):
            self.assertIn(token, lib_rs)

        m_handlers = re.search(r"tauri::generate_handler!\[(.*?)\]", lib_rs, re.S)
        self.assertIsNotNone(m_handlers)
        assert m_handlers is not None
        for cmd in (
            "get_app_version",
            "get_desktop_meta",
            "open_external_url",
            "window_minimize",
            "window_toggle_maximize",
            "window_close",
            "check_app_update",
            "install_app_update",
        ):
            self.assertIn(cmd, m_handlers.group(1))

    def test_update_center_modal_bilingual_sync_and_theme_meta_wiring(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        shell_js = (WEB_DIR / "desktop-shell.js").read_text(encoding="utf-8")
        shell_css = (WEB_DIR / "desktop-shell.css").read_text(encoding="utf-8")

        # Topbar CloudDownload 1.5px icon, version label, emerald dot
        for token in (
            'id="lsDesktopUpdateBtn"',
            'id="lsDesktopUpdateLabel"',
            'id="lsDesktopUpdateDot"',
            "ico-cloud",
            "v0.2.0",
        ):
            self.assertIn(token, html)

        # Update Center state machine, tabs, accordion, bilingual changelog, Tauri links, theme meta sync
        for token in (
            "BUILTIN_CHANGELOG",
            '"idle"',
            '"checking"',
            '"available"',
            '"downloading"',
            '"latest"',
            '"error"',
            'data-uc-tab="app"',
            'data-uc-tab="changelog"',
            'id="lsUpdHistoryToggle"',
            "check_app_update",
            "install_app_update",
            "get_desktop_meta",
            "open_external_url",
            "updater://progress",
            "window.__LANDEDSKU_PUBLIC_URL__",
            "landedsku:langchange",
            'meta[name="theme-color"]',
            'meta[name="apple-mobile-web-app-status-bar-style"]',
            "stopImmediatePropagation",
        ):
            self.assertIn(token, shell_js)

        for css_tok in (".ico-cloud", ".tb-update-dot", ".ls-uc-dialog", ".ls-uc-progress-pct", "tabular-nums"):
            self.assertIn(css_tok, shell_css)

        for banned in ("CDK", "激活码", "卡密"):
            self.assertNotIn(banned, shell_js)
            self.assertNotIn(banned, shell_css)

    def test_pwa_manifest_icons_nojekyll_safe_area_and_server_mime(self) -> None:
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        shell_css = (WEB_DIR / "desktop-shell.css").read_text(encoding="utf-8")
        manifest_path = WEB_DIR / "manifest.webmanifest"
        nojekyll_path = WEB_DIR / ".nojekyll"

        self.assertTrue(manifest_path.is_file())
        self.assertTrue(nojekyll_path.is_file())
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        self.assertEqual(manifest["display"], "standalone")
        self.assertEqual(manifest["start_url"], "./")
        self.assertEqual(manifest["scope"], "./")
        icon_srcs = {item["src"]: item for item in manifest["icons"]}
        self.assertIn("./icon-192.png", icon_srcs)
        self.assertIn("./icon-512.png", icon_srcs)
        self.assertIn("./icon-maskable-512.png", icon_srcs)
        self.assertEqual(icon_srcs["./icon-maskable-512.png"]["purpose"], "maskable")

        # Validate exact PNG dimensions from IHDR headers
        expected_icons = {
            "favicon.png": (32, 32),
            "apple-touch-icon.png": (180, 180),
            "icon-192.png": (192, 192),
            "icon-512.png": (512, 512),
            "icon-maskable-512.png": (512, 512),
        }
        for fname, (ew, eh) in expected_icons.items():
            raw = (WEB_DIR / fname).read_bytes()
            self.assertEqual(raw[:8], b"\x89PNG\r\n\x1a\n", f"{fname} is not a valid PNG")
            w = int.from_bytes(raw[16:20], "big")
            h = int.from_bytes(raw[20:24], "big")
            self.assertEqual((w, h), (ew, eh), f"{fname} size mismatch")

        # HTML PWA head tags (relative paths, zero http(s)://, </style> stays before styles.css)
        for token in (
            "viewport-fit=cover",
            'name="theme-color"',
            'name="apple-mobile-web-app-capable"',
            'name="apple-mobile-web-app-status-bar-style"',
            'rel="manifest" href="./manifest.webmanifest"',
            'rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png"',
            'rel="icon" type="image/png" sizes="32x32" href="./favicon.png"',
        ):
            self.assertIn(token, html)
        self.assertLess(html.index("</style>"), html.index('<link rel="stylesheet" href="styles.css" />'))

        # CSS dynamic viewport & safe-area insets
        self.assertIn("100dvh", shell_css)
        self.assertIn("env(safe-area-inset-top", shell_css)
        self.assertIn("env(safe-area-inset-bottom", shell_css)

        # HTTP server serves manifest with application/manifest+json and all 5 icons with 200 image/png
        srv = create_server("127.0.0.1", 0)
        port = srv.server_address[1]
        th = threading.Thread(target=srv.serve_forever, daemon=True)
        th.start()
        try:
            base = f"http://127.0.0.1:{port}"
            with urllib.request.urlopen(f"{base}/manifest.webmanifest", timeout=5) as r:
                self.assertEqual(r.status, 200)
                self.assertIn("application/manifest+json", r.headers.get("Content-Type", ""))
                parsed = json.loads(r.read().decode("utf-8"))
                self.assertEqual(parsed["short_name"], "LandedSKU")
            for fname in expected_icons:
                with urllib.request.urlopen(f"{base}/{fname}", timeout=5) as r:
                    self.assertEqual(r.status, 200)
                    self.assertIn("image/png", r.headers.get("Content-Type", ""))
        finally:
            srv.shutdown()
            srv.server_close()

    def test_native_save_as_picker_and_desktop_public_share_url(self) -> None:
        js = (WEB_DIR / "app.js").read_text(encoding="utf-8")
        self.assertNotIn("http://", js)
        self.assertNotIn("https://", js)

        # saveBlobFile with showSaveFilePicker + AbortError handling + fallback revokeObjectURL
        for token in (
            "async function saveBlobFile(blob, suggestedName, acceptMap, description)",
            "window.showSaveFilePicker",
            'err.name === "AbortError"',
            "URL.createObjectURL(blob)",
            "URL.revokeObjectURL(url)",
            't("exportCsvSaved")',
            't("exportXlsxSaved")',
            "window.__LANDEDSKU_PUBLIC_URL__",
            'new CustomEvent("landedsku:langchange"',
        ):
            self.assertIn(token, js)

        m_i18n = re.search(r"const\s+I18N\s*=\s*(\{[\s\S]*?\n  \});", js)
        self.assertIsNotNone(m_i18n)
        assert m_i18n is not None
        i18n_data = json.loads(m_i18n.group(1))
        self.assertEqual(set(i18n_data["zh"].keys()), set(i18n_data["en"].keys()))
        for key in ("exportCsvSaved", "exportXlsxSaved"):
            self.assertTrue(i18n_data["zh"][key].strip())
            self.assertTrue(i18n_data["en"][key].strip())

    def test_release_workflow_pages_deploy_and_version_sync(self) -> None:
        root = Path(__file__).resolve().parent.parent
        wf = (root / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
        for token in (
            "pages: write",
            "id-token: write",
            "deploy-pages:",
            "needs: verify",
            "actions/configure-pages@v5",
            "actions/upload-pages-artifact@v3",
            "path: web",
            "actions/deploy-pages@v4",
            "src-tauri/tauri.conf.json",
            "src-tauri/Cargo.toml",
            "web/desktop-shell.js",
            "DEFAULT_APP_VERSION",
        ):
            self.assertIn(token, wf)

    def test_file_hygiene_lf_only_and_zero_literal_tabs(self) -> None:
        root = Path(__file__).resolve().parent.parent
        targets = [
            root / "web" / "index.html",
            root / "web" / "app.js",
            root / "web" / "styles.css",
            root / "web" / "desktop-shell.js",
            root / "web" / "desktop-shell.css",
            root / "web" / "manifest.webmanifest",
            root / "src-tauri" / "src" / "lib.rs",
            root / "src-tauri" / "tauri.conf.json",
            root / "src-tauri" / "Cargo.toml",
            root / "landedsku" / "server.py",
            root / ".github" / "workflows" / "release.yml",
            root / "tests" / "test_landedsku.py",
        ]
        for path in targets:
            raw = path.read_bytes()
            self.assertNotIn(b"\r", raw, f"CR byte found in {path.relative_to(root)}")
            self.assertNotIn(b"\t", raw, f"Literal TAB byte found in {path.relative_to(root)}")

if __name__ == "__main__":
    unittest.main()

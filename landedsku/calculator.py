"""Golden landed-cost, volumetric weight, tariff stack, and 5-channel Go/Kill engine.

Reference defaults as of 2026-11. All rates are user-overridable estimates for
business planning only — not tax, customs, or legal advice.
"""

from __future__ import annotations

import csv
import io
import math
import zipfile
from dataclasses import dataclass
from typing import Any
from xml.sax.saxutils import escape as xml_escape

DEFAULT_RATES: dict[str, Any] = {
    "as_of": "2026-11",
    "fx_rmb_per_usd": 7.20,
    "dim_divisor_cm": 5000.0,         # Express air /5000 (alt: /6000 air cargo)
    "freight_usd_per_kg": 8.50,       # Air DDP estimate $/kg
    "base_duty_pct": 5.0,             # Base MFN duty %
    "section301_tariff_pct": 25.0,    # Section 301 + post-de-minimis surcharge %
    "customs_clearance_usd": 1.20,    # Per-unit apportioned brokerage / clearance
    "return_rate_pct": 6.0,           # Expected return / damage allowance %
    "target_ad_acos_pct": 15.0,       # Planned ad spend % of selling price
    # Channel fee presets (overridable)
    "amazon_referral_pct": 15.0,
    "amazon_fba_fulfillment_usd": 4.25,
    "amazon_placement_and_storage_usd": 0.45,
    "tiktok_referral_pct": 6.0,
    "tiktok_affiliate_pct": 15.0,
    "tiktok_local_ship_usd": 3.80,
    "temu_semi_commission_pct": 10.0,
    "temu_local_ship_usd": 3.90,
    "shopify_payment_pct": 2.9,
    "shopify_payment_fixed_usd": 0.30,
    "shopify_local_ship_usd": 4.50,
    "etsy_referral_pct": 6.5,
    "etsy_payment_pct": 3.0,
    "etsy_payment_fixed_usd": 0.45,
    "etsy_offsite_ad_pct": 12.0,
    "etsy_local_ship_usd": 4.20,
}


@dataclass(frozen=True)
class SkuInput:
    sku_name: str
    cost_rmb: float
    sell_price_usd: float
    weight_g: float
    length_cm: float
    width_cm: float
    height_cm: float


def _require_finite_float(value: Any, field_name: str) -> float:
    """Convert value to a finite float, rejecting bool, NaN, Inf, and non-numeric inputs."""
    if isinstance(value, bool):
        raise ValueError(f"{field_name} 必须为有限数值")
    try:
        num = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{field_name} 必须为有限数值") from exc
    if not math.isfinite(num):
        raise ValueError(f"{field_name} 必须为有限数值")
    return num


def compute_chargeable_weight_kg(
    weight_g: float,
    length_cm: float,
    width_cm: float,
    height_cm: float,
    *,
    dim_divisor_cm: float = 5000.0,
) -> dict[str, float | bool | None]:
    """Compare actual weight vs volumetric weight (L*W*H / divisor) and flag dim-weight traps."""
    w_g = _require_finite_float(weight_g, "weight_g")
    l_cm = _require_finite_float(length_cm, "length_cm")
    w_cm = _require_finite_float(width_cm, "width_cm")
    h_cm = _require_finite_float(height_cm, "height_cm")
    dim_div = _require_finite_float(dim_divisor_cm, "dim_divisor_cm")

    actual_kg = max(0.0, w_g) / 1000.0
    divisor = max(1.0, dim_div)
    vol_kg = (max(0.0, l_cm) * max(0.0, w_cm) * max(0.0, h_cm)) / divisor
    chargeable_kg = max(actual_kg, vol_kg)
    is_dim_trap = vol_kg > actual_kg * 1.15
    max_safe_height_cm: float | None = (
        max(0.0, math.floor(((actual_kg * divisor) / (l_cm * w_cm)) * 10.0 + 1e-9) / 10.0)
        if l_cm > 0.0 and w_cm > 0.0
        else None
    )
    return {
        "actual_kg": round(actual_kg, 4),
        "volumetric_kg": round(vol_kg, 4),
        "chargeable_kg": round(chargeable_kg, 4),
        "is_dim_trap": is_dim_trap,
        "max_safe_height_cm": max_safe_height_cm,
    }


_CM_PER_IN = 2.54
_G_PER_LB = 453.59237
_FBA_DIM_DIVISOR_IN = 139.0
_FBA_EPS = 1e-9

_FBA_SMALL_STANDARD_OZ_TIERS: tuple[tuple[float, float], ...] = (
    (2.0, 3.06),
    (4.0, 3.15),
    (6.0, 3.24),
    (8.0, 3.33),
    (10.0, 3.43),
    (12.0, 3.53),
    (14.0, 3.60),
    (16.0, 3.65),
)

_FBA_LARGE_STANDARD_LB_TIERS: tuple[tuple[float, float], ...] = (
    (0.25, 3.68),
    (0.50, 3.90),
    (0.75, 4.15),
    (1.00, 4.55),
    (1.25, 4.99),
    (1.50, 5.37),
    (1.75, 5.52),
    (2.00, 5.77),
    (2.25, 5.87),
    (2.50, 6.05),
    (2.75, 6.21),
    (3.00, 6.62),
)


def _lookup_fba_reference_fee(tier_key: str, billable_lb: float) -> float:
    """Return monotonic reference Amazon US FBA fulfillment fee (USD, as of 2026-11)."""
    if tier_key == "small_standard":
        oz = billable_lb * 16.0
        for limit_oz, fee in _FBA_SMALL_STANDARD_OZ_TIERS:
            if oz <= limit_oz + _FBA_EPS:
                return fee
        return _FBA_SMALL_STANDARD_OZ_TIERS[-1][1]
    if tier_key == "large_standard":
        for limit_lb, fee in _FBA_LARGE_STANDARD_LB_TIERS:
            if billable_lb <= limit_lb + _FBA_EPS:
                return fee
        extra_quarters = max(0, math.ceil((billable_lb - 3.0) * 4.0 - _FBA_EPS))
        return round(6.92 + 0.08 * extra_quarters, 2)
    if tier_key == "large_bulky":
        extra_lb = max(0, math.ceil(billable_lb - 1.0 - _FBA_EPS))
        return round(9.61 + 0.38 * extra_lb, 2)
    if billable_lb <= 50.0 + _FBA_EPS:
        extra_lb = max(0, math.ceil(billable_lb - 1.0 - _FBA_EPS))
        return round(26.33 + 0.38 * extra_lb, 2)
    if billable_lb <= 70.0 + _FBA_EPS:
        extra_lb = max(0, math.ceil(billable_lb - 51.0 - _FBA_EPS))
        return round(45.70 + 0.75 * extra_lb, 2)
    if billable_lb <= 150.0 + _FBA_EPS:
        extra_lb = max(0, math.ceil(billable_lb - 71.0 - _FBA_EPS))
        return round(61.50 + 0.75 * extra_lb, 2)
    extra_lb = max(0, math.ceil(billable_lb - 151.0 - _FBA_EPS))
    return round(194.95 + 0.19 * extra_lb, 2)


def estimate_fba_size_tier(
    weight_g: float,
    length_cm: float,
    width_cm: float,
    height_cm: float,
    current_fba_fee_usd: float = DEFAULT_RATES["amazon_fba_fulfillment_usd"],
) -> dict[str, Any]:
    """Diagnose Amazon US FBA size tier, /139 dim weight, and reference fulfillment fee (as of 2026-11)."""
    w_g = _require_finite_float(weight_g, "weight_g")
    l_cm = _require_finite_float(length_cm, "length_cm")
    w_cm = _require_finite_float(width_cm, "width_cm")
    h_cm = _require_finite_float(height_cm, "height_cm")
    cur_fee = _require_finite_float(current_fba_fee_usd, "current_fba_fee_usd")

    for name, val in (
        ("weight_g", w_g),
        ("length_cm", l_cm),
        ("width_cm", w_cm),
        ("height_cm", h_cm),
        ("current_fba_fee_usd", cur_fee),
    ):
        if val < 0.0:
            raise ValueError(f"{name} 不能为负数")

    dims_in = sorted((l_cm / _CM_PER_IN, w_cm / _CM_PER_IN, h_cm / _CM_PER_IN), reverse=True)
    longest_in, median_in, shortest_in = dims_in[0], dims_in[1], dims_in[2]
    length_plus_girth_in = longest_in + 2.0 * (median_in + shortest_in)
    actual_lb = w_g / _G_PER_LB
    actual_oz = actual_lb * 16.0
    dim_weight_lb = (longest_in * median_in * shortest_in) / _FBA_DIM_DIVISOR_IN

    overflow_reasons: list[str] = []
    if (
        longest_in <= 15.0 + _FBA_EPS
        and median_in <= 12.0 + _FBA_EPS
        and shortest_in <= 0.75 + _FBA_EPS
        and actual_lb <= 1.0 + _FBA_EPS
    ):
        tier_key = "small_standard"
        tier_label = "Small Standard"
        billable_lb = actual_lb
        uses_dim_weight = False
    elif (
        longest_in <= 18.0 + _FBA_EPS
        and median_in <= 14.0 + _FBA_EPS
        and shortest_in <= 8.0 + _FBA_EPS
        and actual_lb <= 20.0 + _FBA_EPS
    ):
        tier_key = "large_standard"
        tier_label = "Large Standard"
        billable_lb = max(actual_lb, dim_weight_lb)
        uses_dim_weight = dim_weight_lb > actual_lb + _FBA_EPS
        if longest_in > 15.0 + _FBA_EPS:
            overflow_reasons.append("longest_gt_15in")
        if median_in > 12.0 + _FBA_EPS:
            overflow_reasons.append("median_gt_12in")
        if shortest_in > 0.75 + _FBA_EPS:
            overflow_reasons.append("shortest_gt_0.75in")
        if actual_lb > 1.0 + _FBA_EPS:
            overflow_reasons.append("weight_gt_1lb")
    elif (
        longest_in <= 59.0 + _FBA_EPS
        and median_in <= 33.0 + _FBA_EPS
        and shortest_in <= 33.0 + _FBA_EPS
        and length_plus_girth_in <= 130.0 + _FBA_EPS
        and actual_lb <= 50.0 + _FBA_EPS
    ):
        tier_key = "large_bulky"
        tier_label = "Large Bulky"
        billable_lb = max(actual_lb, dim_weight_lb)
        uses_dim_weight = dim_weight_lb > actual_lb + _FBA_EPS
        if longest_in > 18.0 + _FBA_EPS:
            overflow_reasons.append("longest_gt_18in")
        if median_in > 14.0 + _FBA_EPS:
            overflow_reasons.append("median_gt_14in")
        if shortest_in > 8.0 + _FBA_EPS:
            overflow_reasons.append("shortest_gt_8in")
        if actual_lb > 20.0 + _FBA_EPS:
            overflow_reasons.append("weight_gt_20lb")
    else:
        tier_key = "extra_large"
        tier_label = "Extra-Large"
        billable_lb = max(actual_lb, dim_weight_lb)
        uses_dim_weight = dim_weight_lb > actual_lb + _FBA_EPS
        if longest_in > 59.0 + _FBA_EPS:
            overflow_reasons.append("longest_gt_59in")
        if median_in > 33.0 + _FBA_EPS:
            overflow_reasons.append("median_gt_33in")
        if shortest_in > 33.0 + _FBA_EPS:
            overflow_reasons.append("shortest_gt_33in")
        if length_plus_girth_in > 130.0 + _FBA_EPS:
            overflow_reasons.append("length_plus_girth_gt_130in")
        if actual_lb > 50.0 + _FBA_EPS:
            overflow_reasons.append("weight_gt_50lb")

    est_fba_fee_usd = round(_lookup_fba_reference_fee(tier_key, billable_lb), 2)
    fee_delta_usd = round(est_fba_fee_usd - cur_fee, 2)
    is_underestimated = (est_fba_fee_usd - cur_fee) > 0.50 + _FBA_EPS

    downgrade_hint_zh = ""
    downgrade_hint_en = ""
    if tier_key == "large_standard":
        if actual_lb <= 1.0 + _FBA_EPS:
            small_fee = round(_lookup_fba_reference_fee("small_standard", actual_lb), 2)
            save_usd = max(0.0, round(est_fba_fee_usd - small_fee, 2))
            if overflow_reasons == ["shortest_gt_0.75in"]:
                downgrade_hint_zh = (
                    f"将最短边压至 ≤1.9cm（0.75in）可降档为 Small Standard，"
                    f"参考履约费可降至 ${small_fee:.2f}（省 ${save_usd:.2f}/件）。"
                )
                downgrade_hint_en = (
                    f"Slim shortest side to ≤1.9cm (0.75in) to downgrade to Small Standard "
                    f"(est. ${small_fee:.2f}, save ${save_usd:.2f}/unit)."
                )
            else:
                downgrade_hint_zh = (
                    f"将包装尺寸压至 ≤38.1×30.4×1.9cm（15×12×0.75in）内可降档为 Small Standard，"
                    f"参考履约费可降至 ${small_fee:.2f}（省 ${save_usd:.2f}/件）。"
                )
                downgrade_hint_en = (
                    f"Compress box within ≤38.1×30.4×1.9cm (15×12×0.75in) to downgrade to Small Standard "
                    f"(est. ${small_fee:.2f}, save ${save_usd:.2f}/unit)."
                )
        elif uses_dim_weight:
            actual_fee = round(_lookup_fba_reference_fee("large_standard", actual_lb), 2)
            save_usd = max(0.0, round(est_fba_fee_usd - actual_fee, 2))
            downgrade_hint_zh = (
                f"当前按 /139 美标体积重（{dim_weight_lb:.2f} lb vs 实重 {actual_lb:.2f} lb）计费，"
                f"压缩包装体积接近实重后参考履约费可降至 ${actual_fee:.2f}（省 ${save_usd:.2f}/件）。"
            )
            downgrade_hint_en = (
                f"Billed by /139 dim weight ({dim_weight_lb:.2f} lb vs actual {actual_lb:.2f} lb); "
                f"compressing box volume toward actual weight cuts est. fee to ${actual_fee:.2f} (save ${save_usd:.2f}/unit)."
            )
    elif tier_key == "large_bulky":
        if actual_lb <= 20.0 + _FBA_EPS:
            ls_fee = round(_lookup_fba_reference_fee("large_standard", actual_lb), 2)
            save_usd = max(0.0, round(est_fba_fee_usd - ls_fee, 2))
            downgrade_hint_zh = (
                f"将包装尺寸压至 ≤45.7×35.5×20.3cm（18×14×8in）内可降档为 Large Standard，"
                f"按实重参考履约费可降至 ${ls_fee:.2f}（最高省 ${save_usd:.2f}/件）。"
            )
            downgrade_hint_en = (
                f"Compress box within ≤45.7×35.5×20.3cm (18×14×8in) to downgrade to Large Standard "
                f"(actual-wt est. ${ls_fee:.2f}, save up to ${save_usd:.2f}/unit)."
            )
        elif uses_dim_weight:
            actual_fee = round(_lookup_fba_reference_fee("large_bulky", actual_lb), 2)
            save_usd = max(0.0, round(est_fba_fee_usd - actual_fee, 2))
            downgrade_hint_zh = (
                f"当前按 /139 美标体积重（{dim_weight_lb:.2f} lb vs 实重 {actual_lb:.2f} lb）计费，"
                f"压缩外箱体积可降至 ${actual_fee:.2f}（省 ${save_usd:.2f}/件）。"
            )
            downgrade_hint_en = (
                f"Billed by /139 dim weight ({dim_weight_lb:.2f} lb vs actual {actual_lb:.2f} lb); "
                f"compressing carton volume cuts est. fee to ${actual_fee:.2f} (save ${save_usd:.2f}/unit)."
            )
    elif tier_key == "extra_large":
        if actual_lb <= 50.0 + _FBA_EPS:
            lb_fee = round(_lookup_fba_reference_fee("large_bulky", actual_lb), 2)
            save_usd = max(0.0, round(est_fba_fee_usd - lb_fee, 2))
            downgrade_hint_zh = (
                f"将外箱压至 ≤149.8×83.8×83.8cm（59×33×33in）且围长 ≤330.2cm（130in）可降档为 Large Bulky，"
                f"按实重参考履约费可降至 ${lb_fee:.2f}（最高省 ${save_usd:.2f}/件）。"
            )
            downgrade_hint_en = (
                f"Compress carton within ≤149.8×83.8×83.8cm (59×33×33in) & L+Girth ≤330.2cm (130in) to downgrade to Large Bulky "
                f"(actual-wt est. ${lb_fee:.2f}, save up to ${save_usd:.2f}/unit)."
            )

    return {
        "tier_key": tier_key,
        "tier_label": tier_label,
        "longest_in": round(longest_in, 2),
        "median_in": round(median_in, 2),
        "shortest_in": round(shortest_in, 2),
        "length_plus_girth_in": round(length_plus_girth_in, 2),
        "actual_lb": round(actual_lb, 4),
        "actual_oz": round(actual_oz, 2),
        "dim_weight_lb": round(dim_weight_lb, 4),
        "billable_lb": round(billable_lb, 4),
        "uses_dim_weight": uses_dim_weight,
        "est_fba_fee_usd": est_fba_fee_usd,
        "current_fba_fee_usd": round(cur_fee, 2),
        "fee_delta_usd": fee_delta_usd,
        "is_underestimated": is_underestimated,
        "overflow_reasons": overflow_reasons,
        "downgrade_hint_zh": downgrade_hint_zh,
        "downgrade_hint_en": downgrade_hint_en,
        "as_of": DEFAULT_RATES["as_of"],
    }


def _resolve_rates(overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    """Validate overrides and return a rate config clamped to valid bounds."""
    if overrides is not None and not isinstance(overrides, dict):
        raise ValueError("overrides 必须为字典对象")

    cfg = dict(DEFAULT_RATES)
    if overrides:
        for k, v in overrides.items():
            if k in cfg and v is not None:
                if isinstance(DEFAULT_RATES[k], (int, float)):
                    cfg[k] = _require_finite_float(v, k)
                else:
                    cfg[k] = v

    for k, default_val in DEFAULT_RATES.items():
        if isinstance(default_val, (int, float)):
            min_val = 0.1 if k == "fx_rmb_per_usd" else (1.0 if k == "dim_divisor_cm" else 0.0)
            cfg[k] = max(min_val, _require_finite_float(cfg[k], k))

    return cfg


def solve_min_price_usd(
    landed_usd: float,
    fixed_extra_usd: float,
    var_rate_pct: float,
    *,
    return_rate_pct: float,
    target_ad_acos_pct: float,
    target_margin_pct: float,
) -> float | None:
    """Solve minimum selling price (USD, rounded up to $0.01) to reach target_margin_pct."""
    landed = _require_finite_float(landed_usd, "landed_usd")
    fixed_extra = _require_finite_float(fixed_extra_usd, "fixed_extra_usd")
    var_rate = _require_finite_float(var_rate_pct, "var_rate_pct")
    ret_rate = _require_finite_float(return_rate_pct, "return_rate_pct")
    ad_acos = _require_finite_float(target_ad_acos_pct, "target_ad_acos_pct")
    tgt_margin = _require_finite_float(target_margin_pct, "target_margin_pct")

    denom = 1.0 - (var_rate + ret_rate + ad_acos + tgt_margin) / 100.0
    if denom <= 0.0001:
        return None
    raw_min = math.ceil(((landed + fixed_extra) / denom) * 100.0 - 1e-9) / 100.0
    return max(0.01, raw_min)


def solve_max_cost_rmb(
    sell_price_usd: float,
    freight_usd: float,
    clearance_usd: float,
    fixed_extra_usd: float,
    var_rate_pct: float,
    *,
    fx_rmb_per_usd: float,
    total_tariff_pct: float,
    return_rate_pct: float,
    target_ad_acos_pct: float,
    target_margin_pct: float,
) -> float | None:
    """Solve maximum 1688 factory cost (RMB, rounded down to ¥0.01) to reach target_margin_pct."""
    sell_price = _require_finite_float(sell_price_usd, "sell_price_usd")
    freight = _require_finite_float(freight_usd, "freight_usd")
    clearance = _require_finite_float(clearance_usd, "clearance_usd")
    fixed_extra = _require_finite_float(fixed_extra_usd, "fixed_extra_usd")
    var_rate = _require_finite_float(var_rate_pct, "var_rate_pct")
    fx = _require_finite_float(fx_rmb_per_usd, "fx_rmb_per_usd")
    tariff_pct = _require_finite_float(total_tariff_pct, "total_tariff_pct")
    ret_rate = _require_finite_float(return_rate_pct, "return_rate_pct")
    ad_acos = _require_finite_float(target_ad_acos_pct, "target_ad_acos_pct")
    tgt_margin = _require_finite_float(target_margin_pct, "target_margin_pct")

    tariff_factor = 1.0 + tariff_pct / 100.0
    if fx <= 0.0 or tariff_factor <= 0.0:
        return None
    max_cogs_usd = (
        sell_price * (1.0 - (var_rate + ret_rate + ad_acos + tgt_margin) / 100.0)
        - fixed_extra
        - freight
        - clearance
    ) / tariff_factor
    if max_cogs_usd < 0.0:
        return None
    raw_max_rmb = math.floor(max_cogs_usd * fx * 100.0 + 1e-9) / 100.0
    return max(0.0, raw_max_rmb)


def evaluate_sku(
    sku: SkuInput,
    overrides: dict[str, Any] | None = None,
    *,
    target_margin_pct: float = 20.0,
) -> dict[str, Any]:
    """Compute landed cost, 5-channel net margin, break-even ROAS, and Go/Kill verdict."""
    cfg = _resolve_rates(overrides)
    target_margin = max(0.0, min(95.0, _require_finite_float(target_margin_pct, "target_margin_pct")))

    cost_rmb = _require_finite_float(sku.cost_rmb, "cost_rmb")
    price = _require_finite_float(sku.sell_price_usd, "sell_price_usd")
    weight_g = _require_finite_float(sku.weight_g, "weight_g")
    length_cm = _require_finite_float(sku.length_cm, "length_cm")
    width_cm = _require_finite_float(sku.width_cm, "width_cm")
    height_cm = _require_finite_float(sku.height_cm, "height_cm")

    if price <= 0:
        raise ValueError("售价必须大于 0 USD")
    if cost_rmb < 0:
        raise ValueError("拿货价不能为负数")

    fx = float(cfg["fx_rmb_per_usd"])
    cogs_usd = cost_rmb / fx
    wt = compute_chargeable_weight_kg(
        weight_g,
        length_cm,
        width_cm,
        height_cm,
        dim_divisor_cm=float(cfg["dim_divisor_cm"]),
    )
    freight_usd = float(wt["chargeable_kg"]) * float(cfg["freight_usd_per_kg"])
    total_tariff_pct = float(cfg["base_duty_pct"]) + float(cfg["section301_tariff_pct"])
    tariff_usd = cogs_usd * (total_tariff_pct / 100.0)
    clearance_usd = float(cfg["customs_clearance_usd"])
    landed_usd = cogs_usd + freight_usd + tariff_usd + clearance_usd

    ret_rate_pct = float(cfg["return_rate_pct"])
    ad_acos_pct = float(cfg["target_ad_acos_pct"])
    ret_allowance = price * (ret_rate_pct / 100.0)
    ad_spend = price * (ad_acos_pct / 100.0)

    def _channel(
        name: str,
        key: str,
        platform_fee: float,
        local_fulfillment: float,
        var_rate_pct: float,
        fixed_extra_usd: float,
    ) -> tuple[float, float, dict[str, Any]]:
        # Margin before ad spend determines break-even ROAS
        pre_ad_profit = price - landed_usd - platform_fee - local_fulfillment - ret_allowance
        net_profit = pre_ad_profit - ad_spend
        net_margin_pct = (net_profit / price) * 100.0
        be_roas = round(price / pre_ad_profit, 2) if pre_ad_profit > 0.01 else None
        target_min_price = solve_min_price_usd(
            landed_usd,
            fixed_extra_usd,
            var_rate_pct,
            return_rate_pct=ret_rate_pct,
            target_ad_acos_pct=ad_acos_pct,
            target_margin_pct=target_margin,
        )
        target_max_cost = solve_max_cost_rmb(
            price,
            freight_usd,
            clearance_usd,
            fixed_extra_usd,
            var_rate_pct,
            fx_rmb_per_usd=fx,
            total_tariff_pct=total_tariff_pct,
            return_rate_pct=ret_rate_pct,
            target_ad_acos_pct=ad_acos_pct,
            target_margin_pct=target_margin,
        )
        if net_margin_pct >= 20.0:
            verdict = "GO"
        elif net_margin_pct >= 10.0:
            verdict = "TUNE"
        else:
            verdict = "KILL"
        return (
            net_margin_pct,
            net_profit,
            {
                "key": key,
                "channel": name,
                "platform_fee_usd": round(platform_fee, 2),
                "fulfillment_usd": round(local_fulfillment, 2),
                "return_allowance_usd": round(ret_allowance, 2),
                "ad_spend_usd": round(ad_spend, 2),
                "pre_ad_profit_usd": round(pre_ad_profit, 2),
                "net_profit_usd": round(net_profit, 2),
                "net_margin_pct": round(net_margin_pct, 1),
                "breakeven_roas": be_roas,
                "target_min_price_usd": target_min_price,
                "target_max_cost_rmb": target_max_cost,
                "verdict": verdict,
            },
        )

    amz_var = float(cfg["amazon_referral_pct"])
    amz_fulfill = float(cfg["amazon_fba_fulfillment_usd"]) + float(cfg["amazon_placement_and_storage_usd"])
    tt_var = float(cfg["tiktok_referral_pct"]) + float(cfg["tiktok_affiliate_pct"])
    tt_fulfill = float(cfg["tiktok_local_ship_usd"])
    temu_var = float(cfg["temu_semi_commission_pct"])
    temu_fulfill = float(cfg["temu_local_ship_usd"])
    shop_var = float(cfg["shopify_payment_pct"])
    shop_pay_fixed = float(cfg["shopify_payment_fixed_usd"])
    shop_fulfill = float(cfg["shopify_local_ship_usd"])
    etsy_var = (
        float(cfg["etsy_referral_pct"])
        + float(cfg["etsy_payment_pct"])
        + float(cfg["etsy_offsite_ad_pct"])
    )
    etsy_pay_fixed = float(cfg["etsy_payment_fixed_usd"])
    etsy_fulfill = float(cfg["etsy_local_ship_usd"])

    channel_entries = [
        _channel(
            "Amazon FBA",
            "amazon_fba",
            price * (amz_var / 100.0),
            amz_fulfill,
            amz_var,
            amz_fulfill,
        ),
        _channel(
            "TikTok Shop (US)",
            "tiktok_us",
            price * (tt_var / 100.0),
            tt_fulfill,
            tt_var,
            tt_fulfill,
        ),
        _channel(
            "Temu 半托管",
            "temu_semi",
            price * (temu_var / 100.0),
            temu_fulfill,
            temu_var,
            temu_fulfill,
        ),
        _channel(
            "Shopify DTC",
            "shopify",
            price * (shop_var / 100.0) + shop_pay_fixed,
            shop_fulfill,
            shop_var,
            shop_pay_fixed + shop_fulfill,
        ),
        _channel(
            "Etsy (含站外广告)",
            "etsy",
            price * (etsy_var / 100.0) + etsy_pay_fixed,
            etsy_fulfill,
            etsy_var,
            etsy_pay_fixed + etsy_fulfill,
        ),
    ]

    channels = [entry[2] for entry in channel_entries]
    best = max(channel_entries, key=lambda entry: (entry[0], entry[1]))[2]
    overall = best["verdict"]

    return {
        "sku_name": sku.sku_name.strip() or "Unnamed SKU",
        "sell_price_usd": round(price, 2),
        "cogs_usd": round(cogs_usd, 2),
        "freight_usd": round(freight_usd, 2),
        "tariff_usd": round(tariff_usd, 2),
        "clearance_usd": round(clearance_usd, 2),
        "landed_cost_usd": round(landed_usd, 2),
        "total_tariff_pct": round(total_tariff_pct, 1),
        "target_margin_pct": round(target_margin, 1),
        "weight": wt,
        "channels": channels,
        "best_channel": best["channel"],
        "best_margin_pct": best["net_margin_pct"],
        "overall_verdict": overall,
        "as_of": cfg["as_of"],
    }


def evaluate_order_cashflow(
    sku: SkuInput,
    order_qty: int = 300,
    overrides: dict[str, Any] | None = None,
    *,
    channel_key: str | None = None,
    target_margin_pct: float = 20.0,
) -> dict[str, Any]:
    """Compute initial MOQ upfront landed capital, breakeven units/sell-through, and Cash-on-Cash ROI."""
    if isinstance(order_qty, bool) or not isinstance(order_qty, int) or order_qty <= 0:
        raise ValueError("order_qty 必须为正整数")

    eval_res = evaluate_sku(sku, overrides=overrides, target_margin_pct=target_margin_pct)
    cfg = _resolve_rates(overrides)

    channels_list = eval_res["channels"]
    if channel_key is None or channel_key == "best":
        selected_ch = next(ch for ch in channels_list if ch["channel"] == eval_res["best_channel"])
    else:
        if not isinstance(channel_key, str):
            raise ValueError("channel_key 必须为字符串或 None")
        selected_ch = next((ch for ch in channels_list if ch["key"] == channel_key), None)
        if selected_ch is None:
            raise ValueError(f"未知渠道 key: {channel_key}")

    fx = float(cfg["fx_rmb_per_usd"])
    cost_rmb = _require_finite_float(sku.cost_rmb, "cost_rmb")
    price = _require_finite_float(sku.sell_price_usd, "sell_price_usd")
    weight_g = _require_finite_float(sku.weight_g, "weight_g")
    length_cm = _require_finite_float(sku.length_cm, "length_cm")
    width_cm = _require_finite_float(sku.width_cm, "width_cm")
    height_cm = _require_finite_float(sku.height_cm, "height_cm")
    cogs_usd = cost_rmb / fx
    actual_kg = max(0.0, weight_g) / 1000.0
    divisor = max(1.0, float(cfg["dim_divisor_cm"]))
    vol_kg = (max(0.0, length_cm) * max(0.0, width_cm) * max(0.0, height_cm)) / divisor
    chargeable_kg = max(actual_kg, vol_kg)
    freight_usd = chargeable_kg * float(cfg["freight_usd_per_kg"])
    total_tariff_pct = float(cfg["base_duty_pct"]) + float(cfg["section301_tariff_pct"])
    tariff_usd = cogs_usd * (total_tariff_pct / 100.0)
    clearance_usd = float(cfg["customs_clearance_usd"])
    landed_usd = cogs_usd + freight_usd + tariff_usd + clearance_usd

    ret_allowance = price * (float(cfg["return_rate_pct"]) / 100.0)
    ad_spend = price * (float(cfg["target_ad_acos_pct"]) / 100.0)

    sel_key = selected_ch["key"]
    if sel_key == "amazon_fba":
        platform_fee = price * (float(cfg["amazon_referral_pct"]) / 100.0)
        local_fulfillment = float(cfg["amazon_fba_fulfillment_usd"]) + float(cfg["amazon_placement_and_storage_usd"])
    elif sel_key == "tiktok_us":
        platform_fee = price * ((float(cfg["tiktok_referral_pct"]) + float(cfg["tiktok_affiliate_pct"])) / 100.0)
        local_fulfillment = float(cfg["tiktok_local_ship_usd"])
    elif sel_key == "temu_semi":
        platform_fee = price * (float(cfg["temu_semi_commission_pct"]) / 100.0)
        local_fulfillment = float(cfg["temu_local_ship_usd"])
    elif sel_key == "shopify":
        platform_fee = price * (float(cfg["shopify_payment_pct"]) / 100.0) + float(cfg["shopify_payment_fixed_usd"])
        local_fulfillment = float(cfg["shopify_local_ship_usd"])
    elif sel_key == "etsy":
        platform_fee = (
            price
            * ((float(cfg["etsy_referral_pct"]) + float(cfg["etsy_payment_pct"]) + float(cfg["etsy_offsite_ad_pct"])) / 100.0)
            + float(cfg["etsy_payment_fixed_usd"])
        )
        local_fulfillment = float(cfg["etsy_local_ship_usd"])
    else:
        raise ValueError(f"未知渠道 key: {sel_key}")

    unit_contribution_usd = price - platform_fee - local_fulfillment - ret_allowance - ad_spend
    net_profit = unit_contribution_usd - landed_usd

    qty = float(order_qty)
    factory_cogs_rmb = cost_rmb * qty
    factory_cogs_usd = cogs_usd * qty
    freight_total_usd = freight_usd * qty
    duty_clearance_total_usd = (tariff_usd + clearance_usd) * qty
    upfront_landed_capital_usd = landed_usd * qty
    upfront_landed_capital_rmb = upfront_landed_capital_usd * fx
    gross_revenue_usd = price * qty
    total_ad_budget_usd = ad_spend * qty
    total_net_profit_usd = net_profit * qty
    total_net_profit_rmb = total_net_profit_usd * fx
    cash_on_cash_roi_pct: float | None = (
        (total_net_profit_usd / upfront_landed_capital_usd) * 100.0
        if upfront_landed_capital_usd > 0.0
        else None
    )
    breakeven_units: int | None = (
        max(0, math.ceil(upfront_landed_capital_usd / unit_contribution_usd - 1e-9))
        if unit_contribution_usd > 0.01
        else None
    )
    breakeven_sellthrough_pct: float | None = (
        (breakeven_units / qty) * 100.0 if breakeven_units is not None else None
    )
    recoverable = breakeven_units is not None and breakeven_units <= order_qty

    return {
        "sku_name": eval_res["sku_name"],
        "order_qty": order_qty,
        "channel_key": sel_key,
        "channel": selected_ch["channel"],
        "verdict": selected_ch["verdict"],
        "fx_rmb_per_usd": round(fx, 4),
        "unit_landed_cost_usd": round(landed_usd, 2),
        "unit_net_profit_usd": round(net_profit, 2),
        "unit_contribution_usd": round(unit_contribution_usd, 2),
        "factory_cogs_rmb": round(factory_cogs_rmb, 2),
        "factory_cogs_usd": round(factory_cogs_usd, 2),
        "freight_total_usd": round(freight_total_usd, 2),
        "duty_clearance_total_usd": round(duty_clearance_total_usd, 2),
        "upfront_landed_capital_usd": round(upfront_landed_capital_usd, 2),
        "upfront_landed_capital_rmb": round(upfront_landed_capital_rmb, 2),
        "gross_revenue_usd": round(gross_revenue_usd, 2),
        "total_ad_budget_usd": round(total_ad_budget_usd, 2),
        "total_net_profit_usd": round(total_net_profit_usd, 2),
        "total_net_profit_rmb": round(total_net_profit_rmb, 2),
        "cash_on_cash_roi_pct": round(cash_on_cash_roi_pct, 1) if cash_on_cash_roi_pct is not None else None,
        "breakeven_units": breakeven_units,
        "breakeven_sellthrough_pct": round(breakeven_sellthrough_pct, 1) if breakeven_sellthrough_pct is not None else None,
        "recoverable": recoverable,
        "as_of": eval_res["as_of"],
    }


def evaluate_promo_and_ads(
    sku: SkuInput,
    *,
    promo_discount_pct: float = 0.0,
    conversion_rate_pct: float = 10.0,
    overrides: dict[str, Any] | None = None,
    target_margin_pct: float = 20.0,
) -> dict[str, Any]:
    """Compute promo-discounted 5-channel margins, breakeven/target ACoS & CPC, and max safe discount %."""
    cfg = _resolve_rates(overrides)
    promo_discount = _require_finite_float(promo_discount_pct, "promo_discount_pct")
    if promo_discount < 0.0 or promo_discount > 90.0:
        raise ValueError("promo_discount_pct 必须在 0.0 到 90.0 之间")
    cvr = _require_finite_float(conversion_rate_pct, "conversion_rate_pct")
    if cvr < 0.1 or cvr > 100.0:
        raise ValueError("conversion_rate_pct 必须在 0.1 到 100.0 之间")
    target_margin = max(0.0, min(95.0, _require_finite_float(target_margin_pct, "target_margin_pct")))

    cost_rmb = _require_finite_float(sku.cost_rmb, "cost_rmb")
    price = _require_finite_float(sku.sell_price_usd, "sell_price_usd")
    weight_g = _require_finite_float(sku.weight_g, "weight_g")
    length_cm = _require_finite_float(sku.length_cm, "length_cm")
    width_cm = _require_finite_float(sku.width_cm, "width_cm")
    height_cm = _require_finite_float(sku.height_cm, "height_cm")

    if price <= 0:
        raise ValueError("售价必须大于 0 USD")
    if cost_rmb < 0:
        raise ValueError("拿货价不能为负数")

    fx = float(cfg["fx_rmb_per_usd"])
    cogs_usd = cost_rmb / fx
    actual_kg = max(0.0, weight_g) / 1000.0
    divisor = max(1.0, float(cfg["dim_divisor_cm"]))
    vol_kg = (max(0.0, length_cm) * max(0.0, width_cm) * max(0.0, height_cm)) / divisor
    chargeable_kg = max(actual_kg, vol_kg)
    freight_usd = chargeable_kg * float(cfg["freight_usd_per_kg"])
    total_tariff_pct = float(cfg["base_duty_pct"]) + float(cfg["section301_tariff_pct"])
    tariff_usd = cogs_usd * (total_tariff_pct / 100.0)
    clearance_usd = float(cfg["customs_clearance_usd"])
    landed_usd = cogs_usd + freight_usd + tariff_usd + clearance_usd

    promo_price = price * (1.0 - promo_discount / 100.0)
    ret_rate_pct = float(cfg["return_rate_pct"])
    ad_acos_pct = float(cfg["target_ad_acos_pct"])
    ret_allowance = promo_price * (ret_rate_pct / 100.0)
    ad_spend = promo_price * (ad_acos_pct / 100.0)

    def _promo_channel(
        name: str,
        key: str,
        var_rate_pct: float,
        fixed_pay_usd: float,
        local_fulfillment: float,
    ) -> tuple[float, float, dict[str, Any]]:
        platform_fee = promo_price * (var_rate_pct / 100.0) + fixed_pay_usd
        fixed_extra = fixed_pay_usd + local_fulfillment
        pre_ad_profit = promo_price - landed_usd - platform_fee - local_fulfillment - ret_allowance
        net_profit = pre_ad_profit - ad_spend
        net_margin_pct = (net_profit / promo_price) * 100.0
        if net_margin_pct >= 20.0:
            verdict = "GO"
        elif net_margin_pct >= 10.0:
            verdict = "TUNE"
        else:
            verdict = "KILL"

        be_roas = round(promo_price / pre_ad_profit, 2) if pre_ad_profit > 0.01 else None
        pre_ad_margin_pct = (pre_ad_profit / promo_price) * 100.0
        breakeven_acos_pct = round(pre_ad_margin_pct, 1) if pre_ad_profit > 0.01 else None
        raw_target_acos = pre_ad_margin_pct - target_margin
        target_acos_pct = (
            round(raw_target_acos, 1) if pre_ad_profit > 0.01 and raw_target_acos > 0.0 else None
        )
        breakeven_cpc_usd = (
            round(pre_ad_profit * (cvr / 100.0), 2) if pre_ad_profit > 0.01 else None
        )
        target_cpc_usd = (
            round(promo_price * (raw_target_acos / 100.0) * (cvr / 100.0), 2)
            if target_acos_pct is not None
            else None
        )

        denom = 1.0 - (var_rate_pct + ret_rate_pct + ad_acos_pct) / 100.0
        max_safe_discount_pct: float | None = None
        if denom > 0.0001:
            base_net_profit = price * denom - (landed_usd + fixed_extra)
            if base_net_profit >= 0.0:
                raw_max_disc = (base_net_profit / (price * denom)) * 100.0
                max_safe_discount_pct = min(
                    90.0,
                    max(0.0, math.floor(raw_max_disc * 10.0 + 1e-9) / 10.0),
                )

        return (
            net_margin_pct,
            net_profit,
            {
                "key": key,
                "channel": name,
                "promo_price_usd": round(promo_price, 2),
                "pre_ad_profit_usd": round(pre_ad_profit, 2),
                "net_profit_usd": round(net_profit, 2),
                "net_margin_pct": round(net_margin_pct, 1),
                "verdict": verdict,
                "breakeven_roas": be_roas,
                "breakeven_acos_pct": breakeven_acos_pct,
                "target_acos_pct": target_acos_pct,
                "breakeven_cpc_usd": breakeven_cpc_usd,
                "target_cpc_usd": target_cpc_usd,
                "max_safe_discount_pct": max_safe_discount_pct,
            },
        )

    amz_var = float(cfg["amazon_referral_pct"])
    amz_fulfill = float(cfg["amazon_fba_fulfillment_usd"]) + float(cfg["amazon_placement_and_storage_usd"])
    tt_var = float(cfg["tiktok_referral_pct"]) + float(cfg["tiktok_affiliate_pct"])
    tt_fulfill = float(cfg["tiktok_local_ship_usd"])
    temu_var = float(cfg["temu_semi_commission_pct"])
    temu_fulfill = float(cfg["temu_local_ship_usd"])
    shop_var = float(cfg["shopify_payment_pct"])
    shop_pay_fixed = float(cfg["shopify_payment_fixed_usd"])
    shop_fulfill = float(cfg["shopify_local_ship_usd"])
    etsy_var = (
        float(cfg["etsy_referral_pct"])
        + float(cfg["etsy_payment_pct"])
        + float(cfg["etsy_offsite_ad_pct"])
    )
    etsy_pay_fixed = float(cfg["etsy_payment_fixed_usd"])
    etsy_fulfill = float(cfg["etsy_local_ship_usd"])

    channel_entries = [
        _promo_channel("Amazon FBA", "amazon_fba", amz_var, 0.0, amz_fulfill),
        _promo_channel("TikTok Shop (US)", "tiktok_us", tt_var, 0.0, tt_fulfill),
        _promo_channel("Temu 半托管", "temu_semi", temu_var, 0.0, temu_fulfill),
        _promo_channel("Shopify DTC", "shopify", shop_var, shop_pay_fixed, shop_fulfill),
        _promo_channel("Etsy (含站外广告)", "etsy", etsy_var, etsy_pay_fixed, etsy_fulfill),
    ]

    channels = [entry[2] for entry in channel_entries]
    best = max(channel_entries, key=lambda entry: (entry[0], entry[1]))[2]

    return {
        "sku_name": sku.sku_name.strip() or "Unnamed SKU",
        "sell_price_usd": round(price, 2),
        "promo_discount_pct": round(promo_discount, 1),
        "promo_price_usd": round(promo_price, 2),
        "conversion_rate_pct": round(cvr, 1),
        "target_margin_pct": round(target_margin, 1),
        "target_ad_acos_pct": round(ad_acos_pct, 1),
        "landed_cost_usd": round(landed_usd, 2),
        "channels": channels,
        "best_channel": best["channel"],
        "best_margin_pct": best["net_margin_pct"],
        "overall_verdict": best["verdict"],
        "as_of": cfg["as_of"],
    }


_VALID_CHANNELS: tuple[tuple[str, str], ...] = (
    ("amazon_fba", "Amazon FBA"),
    ("tiktok_us", "TikTok Shop (US)"),
    ("temu_semi", "Temu 半托管"),
    ("shopify", "Shopify DTC"),
    ("etsy", "Etsy (含站外广告)"),
)
_CHANNEL_NAME_BY_KEY: dict[str, str] = dict(_VALID_CHANNELS)


def _stack_shortest_dim(
    length_cm: float,
    width_cm: float,
    height_cm: float,
    pack_qty: int,
) -> tuple[float, float, float]:
    """Stack pack_qty units along the shortest positive box dimension."""
    dims = [max(0.0, length_cm), max(0.0, width_cm), max(0.0, height_cm)]
    if pack_qty <= 1:
        return (dims[0], dims[1], dims[2])
    pos_indices = [i for i, d in enumerate(dims) if d > 0.0]
    if not pos_indices:
        return (dims[0], dims[1], dims[2])
    min_idx = min(pos_indices, key=lambda i: dims[i])
    dims[min_idx] = dims[min_idx] * pack_qty
    return (dims[0], dims[1], dims[2])


def evaluate_multipack_bundles(
    sku: SkuInput,
    overrides: dict[str, Any] | None = None,
    *,
    pack_sizes: tuple[int, ...] = (1, 2, 3, 4),
    bundle_discount_pct: float = 10.0,
    extra_fulfillment_usd_per_unit: float = 0.60,
    channel_key: str | None = None,
    target_margin_pct: float = 20.0,
) -> dict[str, Any]:
    """Simulate 1/2/3/4-pack bundle pricing, shortest-side box stacking, and fulfillment dilution."""
    cfg = _resolve_rates(overrides)

    if isinstance(pack_sizes, (str, bytes)):
        raise ValueError("pack_sizes 必须为非空正整数序列")
    try:
        sizes = list(pack_sizes)
    except TypeError as exc:
        raise ValueError("pack_sizes 必须为非空正整数序列") from exc
    if not sizes:
        raise ValueError("pack_sizes 不能为空")
    for n in sizes:
        if isinstance(n, bool) or not isinstance(n, int) or n <= 0:
            raise ValueError("pack_sizes 元素必须为正整数")

    disc = _require_finite_float(bundle_discount_pct, "bundle_discount_pct")
    if disc < 0.0 or disc > 60.0:
        raise ValueError("bundle_discount_pct 必须在 0.0 到 60.0 之间")

    extra_ship = _require_finite_float(
        extra_fulfillment_usd_per_unit,
        "extra_fulfillment_usd_per_unit",
    )
    if extra_ship < 0.0:
        raise ValueError("extra_fulfillment_usd_per_unit 不能为负数")

    target_margin = max(0.0, min(95.0, _require_finite_float(target_margin_pct, "target_margin_pct")))

    cost_rmb = _require_finite_float(sku.cost_rmb, "cost_rmb")
    price = _require_finite_float(sku.sell_price_usd, "sell_price_usd")
    weight_g = _require_finite_float(sku.weight_g, "weight_g")
    length_cm = _require_finite_float(sku.length_cm, "length_cm")
    width_cm = _require_finite_float(sku.width_cm, "width_cm")
    height_cm = _require_finite_float(sku.height_cm, "height_cm")

    if price <= 0.0:
        raise ValueError("售价必须大于 0 USD")
    if cost_rmb < 0.0:
        raise ValueError("拿货价不能为负数")

    fx = float(cfg["fx_rmb_per_usd"])
    divisor = max(1.0, float(cfg["dim_divisor_cm"]))
    freight_rate = float(cfg["freight_usd_per_kg"])
    total_tariff_pct = float(cfg["base_duty_pct"]) + float(cfg["section301_tariff_pct"])
    clearance_usd = float(cfg["customs_clearance_usd"])
    ret_rate_pct = float(cfg["return_rate_pct"])
    ad_acos_pct = float(cfg["target_ad_acos_pct"])

    def _channel_fee_and_ship(ch_key: str, pack_price: float, extra_fulfill: float) -> tuple[float, float]:
        if ch_key == "amazon_fba":
            fee = pack_price * (float(cfg["amazon_referral_pct"]) / 100.0)
            ship = (
                float(cfg["amazon_fba_fulfillment_usd"])
                + extra_fulfill
                + float(cfg["amazon_placement_and_storage_usd"])
            )
            return fee, ship
        if ch_key == "tiktok_us":
            fee = pack_price * ((float(cfg["tiktok_referral_pct"]) + float(cfg["tiktok_affiliate_pct"])) / 100.0)
            ship = float(cfg["tiktok_local_ship_usd"]) + extra_fulfill
            return fee, ship
        if ch_key == "temu_semi":
            fee = pack_price * (float(cfg["temu_semi_commission_pct"]) / 100.0)
            ship = float(cfg["temu_local_ship_usd"]) + extra_fulfill
            return fee, ship
        if ch_key == "shopify":
            fee = pack_price * (float(cfg["shopify_payment_pct"]) / 100.0) + float(cfg["shopify_payment_fixed_usd"])
            ship = float(cfg["shopify_local_ship_usd"]) + extra_fulfill
            return fee, ship
        if ch_key == "etsy":
            fee = (
                pack_price
                * (
                    (
                        float(cfg["etsy_referral_pct"])
                        + float(cfg["etsy_payment_pct"])
                        + float(cfg["etsy_offsite_ad_pct"])
                    )
                    / 100.0
                )
                + float(cfg["etsy_payment_fixed_usd"])
            )
            ship = float(cfg["etsy_local_ship_usd"]) + extra_fulfill
            return fee, ship
        raise ValueError(f"未知渠道 key: {ch_key}")

    def _eval_pack(pack_qty: int, ch_key: str) -> tuple[float, float, dict[str, Any]]:
        pack_cost_rmb = cost_rmb * pack_qty
        pack_weight_g = max(0.0, weight_g) * pack_qty
        pack_price = (
            price
            if pack_qty == 1
            else max(0.01, round(price * pack_qty * (1.0 - disc / 100.0), 2))
        )
        pack_l, pack_w, pack_h = _stack_shortest_dim(length_cm, width_cm, height_cm, pack_qty)
        actual_kg = pack_weight_g / 1000.0
        vol_kg = (pack_l * pack_w * pack_h) / divisor
        chargeable_kg = max(actual_kg, vol_kg)
        is_dim_trap = vol_kg > actual_kg * 1.15

        cogs_usd = pack_cost_rmb / fx
        freight_usd = chargeable_kg * freight_rate
        tariff_usd = cogs_usd * (total_tariff_pct / 100.0)
        landed_usd = cogs_usd + freight_usd + tariff_usd + clearance_usd

        extra_fulfill = (pack_qty - 1) * extra_ship
        platform_fee, local_fulfillment = _channel_fee_and_ship(ch_key, pack_price, extra_fulfill)
        ret_allowance = pack_price * (ret_rate_pct / 100.0)
        ad_spend = pack_price * (ad_acos_pct / 100.0)
        pre_ad_profit = pack_price - landed_usd - platform_fee - local_fulfillment - ret_allowance
        net_profit = pre_ad_profit - ad_spend
        unit_net_profit = net_profit / pack_qty
        net_margin_pct = (net_profit / pack_price) * 100.0
        if net_margin_pct >= 20.0:
            verdict = "GO"
        elif net_margin_pct >= 10.0:
            verdict = "TUNE"
        else:
            verdict = "KILL"

        return (
            net_margin_pct,
            net_profit,
            {
                "pack_qty": pack_qty,
                "pack_price_usd": round(pack_price, 2),
                "pack_dims_cm": [round(pack_l, 2), round(pack_w, 2), round(pack_h, 2)],
                "chargeable_kg": round(chargeable_kg, 4),
                "is_dim_trap": is_dim_trap,
                "landed_cost_usd": round(landed_usd, 2),
                "fulfillment_usd": round(local_fulfillment, 2),
                "net_profit_usd": round(net_profit, 2),
                "unit_net_profit_usd": round(unit_net_profit, 2),
                "net_margin_pct": round(net_margin_pct, 1),
                "margin_delta_pp": 0.0,
                "verdict": verdict,
            },
        )

    if channel_key is None or channel_key == "best":
        best_base = max(
            ((_eval_pack(1, key), key) for key, _ in _VALID_CHANNELS),
            key=lambda item: (item[0][0], item[0][1]),
        )
        sel_key = best_base[1]
        base_margin_pct = best_base[0][0]
    else:
        if not isinstance(channel_key, str) or channel_key not in _CHANNEL_NAME_BY_KEY:
            raise ValueError(f"未知渠道 key: {channel_key}")
        sel_key = channel_key
        base_margin_pct, _, _ = _eval_pack(1, sel_key)

    sel_name = _CHANNEL_NAME_BY_KEY[sel_key]

    evaluated = [_eval_pack(n, sel_key) for n in sizes]
    bundles: list[dict[str, Any]] = []
    for raw_margin, _, entry in evaluated:
        entry["margin_delta_pp"] = round(raw_margin - base_margin_pct, 1)
        bundles.append(entry)

    best_entry = max(evaluated, key=lambda item: (item[0], item[1]))[2]

    return {
        "sku_name": sku.sku_name.strip() or "Unnamed SKU",
        "channel_key": sel_key,
        "channel": sel_name,
        "bundle_discount_pct": round(disc, 1),
        "extra_fulfillment_usd_per_unit": round(extra_ship, 2),
        "target_margin_pct": round(target_margin, 1),
        "base_margin_pct": round(base_margin_pct, 1),
        "bundles": bundles,
        "best_pack_qty": best_entry["pack_qty"],
        "best_margin_pct": best_entry["net_margin_pct"],
        "best_verdict": best_entry["verdict"],
        "as_of": cfg["as_of"],
    }


def parse_skus_tsv_or_csv(raw_text: str, *, limit: int | None = None) -> list[SkuInput]:
    """Parse pasted TSV (Excel/1688/WPS) or flat CSV rows into validated SkuInput records."""
    text = (raw_text or "").lstrip("\ufeff").strip()
    if not text:
        return []
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    delim: str | None = None
    for stripped in lines:
        if stripped.count("\t") >= 6:
            delim = "\t"
            break
        if stripped.count(",") >= 6:
            delim = ","
            break
    if delim is None:
        delim = ","
        for stripped in lines:
            if "\t" in stripped:
                delim = "\t"
                break
            if "," in stripped:
                delim = ","
                break
    if delim == "\t":
        rows = [line.split("\t") for line in text.splitlines()]
    else:
        rows = csv.reader(io.StringIO(text), delimiter=delim)
    skus: list[SkuInput] = []
    for row in rows:
        if limit is not None and len(skus) >= limit:
            break
        cells = [c.strip() for c in row]
        if len(cells) < 7:
            continue
        try:
            sku = SkuInput(
                sku_name=cells[0],
                cost_rmb=float(cells[1]),
                sell_price_usd=float(cells[2]),
                weight_g=float(cells[3]),
                length_cm=float(cells[4]),
                width_cm=float(cells[5]),
                height_cm=float(cells[6]),
            )
        except ValueError:
            # Skip header row gracefully
            continue
        numeric_fields = (
            sku.cost_rmb,
            sku.sell_price_usd,
            sku.weight_g,
            sku.length_cm,
            sku.width_cm,
            sku.height_cm,
        )
        if not all(math.isfinite(v) for v in numeric_fields):
            continue
        if sku.cost_rmb < 0 or sku.sell_price_usd <= 0:
            continue
        skus.append(sku)
    return skus


def evaluate_batch_tsv_or_csv(raw_text: str, overrides: dict[str, Any] | None = None, *, limit: int = 50) -> list[dict[str, Any]]:
    """Parse pasted TSV (Excel/1688/WPS) or flat CSV rows up to 50 SKUs and evaluate each."""
    resolved_overrides = _resolve_rates(overrides)
    skus = parse_skus_tsv_or_csv(raw_text, limit=max(1, min(limit, 50)))
    return [evaluate_sku(sku, overrides=resolved_overrides) for sku in skus]


_XLSX_RATE_SPECS: tuple[tuple[str, str, str], ...] = (
    ("fx_rmb_per_usd", "FX Rate (RMB / USD)", "RMB/USD"),
    ("dim_divisor_cm", "Volumetric Divisor (L*W*H / div)", "cm^3/kg (5000 air express / 6000 air cargo)"),
    ("freight_usd_per_kg", "First-Mile Freight Rate", "USD/kg"),
    ("base_duty_pct", "Base MFN Duty", "%"),
    ("section301_tariff_pct", "Section 301 / Post-De-Minimis Tariff", "%"),
    ("customs_clearance_usd", "Customs Clearance / Brokerage", "USD/unit"),
    ("return_rate_pct", "Return / Damage Allowance", "% of price"),
    ("target_ad_acos_pct", "Target Ad ACOS / TACOS", "% of price"),
    ("amazon_referral_pct", "Amazon FBA Referral Fee", "% of price"),
    ("amazon_fba_fulfillment_usd", "Amazon FBA Fulfillment Fee", "USD/unit"),
    ("amazon_placement_and_storage_usd", "Amazon Placement & Storage", "USD/unit"),
    ("tiktok_referral_pct", "TikTok Shop Referral Fee", "% of price"),
    ("tiktok_affiliate_pct", "TikTok Shop Affiliate Commission", "% of price"),
    ("tiktok_local_ship_usd", "TikTok Shop Local Shipping", "USD/unit"),
    ("temu_semi_commission_pct", "Temu Semi-Managed Commission", "% of price"),
    ("temu_local_ship_usd", "Temu Local Shipping", "USD/unit"),
    ("shopify_payment_pct", "Shopify Payment Processing %", "% of price"),
    ("shopify_payment_fixed_usd", "Shopify Payment Fixed Fee", "USD/order"),
    ("shopify_local_ship_usd", "Shopify Local Shipping", "USD/unit"),
    ("etsy_referral_pct", "Etsy Transaction / Referral Fee", "% of price"),
    ("etsy_payment_pct", "Etsy Payment Processing %", "% of price"),
    ("etsy_payment_fixed_usd", "Etsy Payment Fixed Fee", "USD/order"),
    ("etsy_offsite_ad_pct", "Etsy Offsite Ads Fee", "% of price"),
    ("etsy_local_ship_usd", "Etsy Local Shipping", "USD/unit"),
)


def _strip_xml_illegal_chars(text: str) -> str:
    return "".join(ch for ch in text if ch in ("\t", "\n", "\r") or ord(ch) >= 0x20)


def _sanitize_xlsx_text(value: str) -> str:
    """Neutralize Excel formula injection for text cells."""
    text = _strip_xml_illegal_chars(str(value))
    if text and (
        text[0] in ("=", "+", "-", "\t", "\r", "@")
        or text.lstrip(" \t\r\n").startswith(("=", "+", "-", "@"))
    ):
        return "'" + text
    return text


def _xml_escape_text(text: str) -> str:
    return xml_escape(_strip_xml_illegal_chars(text), {'"': "&quot;", "'": "&apos;"})


def _xlsx_inline_str_cell(ref: str, text: str, *, style: int = 0, sanitize: bool = False) -> str:
    cleaned = _sanitize_xlsx_text(text) if sanitize else _strip_xml_illegal_chars(str(text))
    escaped = xml_escape(cleaned, {'"': "&quot;", "'": "&apos;"})
    s_attr = f' s="{style}"' if style else ""
    needs_preserve = bool(cleaned) and (
        cleaned[0].isspace() or cleaned[-1].isspace() or "\t" in cleaned or "\n" in cleaned or "\r" in cleaned
    )
    space_attr = ' xml:space="preserve"' if needs_preserve else ""
    return f'<c r="{ref}"{s_attr} t="inlineStr"><is><t{space_attr}>{escaped}</t></is></c>'


def _xlsx_num_cell(ref: str, value: float, *, style: int = 0) -> str:
    num = _require_finite_float(value, ref)
    s_attr = f' s="{style}"' if style else ""
    return f'<c r="{ref}"{s_attr}><v>{repr(num)}</v></c>'


def _xlsx_formula_num_cell(ref: str, formula: str, cached_value: float, *, style: int = 0) -> str:
    num = _require_finite_float(cached_value, ref)
    s_attr = f' s="{style}"' if style else ""
    return f'<c r="{ref}"{s_attr}><f>{_xml_escape_text(formula)}</f><v>{repr(num)}</v></c>'


def _xlsx_formula_str_cell(ref: str, formula: str, cached_value: str, *, style: int = 0) -> str:
    s_attr = f' s="{style}"' if style else ""
    return f'<c r="{ref}"{s_attr} t="str"><f>{_xml_escape_text(formula)}</f><v>{_xml_escape_text(cached_value)}</v></c>'


def build_companion_xlsx(
    skus: list[SkuInput],
    overrides: dict[str, Any] | None = None,
    *,
    target_margin_pct: float = 20.0,
) -> bytes:
    """Build a zero-dependency, macro-free OOXML .xlsx companion workbook with Rates and SKU_Matrix sheets."""
    cfg = _resolve_rates(overrides)
    target_margin = max(0.0, min(95.0, _require_finite_float(target_margin_pct, "target_margin_pct")))
    as_of = str(cfg.get("as_of") or "2026-11")

    # Sheet 1: Rates (rows 4..27 = 24 editable rates, row 28 = target_margin_pct)
    rate_refs: dict[str, str] = {}
    rates_rows_xml: list[str] = []

    banner = "LandedSKU Companion Workbook — Editable Rates & Assumptions"
    disclaimer = (
        f"Reference defaults as of {as_of}. All rates are user-overridable estimates for "
        "business planning only — not tax, customs, or legal advice."
    )
    rates_rows_xml.append(
        f'<row r="1">{_xlsx_inline_str_cell("A1", banner, style=2)}</row>'
    )
    rates_rows_xml.append(
        f'<row r="2">{_xlsx_inline_str_cell("A2", disclaimer, style=2)}</row>'
    )
    rates_rows_xml.append(
        '<row r="3">'
        + _xlsx_inline_str_cell("A3", "Key", style=1)
        + _xlsx_inline_str_cell("B3", "Parameter", style=1)
        + _xlsx_inline_str_cell("C3", "Value", style=1)
        + _xlsx_inline_str_cell("D3", "Unit / Notes", style=1)
        + "</row>"
    )

    for idx, (key, label, unit_note) in enumerate(_XLSX_RATE_SPECS, start=4):
        rate_refs[key] = f"Rates!$C${idx}"
        rates_rows_xml.append(
            f'<row r="{idx}">'
            + _xlsx_inline_str_cell(f"A{idx}", key)
            + _xlsx_inline_str_cell(f"B{idx}", label)
            + _xlsx_num_cell(f"C{idx}", float(cfg[key]), style=3)
            + _xlsx_inline_str_cell(f"D{idx}", unit_note)
            + "</row>"
        )

    target_row = 4 + len(_XLSX_RATE_SPECS)
    rate_refs["target_margin_pct"] = f"Rates!$C${target_row}"
    rates_rows_xml.append(
        f'<row r="{target_row}">'
        + _xlsx_inline_str_cell(f"A{target_row}", "target_margin_pct")
        + _xlsx_inline_str_cell(f"B{target_row}", "Target Net Margin (%)")
        + _xlsx_num_cell(f"C{target_row}", target_margin, style=3)
        + _xlsx_inline_str_cell(f"D{target_row}", "% (reverse min-price planning target)")
        + "</row>"
    )

    sheet1_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        "<cols>"
        '<col min="1" max="1" width="34" customWidth="1"/>'
        '<col min="2" max="2" width="38" customWidth="1"/>'
        '<col min="3" max="3" width="14" customWidth="1"/>'
        '<col min="4" max="4" width="44" customWidth="1"/>'
        "</cols>"
        "<sheetData>"
        + "".join(rates_rows_xml)
        + "</sheetData>"
        "</worksheet>"
    )

    # Sheet 2: SKU_Matrix
    matrix_headers = (
        ("A", "SKU"),
        ("B", "拿货RMB"),
        ("C", "售价USD"),
        ("D", "实重g"),
        ("E", "长cm"),
        ("F", "宽cm"),
        ("G", "高cm"),
        ("H", "COGS USD"),
        ("I", "体积重kg"),
        ("J", "计费重kg"),
        ("K", "抛重警告"),
        ("L", "头程运费USD"),
        ("M", "关税USD"),
        ("N", "落地成本USD"),
        ("O", "Amazon FBA净利率(%)"),
        ("P", "TikTok Shop净利率(%)"),
        ("Q", "Temu半托管净利率(%)"),
        ("R", "Shopify DTC净利率(%)"),
        ("S", "Etsy净利率(%)"),
        ("T", "最优净利率(%)"),
        ("U", "综合裁决"),
    )

    matrix_rows_xml: list[str] = [
        '<row r="1">'
        + "".join(_xlsx_inline_str_cell(f"{col}1", title, style=1) for col, title in matrix_headers)
        + "</row>"
    ]

    r_fx = rate_refs["fx_rmb_per_usd"]
    r_div = rate_refs["dim_divisor_cm"]
    r_freight = rate_refs["freight_usd_per_kg"]
    r_base_duty = rate_refs["base_duty_pct"]
    r_s301 = rate_refs["section301_tariff_pct"]
    r_clear = rate_refs["customs_clearance_usd"]
    r_ret = rate_refs["return_rate_pct"]
    r_ad = rate_refs["target_ad_acos_pct"]
    r_amz_ref = rate_refs["amazon_referral_pct"]
    r_amz_fba = rate_refs["amazon_fba_fulfillment_usd"]
    r_amz_store = rate_refs["amazon_placement_and_storage_usd"]
    r_tt_ref = rate_refs["tiktok_referral_pct"]
    r_tt_aff = rate_refs["tiktok_affiliate_pct"]
    r_tt_ship = rate_refs["tiktok_local_ship_usd"]
    r_temu_comm = rate_refs["temu_semi_commission_pct"]
    r_temu_ship = rate_refs["temu_local_ship_usd"]
    r_shop_pct = rate_refs["shopify_payment_pct"]
    r_shop_fix = rate_refs["shopify_payment_fixed_usd"]
    r_shop_ship = rate_refs["shopify_local_ship_usd"]
    r_etsy_ref = rate_refs["etsy_referral_pct"]
    r_etsy_pct = rate_refs["etsy_payment_pct"]
    r_etsy_fix = rate_refs["etsy_payment_fixed_usd"]
    r_etsy_ad = rate_refs["etsy_offsite_ad_pct"]
    r_etsy_ship = rate_refs["etsy_local_ship_usd"]

    for row_idx, sku in enumerate(skus, start=2):
        res = evaluate_sku(sku, overrides=cfg, target_margin_pct=target_margin)
        raw_name = sku.sku_name if sku.sku_name.strip() else "Unnamed SKU"
        r = row_idx

        f_cogs = f"B{r}/{r_fx}"
        f_vol = f"(MAX(0,E{r})*MAX(0,F{r})*MAX(0,G{r}))/{r_div}"
        f_chg = f"MAX(MAX(0,D{r})/1000,I{r})"
        f_dim = f'IF(I{r}>(MAX(0,D{r})/1000)*1.15,"DIM_TRAP","OK")'
        f_freight = f"J{r}*{r_freight}"
        f_tariff = f"H{r}*({r_base_duty}+{r_s301})/100"
        f_landed = f"H{r}+L{r}+M{r}+{r_clear}"

        common_pct = f"C{r}*({r_ret}+{r_ad})/100"
        f_amz = f"((C{r}-N{r}-C{r}*{r_amz_ref}/100-({r_amz_fba}+{r_amz_store})-{common_pct})/C{r})*100"
        f_tt = f"((C{r}-N{r}-C{r}*({r_tt_ref}+{r_tt_aff})/100-{r_tt_ship}-{common_pct})/C{r})*100"
        f_temu = f"((C{r}-N{r}-C{r}*{r_temu_comm}/100-{r_temu_ship}-{common_pct})/C{r})*100"
        f_shop = f"((C{r}-N{r}-(C{r}*{r_shop_pct}/100+{r_shop_fix})-{r_shop_ship}-{common_pct})/C{r})*100"
        f_etsy = f"((C{r}-N{r}-(C{r}*({r_etsy_ref}+{r_etsy_pct}+{r_etsy_ad})/100+{r_etsy_fix})-{r_etsy_ship}-{common_pct})/C{r})*100"
        f_best = f"MAX(O{r}:S{r})"
        f_verdict = f'IF(T{r}>=20,"GO",IF(T{r}>=10,"TUNE","KILL"))'

        dim_cached = "DIM_TRAP" if res["weight"]["is_dim_trap"] else "OK"
        ch = res["channels"]

        row_cells = [
            _xlsx_inline_str_cell(f"A{r}", raw_name, sanitize=True),
            _xlsx_num_cell(f"B{r}", sku.cost_rmb, style=4),
            _xlsx_num_cell(f"C{r}", sku.sell_price_usd, style=4),
            _xlsx_num_cell(f"D{r}", sku.weight_g),
            _xlsx_num_cell(f"E{r}", sku.length_cm),
            _xlsx_num_cell(f"F{r}", sku.width_cm),
            _xlsx_num_cell(f"G{r}", sku.height_cm),
            _xlsx_formula_num_cell(f"H{r}", f_cogs, res["cogs_usd"], style=4),
            _xlsx_formula_num_cell(f"I{r}", f_vol, float(res["weight"]["volumetric_kg"]), style=5),
            _xlsx_formula_num_cell(f"J{r}", f_chg, float(res["weight"]["chargeable_kg"]), style=5),
            _xlsx_formula_str_cell(f"K{r}", f_dim, dim_cached),
            _xlsx_formula_num_cell(f"L{r}", f_freight, res["freight_usd"], style=4),
            _xlsx_formula_num_cell(f"M{r}", f_tariff, res["tariff_usd"], style=4),
            _xlsx_formula_num_cell(f"N{r}", f_landed, res["landed_cost_usd"], style=4),
            _xlsx_formula_num_cell(f"O{r}", f_amz, ch[0]["net_margin_pct"], style=6),
            _xlsx_formula_num_cell(f"P{r}", f_tt, ch[1]["net_margin_pct"], style=6),
            _xlsx_formula_num_cell(f"Q{r}", f_temu, ch[2]["net_margin_pct"], style=6),
            _xlsx_formula_num_cell(f"R{r}", f_shop, ch[3]["net_margin_pct"], style=6),
            _xlsx_formula_num_cell(f"S{r}", f_etsy, ch[4]["net_margin_pct"], style=6),
            _xlsx_formula_num_cell(f"T{r}", f_best, res["best_margin_pct"], style=6),
            _xlsx_formula_str_cell(f"U{r}", f_verdict, res["overall_verdict"]),
        ]
        matrix_rows_xml.append(f'<row r="{r}">' + "".join(row_cells) + "</row>")

    sheet2_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        "<cols>"
        '<col min="1" max="1" width="28" customWidth="1"/>'
        '<col min="2" max="14" width="13" customWidth="1"/>'
        '<col min="15" max="20" width="18" customWidth="1"/>'
        '<col min="21" max="21" width="12" customWidth="1"/>'
        "</cols>"
        "<sheetData>"
        + "".join(matrix_rows_xml)
        + "</sheetData>"
        "</worksheet>"
    )

    content_types_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        "</Types>"
    )

    rels_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )

    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        "<sheets>"
        '<sheet name="Rates" sheetId="1" r:id="rId1"/>'
        '<sheet name="SKU_Matrix" sheetId="2" r:id="rId2"/>'
        "</sheets>"
        "</workbook>"
    )

    workbook_rels_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        "</Relationships>"
    )

    styles_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<numFmts count="2">'
        '<numFmt numFmtId="164" formatCode="0.0000"/>'
        '<numFmt numFmtId="165" formatCode="0.0"/>'
        "</numFmts>"
        '<fonts count="3">'
        '<font><sz val="11"/><name val="Calibri"/></font>'
        '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>'
        '<font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>'
        "</fonts>"
        '<fills count="4">'
        '<fill><patternFill patternType="none"/></fill>'
        '<fill><patternFill patternType="gray125"/></fill>'
        '<fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/><bgColor indexed="64"/></patternFill></fill>'
        '<fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/><bgColor indexed="64"/></patternFill></fill>'
        "</fills>"
        '<borders count="2">'
        "<border><left/><right/><top/><bottom/><diagonal/></border>"
        '<border>'
        '<left style="thin"><color rgb="FFCBD5E1"/></left>'
        '<right style="thin"><color rgb="FFCBD5E1"/></right>'
        '<top style="thin"><color rgb="FFCBD5E1"/></top>'
        '<bottom style="thin"><color rgb="FFCBD5E1"/></bottom>'
        "<diagonal/>"
        "</border>"
        "</borders>"
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        '<cellXfs count="7">'
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>'
        '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
        '<xf numFmtId="2" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1"/>'
        '<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
        '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
        '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
        "</cellXfs>"
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
        "</styleSheet>"
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types_xml.encode("utf-8"))
        zf.writestr("_rels/.rels", rels_xml.encode("utf-8"))
        zf.writestr("xl/workbook.xml", workbook_xml.encode("utf-8"))
        zf.writestr("xl/_rels/workbook.xml.rels", workbook_rels_xml.encode("utf-8"))
        zf.writestr("xl/styles.xml", styles_xml.encode("utf-8"))
        zf.writestr("xl/worksheets/sheet1.xml", sheet1_xml.encode("utf-8"))
        zf.writestr("xl/worksheets/sheet2.xml", sheet2_xml.encode("utf-8"))
    return buf.getvalue()

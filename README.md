# LandedSKU ⚡

> **1688 拿货价 → 抛重体积重 → 关税叠加 → 5 大跨境平台一键 Go/Kill 选品利润矩阵**
> Zero-server, zero-dependency cross-border SKU landed-cost & break-even ROAS calculator for Amazon FBA, TikTok Shop, Temu Semi-Managed, Shopify, and Etsy sellers.

## Why LandedSKU?
- **专治选品隐形亏钱坑**：精准核算 1688 人民币拿货价、体积重抛重陷阱（`/5000` vs `/6000` vs `/139`）、取消 800 美元小额免税后的 Section 301 关税叠加、FBA 入库配置/低库存费、TikTok 达人佣金与 Etsy 站外广告。
- **50-SKU 批量秒出 Go / Kill 裁决**：直接从 Excel / 1688 / WPS `Ctrl+V` 粘贴 TSV 或拖入 `.csv`，零后端纯浏览器离线计算，一键导出 UTF-8 BOM CSV。
- **全参数可编辑 · 零订阅买断**：所有费率均为可手动覆盖参考值（标注 `Reference defaults as of 2026-11`），完全支持离线 `file://` 打开，数据不出本地。

## Quick Start
```bash
python3 -m unittest discover -s tests -v
python3 -m landedsku serve --port 8093
```

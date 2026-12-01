# LandedSKU Product Roadmap

## v0.1 — Core 5-Channel Engine & Zero-Server Static Web (Done)
- Golden Python 3.14 landed-cost & break-even ROAS engine (`landedsku/calculator.py`) with 15+ unit tests
- Zero-dependency static Web app (`web/`) supporting single-SKU calculator + 50-SKU Clipboard TSV / CSV batch Go/Kill matrix + UTF-8 BOM CSV export
- Editable platform fee defaults (`Reference defaults as of 2026-11`) & explicit non-tax/non-customs/non-legal disclaimer

## v0.2 — High-Conversion Pro UX & Sensitivity Matrix (Next)
- Full ZH / EN bilingual interface toggle (for domestic 1688 sellers + overseas Gumroad buyers)
- Interactive `Tariff % × Return Rate %` 5×5 profit sensitivity heatmap per SKU
- Target Net Margin reverse-price solver ("I want 22% net margin -> minimum listing price = $XX.XX")
- Built-in 10 Cross-Border Niche Cost Teardowns explorer drawer (pet, home org, beauty tools, phone accessories, etc.)

## v0.3 — Companion Bundle & Visual Marketing Polish
- Pure-Python macro-free `.xlsx` companion workbook builder (`landedsku/xlsx_builder.py` using stdlib `zipfile` + XML) matching web formulas to $0.00
- Visual "Trap Breakdown" stacked horizontal bar chart (COGS / Dim-Weight Freight / Tariff / Platform Fee / Ad Budget / Net Profit)
- Local scenario presets manager in `localStorage` (Air Express vs Sea DDP vs Local US Warehouse)

## v0.4 — Launch Readiness
- Print / Save-as-PDF Executive SKU Go/Kill One-Pager for supplier negotiation
- Responsive 390px mobile drawer polish & zero-overflow audit

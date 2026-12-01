from __future__ import annotations

import argparse
from pathlib import Path

from landedsku.calculator import SkuInput, build_companion_xlsx, parse_skus_tsv_or_csv
from landedsku.server import create_server

DEFAULT_SAMPLE_SKUS: tuple[SkuInput, ...] = (
    SkuInput("Magnetic Cable Clips 6pk", 11.0, 19.99, 95.0, 12.0, 8.0, 3.0),
    SkuInput("Plush Cat Storage Basket (Dim Trap)", 32.0, 22.99, 350.0, 35.0, 28.0, 18.0),
    SkuInput("Folding Desk Phone Stand", 24.0, 24.99, 220.0, 16.0, 12.0, 6.0),
    SkuInput("Silicone Air Fryer Liners 2pk", 16.0, 21.99, 260.0, 21.0, 21.0, 5.0),
    SkuInput("Insulated Tumbler 40oz", 42.0, 34.99, 580.0, 27.0, 11.0, 11.0),
)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="landedsku", description="LandedSKU Cross-Border Profit Studio")
    sub = p.add_subparsers(dest="cmd", required=True)

    ps = sub.add_parser("serve", help="Start local static web server")
    ps.add_argument("--host", default="127.0.0.1")
    ps.add_argument("--port", type=int, default=8093)

    px = sub.add_parser("export-xlsx", help="Export macro-free .xlsx companion workbook")
    px.add_argument("--out", required=True, help="Output .xlsx file path")
    px.add_argument(
        "--input",
        default=None,
        help="Optional local TSV/CSV file path (defaults to 5 built-in sample SKUs)",
    )
    px.add_argument(
        "--target-margin",
        type=float,
        default=20.0,
        help="Target net margin percentage (default: 20.0)",
    )

    args = p.parse_args(argv)
    if args.cmd == "serve":
        srv = create_server(args.host, args.port)
        print(f"LandedSKU listening on http://{args.host}:{args.port}")
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass
    elif args.cmd == "export-xlsx":
        if args.input:
            raw_text = Path(args.input).read_text(encoding="utf-8")
            skus = parse_skus_tsv_or_csv(raw_text)
        else:
            skus = list(DEFAULT_SAMPLE_SKUS)
        xlsx_bytes = build_companion_xlsx(skus, target_margin_pct=args.target_margin)
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(xlsx_bytes)
        print(f"Exported {len(skus)} SKUs to {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

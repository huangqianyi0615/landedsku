/* LandedSKU Pure Client-Side Engine — Works Offline via file:// & Hosted on Cloudflare Pages */
(function () {
  "use strict";

  const DEFAULTS = {
    fx_rmb_per_usd: 7.20,
    dim_divisor_cm: 5000.0,
    freight_usd_per_kg: 8.50,
    base_duty_pct: 5.0,
    section301_tariff_pct: 25.0,
    customs_clearance_usd: 1.20,
    return_rate_pct: 6.0,
    target_ad_acos_pct: 15.0,
    amazon_referral_pct: 15.0,
    amazon_fba_fulfillment_usd: 4.25,
    amazon_placement_and_storage_usd: 0.45,
    tiktok_referral_pct: 6.0,
    tiktok_affiliate_pct: 15.0,
    tiktok_local_ship_usd: 3.80,
    temu_semi_commission_pct: 10.0,
    temu_local_ship_usd: 3.90,
    shopify_payment_pct: 2.9,
    shopify_payment_fixed_usd: 0.30,
    shopify_local_ship_usd: 4.50,
    etsy_referral_pct: 6.5,
    etsy_payment_pct: 3.0,
    etsy_payment_fixed_usd: 0.45,
    etsy_offsite_ad_pct: 12.0,
    etsy_local_ship_usd: 4.20
  };

  const SENSITIVITY_TARIFFS = [0, 15, 25, 45, 60];
  const SENSITIVITY_RETURNS = [2, 6, 10, 15, 20];

  const LOGISTICS_PRESETS = {
    air_express: { label: "空派快递", dim_divisor_cm: 5000, freight_usd_per_kg: 8.50, customs_clearance_usd: 1.20 },
    air_cargo: { label: "空运普货", dim_divisor_cm: 6000, freight_usd_per_kg: 6.20, customs_clearance_usd: 1.00 },
    sea_ddp: { label: "美森海派", dim_divisor_cm: 6000, freight_usd_per_kg: 2.20, customs_clearance_usd: 0.60 },
    us_warehouse: { label: "美国海外仓", dim_divisor_cm: 6000, freight_usd_per_kg: 1.40, customs_clearance_usd: 0.45 }
  };

  const RATE_PROFILES_STORAGE_KEY = "landedsku_rate_profiles_v1";
  const RESERVED_PROFILE_NAMES = new Set(["__proto__", "constructor", "prototype"]);
  const LANG_STORAGE_KEY = "landedsku_lang_v1";
  const WORKSPACE_DRAFT_STORAGE_KEY = "landedsku_workspace_draft_v1";
  const SHARE_HASH_PREFIX = "#s=";

  const I18N = {
    "zh": {
      "pageTitle": "LandedSKU ⚡ — 跨境选品 5 平台落地成本与保本 ROAS 矩阵",
      "langToggleLabel": "EN / 中文",
      "brandSub": "1688 拿货价 → 抛重体积重 → 关税叠加 → 5 平台一键 Go / Kill 矩阵",
      "btnPrintReport": "打印 / 导出 PDF 一页纸",
      "btnTeardownDrawer": "10 大类目拆解库",
      "btnTrapPreset": "一键演示：301关税 + 抛重陷阱",
      "btnHealthyPreset": "一键演示：高利润轻小件",
      "btnAddSingleToBatch": "加入批量表",
      "batchChannelLabel": "批量评估平台",
      "singleSectionTitle": "1. 单 SKU 快速止损试算（零后端纯离线计算）",
      "lblSkuName": "SKU 名称",
      "lblCostRmb": "1688 拿货价 (RMB)",
      "lblPriceUsd": "目标售价 (USD)",
      "lblWeightG": "实重 (g)",
      "lblL": "包装长 (cm)",
      "lblW": "包装宽 (cm)",
      "lblH": "包装高 (cm)",
      "ratesSummary": "展开自定义费率参数（汇率 / 体积重除数 / 关税 / 广告 ACoS / 退货率 / 5 平台费率 — 全可手动覆盖）",
      "lblFx": "汇率 (RMB/USD)",
      "lblDimDiv": "体积重除数 (5000/6000)",
      "lblFreight": "头程运费 ($/kg)",
      "lblBaseDuty": "基础关税 (%)",
      "lbl301": "301+小额免税附加 (%)",
      "lblClear": "单件清关杂费 ($)",
      "lblRet": "预期退货损毁 (%)",
      "lblAcos": "计划广告 ACoS (%)",
      "lblAmzRef": "Amazon 佣金 (%)",
      "lblAmzFba": "Amazon FBA 履约 ($)",
      "lblAmzStore": "Amazon 入库/仓储 ($)",
      "lblTtRef": "TikTok 平台佣金 (%)",
      "lblTtAff": "TikTok 达人佣金 (%)",
      "lblTtShip": "TikTok 本土尾程 ($)",
      "lblTemuComm": "Temu 半托管佣金 (%)",
      "lblTemuShip": "Temu 本土尾程 ($)",
      "lblShopPayPct": "Shopify 支付费率 (%)",
      "lblShopPayFix": "Shopify 支付固定费 ($)",
      "lblShopShip": "Shopify 本土尾程 ($)",
      "lblEtsyRef": "Etsy 交易佣金 (%)",
      "lblEtsyPayPct": "Etsy 支付费率 (%)",
      "lblEtsyPayFix": "Etsy 支付固定费 ($)",
      "lblEtsyAd": "Etsy 站外广告 (%)",
      "lblEtsyShip": "Etsy 本土尾程 ($)",
      "logisticsLabel": "物流头程方案：",
      "presetAirExpress": "空派快递 (/5000 · $8.50/kg)",
      "presetAirCargo": "空运普货 (/6000 · $6.20/kg)",
      "presetSeaDdp": "美森海派 (/6000 · $2.20/kg)",
      "presetUsWarehouse": "美国海外仓 (/6000 · $1.40/kg)",
      "profileLabel": "自定义费率档案：",
      "profilePlaceholder": "输入档案名称，如 美森大件",
      "btnSaveProfile": "保存当前费率",
      "btnDeleteProfile": "删除档案",
      "btnResetRates": "恢复 2026-11 默认费率",
      "cbTitle": "单件售价成本吞噬拆解（Cost & Trap Breakdown）",
      "cbSub": "按售价 100% 拆解 7 项成本与净利占比，自动定位头号利润杀手与抛重陷阱",
      "optBestChannel": "跟随最优渠道",
      "chTemu": "Temu 半托管",
      "chEtsy": "Etsy (含站外广告)",
      "lblTargetMargin": "目标净利率反推售价 (%)",
      "thChannel": "平台渠道",
      "thFee": "平台佣金",
      "thShip": "尾程/履约",
      "thRet": "退货预提",
      "thAd": "广告预算",
      "thNet": "单件净利",
      "thMargin": "净利率",
      "thBeRoas": "保本 ROAS",
      "thMinPrice": "目标最低价",
      "thVerdict": "裁决",
      "hmTitle": "301 附加关税 × 退货率 5×5 敏感度热力图",
      "hmSub": "点击任意单元格可将对应 301 关税与退货率直接套用到上方参数并重算（蓝框为最接近当前参数的场景）",
      "hmCorner": "301关税 \\ 退货率",
      "lcTitle": "4 大头程物流方案实时横评（点击一键切换）",
      "lcSub": "基于当前汇率、关税、退货与 5 平台费率同步测算，快速识别抛重 SKU 的海派/海外仓降本空间",
      "disclaimer": "免责声明（Reference defaults as of 2026-11）：内置费率、体积重除数与关税比例仅为选品测算参考默认值，支持全部手动修改；本工具纯本地浏览器运算、不上传数据，不构成正式税务、报关或法律意见，实盘出货前请以货代与平台后台账单为准。",
      "batchTitle": "2. 50-SKU 批量 Go / Kill 赛马筛选器（直接粘贴 Excel / 1688 TSV）",
      "batchSub": "列顺序：SKU名、拿货RMB、售价USD、实重g、长cm、宽cm、高cm（Tab 或逗号分隔，最多 50 行）",
      "btnImportCsv": "导入 CSV/TSV",
      "btnBatchSample": "载入 5 款测试 SKU",
      "btnRunBatch": "批量计算 Go/Kill",
      "btnExportCsv": "导出 UTF-8 CSV",
      "btnExportXlsx": "导出公式版 .xlsx",
      "batchPlaceholder": "直接从 Excel / WPS 复制粘贴多行 TSV，拖放本地 .csv/.tsv 文件到此，或点击上方「导入 CSV/TSV」/「载入 5 款测试 SKU」...",
      "filterAll": "全部",
      "sortInput": "录入顺序",
      "sortMarginDesc": "最高净利率降序",
      "sortChannelMarginDesc": "平台净利率降序",
      "batchThSku": "SKU",
      "batchThPrice": "售价",
      "batchThChargeKg": "计费重",
      "batchThDimWarn": "抛重警告",
      "batchThLanded": "落地成本",
      "batchThBestCh": "最佳平台",
      "batchThChannel": "指定平台",
      "batchThBestMargin": "最高净利率",
      "batchThChannelMargin": "平台净利率",
      "batchThVerdict": "综合裁决",
      "batchThChannelVerdict": "平台裁决",
      "batchThAction": "操作",
      "tdTitle": "10 大跨境热门类目成本拆解库（Niche Cost Teardowns）",
      "tdSub": "按当前费率参数实时重算落地成本、最优渠道、净利率与抛重风险",
      "btnCloseTeardown": "关闭 ✕",
      "tdFilterAll": "全部 (10)",
      "tdFilterTrap": "⚠ 抛重陷阱",
      "btnTeardownToBatch": "一键导入 10 款到批量表",
      "negTitle": "1688 最高拿货价反推与外箱瘦身避抛重模拟器",
      "negSub": "锁定当前售价与目标净利率，反推 5 平台 1688 最高拿货底线，并测算压箱避抛重可省头程运费",
      "negThChannel": "平台渠道",
      "negThMaxCost": "最高拿货价 (RMB)",
      "negThGap": "砍价幅度 / 余量",
      "negThAction": "一键模拟",
      "negApply": "套用",
      "negApplyHeight": "套用安全盒高",
      "negUnreachable": "¥0 拿货仍亏，须先降运费/提价",
      "cfTitle": "首批备货 MOQ 资金占用与回本销量测算",
      "cfSub": "测算首批拿货、头程运费与关税清关总压货资金，反推收回落地本金所需销量与资金回报率",
      "cfQtyLabel": "首批备货件数 (MOQ)",
      "cfKpiCapital": "首批落地压货资金",
      "cfKpiBreakeven": "资金回本销量 / 动销率",
      "cfKpiNetProfit": "完售总净利",
      "cfKpiRoi": "资金回报率 (Cash-on-Cash ROI)",
      "cfUnrecoverable": "无法回本",
      "cfUnitSuffix": "件",
      "paTitle": "大促折扣防线与广告最高可投 CPC 测算器",
      "paSub": "联动测算大促折后净利、保本/目标 ACoS 与最高可投 CPC，并反推原价零亏损极限折扣",
      "paDiscountLabel": "大促折扣 (%)",
      "paCvrLabel": "广告转化率 CVR (%)",
      "paThChannel": "平台渠道",
      "paThPromoPrice": "折后实收价",
      "paThPromoMargin": "折后净利 / 净利率",
      "paThBeCpc": "保本 ACoS / 最高保本 CPC",
      "paThTargetCpc": "目标允许 ACoS / 安全 CPC",
      "paThMaxDiscount": "原价零亏损极限折扣",
      "paNoBreakeven": "无法保本",
      "paTargetUnreachable": "无达标广告空间",
      "paAlreadyLoss": "原价已亏",
      "btnCopyShareLink": "复制分享链接",
      "btnCopySummary": "复制选品简报",
      "shareLinkCopied": "已复制离线分享链接（含当前 SKU 与自定义费率），可直接发送给团队成员打开还原。",
      "shareLinkFailed": "无法自动写入剪贴板，请手动复制地址栏中的 #s= 链接。",
      "shareRestored": "已从分享链接自动还原选品方案与费率参数。",
      "summaryCopied": "已复制选品简报到剪贴板，可直接粘贴到微信 / 飞书 / Slack。",
      "summaryCopyFailed": "无法自动复制选品简报，请检查浏览器剪贴板权限。",
      "mpTitle": "多件装组合溢价与尾程摊薄模拟器（1/2/3/4 件装）",
      "mpSub": "按最短边堆叠外箱并摊薄单套清关与固定尾程费，快速识别低客单轻小件的多件装净利跃升与抛重拐点",
      "mpDiscountLabel": "多件装让利折扣 (%)",
      "mpExtraShipLabel": "每增 1 件尾程增量 ($)",
      "mpThPack": "套装规格",
      "mpThPrice": "套装售价",
      "mpThDims": "堆叠尺寸 / 计费重",
      "mpThLanded": "落地成本 / 尾程",
      "mpThNet": "单套净利 (折算单件)",
      "mpThMargin": "净利率 / 较单件",
      "mpThVerdict": "裁决",
      "mpThAction": "操作",
      "mpApply": "套用该套装",
      "mpDimTrap": "⚠ 抛重",
      "mpBestTag": "推荐",
      "mpBaseTag": "基准",
      "btnPinBaseline": "锁定基准对比",
      "abTitle": "方案 A/B 实时对照（基准 A → 当前 B）",
      "abLanded": "单件落地成本",
      "abChargeKg": "计费重",
      "abBestNet": "最优渠道单件净利",
      "abBestMargin": "最高净利率 / 裁决",
      "btnRestoreBaseline": "恢复基准 A",
      "btnClearBaseline": "清除对比",
      "abPinnedHint": "已锁定当前方案为基准 A，修改任意参数即可实时查看 A → B 差值。",
      "abRestoredHint": "已一键恢复至基准 A 参数与费率。",
      "abClearedHint": "已清除基准 A 对比。",
      "abUnchanged": "无变化",
      "fbaTitle": "Amazon US FBA 尺寸分段诊断与参考履约费（/139 美标体积重）",
      "fbaSub": "按英制尺寸、围长与 /139 美标体积重自动判定 FBA 尺寸分段，对照当前履约费参数排查低估风险（Reference defaults as of 2026-11，非官方账单）",
      "fbaKpiTier": "FBA 尺寸分段",
      "fbaKpiDims": "英制尺寸 / 围长",
      "fbaKpiWeight": "计费重 vs /139 体积重",
      "fbaKpiFee": "参考 FBA 履约费",
      "fbaApplyFee": "一键套用参考 FBA 履约费",
      "fbaTierSmallStandard": "小标准件 (Small Standard)",
      "fbaTierLargeStandard": "大标准件 (Large Standard)",
      "fbaTierLargeBulky": "大件 (Large Bulky)",
      "fbaTierExtraLarge": "超大件 (Extra-Large)",
      "fbaDisclaimer": "注：Reference defaults as of 2026-11 估算（非服装类目常规参考档位），不构成官方平台账单或税务/报关意见，请以 Amazon 后台实时费率为准。",
      "sbSearchPlaceholder": "搜索视角 / 工具...",
      "sbGroupTerminal": "分析终端",
      "sbGroupQuick": "快捷工具",
      "sbNavSingle": "单品止损与 5 平台",
      "sbTagSingle": "速算",
      "sbNavRisk": "关税热力与物流横评",
      "sbTagRisk": "风控",
      "sbNavSim": "备货 · 大促 · FBA",
      "sbTagSim": "模拟",
      "sbNavBatch": "50-SKU 批量赛马表",
      "sbTagBatch": "批量",
      "sbQuickTeardown": "10 大类目拆解库",
      "sbQuickSummary": "复制一页纸简报",
      "sbQuickShare": "复制离线分享链接",
      "sbQuickBaseline": "锁定 A/B 基准对比",
      "sbFootRates": "2026-11 默认费率",
      "sbFootOffline": "100% 离线",
      "exportCsvSaved": "已保存 UTF-8 CSV 批量赛马表",
      "exportXlsxSaved": "已保存公式版 .xlsx 工作簿"
    },
    "en": {
      "pageTitle": "LandedSKU ⚡ — 5-Platform Landed Cost & Breakeven ROAS Matrix",
      "langToggleLabel": "中文 / EN",
      "brandSub": "1688 COGS → Volumetric Weight → Tariff Stack → 5-Platform Go / Kill Matrix",
      "btnPrintReport": "Print / Export PDF One-Pager",
      "btnTeardownDrawer": "10 Niche Teardowns",
      "btnTrapPreset": "Demo: Sec. 301 + Dim-Weight Trap",
      "btnHealthyPreset": "Demo: High-Margin Compact SKU",
      "btnAddSingleToBatch": "Add to Batch",
      "batchChannelLabel": "Batch Channel",
      "singleSectionTitle": "1. Single-SKU Landed Cost & Stop-Loss Calculator (100% Offline)",
      "lblSkuName": "SKU Name",
      "lblCostRmb": "1688 Factory Cost (RMB)",
      "lblPriceUsd": "Target Price (USD)",
      "lblWeightG": "Actual Weight (g)",
      "lblL": "Box Length (cm)",
      "lblW": "Box Width (cm)",
      "lblH": "Box Height (cm)",
      "ratesSummary": "Customize Rates (FX / Dim Divisor / Tariffs / Ad ACoS / Returns / 5-Platform Fees — All Editable)",
      "lblFx": "FX Rate (RMB/USD)",
      "lblDimDiv": "Dim Divisor (5000/6000)",
      "lblFreight": "First-Mile Freight ($/kg)",
      "lblBaseDuty": "Base Duty (%)",
      "lbl301": "Sec. 301 + De Minimis (%)",
      "lblClear": "Customs Clearance ($/unit)",
      "lblRet": "Return Allowance (%)",
      "lblAcos": "Target Ad ACoS (%)",
      "lblAmzRef": "Amazon Referral (%)",
      "lblAmzFba": "Amazon FBA Fee ($)",
      "lblAmzStore": "Amazon Placement/Storage ($)",
      "lblTtRef": "TikTok Referral (%)",
      "lblTtAff": "TikTok Affiliate (%)",
      "lblTtShip": "TikTok Local Ship ($)",
      "lblTemuComm": "Temu Semi-Managed Fee (%)",
      "lblTemuShip": "Temu Local Ship ($)",
      "lblShopPayPct": "Shopify Payment (%)",
      "lblShopPayFix": "Shopify Payment Fixed ($)",
      "lblShopShip": "Shopify Local Ship ($)",
      "lblEtsyRef": "Etsy Transaction Fee (%)",
      "lblEtsyPayPct": "Etsy Payment (%)",
      "lblEtsyPayFix": "Etsy Payment Fixed ($)",
      "lblEtsyAd": "Etsy Offsite Ads (%)",
      "lblEtsyShip": "Etsy Local Ship ($)",
      "logisticsLabel": "Freight Presets:",
      "presetAirExpress": "Air Express (/5000 · $8.50/kg)",
      "presetAirCargo": "Air Cargo (/6000 · $6.20/kg)",
      "presetSeaDdp": "Matson Sea DDP (/6000 · $2.20/kg)",
      "presetUsWarehouse": "US Warehouse (/6000 · $1.40/kg)",
      "profileLabel": "Custom Rate Profiles:",
      "profilePlaceholder": "Profile name, e.g. Sea Bulky",
      "btnSaveProfile": "Save Current Rates",
      "btnDeleteProfile": "Delete Profile",
      "btnResetRates": "Reset 2026-11 Defaults",
      "cbTitle": "Unit Price Cost & Trap Breakdown",
      "cbSub": "Breaks down 7 cost & net-profit components against 100% of sell price to pinpoint the top margin killer",
      "optBestChannel": "Follow Best Channel",
      "chTemu": "Temu Semi-Managed",
      "chEtsy": "Etsy (incl. Offsite Ads)",
      "lblTargetMargin": "Reverse Price for Target Net Margin (%)",
      "thChannel": "Channel",
      "thFee": "Platform Fee",
      "thShip": "Fulfillment",
      "thRet": "Returns",
      "thAd": "Ad Spend",
      "thNet": "Net Profit",
      "thMargin": "Net Margin",
      "thBeRoas": "Breakeven ROAS",
      "thMinPrice": "Target Min Price",
      "thVerdict": "Verdict",
      "hmTitle": "Section 301 Tariff × Return Rate 5×5 Sensitivity Heatmap",
      "hmSub": "Click any cell to apply its Section 301 tariff and return rate above and recalculate (blue outline marks nearest active scenario)",
      "hmCorner": "301 Tariff \\ Return",
      "lcTitle": "4 First-Mile Freight Presets Live Comparison (Click to Switch)",
      "lcSub": "Recalculates all 4 freight options with your current FX, tariffs, returns, and 5-platform rates to spot sea/warehouse savings",
      "disclaimer": "Disclaimer (Reference defaults as of 2026-11): Built-in fee rates, dim divisors, and tariff percentages are editable reference defaults for sourcing estimates only. All calculations run locally in your browser with zero data upload and do not constitute formal tax, customs, or legal advice. Verify with your freight forwarder and platform statements before shipping.",
      "batchTitle": "2. 50-SKU Batch Go / Kill Screener (Paste Excel / 1688 TSV)",
      "batchSub": "Columns: SKU, Cost RMB, Price USD, Weight g, L cm, W cm, H cm (Tab or comma separated, up to 50 rows)",
      "btnImportCsv": "Import CSV/TSV",
      "btnBatchSample": "Load 5 Sample SKUs",
      "btnRunBatch": "Run Batch Go/Kill",
      "btnExportCsv": "Export UTF-8 CSV",
      "btnExportXlsx": "Export Formula .xlsx",
      "batchPlaceholder": "Paste multi-row TSV from Excel/Sheets, drop a local .csv/.tsv file here, or click Import CSV/TSV or Load 5 Sample SKUs...",
      "filterAll": "All",
      "sortInput": "Input Order",
      "sortMarginDesc": "Best Margin (High to Low)",
      "sortChannelMarginDesc": "Channel Margin (High to Low)",
      "batchThSku": "SKU",
      "batchThPrice": "Price",
      "batchThChargeKg": "Charge Wt",
      "batchThDimWarn": "Dim Risk",
      "batchThLanded": "Landed Cost",
      "batchThBestCh": "Best Channel",
      "batchThChannel": "Channel",
      "batchThBestMargin": "Best Margin",
      "batchThChannelMargin": "Net Margin",
      "batchThVerdict": "Verdict",
      "batchThChannelVerdict": "Channel Verdict",
      "batchThAction": "Action",
      "tdTitle": "10 Cross-Border Niche Cost Teardowns",
      "tdSub": "Live recalculation of landed cost, best channel, net margin, and dim-weight risk using your current rate settings",
      "btnCloseTeardown": "Close ✕",
      "tdFilterAll": "All (10)",
      "tdFilterTrap": "⚠ Dim Trap",
      "btnTeardownToBatch": "Import All 10 to Batch",
      "negTitle": "1688 Max Factory Cost & Box Slimming Simulator",
      "negSub": "Reverse-solve max 1688 factory cost at locked price & target margin, plus safe box height to cut dim-weight freight",
      "negThChannel": "Channel",
      "negThMaxCost": "Max 1688 Cost (RMB)",
      "negThGap": "Negotiation Gap / Headroom",
      "negThAction": "Simulate",
      "negApply": "Apply",
      "negApplyHeight": "Apply Safe Height",
      "negUnreachable": "Still loses at ¥0 cost — cut freight or raise price",
      "cfTitle": "Initial MOQ Working Capital & Breakeven Units",
      "cfSub": "Estimate upfront landed capital (COGS, freight, duty & clearance), breakeven sell-through units, and Cash-on-Cash ROI",
      "cfQtyLabel": "Initial Order Qty (MOQ)",
      "cfKpiCapital": "Upfront Landed Capital",
      "cfKpiBreakeven": "Breakeven Units / Sell-Through",
      "cfKpiNetProfit": "Total Net Profit (Full Sell-Through)",
      "cfKpiRoi": "Cash-on-Cash ROI",
      "cfUnrecoverable": "Unrecoverable",
      "cfUnitSuffix": "units",
      "paTitle": "Promo Discount Defense & Max Ad CPC Calculator",
      "paSub": "Calculates promo-discounted net margin, breakeven/target ACoS & max ad CPC, plus zero-loss max discount %",
      "paDiscountLabel": "Promo Discount (%)",
      "paCvrLabel": "Ad Conversion Rate CVR (%)",
      "paThChannel": "Channel",
      "paThPromoPrice": "Promo Price",
      "paThPromoMargin": "Promo Net / Margin",
      "paThBeCpc": "Breakeven ACoS / Max CPC",
      "paThTargetCpc": "Target ACoS / Safe CPC",
      "paThMaxDiscount": "Zero-Loss Max Discount",
      "paNoBreakeven": "No Breakeven",
      "paTargetUnreachable": "No Target Ad Room",
      "paAlreadyLoss": "Loss at Full Price",
      "btnCopyShareLink": "Copy Share Link",
      "btnCopySummary": "Copy Summary",
      "shareLinkCopied": "Copied offline share link (with current SKU & custom rates). Anyone opening it will restore this scenario.",
      "shareLinkFailed": "Could not access clipboard automatically. Please copy the #s= URL from the address bar.",
      "shareRestored": "Restored SKU scenario and custom rates from share link.",
      "summaryCopied": "Copied executive summary to clipboard. Ready to paste into Slack / Feishu / WeChat.",
      "summaryCopyFailed": "Could not copy summary to clipboard. Please check browser clipboard permissions.",
      "mpTitle": "Multi-Pack Bundle Premium & Fulfillment Dilution Simulator (1/2/3/4-Pack)",
      "mpSub": "Stacks boxes along the shortest side to dilute fixed fulfillment & clearance fees, spotting margin lift and dim-weight tipping points",
      "mpDiscountLabel": "Bundle Discount (%)",
      "mpExtraShipLabel": "Extra Fulfillment / Unit ($)",
      "mpThPack": "Pack",
      "mpThPrice": "Pack Price",
      "mpThDims": "Stacked Box / Charge Wt",
      "mpThLanded": "Landed / Fulfill",
      "mpThNet": "Pack Net (Per Unit)",
      "mpThMargin": "Margin / vs 1-Pack",
      "mpThVerdict": "Verdict",
      "mpThAction": "Action",
      "mpApply": "Apply Pack",
      "mpDimTrap": "⚠ Dim",
      "mpBestTag": "Best",
      "mpBaseTag": "Base",
      "btnPinBaseline": "Pin Baseline A",
      "abTitle": "Scenario A/B Compare (Baseline A → Current B)",
      "abLanded": "Unit Landed Cost",
      "abChargeKg": "Chargeable Wt",
      "abBestNet": "Best Channel Net",
      "abBestMargin": "Best Margin / Verdict",
      "btnRestoreBaseline": "Restore Baseline A",
      "btnClearBaseline": "Clear Compare",
      "abPinnedHint": "Pinned current scenario as Baseline A. Edit any input to compare A → B live.",
      "abRestoredHint": "Restored all SKU inputs and rates to Baseline A.",
      "abClearedHint": "Cleared Baseline A comparison.",
      "abUnchanged": "No change",
      "fbaTitle": "Amazon US FBA Size Tier & Reference Fulfillment Fee (/139 Dim Weight)",
      "fbaSub": "Auto-classifies FBA size tier using imperial dimensions, length+girth, and /139 dim weight to flag underestimated fees (Reference defaults as of 2026-11; non-official estimate)",
      "fbaKpiTier": "FBA Size Tier",
      "fbaKpiDims": "Imperial Dims / L+Girth",
      "fbaKpiWeight": "Billable vs /139 Dim Wt",
      "fbaKpiFee": "Est. FBA Fulfillment Fee",
      "fbaApplyFee": "Apply Est. FBA Fee",
      "fbaTierSmallStandard": "Small Standard",
      "fbaTierLargeStandard": "Large Standard",
      "fbaTierLargeBulky": "Large Bulky",
      "fbaTierExtraLarge": "Extra-Large",
      "fbaDisclaimer": "Note: Reference defaults as of 2026-11 estimate (non-apparel standard schedule), not an official Amazon statement or tax/customs advice. Verify in Seller Central.",
      "sbSearchPlaceholder": "Search views / tools...",
      "sbGroupTerminal": "Terminal",
      "sbGroupQuick": "Quick Tools",
      "sbNavSingle": "Single SKU & 5-Platform",
      "sbTagSingle": "Calc",
      "sbNavRisk": "Tariff Heatmap & Freight",
      "sbTagRisk": "Risk",
      "sbNavSim": "MOQ · Promo · FBA",
      "sbTagSim": "Sim",
      "sbNavBatch": "50-SKU Batch Screener",
      "sbTagBatch": "Batch",
      "sbQuickTeardown": "10 Niche Teardowns",
      "sbQuickSummary": "Copy 1-Page Brief",
      "sbQuickShare": "Copy Offline Share Link",
      "sbQuickBaseline": "Pin A/B Baseline",
      "sbFootRates": "2026-11 Defaults",
      "sbFootOffline": "100% Offline",
      "exportCsvSaved": "Saved UTF-8 CSV batch matrix",
      "exportXlsxSaved": "Saved formula .xlsx workbook"
    }
  };

  const NICHE_TEARDOWNS_EN = {
    "宠物除毛静电滚轮": {
      "niche": "Pet Supplies",
      "sku_name": "Electrostatic Pet Hair Roller",
      "note": "Retail box triggers mild volumetric weight, but AOV supports air-express profit; blister pack trims height for lower freight."
    },
    "毛绒折叠脏衣收纳篮": {
      "niche": "Home Storage",
      "sku_name": "Plush Foldable Laundry Basket",
      "note": "Classic severe dim-weight trap: volumetric weight is 10x actual weight and air freight exceeds retail price. Vacuum-pack or ship via Matson Sea DDP."
    },
    "硅胶化妆刷清洗垫套装": {
      "niche": "Beauty Tools",
      "sku_name": "Silicone Makeup Brush Cleaner Set",
      "note": "Flat compact profile avoids dim penalties with low COGS and manageable returns; bundle multi-color packs to lift AOV."
    },
    "磁吸硅胶理线扣6件套": {
      "niche": "Phone Accessories",
      "sku_name": "Magnetic Silicone Cable Clips 6-Pack",
      "note": "High-density compact benchmark with sub-$4 air-express landed cost; ideal for multi-channel testing and affiliate seeding."
    },
    "不锈钢咖啡拉花缸350ml": {
      "niche": "Kitchen Gadgets",
      "sku_name": "Stainless Milk Frothing Pitcher 350ml",
      "note": "Section 301 duty plus air-freight weight compresses net margin into the borderline zone; bundle latte art pen or restock by sea."
    },
    "加厚TPE防滑瑜伽垫": {
      "niche": "Fitness & Yoga",
      "sku_name": "Thick Non-Slip TPE Yoga Mat",
      "note": "Long rolled cylinder causes a severe dim-weight trap that loses money on air express; viable only via sea container + US warehouse."
    },
    "食品级硅胶折叠辅食碗": {
      "niche": "Baby & Portable",
      "sku_name": "Food-Grade Foldable Silicone Baby Bowl",
      "note": "Collapsible design compresses box height to 4cm to dodge dim-weight fees; ensure FDA food-contact compliance testing."
    },
    "座椅缝隙皮革储物盒": {
      "niche": "Car Organization",
      "sku_name": "Leather Car Seat Gap Organizer",
      "note": "Hollow rigid shell pushes volumetric weight near 2x actual weight, leaving thin air-express margin; nested packaging improves economics."
    },
    "钛合金折叠便携餐具3件套": {
      "niche": "Outdoor Camping",
      "sku_name": "Titanium Folding Camping Cutlery 3pc",
      "note": "High-value ultralight material combines strong pricing power with minimal first-mile freight and wide ad-spend headroom."
    },
    "铝合金折叠笔记本支架": {
      "niche": "Desk & Office",
      "sku_name": "Aluminum Foldable Laptop Stand",
      "note": "Compact folded bar packaging avoids dim-weight penalties with solid AOV; monitor Section 301 aluminum tariff changes closely."
    }
  };

  const NICHE_TEARDOWNS = [
    {
      "niche": "宠物用品",
      "sku_name": "宠物除毛静电滚轮",
      "cost_rmb": 18,
      "sell_price_usd": 24.99,
      "weight_g": 210,
      "length_cm": 20,
      "width_cm": 12,
      "height_cm": 6,
      "note": "彩盒略大触发轻度抛重，但客单足够支撑空派利润，改吸塑压缩高度可再省头程。"
    },
    {
      "niche": "家居收纳",
      "sku_name": "毛绒折叠脏衣收纳篮",
      "cost_rmb": 32,
      "sell_price_usd": 22.99,
      "weight_g": 350,
      "length_cm": 35,
      "width_cm": 28,
      "height_cm": 18,
      "note": "典型重度抛重陷阱：体积重达实重 10 倍，空派单件运费超售价，必须真空压缩或走美森海派。"
    },
    {
      "niche": "美妆工具",
      "sku_name": "硅胶化妆刷清洗垫套装",
      "cost_rmb": 9.5,
      "sell_price_usd": 17.99,
      "weight_g": 110,
      "length_cm": 14,
      "width_cm": 10,
      "height_cm": 3,
      "note": "扁平轻小件无抛重惩罚，拿货低且退货率可控，适合多色组合套装拉高客单。"
    },
    {
      "niche": "手机配件",
      "sku_name": "磁吸硅胶理线扣6件套",
      "cost_rmb": 11,
      "sell_price_usd": 19.99,
      "weight_g": 95,
      "length_cm": 12,
      "width_cm": 8,
      "height_cm": 3,
      "note": "高密度轻小件标杆，空派落地成本不足 $4，适合全平台测款与达人带货。"
    },
    {
      "niche": "厨房小工具",
      "sku_name": "不锈钢咖啡拉花缸350ml",
      "cost_rmb": 26,
      "sell_price_usd": 21.99,
      "weight_g": 310,
      "length_cm": 13,
      "width_cm": 10,
      "height_cm": 11,
      "note": "301 关税与空派实重挤压净利率至临界区，需搭配拉花针套装提价或切换海派补货。"
    },
    {
      "niche": "健身瑜伽",
      "sku_name": "加厚TPE防滑瑜伽垫",
      "cost_rmb": 42,
      "sell_price_usd": 34.99,
      "weight_g": 850,
      "length_cm": 62,
      "width_cm": 14,
      "height_cm": 14,
      "note": "超长卷装引发严重抛重陷阱，空派必亏，仅适合整柜海运+美国海外仓一件代发。"
    },
    {
      "niche": "母婴便携",
      "sku_name": "食品级硅胶折叠辅食碗",
      "cost_rmb": 15,
      "sell_price_usd": 21.99,
      "weight_g": 150,
      "length_cm": 15,
      "width_cm": 13,
      "height_cm": 4,
      "note": "折叠结构把包装高度压到 4cm 避开抛重，注意备齐 FDA 食品接触合规检测。"
    },
    {
      "niche": "车载收纳",
      "sku_name": "座椅缝隙皮革储物盒",
      "cost_rmb": 28,
      "sell_price_usd": 27.99,
      "weight_g": 380,
      "length_cm": 27,
      "width_cm": 16,
      "height_cm": 8,
      "note": "中空硬壳造成体积重接近实重 2 倍，空派仅勉强微利，改套叠嵌套包装可显著改善。"
    },
    {
      "niche": "户外露营",
      "sku_name": "钛合金折叠便携餐具3件套",
      "cost_rmb": 22,
      "sell_price_usd": 29.99,
      "weight_g": 85,
      "length_cm": 18,
      "width_cm": 5,
      "height_cm": 2.5,
      "note": "高货值轻量化材质兼具溢价与低头程优势，广告容错空间大，适合垂直品牌打法。"
    },
    {
      "niche": "桌面办公",
      "sku_name": "铝合金折叠笔记本支架",
      "cost_rmb": 34,
      "sell_price_usd": 31.99,
      "weight_g": 260,
      "length_cm": 25,
      "width_cm": 6,
      "height_cm": 3,
      "note": "折叠条状包装极度紧凑无抛重，客单稳健，但需重点管控 301 铝制品关税波动。"
    }
  ];

  let lastBatchRows = [];
  let batchFilter = "ALL";
  let teardownFilter = "ALL";
  let currentLang = "zh";
  let isHydratingWorkspace = false;

  function loadSavedLang() {
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        return "zh";
      }
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      return saved === "en" ? "en" : "zh";
    } catch (_) {
      return "zh";
    }
  }

  function saveLang(lang) {
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        return false;
      }
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
      return true;
    } catch (_) {
      return false;
    }
  }

  function t(key) {
    const dict = I18N[currentLang] || I18N.zh;
    if (Object.prototype.hasOwnProperty.call(dict, key)) {
      return dict[key];
    }
    return Object.prototype.hasOwnProperty.call(I18N.zh, key) ? I18N.zh[key] : key;
  }

  function localizeChannelName(name) {
    if (currentLang !== "en") return name;
    if (name === "Temu 半托管") return "Temu Semi-Managed";
    if (name === "Etsy (含站外广告)") return "Etsy (incl. Offsite Ads)";
    return name;
  }

  function getLogisticsPresetLabel(key, preset) {
    if (currentLang !== "en") return preset.label;
    const enMap = {
      air_express: "Air Express",
      air_cargo: "Air Cargo",
      sea_ddp: "Matson Sea DDP",
      us_warehouse: "US Warehouse"
    };
    return enMap[key] || preset.label;
  }

  function getTeardownDisplay(item) {
    if (currentLang === "en" && Object.prototype.hasOwnProperty.call(NICHE_TEARDOWNS_EN, item.sku_name)) {
      return NICHE_TEARDOWNS_EN[item.sku_name];
    }
    return item;
  }

  function applyLanguage(lang, persist) {
    currentLang = lang === "en" ? "en" : "zh";
    if (persist) {
      saveLang(currentLang);
    }
    if (document.documentElement) {
      document.documentElement.lang = currentLang === "en" ? "en" : "zh-CN";
    }
    document.title = t("pageTitle");

    const toggleBtn = document.getElementById("btnLangToggle");
    if (toggleBtn) {
      toggleBtn.textContent = t("langToggleLabel");
    }

    document.querySelectorAll("[data-i18n]").forEach(el => {
      const key = el.dataset.i18n;
      if (key) {
        el.textContent = t(key);
      }
    });

    document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
      const key = el.dataset.i18nPlaceholder;
      if (key) {
        el.placeholder = t(key);
      }
    });

    const batchActionTh = document.querySelector("#batchSection thead th:last-child");
    if (batchActionTh) {
      batchActionTh.textContent = t("batchThAction");
    }

    if (addBatchBtnTimer !== null) {
      clearTimeout(addBatchBtnTimer);
      addBatchBtnTimer = null;
    }

    setProfileHint("");
    setBatchHint("");
    setSingleActionHint("");

    const fNameEl = document.getElementById("fName");
    if (fNameEl) {
      const curName = fNameEl.value.trim();
      if (curName === "折叠桌面手机支架" || curName === "Foldable Desk Phone Stand") {
        fNameEl.value = currentLang === "en" ? "Foldable Desk Phone Stand" : "折叠桌面手机支架";
      } else if (curName === "毛绒猫咪收纳篮（典型抛重坑）" || curName === "Plush Cat Laundry Basket (Dim Trap)") {
        fNameEl.value = currentLang === "en" ? "Plush Cat Laundry Basket (Dim Trap)" : "毛绒猫咪收纳篮（典型抛重坑）";
      } else if (curName === "磁吸硅胶数据线理线扣6件套" || curName === "Magnetic Silicone Cable Clips 6-Pack") {
        fNameEl.value = currentLang === "en" ? "Magnetic Silicone Cable Clips 6-Pack" : "磁吸硅胶数据线理线扣6件套";
      }
    }

    const sel = document.getElementById("savedProfileSelect");
    const selectedProfile = sel ? sel.value : "";
    renderProfileOptions(selectedProfile);
    renderSingle();
    renderBatchTable();
    try {
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        window.dispatchEvent(new CustomEvent("landedsku:langchange", { detail: { lang: currentLang } }));
      }
    } catch (_) {
      // Ignore CustomEvent restrictions
    }
  }

  function numVal(id, fallback) {
    const el = document.getElementById(id);
    const v = el ? parseFloat(el.value) : NaN;
    return Number.isFinite(v) ? v : fallback;
  }

  const RATE_INPUT_MAP = [
    ["oFx", "fx_rmb_per_usd"],
    ["oDimDiv", "dim_divisor_cm"],
    ["oFreight", "freight_usd_per_kg"],
    ["oBaseDuty", "base_duty_pct"],
    ["o301", "section301_tariff_pct"],
    ["oClear", "customs_clearance_usd"],
    ["oRet", "return_rate_pct"],
    ["oAcos", "target_ad_acos_pct"],
    ["oAmzRef", "amazon_referral_pct"],
    ["oAmzFba", "amazon_fba_fulfillment_usd"],
    ["oAmzStore", "amazon_placement_and_storage_usd"],
    ["oTtRef", "tiktok_referral_pct"],
    ["oTtAff", "tiktok_affiliate_pct"],
    ["oTtShip", "tiktok_local_ship_usd"],
    ["oTemuComm", "temu_semi_commission_pct"],
    ["oTemuShip", "temu_local_ship_usd"],
    ["oShopPayPct", "shopify_payment_pct"],
    ["oShopPayFix", "shopify_payment_fixed_usd"],
    ["oShopShip", "shopify_local_ship_usd"],
    ["oEtsyRef", "etsy_referral_pct"],
    ["oEtsyPayPct", "etsy_payment_pct"],
    ["oEtsyPayFix", "etsy_payment_fixed_usd"],
    ["oEtsyAd", "etsy_offsite_ad_pct"],
    ["oEtsyShip", "etsy_local_ship_usd"]
  ];

  function getOverrides() {
    return Object.assign({}, DEFAULTS, {
      fx_rmb_per_usd: Math.max(0.1, numVal("oFx", DEFAULTS.fx_rmb_per_usd)),
      dim_divisor_cm: Math.max(1, numVal("oDimDiv", DEFAULTS.dim_divisor_cm)),
      freight_usd_per_kg: Math.max(0, numVal("oFreight", DEFAULTS.freight_usd_per_kg)),
      base_duty_pct: Math.max(0, numVal("oBaseDuty", DEFAULTS.base_duty_pct)),
      section301_tariff_pct: Math.max(0, numVal("o301", DEFAULTS.section301_tariff_pct)),
      customs_clearance_usd: Math.max(0, numVal("oClear", DEFAULTS.customs_clearance_usd)),
      return_rate_pct: Math.max(0, numVal("oRet", DEFAULTS.return_rate_pct)),
      target_ad_acos_pct: Math.max(0, numVal("oAcos", DEFAULTS.target_ad_acos_pct)),
      amazon_referral_pct: Math.max(0, numVal("oAmzRef", DEFAULTS.amazon_referral_pct)),
      amazon_fba_fulfillment_usd: Math.max(0, numVal("oAmzFba", DEFAULTS.amazon_fba_fulfillment_usd)),
      amazon_placement_and_storage_usd: Math.max(0, numVal("oAmzStore", DEFAULTS.amazon_placement_and_storage_usd)),
      tiktok_referral_pct: Math.max(0, numVal("oTtRef", DEFAULTS.tiktok_referral_pct)),
      tiktok_affiliate_pct: Math.max(0, numVal("oTtAff", DEFAULTS.tiktok_affiliate_pct)),
      tiktok_local_ship_usd: Math.max(0, numVal("oTtShip", DEFAULTS.tiktok_local_ship_usd)),
      temu_semi_commission_pct: Math.max(0, numVal("oTemuComm", DEFAULTS.temu_semi_commission_pct)),
      temu_local_ship_usd: Math.max(0, numVal("oTemuShip", DEFAULTS.temu_local_ship_usd)),
      shopify_payment_pct: Math.max(0, numVal("oShopPayPct", DEFAULTS.shopify_payment_pct)),
      shopify_payment_fixed_usd: Math.max(0, numVal("oShopPayFix", DEFAULTS.shopify_payment_fixed_usd)),
      shopify_local_ship_usd: Math.max(0, numVal("oShopShip", DEFAULTS.shopify_local_ship_usd)),
      etsy_referral_pct: Math.max(0, numVal("oEtsyRef", DEFAULTS.etsy_referral_pct)),
      etsy_payment_pct: Math.max(0, numVal("oEtsyPayPct", DEFAULTS.etsy_payment_pct)),
      etsy_payment_fixed_usd: Math.max(0, numVal("oEtsyPayFix", DEFAULTS.etsy_payment_fixed_usd)),
      etsy_offsite_ad_pct: Math.max(0, numVal("oEtsyAd", DEFAULTS.etsy_offsite_ad_pct)),
      etsy_local_ship_usd: Math.max(0, numVal("oEtsyShip", DEFAULTS.etsy_local_ship_usd))
    });
  }

  function resetRates() {
    RATE_INPUT_MAP.forEach(([id, key]) => {
      const el = document.getElementById(id);
      if (el) {
        el.value = String(DEFAULTS[key]);
      }
    });
    const sel = document.getElementById("savedProfileSelect");
    if (sel) {
      sel.value = "";
    }
    syncLogisticsPresetButtons();
    renderSingle();
    if (lastBatchRows.length > 0) {
      runBatch();
    }
    if (currentLang === "en") {
      setProfileHint("Restored 2026-11 reference default rates.");
    } else {
      setProfileHint("已恢复 2026-11 默认费率。");
    }
  }

  function setProfileHint(msg) {
    const hint = document.getElementById("profileHint");
    if (hint) {
      hint.textContent = msg || "";
    }
  }

  function loadRateProfiles() {
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        return {};
      }
      const raw = window.localStorage.getItem(RATE_PROFILES_STORAGE_KEY);
      if (!raw) {
        return {};
      }
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveRateProfiles(profiles) {
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        return false;
      }
      window.localStorage.setItem(RATE_PROFILES_STORAGE_KEY, JSON.stringify(profiles));
      return true;
    } catch (_) {
      return false;
    }
  }

  function syncLogisticsPresetButtons() {
    const dimDiv = numVal("oDimDiv", DEFAULTS.dim_divisor_cm);
    const freight = numVal("oFreight", DEFAULTS.freight_usd_per_kg);
    const clear = numVal("oClear", DEFAULTS.customs_clearance_usd);
    document.querySelectorAll("[data-logistics-preset]").forEach(btn => {
      const preset = LOGISTICS_PRESETS[btn.dataset.logisticsPreset];
      const matched = Boolean(
        preset &&
        Math.abs(dimDiv - preset.dim_divisor_cm) < 1e-6 &&
        Math.abs(freight - preset.freight_usd_per_kg) < 1e-6 &&
        Math.abs(clear - preset.customs_clearance_usd) < 1e-6
      );
      btn.classList.toggle("lp-active", matched);
    });
  }

  function clearSelectedProfile() {
    const sel = document.getElementById("savedProfileSelect");
    if (sel) {
      sel.value = "";
    }
  }

  function applyLogisticsPreset(key) {
    const preset = LOGISTICS_PRESETS[key];
    if (!preset) return;
    const oDimDiv = document.getElementById("oDimDiv");
    const oFreight = document.getElementById("oFreight");
    const oClear = document.getElementById("oClear");
    if (oDimDiv) oDimDiv.value = String(preset.dim_divisor_cm);
    if (oFreight) oFreight.value = String(preset.freight_usd_per_kg);
    if (oClear) oClear.value = String(preset.customs_clearance_usd);
    clearSelectedProfile();
    syncLogisticsPresetButtons();
    renderSingle();
    if (lastBatchRows.length > 0) {
      runBatch();
    }
    const label = getLogisticsPresetLabel(key, preset);
    if (currentLang === "en") {
      setProfileHint("Applied freight preset: " + label + " (/" + preset.dim_divisor_cm + " · $" + preset.freight_usd_per_kg.toFixed(2) + "/kg · Clearance $" + preset.customs_clearance_usd.toFixed(2) + ")");
    } else {
      setProfileHint("已应用物流头程方案：" + label + "（/" + preset.dim_divisor_cm + " · $" + preset.freight_usd_per_kg.toFixed(2) + "/kg · 清关 $" + preset.customs_clearance_usd.toFixed(2) + "）");
    }
  }

  function renderProfileOptions(selectedName) {
    const sel = document.getElementById("savedProfileSelect");
    if (!sel) return;
    const profiles = loadRateProfiles();
    const names = Object.keys(profiles);
    sel.innerHTML = "";
    const placeholder = document.createElement("option");
    placeholder.value = "";
    if (currentLang === "en") {
      placeholder.textContent = names.length ? "-- Select saved profile (" + names.length + ") --" : "-- No saved profiles --";
    } else {
      placeholder.textContent = names.length ? "-- 选择已保存档案 (" + names.length + ") --" : "-- 暂无已保存档案 --";
    }
    sel.appendChild(placeholder);
    names.forEach(name => {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      sel.appendChild(opt);
    });
    if (selectedName && Object.prototype.hasOwnProperty.call(profiles, selectedName)) {
      sel.value = selectedName;
    } else {
      sel.value = "";
    }
  }

  function saveCurrentProfile() {
    const nameInput = document.getElementById("presetProfileName");
    const name = nameInput ? nameInput.value.trim() : "";
    if (!name) {
      setProfileHint(currentLang === "en" ? "Enter a profile name before saving." : "请先输入自定义费率档案名称后再保存。");
      return;
    }
    if (RESERVED_PROFILE_NAMES.has(name)) {
      setProfileHint(currentLang === "en"
        ? "Profile name cannot be a reserved keyword (__proto__, constructor, prototype)."
        : "档案名称不能使用系统保留字（__proto__、constructor、prototype）。");
      return;
    }
    const current = getOverrides();
    const snapshot = {};
    RATE_INPUT_MAP.forEach(([, key]) => {
      snapshot[key] = current[key];
    });
    const profiles = loadRateProfiles();
    profiles[name] = snapshot;
    if (!saveRateProfiles(profiles)) {
      setProfileHint(currentLang === "en" ? "Local storage is disabled or unavailable in this browser." : "当前浏览器环境禁用或不支持本地存储，无法保存档案。");
      return;
    }
    renderProfileOptions(name);
    setProfileHint(currentLang === "en" ? "Saved custom rate profile: " + name + " (24 rate fields)." : "已保存自定义费率档案：" + name + "（24 项费率）。");
  }

  function applySavedProfile(name) {
    if (!name) return;
    const profiles = loadRateProfiles();
    if (!Object.prototype.hasOwnProperty.call(profiles, name)) {
      setProfileHint(currentLang === "en" ? "Rate profile not found: " + name : "未找到对应费率档案：" + name);
      return;
    }
    const profile = profiles[name];
    if (!profile || typeof profile !== "object") {
      setProfileHint(currentLang === "en" ? "Rate profile not found: " + name : "未找到对应费率档案：" + name);
      return;
    }
    RATE_INPUT_MAP.forEach(([id, key]) => {
      const el = document.getElementById(id);
      const val = Number(profile[key]);
      if (el && Number.isFinite(val)) {
        el.value = String(val);
      }
    });
    const nameInput = document.getElementById("presetProfileName");
    if (nameInput) {
      nameInput.value = name;
    }
    syncLogisticsPresetButtons();
    renderSingle();
    if (lastBatchRows.length > 0) {
      runBatch();
    }
    setProfileHint(currentLang === "en" ? "Loaded custom rate profile: " + name : "已加载自定义费率档案：" + name);
  }

  function deleteSavedProfile() {
    const sel = document.getElementById("savedProfileSelect");
    const name = sel ? sel.value : "";
    if (!name) {
      setProfileHint(currentLang === "en" ? "Select a saved profile to delete first." : "请先在下拉框中选择要删除的费率档案。");
      return;
    }
    const profiles = loadRateProfiles();
    if (!Object.prototype.hasOwnProperty.call(profiles, name)) {
      renderProfileOptions("");
      setProfileHint(currentLang === "en" ? "Profile does not exist or was already deleted." : "档案不存在或已被删除。");
      return;
    }
    delete profiles[name];
    if (!saveRateProfiles(profiles)) {
      setProfileHint(currentLang === "en" ? "Local storage is disabled or unavailable in this browser." : "当前浏览器环境禁用或不支持本地存储，无法删除档案。");
      return;
    }
    renderProfileOptions("");
    setProfileHint(currentLang === "en" ? "Deleted custom rate profile: " + name : "已删除自定义费率档案：" + name);
  }

  function solveMinPriceUsd(landed, fixedExtra, varRatePct, cfg, targetMarginPct) {
    const denom = 1 - (varRatePct + cfg.return_rate_pct + cfg.target_ad_acos_pct + targetMarginPct) / 100;
    if (denom <= 0.0001) {
      return null;
    }
    const rawMin = Math.ceil(((landed + fixedExtra) / denom) * 100 - 1e-9) / 100;
    return Math.max(0.01, rawMin);
  }

  function solveMaxCostRmb(price, freight, clearance, fixedExtra, varRatePct, cfg, targetMarginPct) {
    const tariffFactor = 1 + (cfg.base_duty_pct + cfg.section301_tariff_pct) / 100;
    if (cfg.fx_rmb_per_usd <= 0 || tariffFactor <= 0) {
      return null;
    }
    const maxCogsUsd = (
      price * (1 - (varRatePct + cfg.return_rate_pct + cfg.target_ad_acos_pct + targetMarginPct) / 100) -
      fixedExtra -
      freight -
      clearance
    ) / tariffFactor;
    if (maxCogsUsd < 0) {
      return null;
    }
    const rawMaxRmb = Math.floor(maxCogsUsd * cfg.fx_rmb_per_usd * 100 + 1e-9) / 100;
    return Math.max(0, rawMaxRmb);
  }

  function evaluateSku(sku, cfg, targetMarginPct) {
    const cogs = sku.cost_rmb / cfg.fx_rmb_per_usd;
    const actualKg = Math.max(0, sku.weight_g) / 1000;
    const volKg = (Math.max(0, sku.length_cm) * Math.max(0, sku.width_cm) * Math.max(0, sku.height_cm)) / cfg.dim_divisor_cm;
    const chargeKg = Math.max(actualKg, volKg);
    const isDimTrap = volKg > actualKg * 1.15;
    const safeHeightCm = (sku.length_cm > 0 && sku.width_cm > 0)
      ? Math.max(0, Math.floor(((actualKg * cfg.dim_divisor_cm) / (sku.length_cm * sku.width_cm)) * 10 + 1e-9) / 10)
      : null;
    const dimFreightSaveUsd = volKg > actualKg
      ? Math.max(0, (volKg - actualKg) * cfg.freight_usd_per_kg)
      : 0;
    const freight = chargeKg * cfg.freight_usd_per_kg;
    const tariffPct = cfg.base_duty_pct + cfg.section301_tariff_pct;
    const tariff = cogs * (tariffPct / 100);
    const landed = cogs + freight + tariff + cfg.customs_clearance_usd;
    const price = Math.max(0.01, sku.sell_price_usd);
    const ret = price * (cfg.return_rate_pct / 100);
    const ad = price * (cfg.target_ad_acos_pct / 100);
    const targetMargin = Number.isFinite(targetMarginPct) ? targetMarginPct : 20;

    function ch(key, name, fee, ship, varRatePct, fixedExtra) {
      const preAd = price - landed - fee - ship - ret;
      const net = preAd - ad;
      const margin = (net / price) * 100;
      const beRoas = preAd > 0.01 ? (price / preAd).toFixed(2) + "x" : "无法保本";
      const verdict = margin >= 20 ? "GO" : (margin >= 10 ? "TUNE" : "KILL");
      const minPriceUsd = solveMinPriceUsd(landed, fixedExtra, varRatePct, cfg, targetMargin);
      const maxCostRmb = solveMaxCostRmb(price, freight, cfg.customs_clearance_usd, fixedExtra, varRatePct, cfg, targetMargin);
      return { key, name, fee, ship, ret, ad, net, margin, beRoas, verdict, minPriceUsd, maxCostRmb };
    }

    const channels = [
      ch(
        "amazon_fba",
        "Amazon FBA",
        price * cfg.amazon_referral_pct / 100,
        cfg.amazon_fba_fulfillment_usd + cfg.amazon_placement_and_storage_usd,
        cfg.amazon_referral_pct,
        cfg.amazon_fba_fulfillment_usd + cfg.amazon_placement_and_storage_usd
      ),
      ch(
        "tiktok_us",
        "TikTok Shop (US)",
        price * (cfg.tiktok_referral_pct + cfg.tiktok_affiliate_pct) / 100,
        cfg.tiktok_local_ship_usd,
        cfg.tiktok_referral_pct + cfg.tiktok_affiliate_pct,
        cfg.tiktok_local_ship_usd
      ),
      ch(
        "temu_semi",
        "Temu 半托管",
        price * cfg.temu_semi_commission_pct / 100,
        cfg.temu_local_ship_usd,
        cfg.temu_semi_commission_pct,
        cfg.temu_local_ship_usd
      ),
      ch(
        "shopify",
        "Shopify DTC",
        price * cfg.shopify_payment_pct / 100 + cfg.shopify_payment_fixed_usd,
        cfg.shopify_local_ship_usd,
        cfg.shopify_payment_pct,
        cfg.shopify_payment_fixed_usd + cfg.shopify_local_ship_usd
      ),
      ch(
        "etsy",
        "Etsy (含站外广告)",
        price * (cfg.etsy_referral_pct + cfg.etsy_payment_pct + cfg.etsy_offsite_ad_pct) / 100 + cfg.etsy_payment_fixed_usd,
        cfg.etsy_local_ship_usd,
        cfg.etsy_referral_pct + cfg.etsy_payment_pct + cfg.etsy_offsite_ad_pct,
        cfg.etsy_payment_fixed_usd + cfg.etsy_local_ship_usd
      )
    ];
    const best = channels.reduce((a, b) => (b.margin > a.margin ? b : a), channels[0]);
    return {
      sku_name: sku.sku_name || "SKU",
      costRmb: sku.cost_rmb,
      price, cogs, freight, tariff, clearance: cfg.customs_clearance_usd, landed,
      actualKg, volKg, chargeKg, isDimTrap, safeHeightCm, dimFreightSaveUsd,
      channels, best
    };
  }

  function evaluateOrderCashflow(sku, cfg, orderQty, channelMode) {
    const parsedQty = Number(orderQty);
    const qty = Number.isFinite(parsedQty) && parsedQty >= 1 ? Math.floor(parsedQty) : 300;
    const res = evaluateSku(sku, cfg);
    let ch = res.best;
    if (channelMode !== undefined && channelMode !== null && channelMode !== "" && channelMode !== "best") {
      const byKey = res.channels.find(c => c.key === channelMode);
      if (byKey) {
        ch = byKey;
      } else {
        const idx = parseInt(String(channelMode), 10);
        if (Number.isInteger(idx) && idx >= 0 && idx < res.channels.length) {
          ch = res.channels[idx];
        }
      }
    }

    const fx = cfg.fx_rmb_per_usd;
    const factoryCogsRmb = sku.cost_rmb * qty;
    const factoryCogsUsd = res.cogs * qty;
    const freightTotalUsd = res.freight * qty;
    const dutyClearanceTotalUsd = (res.tariff + res.clearance) * qty;
    const upfrontLandedCapitalUsd = res.landed * qty;
    const upfrontLandedCapitalRmb = upfrontLandedCapitalUsd * fx;
    const grossRevenueUsd = res.price * qty;
    const totalAdBudgetUsd = ch.ad * qty;
    const totalNetProfitUsd = ch.net * qty;
    const totalNetProfitRmb = totalNetProfitUsd * fx;
    const cashOnCashRoiPct = upfrontLandedCapitalUsd > 0
      ? (totalNetProfitUsd / upfrontLandedCapitalUsd) * 100
      : null;
    const unitContributionUsd = res.price - ch.fee - ch.ship - ch.ret - ch.ad;
    const rawBe = unitContributionUsd > 0.01
      ? Math.ceil(upfrontLandedCapitalUsd / unitContributionUsd - 1e-9)
      : null;
    const breakevenUnits = rawBe === null ? null : Math.max(0, rawBe);
    const breakevenSellthroughPct = breakevenUnits !== null
      ? (breakevenUnits / qty) * 100
      : null;
    const recoverable = breakevenUnits !== null && breakevenUnits <= qty;

    return {
      orderQty: qty,
      channelKey: ch.key,
      channelName: ch.name,
      verdict: ch.verdict,
      fx,
      unitLandedCostUsd: res.landed,
      unitNetProfitUsd: ch.net,
      unitContributionUsd,
      factoryCogsRmb,
      factoryCogsUsd,
      freightTotalUsd,
      dutyClearanceTotalUsd,
      upfrontLandedCapitalUsd,
      upfrontLandedCapitalRmb,
      grossRevenueUsd,
      totalAdBudgetUsd,
      totalNetProfitUsd,
      totalNetProfitRmb,
      cashOnCashRoiPct,
      breakevenUnits,
      breakevenSellthroughPct,
      recoverable
    };
  }

  function evaluatePromoAndAds(sku, cfg, promoDiscountPct, cvrPct, targetMarginPct) {
    const parsedDisc = Number(promoDiscountPct);
    const promoDiscount = Number.isFinite(parsedDisc) ? Math.min(90, Math.max(0, parsedDisc)) : 0;
    const parsedCvr = Number(cvrPct);
    const cvr = Number.isFinite(parsedCvr) ? Math.min(100, Math.max(0.1, parsedCvr)) : 10;
    const parsedTarget = Number(targetMarginPct);
    const targetMargin = Number.isFinite(parsedTarget) ? Math.min(95, Math.max(0, parsedTarget)) : 20;

    const cogs = sku.cost_rmb / cfg.fx_rmb_per_usd;
    const actualKg = Math.max(0, sku.weight_g) / 1000;
    const volKg = (Math.max(0, sku.length_cm) * Math.max(0, sku.width_cm) * Math.max(0, sku.height_cm)) / cfg.dim_divisor_cm;
    const chargeKg = Math.max(actualKg, volKg);
    const freight = chargeKg * cfg.freight_usd_per_kg;
    const tariffPct = cfg.base_duty_pct + cfg.section301_tariff_pct;
    const tariff = cogs * (tariffPct / 100);
    const landed = cogs + freight + tariff + cfg.customs_clearance_usd;

    const price = Math.max(0.01, sku.sell_price_usd);
    const promoPrice = price * (1 - promoDiscount / 100);
    const ret = promoPrice * (cfg.return_rate_pct / 100);
    const ad = promoPrice * (cfg.target_ad_acos_pct / 100);

    function promoChannel(key, name, varRatePct, fixedPay, ship) {
      const fee = promoPrice * (varRatePct / 100) + fixedPay;
      const fixedExtra = fixedPay + ship;
      const preAd = promoPrice - landed - fee - ship - ret;
      const net = preAd - ad;
      const margin = (net / promoPrice) * 100;
      const verdict = margin >= 20 ? "GO" : (margin >= 10 ? "TUNE" : "KILL");
      const beRoas = preAd > 0.01 ? promoPrice / preAd : null;
      const preAdMarginPct = (preAd / promoPrice) * 100;
      const breakevenAcosPct = preAd > 0.01 ? Math.round(preAdMarginPct * 10) / 10 : null;
      const rawTargetAcos = preAdMarginPct - targetMargin;
      const targetAcosPct = (preAd > 0.01 && rawTargetAcos > 0) ? Math.round(rawTargetAcos * 10) / 10 : null;
      const breakevenCpcUsd = preAd > 0.01 ? Math.round((preAd * cvr / 100) * 100) / 100 : null;
      const targetCpcUsd = targetAcosPct !== null
        ? Math.round((promoPrice * (rawTargetAcos / 100) * (cvr / 100)) * 100) / 100
        : null;

      const denom = 1 - (varRatePct + cfg.return_rate_pct + cfg.target_ad_acos_pct) / 100;
      let maxSafeDiscountPct = null;
      if (denom > 0.0001) {
        const baseNet = price * denom - (landed + fixedExtra);
        if (baseNet >= 0) {
          const rawMaxDisc = (baseNet / (price * denom)) * 100;
          maxSafeDiscountPct = Math.min(90, Math.max(0, Math.floor(rawMaxDisc * 10 + 1e-9) / 10));
        }
      }

      return {
        key,
        name,
        promoPriceUsd: promoPrice,
        preAdProfitUsd: preAd,
        netProfitUsd: net,
        netMarginPct: margin,
        verdict,
        breakevenRoas: beRoas,
        breakevenAcosPct,
        targetAcosPct,
        breakevenCpcUsd,
        targetCpcUsd,
        maxSafeDiscountPct
      };
    }

    const channels = [
      promoChannel(
        "amazon_fba",
        "Amazon FBA",
        cfg.amazon_referral_pct,
        0,
        cfg.amazon_fba_fulfillment_usd + cfg.amazon_placement_and_storage_usd
      ),
      promoChannel(
        "tiktok_us",
        "TikTok Shop (US)",
        cfg.tiktok_referral_pct + cfg.tiktok_affiliate_pct,
        0,
        cfg.tiktok_local_ship_usd
      ),
      promoChannel(
        "temu_semi",
        "Temu 半托管",
        cfg.temu_semi_commission_pct,
        0,
        cfg.temu_local_ship_usd
      ),
      promoChannel(
        "shopify",
        "Shopify DTC",
        cfg.shopify_payment_pct,
        cfg.shopify_payment_fixed_usd,
        cfg.shopify_local_ship_usd
      ),
      promoChannel(
        "etsy",
        "Etsy (含站外广告)",
        cfg.etsy_referral_pct + cfg.etsy_payment_pct + cfg.etsy_offsite_ad_pct,
        cfg.etsy_payment_fixed_usd,
        cfg.etsy_local_ship_usd
      )
    ];

    const best = channels.reduce((a, b) => (
      (b.netMarginPct > a.netMarginPct + 1e-9) ||
      (Math.abs(b.netMarginPct - a.netMarginPct) <= 1e-9 && b.netProfitUsd > a.netProfitUsd)
        ? b
        : a
    ), channels[0]);

    return {
      sku_name: sku.sku_name || "SKU",
      sellPriceUsd: price,
      promoDiscountPct: promoDiscount,
      promoPriceUsd: promoPrice,
      conversionRatePct: cvr,
      targetMarginPct: targetMargin,
      targetAdAcosPct: cfg.target_ad_acos_pct,
      landedCostUsd: landed,
      channels,
      best
    };
  }

  function stackShortestDim(lengthCm, widthCm, heightCm, packQty) {
    const dims = [Math.max(0, lengthCm), Math.max(0, widthCm), Math.max(0, heightCm)];
    if (packQty <= 1) return dims;
    let minIdx = -1;
    for (let i = 0; i < dims.length; i++) {
      if (dims[i] > 0 && (minIdx === -1 || dims[i] < dims[minIdx])) {
        minIdx = i;
      }
    }
    if (minIdx !== -1) {
      dims[minIdx] = dims[minIdx] * packQty;
    }
    return dims;
  }

  function evaluateMultipackBundles(sku, cfg, bundleDiscountPct, extraFulfillUsd, channelMode, targetMarginPct) {
    const parsedDisc = Number(bundleDiscountPct);
    const disc = Number.isFinite(parsedDisc) ? Math.min(60, Math.max(0, parsedDisc)) : 10;
    const parsedExtra = Number(extraFulfillUsd);
    const extraShip = Number.isFinite(parsedExtra) ? Math.max(0, parsedExtra) : 0.60;
    const parsedTarget = Number(targetMarginPct);
    const targetMargin = Number.isFinite(parsedTarget) ? Math.min(95, Math.max(0, parsedTarget)) : 20;

    const baseRes = evaluateSku(sku, cfg, targetMargin);
    let selCh = baseRes.best;
    if (channelMode !== undefined && channelMode !== null && channelMode !== "" && channelMode !== "best") {
      const byKey = baseRes.channels.find(c => c.key === channelMode);
      if (byKey) {
        selCh = byKey;
      } else {
        const idx = parseInt(String(channelMode), 10);
        if (Number.isInteger(idx) && idx >= 0 && idx < baseRes.channels.length) {
          selCh = baseRes.channels[idx];
        }
      }
    }

    const selKey = selCh.key;
    const selName = selCh.name;
    const baseMarginPct = selCh.margin;
    const basePrice = Math.max(0.01, sku.sell_price_usd);
    const baseCostRmb = Math.max(0, sku.cost_rmb);
    const baseWeightG = Math.max(0, sku.weight_g);
    const fx = cfg.fx_rmb_per_usd;
    const divisor = Math.max(1, cfg.dim_divisor_cm);
    const freightRate = cfg.freight_usd_per_kg;
    const totalTariffPct = cfg.base_duty_pct + cfg.section301_tariff_pct;
    const clearanceUsd = cfg.customs_clearance_usd;
    const retRatePct = cfg.return_rate_pct;
    const adAcosPct = cfg.target_ad_acos_pct;

    function channelFeeAndShip(chKey, packPrice, extraFulfill) {
      if (chKey === "amazon_fba") {
        return {
          fee: packPrice * (cfg.amazon_referral_pct / 100),
          ship: cfg.amazon_fba_fulfillment_usd + extraFulfill + cfg.amazon_placement_and_storage_usd
        };
      }
      if (chKey === "tiktok_us") {
        return {
          fee: packPrice * ((cfg.tiktok_referral_pct + cfg.tiktok_affiliate_pct) / 100),
          ship: cfg.tiktok_local_ship_usd + extraFulfill
        };
      }
      if (chKey === "temu_semi") {
        return {
          fee: packPrice * (cfg.temu_semi_commission_pct / 100),
          ship: cfg.temu_local_ship_usd + extraFulfill
        };
      }
      if (chKey === "shopify") {
        return {
          fee: packPrice * (cfg.shopify_payment_pct / 100) + cfg.shopify_payment_fixed_usd,
          ship: cfg.shopify_local_ship_usd + extraFulfill
        };
      }
      return {
        fee: packPrice * ((cfg.etsy_referral_pct + cfg.etsy_payment_pct + cfg.etsy_offsite_ad_pct) / 100) + cfg.etsy_payment_fixed_usd,
        ship: cfg.etsy_local_ship_usd + extraFulfill
      };
    }

    const packSizes = [1, 2, 3, 4];
    const bundles = packSizes.map(n => {
      const packCostRmb = baseCostRmb * n;
      const packWeightG = baseWeightG * n;
      const packPriceUsd = n === 1
        ? basePrice
        : Math.max(0.01, Math.round((basePrice * n * (1 - disc / 100)) * 100) / 100);
      const packDimsCm = stackShortestDim(sku.length_cm, sku.width_cm, sku.height_cm, n);
      const actualKg = packWeightG / 1000;
      const volKg = (packDimsCm[0] * packDimsCm[1] * packDimsCm[2]) / divisor;
      const chargeableKg = Math.max(actualKg, volKg);
      const isDimTrap = volKg > actualKg * 1.15;

      const cogsUsd = packCostRmb / fx;
      const freightUsd = chargeableKg * freightRate;
      const tariffUsd = cogsUsd * (totalTariffPct / 100);
      const landedCostUsd = cogsUsd + freightUsd + tariffUsd + clearanceUsd;

      const extraFulfill = (n - 1) * extraShip;
      const fees = channelFeeAndShip(selKey, packPriceUsd, extraFulfill);
      const retAllowance = packPriceUsd * (retRatePct / 100);
      const adSpend = packPriceUsd * (adAcosPct / 100);
      const preAdProfit = packPriceUsd - landedCostUsd - fees.fee - fees.ship - retAllowance;
      const netProfitUsd = preAdProfit - adSpend;
      const unitNetProfitUsd = netProfitUsd / n;
      const netMarginPct = (netProfitUsd / packPriceUsd) * 100;
      const marginDeltaPp = netMarginPct - baseMarginPct;
      const verdict = netMarginPct >= 20 ? "GO" : (netMarginPct >= 10 ? "TUNE" : "KILL");

      return {
        packQty: n,
        packCostRmb,
        packWeightG,
        packPriceUsd,
        packDimsCm,
        chargeableKg,
        isDimTrap,
        landedCostUsd,
        fulfillmentUsd: fees.ship,
        netProfitUsd,
        unitNetProfitUsd,
        netMarginPct,
        marginDeltaPp,
        verdict
      };
    });

    const best = bundles.reduce((a, b) => (
      (b.netMarginPct > a.netMarginPct + 1e-9) ||
      (Math.abs(b.netMarginPct - a.netMarginPct) <= 1e-9 && b.netProfitUsd > a.netProfitUsd)
        ? b
        : a
    ), bundles[0]);

    return {
      sku_name: sku.sku_name || "SKU",
      channelKey: selKey,
      channelName: selName,
      bundleDiscountPct: disc,
      extraFulfillmentUsdPerUnit: extraShip,
      targetMarginPct: targetMargin,
      baseMarginPct,
      bundles,
      bestPackQty: best.packQty,
      best
    };
  }

  function pillClass(v) {
    return v === "GO" ? "go" : (v === "TUNE" ? "tune" : "kill");
  }

  function nearestIndex(values, target) {
    let bestIdx = 0;
    let bestDiff = Math.abs(values[0] - target);
    for (let i = 1; i < values.length; i++) {
      const diff = Math.abs(values[i] - target);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function verdictPalette(verdict) {
    if (verdict === "GO") {
      return { bg: "var(--go-soft)", fg: "var(--go)", cls: "go" };
    }
    if (verdict === "TUNE") {
      return { bg: "var(--tune-soft)", fg: "var(--tune)", cls: "tune" };
    }
    return { bg: "var(--kill-soft)", fg: "var(--kill)", cls: "kill" };
  }

  function renderCostBreakdown(result) {
    const barEl = document.getElementById("breakdownBar");
    const legendEl = document.getElementById("breakdownLegend");
    const diagEl = document.getElementById("breakdownDiagnosis");
    if (!barEl || !legendEl || !diagEl || !result) return;

    const isEn = currentLang === "en";
    const sel = document.getElementById("breakdownChannel");
    const mode = sel ? sel.value : "best";
    const chIdx = mode === "best" ? -1 : parseInt(mode, 10);
    const ch = (chIdx >= 0 && result.channels[chIdx]) ? result.channels[chIdx] : result.best;
    const chName = localizeChannelName(ch.name);

    const badge = document.getElementById("breakdownChannelBadge");
    if (badge) {
      badge.className = "pill " + pillClass(ch.verdict);
      badge.textContent = (mode === "best" ? (isEn ? "Best: " : "最优：") : (isEn ? "Channel: " : "渠道：")) + chName + " · " + ch.verdict;
    }

    const price = Math.max(0.01, result.price);
    const costItems = isEn
      ? [
        { key: "cogs", label: "COGS", amount: Math.max(0, result.cogs), cls: "cb-seg-cogs", isTrap: false },
        { key: "freight", label: result.isDimTrap ? "Freight (⚠Dim)" : "Freight", amount: Math.max(0, result.freight), cls: result.isDimTrap ? "cb-seg-freight cb-trap" : "cb-seg-freight", isTrap: Boolean(result.isDimTrap) },
        { key: "tariff", label: "Duty & Clearance", amount: Math.max(0, result.tariff + result.clearance), cls: "cb-seg-tariff", isTrap: false },
        { key: "platform", label: "Platform & Ship", amount: Math.max(0, ch.fee + ch.ship), cls: "cb-seg-platform", isTrap: false },
        { key: "ret", label: "Returns", amount: Math.max(0, ch.ret), cls: "cb-seg-ret", isTrap: false },
        { key: "ad", label: "Ad Spend", amount: Math.max(0, ch.ad), cls: "cb-seg-ad", isTrap: false }
      ]
      : [
        { key: "cogs", label: "拿货 COGS", amount: Math.max(0, result.cogs), cls: "cb-seg-cogs", isTrap: false },
        { key: "freight", label: result.isDimTrap ? "头程运费(⚠抛重)" : "头程运费", amount: Math.max(0, result.freight), cls: result.isDimTrap ? "cb-seg-freight cb-trap" : "cb-seg-freight", isTrap: Boolean(result.isDimTrap) },
        { key: "tariff", label: "关税与清关", amount: Math.max(0, result.tariff + result.clearance), cls: "cb-seg-tariff", isTrap: false },
        { key: "platform", label: "平台佣金与尾程", amount: Math.max(0, ch.fee + ch.ship), cls: "cb-seg-platform", isTrap: false },
        { key: "ret", label: "退货预提", amount: Math.max(0, ch.ret), cls: "cb-seg-ret", isTrap: false },
        { key: "ad", label: "广告预算", amount: Math.max(0, ch.ad), cls: "cb-seg-ad", isTrap: false }
      ];

    const totalCost = costItems.reduce((acc, item) => acc + item.amount, 0);
    const costRatioPct = (totalCost / price) * 100;
    const isProfit = ch.net > 0;
    const netLabel = isEn ? "Net Profit" : "单件净利";
    const segments = isProfit
      ? costItems.concat([{ key: "net", label: netLabel, amount: ch.net, cls: "cb-seg-net", isTrap: false }])
      : costItems;
    const denom = isProfit ? price : (totalCost > 0 ? totalCost : 1);

    barEl.innerHTML = "";
    segments.forEach(seg => {
      const widthPct = Math.max(0, (seg.amount / denom) * 100);
      if (widthPct <= 0.01) return;
      const pricePct = (seg.amount / price) * 100;
      const segEl = document.createElement("div");
      segEl.className = "cb-seg " + seg.cls;
      segEl.style.width = widthPct.toFixed(2) + "%";
      segEl.title = isEn
        ? seg.label + ": $" + seg.amount.toFixed(2) + " (" + pricePct.toFixed(1) + "% of price)"
        : seg.label + "：$" + seg.amount.toFixed(2) + "（占售价 " + pricePct.toFixed(1) + "%）";
      if (widthPct >= 10) {
        segEl.textContent = pricePct.toFixed(0) + "%";
      }
      barEl.appendChild(segEl);
    });

    const deficitEl = document.getElementById("breakdownDeficit");
    if (deficitEl) {
      if (!isProfit) {
        const lossUsd = Math.abs(ch.net);
        deficitEl.className = "cb-deficit mono cb-show";
        deficitEl.textContent = isEn
          ? "⚠ Cost exceeds price! Total cost is " + costRatioPct.toFixed(1) + "% of price ($" + totalCost.toFixed(2) + " / $" + price.toFixed(2) + "), net loss $" + lossUsd.toFixed(2) + "/unit (bar normalized to 100% of total cost)"
          : "⚠ 成本超出售价！总成本占售价 " + costRatioPct.toFixed(1) + "%（$" + totalCost.toFixed(2) + " / $" + price.toFixed(2) + "），单件亏损 $" + lossUsd.toFixed(2) + "（条形图按总成本 100% 归一展示结构）";
      } else {
        deficitEl.className = "cb-deficit mono";
        deficitEl.textContent = "";
      }
    }

    legendEl.innerHTML = "";
    const legendItems = costItems.concat([
      isProfit
        ? { key: "net", label: netLabel, amount: ch.net, cls: "cb-seg-net", isTrap: false, isLoss: false }
        : { key: "loss", label: isEn ? "Net Loss" : "单件亏损", amount: Math.abs(ch.net), cls: "cb-seg-freight cb-trap", isTrap: true, isLoss: true }
    ]);
    legendItems.forEach(item => {
      const span = document.createElement("span");
      span.className = "cb-leg-item mono" + (item.isTrap ? " cb-leg-trap" : "");
      const dot = document.createElement("span");
      dot.className = "cb-dot " + item.cls;
      const txt = document.createElement("span");
      const pct = (item.amount / price) * 100;
      const prefix = item.isLoss ? "-$" : "$";
      txt.textContent = item.label + " " + prefix + item.amount.toFixed(2) + " (" + pct.toFixed(1) + "%)";
      span.appendChild(dot);
      span.appendChild(txt);
      legendEl.appendChild(span);
    });

    const topKiller = costItems.reduce((a, b) => (b.amount > a.amount ? b : a), costItems[0]);
    const topPct = (topKiller.amount / price) * 100;
    let diagMsg = "";
    if (isEn) {
      diagMsg = isProfit
        ? "Top cost driver (" + chName + "): " + topKiller.label + " takes " + topPct.toFixed(1) + "% of price ($" + topKiller.amount.toFixed(2) + "), leaving $" + ch.net.toFixed(2) + " net profit (" + ch.margin.toFixed(1) + "% margin)."
        : "Top margin killer (" + chName + "): " + topKiller.label + " consumes " + topPct.toFixed(1) + "% of price ($" + topKiller.amount.toFixed(2) + "); total cost reaches " + costRatioPct.toFixed(1) + "% of price, losing $" + Math.abs(ch.net).toFixed(2) + " per unit.";
      if (result.isDimTrap) {
        diagMsg += " ⚠ Dim-Weight Trap triggered (Vol " + result.volKg.toFixed(3) + "kg vs Actual " + result.actualKg.toFixed(3) + "kg). Compress box dimensions or switch to Matson Sea DDP to cut freight.";
      }
    } else {
      diagMsg = isProfit
        ? "头号成本项（" + chName + "）：「" + topKiller.label + "」占售价 " + topPct.toFixed(1) + "%（$" + topKiller.amount.toFixed(2) + "），当前单件净利 $" + ch.net.toFixed(2) + "（净利率 " + ch.margin.toFixed(1) + "%）。"
        : "头号亏钱坑（" + chName + "）：「" + topKiller.label + "」吞噬售价 " + topPct.toFixed(1) + "%（$" + topKiller.amount.toFixed(2) + "），总成本达售价 " + costRatioPct.toFixed(1) + "%，每卖 1 件亏损 $" + Math.abs(ch.net).toFixed(2) + "。";
      if (result.isDimTrap) {
        diagMsg += " ⚠ 触发抛重陷阱（体积重 " + result.volKg.toFixed(3) + "kg vs 实重 " + result.actualKg.toFixed(3) + "kg），建议压缩外箱尺寸或切至美森海派降低头程。";
      }
    }
    diagEl.className = "cb-diag cb-diag-" + pillClass(ch.verdict);
    diagEl.textContent = diagMsg;
  }

  const FBA_CM_PER_IN = 2.54;
  const FBA_G_PER_LB = 453.59237;
  const FBA_DIM_DIVISOR_IN = 139.0;
  const FBA_EPS = 1e-9;

  const FBA_SMALL_STANDARD_OZ_TIERS = [
    [2.0, 3.06],
    [4.0, 3.15],
    [6.0, 3.24],
    [8.0, 3.33],
    [10.0, 3.43],
    [12.0, 3.53],
    [14.0, 3.60],
    [16.0, 3.65]
  ];

  const FBA_LARGE_STANDARD_LB_TIERS = [
    [0.25, 3.68],
    [0.50, 3.90],
    [0.75, 4.15],
    [1.00, 4.55],
    [1.25, 4.99],
    [1.50, 5.37],
    [1.75, 5.52],
    [2.00, 5.77],
    [2.25, 5.87],
    [2.50, 6.05],
    [2.75, 6.21],
    [3.00, 6.62]
  ];

  function roundMoney(v) {
    return Math.round((v + Number.EPSILON) * 100) / 100;
  }

  function lookupFbaReferenceFee(tierKey, billableLb) {
    if (tierKey === "small_standard") {
      const oz = billableLb * 16.0;
      for (let i = 0; i < FBA_SMALL_STANDARD_OZ_TIERS.length; i++) {
        if (oz <= FBA_SMALL_STANDARD_OZ_TIERS[i][0] + FBA_EPS) {
          return FBA_SMALL_STANDARD_OZ_TIERS[i][1];
        }
      }
      return FBA_SMALL_STANDARD_OZ_TIERS[FBA_SMALL_STANDARD_OZ_TIERS.length - 1][1];
    }
    if (tierKey === "large_standard") {
      for (let i = 0; i < FBA_LARGE_STANDARD_LB_TIERS.length; i++) {
        if (billableLb <= FBA_LARGE_STANDARD_LB_TIERS[i][0] + FBA_EPS) {
          return FBA_LARGE_STANDARD_LB_TIERS[i][1];
        }
      }
      const extraQuarters = Math.max(0, Math.ceil((billableLb - 3.0) * 4.0 - FBA_EPS));
      return roundMoney(6.92 + 0.08 * extraQuarters);
    }
    if (tierKey === "large_bulky") {
      const extraLb = Math.max(0, Math.ceil(billableLb - 1.0 - FBA_EPS));
      return roundMoney(9.61 + 0.38 * extraLb);
    }
    if (billableLb <= 50.0 + FBA_EPS) {
      const extraLb = Math.max(0, Math.ceil(billableLb - 1.0 - FBA_EPS));
      return roundMoney(26.33 + 0.38 * extraLb);
    }
    if (billableLb <= 70.0 + FBA_EPS) {
      const extraLb = Math.max(0, Math.ceil(billableLb - 51.0 - FBA_EPS));
      return roundMoney(45.70 + 0.75 * extraLb);
    }
    if (billableLb <= 150.0 + FBA_EPS) {
      const extraLb = Math.max(0, Math.ceil(billableLb - 71.0 - FBA_EPS));
      return roundMoney(61.50 + 0.75 * extraLb);
    }
    const extraLb = Math.max(0, Math.ceil(billableLb - 151.0 - FBA_EPS));
    return roundMoney(194.95 + 0.19 * extraLb);
  }

  function estimateFbaSizeTier(sku, currentFbaFeeUsd) {
    const wG = Math.max(0, Number.isFinite(sku.weight_g) ? sku.weight_g : 0);
    const lCm = Math.max(0, Number.isFinite(sku.length_cm) ? sku.length_cm : 0);
    const wCm = Math.max(0, Number.isFinite(sku.width_cm) ? sku.width_cm : 0);
    const hCm = Math.max(0, Number.isFinite(sku.height_cm) ? sku.height_cm : 0);
    const curFee = Math.max(
      0,
      Number.isFinite(currentFbaFeeUsd) ? currentFbaFeeUsd : DEFAULTS.amazon_fba_fulfillment_usd
    );

    const dimsIn = [lCm / FBA_CM_PER_IN, wCm / FBA_CM_PER_IN, hCm / FBA_CM_PER_IN].sort((a, b) => b - a);
    const longestIn = dimsIn[0];
    const medianIn = dimsIn[1];
    const shortestIn = dimsIn[2];
    const lengthPlusGirthIn = longestIn + 2.0 * (medianIn + shortestIn);
    const actualLb = wG / FBA_G_PER_LB;
    const actualOz = actualLb * 16.0;
    const dimWeightLb = (longestIn * medianIn * shortestIn) / FBA_DIM_DIVISOR_IN;

    let tierKey = "extra_large";
    let tierLabel = "Extra-Large";
    let billableLb = Math.max(actualLb, dimWeightLb);
    let usesDimWeight = dimWeightLb > actualLb + FBA_EPS;
    const overflowReasons = [];

    if (
      longestIn <= 15.0 + FBA_EPS &&
      medianIn <= 12.0 + FBA_EPS &&
      shortestIn <= 0.75 + FBA_EPS &&
      actualLb <= 1.0 + FBA_EPS
    ) {
      tierKey = "small_standard";
      tierLabel = "Small Standard";
      billableLb = actualLb;
      usesDimWeight = false;
    } else if (
      longestIn <= 18.0 + FBA_EPS &&
      medianIn <= 14.0 + FBA_EPS &&
      shortestIn <= 8.0 + FBA_EPS &&
      actualLb <= 20.0 + FBA_EPS
    ) {
      tierKey = "large_standard";
      tierLabel = "Large Standard";
      billableLb = Math.max(actualLb, dimWeightLb);
      usesDimWeight = dimWeightLb > actualLb + FBA_EPS;
      if (longestIn > 15.0 + FBA_EPS) overflowReasons.push("longest_gt_15in");
      if (medianIn > 12.0 + FBA_EPS) overflowReasons.push("median_gt_12in");
      if (shortestIn > 0.75 + FBA_EPS) overflowReasons.push("shortest_gt_0.75in");
      if (actualLb > 1.0 + FBA_EPS) overflowReasons.push("weight_gt_1lb");
    } else if (
      longestIn <= 59.0 + FBA_EPS &&
      medianIn <= 33.0 + FBA_EPS &&
      shortestIn <= 33.0 + FBA_EPS &&
      lengthPlusGirthIn <= 130.0 + FBA_EPS &&
      actualLb <= 50.0 + FBA_EPS
    ) {
      tierKey = "large_bulky";
      tierLabel = "Large Bulky";
      billableLb = Math.max(actualLb, dimWeightLb);
      usesDimWeight = dimWeightLb > actualLb + FBA_EPS;
      if (longestIn > 18.0 + FBA_EPS) overflowReasons.push("longest_gt_18in");
      if (medianIn > 14.0 + FBA_EPS) overflowReasons.push("median_gt_14in");
      if (shortestIn > 8.0 + FBA_EPS) overflowReasons.push("shortest_gt_8in");
      if (actualLb > 20.0 + FBA_EPS) overflowReasons.push("weight_gt_20lb");
    } else {
      tierKey = "extra_large";
      tierLabel = "Extra-Large";
      billableLb = Math.max(actualLb, dimWeightLb);
      usesDimWeight = dimWeightLb > actualLb + FBA_EPS;
      if (longestIn > 59.0 + FBA_EPS) overflowReasons.push("longest_gt_59in");
      if (medianIn > 33.0 + FBA_EPS) overflowReasons.push("median_gt_33in");
      if (shortestIn > 33.0 + FBA_EPS) overflowReasons.push("shortest_gt_33in");
      if (lengthPlusGirthIn > 130.0 + FBA_EPS) overflowReasons.push("length_plus_girth_gt_130in");
      if (actualLb > 50.0 + FBA_EPS) overflowReasons.push("weight_gt_50lb");
    }

    const estFbaFeeUsd = roundMoney(lookupFbaReferenceFee(tierKey, billableLb));
    const feeDeltaUsd = roundMoney(estFbaFeeUsd - curFee);
    const isUnderestimated = (estFbaFeeUsd - curFee) > 0.50 + FBA_EPS;

    let downgradeHintZh = "";
    let downgradeHintEn = "";
    if (tierKey === "large_standard") {
      if (actualLb <= 1.0 + FBA_EPS) {
        const smallFee = roundMoney(lookupFbaReferenceFee("small_standard", actualLb));
        const saveUsd = Math.max(0, roundMoney(estFbaFeeUsd - smallFee));
        if (overflowReasons.length === 1 && overflowReasons[0] === "shortest_gt_0.75in") {
          downgradeHintZh = "将最短边压至 ≤1.9cm（0.75in）可降档为 Small Standard，参考履约费可降至 $" + smallFee.toFixed(2) + "（省 $" + saveUsd.toFixed(2) + "/件）。";
          downgradeHintEn = "Slim shortest side to ≤1.9cm (0.75in) to downgrade to Small Standard (est. $" + smallFee.toFixed(2) + ", save $" + saveUsd.toFixed(2) + "/unit).";
        } else {
          downgradeHintZh = "将包装尺寸压至 ≤38.1×30.4×1.9cm（15×12×0.75in）内可降档为 Small Standard，参考履约费可降至 $" + smallFee.toFixed(2) + "（省 $" + saveUsd.toFixed(2) + "/件）。";
          downgradeHintEn = "Compress box within ≤38.1×30.4×1.9cm (15×12×0.75in) to downgrade to Small Standard (est. $" + smallFee.toFixed(2) + ", save $" + saveUsd.toFixed(2) + "/unit).";
        }
      } else if (usesDimWeight) {
        const actualFee = roundMoney(lookupFbaReferenceFee("large_standard", actualLb));
        const saveUsd = Math.max(0, roundMoney(estFbaFeeUsd - actualFee));
        downgradeHintZh = "当前按 /139 美标体积重（" + dimWeightLb.toFixed(2) + " lb vs 实重 " + actualLb.toFixed(2) + " lb）计费，压缩包装体积接近实重后参考履约费可降至 $" + actualFee.toFixed(2) + "（省 $" + saveUsd.toFixed(2) + "/件）。";
        downgradeHintEn = "Billed by /139 dim weight (" + dimWeightLb.toFixed(2) + " lb vs actual " + actualLb.toFixed(2) + " lb); compressing box volume toward actual weight cuts est. fee to $" + actualFee.toFixed(2) + " (save $" + saveUsd.toFixed(2) + "/unit).";
      }
    } else if (tierKey === "large_bulky") {
      if (actualLb <= 20.0 + FBA_EPS) {
        const lsFee = roundMoney(lookupFbaReferenceFee("large_standard", actualLb));
        const saveUsd = Math.max(0, roundMoney(estFbaFeeUsd - lsFee));
        downgradeHintZh = "将包装尺寸压至 ≤45.7×35.5×20.3cm（18×14×8in）内可降档为 Large Standard，按实重参考履约费可降至 $" + lsFee.toFixed(2) + "（最高省 $" + saveUsd.toFixed(2) + "/件）。";
        downgradeHintEn = "Compress box within ≤45.7×35.5×20.3cm (18×14×8in) to downgrade to Large Standard (actual-wt est. $" + lsFee.toFixed(2) + ", save up to $" + saveUsd.toFixed(2) + "/unit).";
      } else if (usesDimWeight) {
        const actualFee = roundMoney(lookupFbaReferenceFee("large_bulky", actualLb));
        const saveUsd = Math.max(0, roundMoney(estFbaFeeUsd - actualFee));
        downgradeHintZh = "当前按 /139 美标体积重（" + dimWeightLb.toFixed(2) + " lb vs 实重 " + actualLb.toFixed(2) + " lb）计费，压缩外箱体积可降至 $" + actualFee.toFixed(2) + "（省 $" + saveUsd.toFixed(2) + "/件）。";
        downgradeHintEn = "Billed by /139 dim weight (" + dimWeightLb.toFixed(2) + " lb vs actual " + actualLb.toFixed(2) + " lb); compressing carton volume cuts est. fee to $" + actualFee.toFixed(2) + " (save $" + saveUsd.toFixed(2) + "/unit).";
      }
    } else if (tierKey === "extra_large") {
      if (actualLb <= 50.0 + FBA_EPS) {
        const lbFee = roundMoney(lookupFbaReferenceFee("large_bulky", actualLb));
        const saveUsd = Math.max(0, roundMoney(estFbaFeeUsd - lbFee));
        downgradeHintZh = "将外箱压至 ≤149.8×83.8×83.8cm（59×33×33in）且围长 ≤330.2cm（130in）可降档为 Large Bulky，按实重参考履约费可降至 $" + lbFee.toFixed(2) + "（最高省 $" + saveUsd.toFixed(2) + "/件）。";
        downgradeHintEn = "Compress carton within ≤149.8×83.8×83.8cm (59×33×33in) & L+Girth ≤330.2cm (130in) to downgrade to Large Bulky (actual-wt est. $" + lbFee.toFixed(2) + ", save up to $" + saveUsd.toFixed(2) + "/unit).";
      }
    }

    return {
      tierKey,
      tierLabel,
      longestIn: roundMoney(longestIn),
      medianIn: roundMoney(medianIn),
      shortestIn: roundMoney(shortestIn),
      lengthPlusGirthIn: roundMoney(lengthPlusGirthIn),
      actualLb: Math.round(actualLb * 10000) / 10000,
      actualOz: roundMoney(actualOz),
      dimWeightLb: Math.round(dimWeightLb * 10000) / 10000,
      billableLb: Math.round(billableLb * 10000) / 10000,
      usesDimWeight,
      estFbaFeeUsd,
      currentFbaFeeUsd: roundMoney(curFee),
      feeDeltaUsd,
      isUnderestimated,
      overflowReasons,
      downgradeHintZh,
      downgradeHintEn,
      asOf: "2026-11"
    };
  }

  function localizeFbaTier(tierKey) {
    if (tierKey === "small_standard") return t("fbaTierSmallStandard");
    if (tierKey === "large_standard") return t("fbaTierLargeStandard");
    if (tierKey === "large_bulky") return t("fbaTierLargeBulky");
    return t("fbaTierExtraLarge");
  }

  function ensureFbaSizeTierSection() {
    let sec = document.getElementById("fbaSizeTierSection");
    if (sec) return sec;
    sec = document.createElement("div");
    sec.id = "fbaSizeTierSection";
    sec.className = "cb-box";
    const negSec = document.getElementById("supplierNegSection");
    if (negSec && negSec.parentNode) {
      negSec.parentNode.insertBefore(sec, negSec);
      return sec;
    }
    const sensSec = document.getElementById("sensitivitySection");
    if (sensSec && sensSec.parentNode) {
      sensSec.parentNode.insertBefore(sec, sensSec);
      return sec;
    }
    const cb = document.getElementById("channelBody");
    const tblWrap = cb && typeof cb.closest === "function" ? cb.closest(".tbl-wrap") : null;
    if (tblWrap && tblWrap.parentNode) {
      tblWrap.parentNode.insertBefore(sec, tblWrap.nextSibling);
      return sec;
    }
    return null;
  }

  function renderFbaSizeTier(sku, cfg) {
    const sec = ensureFbaSizeTierSection();
    if (!sec) return;
    const isEn = currentLang === "en";
    const est = estimateFbaSizeTier(sku, cfg.amazon_fba_fulfillment_usd);
    sec.innerHTML = "";

    const head = document.createElement("div");
    head.className = "cb-head";
    const titleWrap = document.createElement("div");
    const h3 = document.createElement("h3");
    h3.className = "cb-title";
    h3.textContent = t("fbaTitle");
    const sub = document.createElement("div");
    sub.className = "sub";
    sub.textContent = t("fbaSub");
    titleWrap.appendChild(h3);
    titleWrap.appendChild(sub);

    const badge = document.createElement("span");
    const badgeCls = est.isUnderestimated
      ? "kill"
      : (est.tierKey === "small_standard" ? "go" : (est.tierKey === "large_standard" ? "tune" : "kill"));
    badge.className = "pill mono " + badgeCls;
    badge.textContent = est.tierLabel + " · $" + est.estFbaFeeUsd.toFixed(2);
    head.appendChild(titleWrap);
    head.appendChild(badge);
    sec.appendChild(head);

    const kpiRow = document.createElement("div");
    kpiRow.className = "kpi-row";
    kpiRow.style.margin = "10px 0";

    const basisSub = est.usesDimWeight
      ? (isEn ? "Billed by /139 dim weight" : "按 /139 美标体积重计费")
      : (isEn ? "Billed by actual weight" : "按实重计费");
    const deltaSign = est.feeDeltaUsd > 0 ? "+" : (est.feeDeltaUsd < 0 ? "-" : "");
    const deltaAbs = Math.abs(est.feeDeltaUsd).toFixed(2);
    const feeSub = Math.abs(est.feeDeltaUsd) <= 0.01
      ? (isEn ? "Aligned with #oAmzFba ($" + est.currentFbaFeeUsd.toFixed(2) + ")" : "与当前 FBA 参数 ($" + est.currentFbaFeeUsd.toFixed(2) + ") 一致")
      : (isEn
        ? "vs current $" + est.currentFbaFeeUsd.toFixed(2) + " (" + deltaSign + "$" + deltaAbs + ")"
        : "较当前参数 $" + est.currentFbaFeeUsd.toFixed(2) + "（" + deltaSign + "$" + deltaAbs + "）");

    const kpiDefs = [
      [t("fbaKpiTier"), localizeFbaTier(est.tierKey), basisSub],
      [
        t("fbaKpiDims"),
        est.longestIn.toFixed(2) + "×" + est.medianIn.toFixed(2) + "×" + est.shortestIn.toFixed(2) + " in",
        (isEn ? "L+Girth " : "围长 L+2(W+H) ") + est.lengthPlusGirthIn.toFixed(2) + " in"
      ],
      [
        t("fbaKpiWeight"),
        est.billableLb.toFixed(2) + " lb",
        (isEn ? "Actual " : "实重 ") + est.actualLb.toFixed(2) + " lb (" + est.actualOz.toFixed(1) + " oz) · /139 " + est.dimWeightLb.toFixed(2) + " lb"
      ],
      [t("fbaKpiFee"), "$" + est.estFbaFeeUsd.toFixed(2), feeSub]
    ];

    kpiDefs.forEach(([lbl, val, subTxt]) => {
      const div = document.createElement("div");
      div.className = "kpi";
      div.innerHTML = '<div class="sub"></div><div class="kpi-val mono"></div><div class="sub"></div>';
      div.children[0].textContent = lbl;
      div.children[1].textContent = val;
      div.children[2].textContent = subTxt;
      kpiRow.appendChild(div);
    });
    sec.appendChild(kpiRow);

    const diag = document.createElement("div");
    const diagTone = est.isUnderestimated ? "kill" : (Math.abs(est.feeDeltaUsd) > 0.01 ? "tune" : "go");
    diag.className = "cb-diag cb-diag-" + diagTone;
    diag.style.display = "flex";
    diag.style.flexWrap = "wrap";
    diag.style.alignItems = "center";
    diag.style.justifyContent = "space-between";
    diag.style.gap = "8px";

    const msgSpan = document.createElement("span");
    let msgText = "";
    if (est.isUnderestimated) {
      msgText = isEn
        ? "⚠ FBA fee underestimated by $" + est.feeDeltaUsd.toFixed(2) + "/unit (est. $" + est.estFbaFeeUsd.toFixed(2) + " vs current $" + est.currentFbaFeeUsd.toFixed(2) + ")."
        : "⚠ 当前 FBA 履约费可能低估 $" + est.feeDeltaUsd.toFixed(2) + "/件（参考 $" + est.estFbaFeeUsd.toFixed(2) + " vs 当前 $" + est.currentFbaFeeUsd.toFixed(2) + "）。";
    } else if (est.feeDeltaUsd < -0.50) {
      msgText = isEn
        ? "Current FBA fee ($" + est.currentFbaFeeUsd.toFixed(2) + ") is $" + Math.abs(est.feeDeltaUsd).toFixed(2) + " higher than tier estimate ($" + est.estFbaFeeUsd.toFixed(2) + ")."
        : "当前 FBA 履约费（$" + est.currentFbaFeeUsd.toFixed(2) + "）高于该分段参考值（$" + est.estFbaFeeUsd.toFixed(2) + "）约 $" + Math.abs(est.feeDeltaUsd).toFixed(2) + "/件。";
    } else {
      msgText = isEn
        ? "Current FBA fee ($" + est.currentFbaFeeUsd.toFixed(2) + ") is within $0.50 of the " + est.tierLabel + " estimate ($" + est.estFbaFeeUsd.toFixed(2) + ")."
        : "当前 FBA 履约费（$" + est.currentFbaFeeUsd.toFixed(2) + "）与 " + est.tierLabel + " 参考值（$" + est.estFbaFeeUsd.toFixed(2) + "）误差在 $0.50 以内。";
    }
    const hintText = isEn ? est.downgradeHintEn : est.downgradeHintZh;
    if (hintText) {
      msgText += " " + hintText;
    }
    msgSpan.textContent = msgText;
    diag.appendChild(msgSpan);

    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.id = "btnApplyFbaFee";
    applyBtn.className = "tm-apply no-print";
    applyBtn.textContent = t("fbaApplyFee") + " ($" + est.estFbaFeeUsd.toFixed(2) + ")";
    applyBtn.addEventListener("click", () => {
      const fbaInput = document.getElementById("oAmzFba");
      if (fbaInput) {
        fbaInput.value = est.estFbaFeeUsd.toFixed(2);
      }
      clearSelectedProfile();
      renderSingle();
      if (lastBatchRows.length > 0) {
        runBatch();
      }
    });
    diag.appendChild(applyBtn);
    sec.appendChild(diag);

    const note = document.createElement("div");
    note.className = "sub";
    note.style.marginTop = "6px";
    note.textContent = t("fbaDisclaimer");
    sec.appendChild(note);
  }

  function renderSupplierNegotiation(sku, cfg, result, targetMarginPct) {
    let sec = document.getElementById("supplierNegSection");
    if (!sec) {
      sec = document.createElement("div");
      sec.id = "supplierNegSection";
      sec.className = "cb-box";
      const sensSec = document.getElementById("sensitivitySection");
      if (sensSec && sensSec.parentNode) {
        sensSec.parentNode.insertBefore(sec, sensSec);
      } else {
        const cb = document.getElementById("channelBody");
        const tblWrap = cb && typeof cb.closest === "function" ? cb.closest(".tbl-wrap") : null;
        if (tblWrap && tblWrap.parentNode) {
          tblWrap.parentNode.insertBefore(sec, tblWrap.nextSibling);
        } else {
          return;
        }
      }
    }

    const isEn = currentLang === "en";
    sec.innerHTML = "";

    const head = document.createElement("div");
    head.className = "cb-head";
    const titleWrap = document.createElement("div");
    const h3 = document.createElement("h3");
    h3.className = "cb-title";
    h3.textContent = t("negTitle");
    const sub = document.createElement("div");
    sub.className = "sub";
    sub.textContent = t("negSub");
    titleWrap.appendChild(h3);
    titleWrap.appendChild(sub);

    const badge = document.createElement("span");
    badge.className = "pill mono";
    badge.textContent = isEn
      ? "Price $" + result.price.toFixed(2) + " · Target " + targetMarginPct.toFixed(0) + "% · Cost ¥" + sku.cost_rmb.toFixed(2)
      : "售价 $" + result.price.toFixed(2) + " · 目标净利率 " + targetMarginPct.toFixed(0) + "% · 当前拿货 ¥" + sku.cost_rmb.toFixed(2);
    head.appendChild(titleWrap);
    head.appendChild(badge);
    sec.appendChild(head);

    const tblWrap = document.createElement("div");
    tblWrap.className = "tbl-wrap";
    const tbl = document.createElement("table");
    const thead = document.createElement("thead");
    const headTr = document.createElement("tr");
    const colDefs = [
      [t("negThChannel"), ""],
      [t("negThMaxCost"), ""],
      [t("negThGap"), ""],
      [t("negThAction"), "no-print"]
    ];
    colDefs.forEach(([label, cls]) => {
      const th = document.createElement("th");
      if (cls) th.className = cls;
      th.textContent = label;
      headTr.appendChild(th);
    });
    thead.appendChild(headTr);
    tbl.appendChild(thead);

    const tbody = document.createElement("tbody");
    result.channels.forEach(c => {
      const tr = document.createElement("tr");
      const chName = localizeChannelName(c.name);

      const tdName = document.createElement("td");
      tdName.textContent = chName;
      tr.appendChild(tdName);

      const tdMax = document.createElement("td");
      tdMax.className = "mono";
      if (c.maxCostRmb === null) {
        const na = document.createElement("span");
        na.className = "tm-na";
        na.textContent = t("negUnreachable");
        tdMax.appendChild(na);
      } else {
        tdMax.textContent = "¥" + c.maxCostRmb.toFixed(2);
      }
      tr.appendChild(tdMax);

      const tdGap = document.createElement("td");
      const gapPill = document.createElement("span");
      if (c.maxCostRmb === null) {
        gapPill.className = "pill kill";
        gapPill.textContent = isEn ? "Unreachable" : "不可达";
      } else {
        const diff = c.maxCostRmb - sku.cost_rmb;
        if (diff >= -0.005) {
          const headroom = Math.max(0, diff);
          gapPill.className = "pill go mono";
          gapPill.textContent = isEn
            ? "Headroom +¥" + headroom.toFixed(2)
            : "有余量 +¥" + headroom.toFixed(2);
        } else {
          const cutRmb = sku.cost_rmb - c.maxCostRmb;
          const cutPct = sku.cost_rmb > 0 ? (cutRmb / sku.cost_rmb) * 100 : 0;
          gapPill.className = "pill " + (cutPct > 30 ? "kill" : "tune") + " mono";
          gapPill.textContent = "-¥" + cutRmb.toFixed(2) + " / -" + cutPct.toFixed(1) + "%";
        }
      }
      tdGap.appendChild(gapPill);
      tr.appendChild(tdGap);

      const tdAct = document.createElement("td");
      tdAct.className = "no-print";
      if (c.maxCostRmb !== null) {
        const applyBtn = document.createElement("button");
        applyBtn.type = "button";
        applyBtn.className = "tm-apply";
        applyBtn.textContent = t("negApply");
        applyBtn.title = isEn
          ? "Apply " + chName + " max 1688 cost ¥" + c.maxCostRmb.toFixed(2) + " to 1688 Factory Cost"
          : "将 " + chName + " 最高拿货价 ¥" + c.maxCostRmb.toFixed(2) + " 套用到 1688 拿货价";
        applyBtn.addEventListener("click", () => {
          const costInput = document.getElementById("fCostRmb");
          if (costInput) {
            costInput.value = c.maxCostRmb.toFixed(2);
          }
          renderSingle();
        });
        tdAct.appendChild(applyBtn);
      } else {
        tdAct.textContent = "—";
      }
      tr.appendChild(tdAct);

      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    tblWrap.appendChild(tbl);
    sec.appendChild(tblWrap);

    if (result.volKg > result.actualKg && result.safeHeightCm !== null) {
      const boxTip = document.createElement("div");
      boxTip.className = "cb-diag " + (result.isDimTrap ? "cb-diag-kill" : "cb-diag-tune");
      boxTip.style.display = "flex";
      boxTip.style.justifyContent = "space-between";
      boxTip.style.alignItems = "center";
      boxTip.style.gap = "10px";
      boxTip.style.flexWrap = "wrap";

      const tipText = document.createElement("div");
      tipText.className = "mono";
      if (result.safeHeightCm > 0) {
        tipText.textContent = isEn
          ? "Box Slimming (Avoid Dim-Weight): Vol " + result.volKg.toFixed(3) + "kg > Actual " + result.actualKg.toFixed(3) + "kg. Compress height from " + sku.height_cm + "cm to safe height " + result.safeHeightCm.toFixed(1) + "cm or less to save $" + result.dimFreightSaveUsd.toFixed(2) + "/unit on first-mile freight."
          : "外箱瘦身避抛重：当前体积重 " + result.volKg.toFixed(3) + "kg > 实重 " + result.actualKg.toFixed(3) + "kg。将包装高从 " + sku.height_cm + "cm 压至安全盒高 " + result.safeHeightCm.toFixed(1) + "cm 以下，可将体积重压至实重以下，单件立省头程运费 $" + result.dimFreightSaveUsd.toFixed(2) + "/件。";
        boxTip.appendChild(tipText);

        const heightBtn = document.createElement("button");
        heightBtn.type = "button";
        heightBtn.className = "tm-apply";
        heightBtn.dataset.applySafeHeight = "true";
        heightBtn.textContent = t("negApplyHeight");
        heightBtn.title = isEn
          ? "Apply safe height " + result.safeHeightCm.toFixed(1) + "cm to Box Height"
          : "将安全盒高 " + result.safeHeightCm.toFixed(1) + "cm 回填至包装高并重算";
        heightBtn.addEventListener("click", () => {
          const hInput = document.getElementById("fH");
          if (hInput && result.safeHeightCm > 0) {
            hInput.value = result.safeHeightCm.toFixed(1);
          }
          renderSingle();
        });
        boxTip.appendChild(heightBtn);
      } else {
        tipText.textContent = isEn
          ? "Box Slimming: Safe height cannot be applied (0.0cm). Enter a valid actual weight or reduce box length/width first."
          : "外箱瘦身避抛重：当前无法套用安全盒高（计算值为 0.0cm），请先填写有效实重或缩小包装长宽。";
        boxTip.appendChild(tipText);
      }
      sec.appendChild(boxTip);
    }
  }

  function renderSensitivityHeatmap(sku, cfg, baseResult) {
    const tb = document.getElementById("sensitivityBody");
    if (!tb) return;
    const isEn = currentLang === "en";
    const sel = document.getElementById("sensitivityChannel");
    const mode = sel ? sel.value : "best";
    const chIdx = mode === "best" ? -1 : parseInt(mode, 10);
    const badge = document.getElementById("sensitivityChannelBadge");
    if (badge) {
      const activeCh = (chIdx >= 0 && baseResult.channels[chIdx]) ? baseResult.channels[chIdx] : baseResult.best;
      badge.textContent = (mode === "best" ? (isEn ? "Best: " : "最优：") : (isEn ? "Channel: " : "渠道：")) + localizeChannelName(activeCh.name);
    }

    const activeTi = nearestIndex(SENSITIVITY_TARIFFS, cfg.section301_tariff_pct);
    const activeRi = nearestIndex(SENSITIVITY_RETURNS, cfg.return_rate_pct);
    tb.innerHTML = "";

    SENSITIVITY_TARIFFS.forEach((tariffPct, ti) => {
      const tr = document.createElement("tr");
      const th = document.createElement("th");
      th.className = "mono";
      th.textContent = "301 " + tariffPct + "%";
      tr.appendChild(th);

      SENSITIVITY_RETURNS.forEach((returnPct, ri) => {
        const cellCfg = Object.assign({}, cfg, {
          section301_tariff_pct: tariffPct,
          return_rate_pct: returnPct
        });
        const cellRes = evaluateSku(sku, cellCfg);
        const ch = (chIdx >= 0 && cellRes.channels[chIdx]) ? cellRes.channels[chIdx] : cellRes.best;
        const chName = localizeChannelName(ch.name);
        const pal = verdictPalette(ch.verdict);
        const isCurrent = ti === activeTi && ri === activeRi;

        const td = document.createElement("td");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "hm-btn " + pal.cls + (isCurrent ? " hm-active" : "");
        btn.style.background = pal.bg;
        btn.style.color = pal.fg;
        btn.dataset.tariff = String(tariffPct);
        btn.dataset.returnRate = String(returnPct);
        if (isCurrent) {
          btn.setAttribute("aria-current", "true");
        }
        btn.title = isEn
          ? "301 Tariff " + tariffPct + "% · Return " + returnPct + "% · " + chName + " · Net " + fmtMoney("$", ch.net, 2) + " (" + ch.margin.toFixed(1) + "% · " + ch.verdict + ") — Click to apply"
          : "301关税 " + tariffPct + "% · 退货率 " + returnPct + "% · " + chName + " · 净利 " + fmtMoney("$", ch.net, 2) + " (" + ch.margin.toFixed(1) + "% · " + ch.verdict + ") — 点击套用";

        const pctSpan = document.createElement("span");
        pctSpan.className = "hm-pct mono";
        pctSpan.textContent = ch.margin.toFixed(1) + "%";
        const tagSpan = document.createElement("span");
        tagSpan.className = "hm-tag";
        tagSpan.textContent = ch.verdict;
        btn.appendChild(pctSpan);
        btn.appendChild(tagSpan);

        btn.addEventListener("click", () => {
          const o301 = document.getElementById("o301");
          const oRet = document.getElementById("oRet");
          if (o301) o301.value = String(tariffPct);
          if (oRet) oRet.value = String(returnPct);
          clearSelectedProfile();
          renderSingle();
          if (lastBatchRows.length > 0) {
            runBatch();
          }
        });

        td.appendChild(btn);
        tr.appendChild(td);
      });

      tb.appendChild(tr);
    });
  }

  function fmtMoney(symbol, amount, decimals) {
    const digits = decimals === undefined ? 2 : decimals;
    const zeroThreshold = 0.5 * Math.pow(10, -digits);
    const normalized = Math.abs(amount) < zeroThreshold ? 0 : amount;
    const sign = normalized < 0 ? "-" : "";
    const absVal = Math.abs(normalized);
    return sign + symbol + absVal.toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
  }

  function ensurePromoAdsSection() {
    let sec = document.getElementById("promoAdsSection");
    if (sec) return sec;

    sec = document.createElement("div");
    sec.id = "promoAdsSection";
    sec.className = "cb-box";

    const cfSec = document.getElementById("orderCashflowSection");
    if (cfSec && cfSec.parentNode) {
      cfSec.parentNode.insertBefore(sec, cfSec);
    } else {
      const logSec = document.getElementById("logisticsCompareSection");
      if (logSec && logSec.parentNode) {
        logSec.parentNode.insertBefore(sec, logSec);
      } else {
        const sensSec = document.getElementById("sensitivitySection");
        if (sensSec && sensSec.parentNode) {
          sensSec.parentNode.insertBefore(sec, sensSec.nextSibling);
        } else {
          return null;
        }
      }
    }

    const head = document.createElement("div");
    head.className = "cb-head";

    const titleWrap = document.createElement("div");
    const h3 = document.createElement("h3");
    h3.className = "cb-title";
    h3.id = "promoAdsTitle";
    const sub = document.createElement("div");
    sub.className = "sub";
    sub.id = "promoAdsSub";
    titleWrap.appendChild(h3);
    titleWrap.appendChild(sub);

    const badge = document.createElement("span");
    badge.className = "pill mono";
    badge.id = "promoAdsBadge";
    head.appendChild(titleWrap);
    head.appendChild(badge);
    sec.appendChild(head);

    const bar = document.createElement("div");
    bar.className = "tm-bar";
    bar.style.marginTop = "4px";
    bar.style.gap = "12px";

    const discGroup = document.createElement("div");
    discGroup.className = "tm-group";
    const discLbl = document.createElement("label");
    discLbl.id = "promoDiscountLabel";
    discLbl.setAttribute("for", "fPromoDiscount");
    discLbl.style.fontSize = "13px";
    discLbl.style.fontWeight = "700";
    const discInput = document.createElement("input");
    discInput.id = "fPromoDiscount";
    discInput.className = "tm-input mono";
    discInput.type = "number";
    discInput.min = "0";
    discInput.max = "90";
    discInput.step = "1";
    discInput.value = "0";
    discInput.style.width = "72px";
    discInput.setAttribute("aria-label", "大促折扣百分比");
    discInput.addEventListener("input", renderSingle);
    discGroup.appendChild(discLbl);
    discGroup.appendChild(discInput);

    const discPresets = document.createElement("div");
    discPresets.className = "tm-group no-print";
    discPresets.setAttribute("role", "group");
    discPresets.setAttribute("aria-label", "大促折扣快捷档位");
    [0, 10, 15, 20, 30].forEach(d => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tm-preset mono" + (d === 0 ? " tm-active" : "");
      btn.dataset.promoDiscount = String(d);
      btn.textContent = d + "%";
      btn.addEventListener("click", () => {
        discInput.value = String(d);
        renderSingle();
      });
      discPresets.appendChild(btn);
    });

    const cvrGroup = document.createElement("div");
    cvrGroup.className = "tm-group";
    const cvrLbl = document.createElement("label");
    cvrLbl.id = "adCvrLabel";
    cvrLbl.setAttribute("for", "fAdCvr");
    cvrLbl.style.fontSize = "13px";
    cvrLbl.style.fontWeight = "700";
    const cvrInput = document.createElement("input");
    cvrInput.id = "fAdCvr";
    cvrInput.className = "tm-input mono";
    cvrInput.type = "number";
    cvrInput.min = "0.1";
    cvrInput.max = "100";
    cvrInput.step = "0.5";
    cvrInput.value = "10";
    cvrInput.style.width = "72px";
    cvrInput.setAttribute("aria-label", "广告转化率 CVR");
    cvrInput.addEventListener("input", renderSingle);
    cvrGroup.appendChild(cvrLbl);
    cvrGroup.appendChild(cvrInput);

    const cvrPresets = document.createElement("div");
    cvrPresets.className = "tm-group no-print";
    cvrPresets.setAttribute("role", "group");
    cvrPresets.setAttribute("aria-label", "广告转化率快捷档位");
    [5, 8, 10, 15].forEach(c => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tm-preset mono" + (c === 10 ? " tm-active" : "");
      btn.dataset.adCvr = String(c);
      btn.textContent = c + "%";
      btn.addEventListener("click", () => {
        cvrInput.value = String(c);
        renderSingle();
      });
      cvrPresets.appendChild(btn);
    });

    bar.appendChild(discGroup);
    bar.appendChild(discPresets);
    bar.appendChild(cvrGroup);
    bar.appendChild(cvrPresets);
    sec.appendChild(bar);

    const tblWrap = document.createElement("div");
    tblWrap.className = "tbl-wrap";
    tblWrap.style.marginTop = "10px";
    const tbl = document.createElement("table");
    const thead = document.createElement("thead");
    const headTr = document.createElement("tr");
    headTr.id = "promoAdsHeadRow";
    thead.appendChild(headTr);
    tbl.appendChild(thead);
    const tbody = document.createElement("tbody");
    tbody.id = "promoAdsBody";
    tbl.appendChild(tbody);
    tblWrap.appendChild(tbl);
    sec.appendChild(tblWrap);

    const diag = document.createElement("div");
    diag.className = "cb-diag";
    diag.id = "promoAdsDiag";
    diag.setAttribute("aria-live", "polite");
    sec.appendChild(diag);

    return sec;
  }

  function renderPromoAndAds(sku, cfg, targetMarginPct) {
    const sec = ensurePromoAdsSection();
    if (!sec) return;

    const isEn = currentLang === "en";
    const titleEl = document.getElementById("promoAdsTitle");
    const subEl = document.getElementById("promoAdsSub");
    const discLbl = document.getElementById("promoDiscountLabel");
    const cvrLbl = document.getElementById("adCvrLabel");
    if (titleEl) titleEl.textContent = t("paTitle");
    if (subEl) subEl.textContent = t("paSub");
    if (discLbl) discLbl.textContent = t("paDiscountLabel");
    if (cvrLbl) cvrLbl.textContent = t("paCvrLabel");

    const discInput = document.getElementById("fPromoDiscount");
    const rawDisc = discInput ? parseFloat(discInput.value) : 0;
    const promoDiscountPct = Number.isFinite(rawDisc) ? Math.min(90, Math.max(0, rawDisc)) : 0;

    const cvrInput = document.getElementById("fAdCvr");
    const rawCvr = cvrInput ? parseFloat(cvrInput.value) : 10;
    const cvrPct = Number.isFinite(rawCvr) ? Math.min(100, Math.max(0.1, rawCvr)) : 10;

    sec.querySelectorAll("[data-promo-discount]").forEach(btn => {
      const pVal = parseFloat(btn.dataset.promoDiscount);
      btn.classList.toggle("tm-active", Number.isFinite(pVal) && Math.abs(pVal - promoDiscountPct) < 1e-6);
    });
    sec.querySelectorAll("[data-ad-cvr]").forEach(btn => {
      const pVal = parseFloat(btn.dataset.adCvr);
      btn.classList.toggle("tm-active", Number.isFinite(pVal) && Math.abs(pVal - cvrPct) < 1e-6);
    });

    const pa = evaluatePromoAndAds(sku, cfg, promoDiscountPct, cvrPct, targetMarginPct);

    const badge = document.getElementById("promoAdsBadge");
    if (badge) {
      badge.className = "pill mono " + pillClass(pa.best.verdict);
      badge.textContent = isEn
        ? "Promo $" + pa.promoPriceUsd.toFixed(2) + " (-" + pa.promoDiscountPct.toFixed(1) + "%) · CVR " + pa.conversionRatePct.toFixed(1) + "% · Target " + pa.targetMarginPct.toFixed(0) + "%"
        : "折后 $" + pa.promoPriceUsd.toFixed(2) + " (-" + pa.promoDiscountPct.toFixed(1) + "%) · CVR " + pa.conversionRatePct.toFixed(1) + "% · 目标净利 " + pa.targetMarginPct.toFixed(0) + "%";
    }

    const headRow = document.getElementById("promoAdsHeadRow");
    if (headRow) {
      headRow.innerHTML = "";
      [
        t("paThChannel"),
        t("paThPromoPrice"),
        t("paThPromoMargin"),
        t("paThBeCpc"),
        t("paThTargetCpc"),
        t("paThMaxDiscount")
      ].forEach(label => {
        const th = document.createElement("th");
        th.textContent = label;
        headRow.appendChild(th);
      });
    }

    const tb = document.getElementById("promoAdsBody");
    if (tb) {
      tb.innerHTML = "";
      pa.channels.forEach(c => {
        const tr = document.createElement("tr");
        const chName = localizeChannelName(c.name);

        const tdName = document.createElement("td");
        tdName.textContent = chName;
        tr.appendChild(tdName);

        const tdPrice = document.createElement("td");
        tdPrice.className = "mono";
        tdPrice.textContent = "$" + c.promoPriceUsd.toFixed(2);
        tr.appendChild(tdPrice);

        const tdMargin = document.createElement("td");
        tdMargin.className = "mono";
        const marginWrap = document.createElement("span");
        marginWrap.className = "tm-cell";
        const netTxt = document.createElement("span");
        netTxt.textContent = fmtMoney("$", c.netProfitUsd, 2) + " (" + c.netMarginPct.toFixed(1) + "%)";
        const vPill = document.createElement("span");
        vPill.className = "pill " + pillClass(c.verdict);
        vPill.textContent = c.verdict;
        marginWrap.appendChild(netTxt);
        marginWrap.appendChild(vPill);
        tdMargin.appendChild(marginWrap);
        tr.appendChild(tdMargin);

        const tdBe = document.createElement("td");
        tdBe.className = "mono";
        if (c.breakevenAcosPct !== null && c.breakevenCpcUsd !== null) {
          tdBe.textContent = c.breakevenAcosPct.toFixed(1) + "% / $" + c.breakevenCpcUsd.toFixed(2);
        } else {
          const na = document.createElement("span");
          na.className = "tm-na";
          na.textContent = t("paNoBreakeven");
          tdBe.appendChild(na);
        }
        tr.appendChild(tdBe);

        const tdTarget = document.createElement("td");
        tdTarget.className = "mono";
        if (c.targetAcosPct !== null && c.targetCpcUsd !== null) {
          tdTarget.textContent = c.targetAcosPct.toFixed(1) + "% / $" + c.targetCpcUsd.toFixed(2);
        } else {
          const na = document.createElement("span");
          na.className = "tm-na";
          na.textContent = t("paTargetUnreachable");
          tdTarget.appendChild(na);
        }
        tr.appendChild(tdTarget);

        const tdMaxDisc = document.createElement("td");
        tdMaxDisc.className = "mono";
        if (c.maxSafeDiscountPct !== null) {
          const dPill = document.createElement("span");
          const dCls = c.maxSafeDiscountPct >= 20 ? "go" : (c.maxSafeDiscountPct >= 10 ? "tune" : "kill");
          dPill.className = "pill " + dCls + " mono";
          dPill.textContent = c.maxSafeDiscountPct.toFixed(1) + "%";
          tdMaxDisc.appendChild(dPill);
        } else {
          const na = document.createElement("span");
          na.className = "tm-na";
          na.textContent = t("paAlreadyLoss");
          tdMaxDisc.appendChild(na);
        }
        tr.appendChild(tdMaxDisc);

        tb.appendChild(tr);
      });
    }

    const diag = document.getElementById("promoAdsDiag");
    if (diag) {
      const best = pa.best;
      const bestName = localizeChannelName(best.name);
      const anySafeDiscount = pa.channels.some(c => c.maxSafeDiscountPct !== null);
      if (!anySafeDiscount) {
        diag.className = "cb-diag cb-diag-kill";
        diag.textContent = isEn
          ? "⚠ High Risk: All 5 channels lose money even at full price ($" + pa.sellPriceUsd.toFixed(2) + ") under current rates & " + pa.targetAdAcosPct.toFixed(1) + "% ACoS. Do not run promo discounts before cutting landed cost or raising retail price."
          : "⚠ 高危预警：当前费率与 " + pa.targetAdAcosPct.toFixed(1) + "% 计划 ACoS 下，5 平台在原价（$" + pa.sellPriceUsd.toFixed(2) + "）即全部亏损，严禁开启大促折扣，请先压降落地成本或提价。";
      } else if (best.netProfitUsd < 0) {
        diag.className = "cb-diag cb-diag-kill";
        const safeStr = best.maxSafeDiscountPct !== null ? best.maxSafeDiscountPct.toFixed(1) + "%" : "0.0%";
        diag.textContent = isEn
          ? "⚠ Promo Loss Alert (" + bestName + "): At -" + pa.promoDiscountPct.toFixed(1) + "% ($" + pa.promoPriceUsd.toFixed(2) + "), net profit drops to " + fmtMoney("$", best.netProfitUsd, 2) + " (" + best.netMarginPct.toFixed(1) + "%). Keep promo discount at or below " + safeStr + " to stay zero-loss."
          : "⚠ 大促击穿防线（" + bestName + "）：当前 -" + pa.promoDiscountPct.toFixed(1) + "% 折后价 $" + pa.promoPriceUsd.toFixed(2) + " 单件净利为 " + fmtMoney("$", best.netProfitUsd, 2) + "（净利率 " + best.netMarginPct.toFixed(1) + "%），已超零亏损极限折扣 " + safeStr + "，建议回调折扣力度或压低广告出价。";
      } else {
        diag.className = "cb-diag cb-diag-" + pillClass(best.verdict);
        const beCpcTxt = best.breakevenCpcUsd !== null ? "$" + best.breakevenCpcUsd.toFixed(2) : t("paNoBreakeven");
        const tgtCpcTxt = best.targetCpcUsd !== null ? "$" + best.targetCpcUsd.toFixed(2) : t("paTargetUnreachable");
        const safeTxt = best.maxSafeDiscountPct !== null ? best.maxSafeDiscountPct.toFixed(1) + "%" : t("paAlreadyLoss");
        diag.textContent = isEn
          ? "Best Defense (" + bestName + "): Promo net " + fmtMoney("$", best.netProfitUsd, 2) + " (" + best.netMarginPct.toFixed(1) + "% · " + best.verdict + "). At " + pa.conversionRatePct.toFixed(1) + "% CVR, max breakeven CPC is " + beCpcTxt + ", target safe CPC is " + tgtCpcTxt + ", and full-price zero-loss max discount is " + safeTxt + "."
          : "最优防线（" + bestName + "）：折后单件净利 " + fmtMoney("$", best.netProfitUsd, 2) + "（净利率 " + best.netMarginPct.toFixed(1) + "% · " + best.verdict + "）；按 " + pa.conversionRatePct.toFixed(1) + "% 转化率测算，最高保本 CPC 为 " + beCpcTxt + "，达标安全 CPC 为 " + tgtCpcTxt + "，原价零亏损极限折扣为 " + safeTxt + "。";
      }
    }
  }

  function ensureOrderCashflowSection() {
    let sec = document.getElementById("orderCashflowSection");
    if (sec) return sec;

    sec = document.createElement("div");
    sec.id = "orderCashflowSection";
    sec.className = "cb-box";

    const logSec = document.getElementById("logisticsCompareSection");
    if (logSec && logSec.parentNode) {
      logSec.parentNode.insertBefore(sec, logSec);
    } else {
      const sensSec = document.getElementById("sensitivitySection");
      if (sensSec && sensSec.parentNode) {
        sensSec.parentNode.insertBefore(sec, sensSec.nextSibling);
      } else {
        return null;
      }
    }

    const head = document.createElement("div");
    head.className = "cb-head";

    const titleWrap = document.createElement("div");
    const h3 = document.createElement("h3");
    h3.className = "cb-title";
    h3.id = "orderCashflowTitle";
    const sub = document.createElement("div");
    sub.className = "sub";
    sub.id = "orderCashflowSub";
    titleWrap.appendChild(h3);
    titleWrap.appendChild(sub);

    const controls = document.createElement("div");
    controls.className = "cb-controls";
    const badge = document.createElement("span");
    badge.className = "pill";
    badge.id = "orderCashflowChannelBadge";
    const sel = document.createElement("select");
    sel.id = "orderCashflowChannel";
    sel.className = "hm-select";
    sel.setAttribute("aria-label", "首批备货资金测算渠道切换");
    const chOpts = [
      ["best", t("optBestChannel")],
      ["amazon_fba", "Amazon FBA"],
      ["tiktok_us", "TikTok Shop (US)"],
      ["temu_semi", t("chTemu")],
      ["shopify", "Shopify DTC"],
      ["etsy", t("chEtsy")]
    ];
    chOpts.forEach(([val, lbl]) => {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = lbl;
      if (val === "best") opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener("change", renderSingle);
    controls.appendChild(badge);
    controls.appendChild(sel);

    head.appendChild(titleWrap);
    head.appendChild(controls);
    sec.appendChild(head);

    const bar = document.createElement("div");
    bar.className = "tm-bar";
    bar.style.marginTop = "4px";

    const qtyGroup = document.createElement("div");
    qtyGroup.className = "tm-group";
    const qtyLbl = document.createElement("label");
    qtyLbl.id = "orderCashflowQtyLabel";
    qtyLbl.setAttribute("for", "fOrderQty");
    qtyLbl.style.fontSize = "13px";
    qtyLbl.style.fontWeight = "700";
    const qtyInput = document.createElement("input");
    qtyInput.id = "fOrderQty";
    qtyInput.className = "tm-input mono";
    qtyInput.type = "number";
    qtyInput.min = "1";
    qtyInput.step = "1";
    qtyInput.value = "300";
    qtyInput.style.width = "92px";
    qtyInput.setAttribute("aria-label", "首批备货件数 MOQ");
    qtyInput.addEventListener("input", renderSingle);
    qtyGroup.appendChild(qtyLbl);
    qtyGroup.appendChild(qtyInput);

    const presetGroup = document.createElement("div");
    presetGroup.className = "tm-group no-print";
    presetGroup.setAttribute("role", "group");
    presetGroup.setAttribute("aria-label", "首批备货 MOQ 快捷档位");
    [100, 300, 500, 1000].forEach(q => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tm-preset mono" + (q === 300 ? " tm-active" : "");
      btn.dataset.orderQty = String(q);
      btn.textContent = String(q);
      btn.addEventListener("click", () => {
        qtyInput.value = String(q);
        renderSingle();
      });
      presetGroup.appendChild(btn);
    });

    bar.appendChild(qtyGroup);
    bar.appendChild(presetGroup);
    sec.appendChild(bar);

    const kpiRow = document.createElement("div");
    kpiRow.className = "kpi-row";
    kpiRow.id = "orderCashflowKpis";
    kpiRow.style.margin = "10px 0";
    sec.appendChild(kpiRow);

    const progWrap = document.createElement("div");
    progWrap.id = "orderCashflowProgress";
    const progBar = document.createElement("div");
    progBar.className = "cb-bar";
    progBar.id = "orderCashflowBar";
    progBar.setAttribute("role", "img");
    const progDiag = document.createElement("div");
    progDiag.className = "cb-diag";
    progDiag.id = "orderCashflowDiag";
    progDiag.setAttribute("aria-live", "polite");
    progWrap.appendChild(progBar);
    progWrap.appendChild(progDiag);
    sec.appendChild(progWrap);

    return sec;
  }

  function renderOrderCashflow(sku, cfg, result) {
    const sec = ensureOrderCashflowSection();
    if (!sec || !result) return;

    const isEn = currentLang === "en";
    const titleEl = document.getElementById("orderCashflowTitle");
    const subEl = document.getElementById("orderCashflowSub");
    const qtyLbl = document.getElementById("orderCashflowQtyLabel");
    if (titleEl) titleEl.textContent = t("cfTitle");
    if (subEl) subEl.textContent = t("cfSub");
    if (qtyLbl) qtyLbl.textContent = t("cfQtyLabel");

    const sel = document.getElementById("orderCashflowChannel");
    if (sel) {
      Array.from(sel.options).forEach(opt => {
        if (opt.value === "best") opt.textContent = t("optBestChannel");
        else if (opt.value === "temu_semi") opt.textContent = t("chTemu");
        else if (opt.value === "etsy") opt.textContent = t("chEtsy");
      });
    }

    const qtyInput = document.getElementById("fOrderQty");
    const rawQty = qtyInput ? parseFloat(qtyInput.value) : 300;
    const orderQty = Number.isFinite(rawQty) && rawQty >= 1 ? Math.floor(rawQty) : 300;
    sec.querySelectorAll("[data-order-qty]").forEach(btn => {
      const pVal = parseInt(btn.dataset.orderQty, 10);
      btn.classList.toggle("tm-active", pVal === orderQty);
    });

    const channelMode = sel ? sel.value : "best";
    const cf = evaluateOrderCashflow(sku, cfg, orderQty, channelMode);
    const chName = localizeChannelName(cf.channelName);

    const badge = document.getElementById("orderCashflowChannelBadge");
    if (badge) {
      badge.className = "pill " + pillClass(cf.verdict);
      badge.textContent = (channelMode === "best" ? (isEn ? "Best: " : "最优：") : (isEn ? "Channel: " : "渠道：")) + chName + " · MOQ " + cf.orderQty;
    }

    const kpiRow = document.getElementById("orderCashflowKpis");
    if (kpiRow) {
      kpiRow.innerHTML = "";
      let beMain = t("cfUnrecoverable");
      let beSub = "";
      if (cf.recoverable && cf.breakevenUnits !== null) {
        beMain = cf.breakevenUnits + " " + t("cfUnitSuffix");
        beSub = isEn
          ? "Sell-through " + cf.breakevenSellthroughPct.toFixed(1) + "% · Contrib " + fmtMoney("$", cf.unitContributionUsd, 2) + "/u"
          : "保本动销率 " + cf.breakevenSellthroughPct.toFixed(1) + "% · 单件贡献 " + fmtMoney("$", cf.unitContributionUsd, 2);
      } else if (cf.breakevenUnits !== null) {
        beMain = isEn
          ? "Need " + cf.breakevenUnits + " (>MOQ)"
          : "需 " + cf.breakevenUnits + " 件 (>MOQ)";
        beSub = isEn
          ? "Exceeds " + cf.orderQty + " MOQ (" + cf.breakevenSellthroughPct.toFixed(1) + "%) · Unrecoverable"
          : "超过首批 " + cf.orderQty + " 件（" + cf.breakevenSellthroughPct.toFixed(1) + "%）· 无法回本";
      } else {
        beSub = isEn
          ? "Unit contrib " + fmtMoney("$", cf.unitContributionUsd, 2) + " (≤ $0.01)"
          : "单件现金贡献 " + fmtMoney("$", cf.unitContributionUsd, 2) + "（≤ $0.01）";
      }

      const capSub = isEn
        ? fmtMoney("¥", cf.upfrontLandedCapitalRmb, 0) + " · COGS " + fmtMoney("$", cf.factoryCogsUsd, 0) + " + Freight " + fmtMoney("$", cf.freightTotalUsd, 0) + " + Duty/Clr " + fmtMoney("$", cf.dutyClearanceTotalUsd, 0)
        : fmtMoney("¥", cf.upfrontLandedCapitalRmb, 0) + " · 货 " + fmtMoney("$", cf.factoryCogsUsd, 0) + " + 运 " + fmtMoney("$", cf.freightTotalUsd, 0) + " + 税清 " + fmtMoney("$", cf.dutyClearanceTotalUsd, 0);

      const netSub = isEn
        ? fmtMoney("¥", cf.totalNetProfitRmb, 0) + " · Rev " + fmtMoney("$", cf.grossRevenueUsd, 0) + " · Ads " + fmtMoney("$", cf.totalAdBudgetUsd, 0)
        : fmtMoney("¥", cf.totalNetProfitRmb, 0) + " · 营收 " + fmtMoney("$", cf.grossRevenueUsd, 0) + " · 广告 " + fmtMoney("$", cf.totalAdBudgetUsd, 0);

      const roiMain = cf.cashOnCashRoiPct !== null ? cf.cashOnCashRoiPct.toFixed(1) + "%" : "N/A";
      const remUnits = cf.recoverable && cf.breakevenUnits !== null ? Math.max(0, cf.orderQty - cf.breakevenUnits) : 0;
      const roiSub = cf.recoverable
        ? (isEn
          ? "Remaining " + remUnits + " units are pure profit"
          : "回本后剩余 " + remUnits + " 件为纯利空间")
        : (isEn
          ? "Cannot recover upfront capital on this batch"
          : "首批完售仍无法收回落地压货资金");

      const cards = [
        [t("cfKpiCapital"), fmtMoney("$", cf.upfrontLandedCapitalUsd, 2), capSub, ""],
        [t("cfKpiBreakeven"), beMain, beSub, cf.recoverable ? "" : "var(--kill)"],
        [t("cfKpiNetProfit"), fmtMoney("$", cf.totalNetProfitUsd, 2), netSub, cf.totalNetProfitUsd >= 0 ? "var(--go)" : "var(--kill)"],
        [t("cfKpiRoi"), roiMain, roiSub, cf.cashOnCashRoiPct !== null && cf.cashOnCashRoiPct < 0 ? "var(--kill)" : ""]
      ];

      cards.forEach(([lbl, val, subTxt, valColor]) => {
        const div = document.createElement("div");
        div.className = "kpi";
        div.style.background = "var(--bg)";
        div.style.border = "1px solid var(--border)";
        const lEl = document.createElement("div");
        lEl.className = "sub";
        lEl.textContent = lbl;
        const vEl = document.createElement("div");
        vEl.className = "kpi-val mono";
        if (valColor) vEl.style.color = valColor;
        vEl.textContent = val;
        const sEl = document.createElement("div");
        sEl.className = "sub";
        sEl.textContent = subTxt;
        div.appendChild(lEl);
        div.appendChild(vEl);
        div.appendChild(sEl);
        kpiRow.appendChild(div);
      });
    }

    const progBar = document.getElementById("orderCashflowBar");
    const progDiag = document.getElementById("orderCashflowDiag");
    if (progBar && progDiag) {
      progBar.innerHTML = "";
      if (cf.recoverable && cf.breakevenUnits !== null && cf.breakevenSellthroughPct !== null) {
        const bePct = Math.min(100, Math.max(0, cf.breakevenSellthroughPct));
        const remPct = Math.max(0, 100 - bePct);
        const remUnits = Math.max(0, cf.orderQty - cf.breakevenUnits);

        if (bePct > 0.01) {
          const beSeg = document.createElement("div");
          beSeg.className = "cb-seg";
          beSeg.style.width = bePct.toFixed(2) + "%";
          beSeg.style.background = bePct > 80 ? "#D97706" : "var(--accent)";
          if (bePct >= 14) {
            beSeg.textContent = (isEn ? "Breakeven " : "回本 ") + bePct.toFixed(1) + "%";
          }
          progBar.appendChild(beSeg);
        }
        if (remPct > 0.01) {
          const profSeg = document.createElement("div");
          profSeg.className = "cb-seg cb-seg-net";
          profSeg.style.width = remPct.toFixed(2) + "%";
          if (remPct >= 14) {
            profSeg.textContent = (isEn ? "Profit " : "纯利 ") + remPct.toFixed(1) + "%";
          }
          progBar.appendChild(profSeg);
        }
        progBar.setAttribute(
          "aria-label",
          isEn
            ? "Breakeven sell-through " + bePct.toFixed(1) + "%"
            : "回本动销进度 " + bePct.toFixed(1) + "%"
        );

        progDiag.className = "cb-diag " + (bePct <= 70 ? "cb-diag-go" : "cb-diag-tune");
        progDiag.textContent = isEn
          ? "MOQ " + cf.orderQty + " (" + chName + "): Sell " + cf.breakevenUnits + " units (" + bePct.toFixed(1) + "% sell-through) to recover 100% of " + fmtMoney("$", cf.upfrontLandedCapitalUsd, 2) + " upfront landed capital. The remaining " + remUnits + " units generate " + fmtMoney("$", cf.totalNetProfitUsd, 2) + " net profit."
          : "首批备货 " + cf.orderQty + " 件（" + chName + "）：售出 " + cf.breakevenUnits + " 件（动销率 " + bePct.toFixed(1) + "%）即可收回全部 " + fmtMoney("$", cf.upfrontLandedCapitalUsd, 2) + "（" + fmtMoney("¥", cf.upfrontLandedCapitalRmb, 0) + "）压货本金，剩余 " + remUnits + " 件贡献 " + fmtMoney("$", cf.totalNetProfitUsd, 2) + " 纯利。";
      } else {
        const warnSeg = document.createElement("div");
        warnSeg.className = "cb-seg cb-seg-freight cb-trap";
        warnSeg.style.width = "100%";
        warnSeg.textContent = isEn
          ? "⚠ Unrecoverable Capital Risk"
          : "⚠ 亏损警示：首批资金无法回本";
        progBar.appendChild(warnSeg);
        progBar.setAttribute(
          "aria-label",
          isEn ? "Unrecoverable upfront capital warning" : "首批资金无法回本红色警示"
        );

        progDiag.className = "cb-diag cb-diag-kill";
        progDiag.textContent = isEn
          ? "⚠ Capital Warning (" + chName + "): Upfront landed capital is " + fmtMoney("$", cf.upfrontLandedCapitalUsd, 2) + " (" + fmtMoney("¥", cf.upfrontLandedCapitalRmb, 0) + "), but full sell-through of " + cf.orderQty + " units loses " + fmtMoney("$", Math.abs(cf.totalNetProfitUsd), 2) + ". Lower freight/COGS or raise price before placing MOQ."
          : "⚠ 资金回本警示（" + chName + "）：首批压货本金 " + fmtMoney("$", cf.upfrontLandedCapitalUsd, 2) + "（" + fmtMoney("¥", cf.upfrontLandedCapitalRmb, 0) + "），按当前售价与费率完售 " + cf.orderQty + " 件仍亏损 " + fmtMoney("$", Math.abs(cf.totalNetProfitUsd), 2) + "，无法收回本金！建议先压缩头程/拿货价或提价再下单。";
      }
    }
  }

  function ensureMultipackSection() {
    let sec = document.getElementById("multipackSection");
    if (sec) return sec;

    sec = document.createElement("div");
    sec.id = "multipackSection";
    sec.className = "cb-box";

    const logSec = document.getElementById("logisticsCompareSection");
    if (logSec && logSec.parentNode) {
      logSec.parentNode.insertBefore(sec, logSec);
    } else {
      const cfSec = document.getElementById("orderCashflowSection");
      if (cfSec && cfSec.parentNode) {
        cfSec.parentNode.insertBefore(sec, cfSec.nextSibling);
      } else {
        return null;
      }
    }

    const head = document.createElement("div");
    head.className = "cb-head";

    const titleWrap = document.createElement("div");
    const h3 = document.createElement("h3");
    h3.className = "cb-title";
    h3.id = "multipackTitle";
    const sub = document.createElement("div");
    sub.className = "sub";
    sub.id = "multipackSub";
    titleWrap.appendChild(h3);
    titleWrap.appendChild(sub);

    const controls = document.createElement("div");
    controls.className = "cb-controls";
    const badge = document.createElement("span");
    badge.className = "pill mono";
    badge.id = "multipackBadge";
    const sel = document.createElement("select");
    sel.id = "multipackChannel";
    sel.className = "hm-select";
    sel.setAttribute("aria-label", "多件装模拟器渠道切换");
    const chOpts = [
      ["best", t("optBestChannel")],
      ["amazon_fba", "Amazon FBA"],
      ["tiktok_us", "TikTok Shop (US)"],
      ["temu_semi", t("chTemu")],
      ["shopify", "Shopify DTC"],
      ["etsy", t("chEtsy")]
    ];
    chOpts.forEach(([val, lbl]) => {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = lbl;
      if (val === "best") opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener("change", renderSingle);
    controls.appendChild(badge);
    controls.appendChild(sel);

    head.appendChild(titleWrap);
    head.appendChild(controls);
    sec.appendChild(head);

    const bar = document.createElement("div");
    bar.className = "tm-bar";
    bar.style.marginTop = "4px";
    bar.style.gap = "12px";

    const discGroup = document.createElement("div");
    discGroup.className = "tm-group";
    const discLbl = document.createElement("label");
    discLbl.id = "multipackDiscountLabel";
    discLbl.setAttribute("for", "fBundleDiscount");
    discLbl.style.fontSize = "13px";
    discLbl.style.fontWeight = "700";
    const discInput = document.createElement("input");
    discInput.id = "fBundleDiscount";
    discInput.className = "tm-input mono";
    discInput.type = "number";
    discInput.min = "0";
    discInput.max = "60";
    discInput.step = "1";
    discInput.value = "10";
    discInput.style.width = "72px";
    discInput.setAttribute("aria-label", "多件装让利折扣百分比");
    discInput.addEventListener("input", renderSingle);
    discGroup.appendChild(discLbl);
    discGroup.appendChild(discInput);

    const discPresets = document.createElement("div");
    discPresets.className = "tm-group no-print";
    discPresets.setAttribute("role", "group");
    discPresets.setAttribute("aria-label", "多件装让利折扣快捷档位");
    [0, 10, 15, 20].forEach(d => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tm-preset mono" + (d === 10 ? " tm-active" : "");
      btn.dataset.bundleDiscount = String(d);
      btn.textContent = d + "%";
      btn.addEventListener("click", () => {
        discInput.value = String(d);
        renderSingle();
      });
      discPresets.appendChild(btn);
    });

    const extraGroup = document.createElement("div");
    extraGroup.className = "tm-group";
    const extraLbl = document.createElement("label");
    extraLbl.id = "multipackExtraShipLabel";
    extraLbl.setAttribute("for", "fBundleExtraShip");
    extraLbl.style.fontSize = "13px";
    extraLbl.style.fontWeight = "700";
    const extraInput = document.createElement("input");
    extraInput.id = "fBundleExtraShip";
    extraInput.className = "tm-input mono";
    extraInput.type = "number";
    extraInput.min = "0";
    extraInput.step = "0.1";
    extraInput.value = "0.60";
    extraInput.style.width = "76px";
    extraInput.setAttribute("aria-label", "每增 1 件尾程增量美元");
    extraInput.addEventListener("input", renderSingle);
    extraGroup.appendChild(extraLbl);
    extraGroup.appendChild(extraInput);

    bar.appendChild(discGroup);
    bar.appendChild(discPresets);
    bar.appendChild(extraGroup);
    sec.appendChild(bar);

    const tblWrap = document.createElement("div");
    tblWrap.className = "tbl-wrap";
    tblWrap.style.marginTop = "10px";
    const tbl = document.createElement("table");
    const thead = document.createElement("thead");
    const headTr = document.createElement("tr");
    headTr.id = "multipackHeadRow";
    thead.appendChild(headTr);
    tbl.appendChild(thead);
    const tbody = document.createElement("tbody");
    tbody.id = "multipackBody";
    tbl.appendChild(tbody);
    tblWrap.appendChild(tbl);
    sec.appendChild(tblWrap);

    const diag = document.createElement("div");
    diag.className = "cb-diag";
    diag.id = "multipackDiag";
    diag.setAttribute("aria-live", "polite");
    sec.appendChild(diag);

    return sec;
  }

  function renderMultipackBundles(sku, cfg, targetMarginPct) {
    const sec = ensureMultipackSection();
    if (!sec) return;

    const isEn = currentLang === "en";
    const titleEl = document.getElementById("multipackTitle");
    const subEl = document.getElementById("multipackSub");
    const discLbl = document.getElementById("multipackDiscountLabel");
    const extraLbl = document.getElementById("multipackExtraShipLabel");
    if (titleEl) titleEl.textContent = t("mpTitle");
    if (subEl) subEl.textContent = t("mpSub");
    if (discLbl) discLbl.textContent = t("mpDiscountLabel");
    if (extraLbl) extraLbl.textContent = t("mpExtraShipLabel");

    const sel = document.getElementById("multipackChannel");
    if (sel) {
      Array.from(sel.options).forEach(opt => {
        if (opt.value === "best") opt.textContent = t("optBestChannel");
        else if (opt.value === "temu_semi") opt.textContent = t("chTemu");
        else if (opt.value === "etsy") opt.textContent = t("chEtsy");
      });
    }

    const discInput = document.getElementById("fBundleDiscount");
    const rawDisc = discInput ? parseFloat(discInput.value) : 10;
    const bundleDiscountPct = Number.isFinite(rawDisc) ? Math.min(60, Math.max(0, rawDisc)) : 10;

    const extraInput = document.getElementById("fBundleExtraShip");
    const rawExtra = extraInput ? parseFloat(extraInput.value) : 0.60;
    const extraFulfillUsd = Number.isFinite(rawExtra) ? Math.max(0, rawExtra) : 0.60;

    sec.querySelectorAll("[data-bundle-discount]").forEach(btn => {
      const pVal = parseFloat(btn.dataset.bundleDiscount);
      btn.classList.toggle("tm-active", Number.isFinite(pVal) && Math.abs(pVal - bundleDiscountPct) < 1e-6);
    });

    const channelMode = sel ? sel.value : "best";
    const mp = evaluateMultipackBundles(sku, cfg, bundleDiscountPct, extraFulfillUsd, channelMode, targetMarginPct);
    const chName = localizeChannelName(mp.channelName);

    const badge = document.getElementById("multipackBadge");
    if (badge) {
      badge.className = "pill mono " + pillClass(mp.best.verdict);
      badge.textContent = isEn
        ? chName + " · Best " + mp.bestPackQty + "-Pack (" + mp.best.netMarginPct.toFixed(1) + "%)"
        : chName + " · 推荐 " + mp.bestPackQty + " 件装（" + mp.best.netMarginPct.toFixed(1) + "%）";
    }

    const headRow = document.getElementById("multipackHeadRow");
    if (headRow) {
      headRow.innerHTML = "";
      [
        [t("mpThPack"), ""],
        [t("mpThPrice"), ""],
        [t("mpThDims"), ""],
        [t("mpThLanded"), ""],
        [t("mpThNet"), ""],
        [t("mpThMargin"), ""],
        [t("mpThVerdict"), ""],
        [t("mpThAction"), "no-print"]
      ].forEach(([label, cls]) => {
        const th = document.createElement("th");
        if (cls) th.className = cls;
        th.textContent = label;
        headRow.appendChild(th);
      });
    }

    const tb = document.getElementById("multipackBody");
    if (tb) {
      tb.innerHTML = "";
      mp.bundles.forEach(b => {
        const tr = document.createElement("tr");

        const tdPack = document.createElement("td");
        const packWrap = document.createElement("span");
        packWrap.className = "tm-cell";
        const packTxt = document.createElement("span");
        packTxt.className = "mono";
        packTxt.textContent = isEn ? b.packQty + "-Pack" : b.packQty + " 件装";
        packWrap.appendChild(packTxt);
        if (b.packQty === mp.bestPackQty) {
          const bestPill = document.createElement("span");
          bestPill.className = "pill go";
          bestPill.textContent = t("mpBestTag");
          packWrap.appendChild(bestPill);
        }
        tdPack.appendChild(packWrap);
        tr.appendChild(tdPack);

        const tdPrice = document.createElement("td");
        tdPrice.className = "mono";
        tdPrice.textContent = "$" + b.packPriceUsd.toFixed(2);
        tr.appendChild(tdPrice);

        const tdDims = document.createElement("td");
        tdDims.className = "mono";
        const dimsWrap = document.createElement("span");
        dimsWrap.className = "tm-cell";
        const dimsTxt = document.createElement("span");
        const dStr = b.packDimsCm.map(v => String(Math.round(v * 10) / 10)).join("×");
        dimsTxt.textContent = dStr + "cm · " + b.chargeableKg.toFixed(3) + "kg";
        dimsWrap.appendChild(dimsTxt);
        if (b.isDimTrap) {
          const trapPill = document.createElement("span");
          trapPill.className = "pill kill";
          trapPill.textContent = t("mpDimTrap");
          dimsWrap.appendChild(trapPill);
        }
        tdDims.appendChild(dimsWrap);
        tr.appendChild(tdDims);

        const tdLanded = document.createElement("td");
        tdLanded.className = "mono";
        tdLanded.textContent = "$" + b.landedCostUsd.toFixed(2) + " / $" + b.fulfillmentUsd.toFixed(2);
        tr.appendChild(tdLanded);

        const tdNet = document.createElement("td");
        tdNet.className = "mono";
        tdNet.textContent = fmtMoney("$", b.netProfitUsd, 2) + " (" + fmtMoney("$", b.unitNetProfitUsd, 2) + (isEn ? "/u)" : "/件)");
        tr.appendChild(tdNet);

        const tdMargin = document.createElement("td");
        tdMargin.className = "mono";
        const deltaStr = b.packQty === 1
          ? t("mpBaseTag")
          : ((b.marginDeltaPp >= 0 ? "+" : "") + b.marginDeltaPp.toFixed(1) + "pp");
        tdMargin.textContent = b.netMarginPct.toFixed(1) + "% (" + deltaStr + ")";
        tr.appendChild(tdMargin);

        const tdVerdict = document.createElement("td");
        const vPill = document.createElement("span");
        vPill.className = "pill " + pillClass(b.verdict);
        vPill.textContent = b.verdict;
        tdVerdict.appendChild(vPill);
        tr.appendChild(tdVerdict);

        const tdAct = document.createElement("td");
        tdAct.className = "no-print";
        const applyBtn = document.createElement("button");
        applyBtn.type = "button";
        applyBtn.className = "tm-apply";
        applyBtn.dataset.applyMultipack = String(b.packQty);
        applyBtn.textContent = t("mpApply");
        applyBtn.title = isEn
          ? "Backfill " + b.packQty + "-Pack COGS, price, weight & stacked dimensions into Single-SKU calculator (keeps custom rates unchanged)"
          : "将 " + b.packQty + " 件装的拿货价、售价、实重与堆叠尺寸回填到单品试算区（不修改自定义费率）";
        applyBtn.addEventListener("click", () => {
          const nameInput = document.getElementById("fName");
          const costInput = document.getElementById("fCostRmb");
          const priceInput = document.getElementById("fPriceUsd");
          const weightInput = document.getElementById("fWeightG");
          const lInput = document.getElementById("fL");
          const wInput = document.getElementById("fW");
          const hInput = document.getElementById("fH");
          if (nameInput) {
            const rawName = (sku.sku_name || "SKU").replace(/\s*\(\d+(?:件装|-Pack)\)$/, "");
            nameInput.value = b.packQty === 1
              ? rawName
              : rawName + (isEn ? " (" + b.packQty + "-Pack)" : " (" + b.packQty + "件装)");
          }
          if (costInput) costInput.value = String(Math.round(b.packCostRmb * 100) / 100);
          if (priceInput) priceInput.value = b.packPriceUsd.toFixed(2);
          if (weightInput) weightInput.value = String(Math.round(b.packWeightG * 100) / 100);
          if (lInput) lInput.value = String(Math.round(b.packDimsCm[0] * 100) / 100);
          if (wInput) wInput.value = String(Math.round(b.packDimsCm[1] * 100) / 100);
          if (hInput) hInput.value = String(Math.round(b.packDimsCm[2] * 100) / 100);
          renderSingle();
        });
        tdAct.appendChild(applyBtn);
        tr.appendChild(tdAct);

        tb.appendChild(tr);
      });
    }

    const diag = document.getElementById("multipackDiag");
    if (diag) {
      const best = mp.best;
      const base = mp.bundles[0];
      const deltaSign = best.marginDeltaPp >= 0 ? "+" : "";
      if (best.packQty > 1 && best.marginDeltaPp > 0.05) {
        diag.className = "cb-diag cb-diag-" + pillClass(best.verdict);
        diag.textContent = isEn
          ? "Bundle Lift (" + chName + "): " + best.packQty + "-Pack at $" + best.packPriceUsd.toFixed(2) + " (-" + mp.bundleDiscountPct.toFixed(0) + "%) lifts net margin from " + base.netMarginPct.toFixed(1) + "% to " + best.netMarginPct.toFixed(1) + "% (" + deltaSign + best.marginDeltaPp.toFixed(1) + "pp), yielding " + fmtMoney("$", best.netProfitUsd, 2) + "/pack (" + fmtMoney("$", best.unitNetProfitUsd, 2) + "/unit)."
          : "多件装提效（" + chName + "）：" + best.packQty + " 件装售价 $" + best.packPriceUsd.toFixed(2) + "（让利 -" + mp.bundleDiscountPct.toFixed(0) + "%），摊薄清关与尾程后净利率由 " + base.netMarginPct.toFixed(1) + "% 升至 " + best.netMarginPct.toFixed(1) + "%（" + deltaSign + best.marginDeltaPp.toFixed(1) + "pp），单套净利 " + fmtMoney("$", best.netProfitUsd, 2) + "（折算 " + fmtMoney("$", best.unitNetProfitUsd, 2) + "/件）。";
      } else {
        diag.className = "cb-diag cb-diag-" + pillClass(best.verdict);
        diag.textContent = isEn
          ? "1-Pack Optimal (" + chName + "): Under -" + mp.bundleDiscountPct.toFixed(0) + "% bundle discount and +$" + mp.extraFulfillmentUsdPerUnit.toFixed(2) + "/unit extra fulfillment, multi-pack bundling does not beat 1-Pack (" + base.netMarginPct.toFixed(1) + "%). Lower bundle discount or compress packaging before bundling."
          : "单件装更优（" + chName + "）：当前 -" + mp.bundleDiscountPct.toFixed(0) + "% 套装让利与 +$" + mp.extraFulfillmentUsdPerUnit.toFixed(2) + "/件尾程增量下，多件装净利率未超过 1 件装（" + base.netMarginPct.toFixed(1) + "%），建议收窄套装折扣或先压箱降抛重。";
      }
    }
  }

  function renderLogisticsComparison(sku, cfg, baseResult) {
    const grid = document.getElementById("logisticsCompareGrid");
    if (!grid) return;
    const isEn = currentLang === "en";
    const presetKeys = ["air_express", "air_cargo", "sea_ddp", "us_warehouse"];
    const items = presetKeys.map(key => {
      const preset = LOGISTICS_PRESETS[key];
      const presetCfg = Object.assign({}, cfg, {
        dim_divisor_cm: preset.dim_divisor_cm,
        freight_usd_per_kg: preset.freight_usd_per_kg,
        customs_clearance_usd: preset.customs_clearance_usd
      });
      const res = evaluateSku(sku, presetCfg);
      const isMatched = (
        Math.abs(cfg.dim_divisor_cm - preset.dim_divisor_cm) < 1e-6 &&
        Math.abs(cfg.freight_usd_per_kg - preset.freight_usd_per_kg) < 1e-6 &&
        Math.abs(cfg.customs_clearance_usd - preset.customs_clearance_usd) < 1e-6
      );
      return { key: key, preset: preset, res: res, isMatched: isMatched };
    });

    let bestItem = items[0];
    items.forEach(item => {
      if (
        item.res.best.margin > bestItem.res.best.margin + 1e-9 ||
        (Math.abs(item.res.best.margin - bestItem.res.best.margin) <= 1e-9 && item.res.landed < bestItem.res.landed)
      ) {
        bestItem = item;
      }
    });

    grid.innerHTML = "";
    items.forEach(item => {
      const { key, preset, res, isMatched } = item;
      const isBest = key === bestItem.key;
      const label = getLogisticsPresetLabel(key, preset);
      const chName = localizeChannelName(res.best.name);
      const freightDelta = res.freight - baseResult.freight;

      const card = document.createElement("button");
      card.type = "button";
      card.className = "lc-card" + (isMatched ? " lc-active" : "") + (isBest ? " lc-best" : "");
      card.dataset.logisticsCompareKey = key;
      if (isMatched) {
        card.setAttribute("aria-pressed", "true");
      } else {
        card.setAttribute("aria-pressed", "false");
      }

      const top = document.createElement("div");
      top.className = "lc-top";
      const nameEl = document.createElement("span");
      nameEl.className = "lc-name";
      nameEl.textContent = label;
      const tags = document.createElement("span");
      tags.className = "lc-tags";
      if (isBest) {
        const bestTag = document.createElement("span");
        bestTag.className = "lc-best-tag";
        bestTag.textContent = isEn ? "Best" : "最优";
        tags.appendChild(bestTag);
      }
      if (isMatched) {
        const actTag = document.createElement("span");
        actTag.className = "lc-active-tag";
        actTag.textContent = isEn ? "Active" : "当前";
        tags.appendChild(actTag);
      }
      top.appendChild(nameEl);
      top.appendChild(tags);
      card.appendChild(top);

      const spec = document.createElement("div");
      spec.className = "lc-spec mono";
      spec.textContent = "/" + preset.dim_divisor_cm + " · $" + preset.freight_usd_per_kg.toFixed(2) + "/kg";
      card.appendChild(spec);

      const rows = document.createElement("div");
      rows.className = "lc-rows";

      const freightRow = document.createElement("div");
      freightRow.className = "lc-row";
      const freightLbl = document.createElement("span");
      freightLbl.className = "lc-lbl";
      freightLbl.textContent = isEn ? "Freight" : "头程运费";
      const freightVal = document.createElement("span");
      freightVal.className = "lc-val mono";
      freightVal.textContent = "$" + res.freight.toFixed(2);
      const deltaSpan = document.createElement("span");
      if (Math.abs(freightDelta) < 0.005) {
        deltaSpan.className = "lc-delta lc-delta-same";
        deltaSpan.textContent = isEn ? "±$0.00" : "持平";
      } else if (freightDelta < 0) {
        deltaSpan.className = "lc-delta lc-delta-save";
        deltaSpan.textContent = isEn
          ? "Save $" + Math.abs(freightDelta).toFixed(2) + "/u"
          : "省 $" + Math.abs(freightDelta).toFixed(2) + "/件";
      } else {
        deltaSpan.className = "lc-delta lc-delta-up";
        deltaSpan.textContent = "+$" + freightDelta.toFixed(2) + (isEn ? "/u" : "/件");
      }
      freightVal.appendChild(deltaSpan);
      freightRow.appendChild(freightLbl);
      freightRow.appendChild(freightVal);
      rows.appendChild(freightRow);

      const landedRow = document.createElement("div");
      landedRow.className = "lc-row";
      const landedLbl = document.createElement("span");
      landedLbl.className = "lc-lbl";
      landedLbl.textContent = isEn ? "Landed" : "落地成本";
      const landedVal = document.createElement("span");
      landedVal.className = "lc-val mono";
      landedVal.textContent = "$" + res.landed.toFixed(2);
      landedRow.appendChild(landedLbl);
      landedRow.appendChild(landedVal);
      rows.appendChild(landedRow);

      const chRow = document.createElement("div");
      chRow.className = "lc-row";
      const chLbl = document.createElement("span");
      chLbl.className = "lc-lbl";
      chLbl.textContent = isEn ? "Best Ch." : "最优渠道";
      const chVal = document.createElement("span");
      chVal.className = "lc-val";
      chVal.textContent = chName;
      chRow.appendChild(chLbl);
      chRow.appendChild(chVal);
      rows.appendChild(chRow);

      card.appendChild(rows);

      const foot = document.createElement("div");
      foot.className = "lc-foot";
      const marginEl = document.createElement("span");
      marginEl.className = "lc-margin mono";
      marginEl.textContent = res.best.margin.toFixed(1) + "%";
      const pill = document.createElement("span");
      pill.className = "pill " + pillClass(res.best.verdict);
      pill.textContent = res.best.verdict;
      foot.appendChild(marginEl);
      foot.appendChild(pill);
      card.appendChild(foot);

      const hint = document.createElement("div");
      hint.className = "lc-hint";
      hint.textContent = isMatched
        ? (isEn ? "Active freight preset" : "当前已选方案")
        : (isEn ? "Click to switch preset" : "点击一键切换方案");
      card.appendChild(hint);

      card.addEventListener("click", () => {
        applyLogisticsPreset(key);
      });

      grid.appendChild(card);
    });
  }

  let pinnedBaseline = null;

  function readCurrentSingleSku() {
    return {
      sku_name: document.getElementById("fName").value.trim(),
      cost_rmb: Math.max(0, numVal("fCostRmb", 0)),
      sell_price_usd: Math.max(0.01, numVal("fPriceUsd", 19.99)),
      weight_g: Math.max(0, numVal("fWeightG", 0)),
      length_cm: Math.max(0, numVal("fL", 0)),
      width_cm: Math.max(0, numVal("fW", 0)),
      height_cm: Math.max(0, numVal("fH", 0))
    };
  }

  function switchWorkbenchView(viewName) {
    if (!viewName) return;
    const navBtn = document.querySelector('[data-nav-view="' + viewName + '"]');
    if (navBtn && typeof navBtn.click === "function") {
      navBtn.click();
      return;
    }
    const shell = document.getElementById("appShell");
    if (shell) {
      shell.setAttribute("data-view", viewName);
    }
  }

  function pinBaseline() {
    const sku = readCurrentSingleSku();
    const rates = getOverrides();
    const targetMargin = Math.min(95, Math.max(0, numVal("fTargetMargin", 20)));
    const r = evaluateSku(sku, rates, targetMargin);
    pinnedBaseline = {
      sku: Object.assign({}, sku),
      rates: Object.assign({}, rates),
      targetMargin: targetMargin,
      landed: r.landed,
      chargeKg: r.chargeKg,
      bestChannelName: r.best.name,
      bestNet: r.best.net,
      bestMargin: r.best.margin,
      bestVerdict: r.best.verdict
    };
    renderBaselineCompare(r);
    setSingleActionHint(t("abPinnedHint"));
    const shell = document.getElementById("appShell");
    if (shell && shell.getAttribute("data-view") !== "single") {
      switchWorkbenchView("single");
    }
  }

  function restoreBaseline() {
    if (!pinnedBaseline) return;
    const sku = pinnedBaseline.sku;
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = String(val);
    };
    setVal("fName", sku.sku_name);
    setVal("fCostRmb", sku.cost_rmb);
    setVal("fPriceUsd", sku.sell_price_usd);
    setVal("fWeightG", sku.weight_g);
    setVal("fL", sku.length_cm);
    setVal("fW", sku.width_cm);
    setVal("fH", sku.height_cm);
    RATE_INPUT_MAP.forEach(([id, key]) => {
      if (Object.prototype.hasOwnProperty.call(pinnedBaseline.rates, key)) {
        setVal(id, pinnedBaseline.rates[key]);
      }
    });
    setVal("fTargetMargin", pinnedBaseline.targetMargin);
    syncLogisticsPresetButtons();
    renderSingle();
    if (lastBatchRows.length > 0) {
      runBatch();
    }
    setSingleActionHint(t("abRestoredHint"));
  }

  function clearBaseline() {
    pinnedBaseline = null;
    const bar = document.getElementById("baselineCompareBar");
    if (bar) {
      bar.hidden = true;
      bar.innerHTML = "";
    }
    setSingleActionHint(t("abClearedHint"));
  }

  function fmtSignedMoney(amount) {
    if (Math.abs(amount) < 0.005) return t("abUnchanged");
    return (amount > 0 ? "+" : "") + fmtMoney("$", amount, 2);
  }

  function renderBaselineCompare(r) {
    const bar = document.getElementById("baselineCompareBar");
    if (!bar) return;
    if (!pinnedBaseline || !r) {
      bar.hidden = true;
      bar.innerHTML = "";
      return;
    }
    bar.hidden = false;
    bar.innerHTML = "";

    const head = document.createElement("div");
    head.className = "ab-head";

    const titleWrap = document.createElement("div");
    const title = document.createElement("span");
    title.className = "ab-title";
    title.textContent = t("abTitle");
    const meta = document.createElement("span");
    meta.className = "ab-meta";
    meta.textContent = pinnedBaseline.sku.sku_name || "SKU";
    titleWrap.appendChild(title);
    titleWrap.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "ab-actions no-print";

    const btnRestore = document.createElement("button");
    btnRestore.type = "button";
    btnRestore.id = "btnRestoreBaseline";
    btnRestore.className = "btn ab-btn no-print";
    btnRestore.textContent = t("btnRestoreBaseline");
    btnRestore.addEventListener("click", restoreBaseline);

    const btnClear = document.createElement("button");
    btnClear.type = "button";
    btnClear.id = "btnClearBaseline";
    btnClear.className = "btn ab-btn no-print";
    btnClear.textContent = t("btnClearBaseline");
    btnClear.addEventListener("click", clearBaseline);

    actions.appendChild(btnRestore);
    actions.appendChild(btnClear);
    head.appendChild(titleWrap);
    head.appendChild(actions);
    bar.appendChild(head);

    const dLanded = r.landed - pinnedBaseline.landed;
    const landedCls = Math.abs(dLanded) < 0.005 ? "ab-delta-flat" : (dLanded < 0 ? "ab-delta-good" : "ab-delta-bad");

    const dKg = r.chargeKg - pinnedBaseline.chargeKg;
    const kgCls = Math.abs(dKg) < 0.0005 ? "ab-delta-flat" : (dKg < 0 ? "ab-delta-good" : "ab-delta-bad");
    const kgDeltaTxt = Math.abs(dKg) < 0.0005 ? t("abUnchanged") : ((dKg > 0 ? "+" : "") + dKg.toFixed(3) + " kg");

    const dNet = r.best.net - pinnedBaseline.bestNet;
    const netCls = Math.abs(dNet) < 0.005 ? "ab-delta-flat" : (dNet > 0 ? "ab-delta-good" : "ab-delta-bad");
    const baseCh = localizeChannelName(pinnedBaseline.bestChannelName);
    const currCh = localizeChannelName(r.best.name);
    const chNote = baseCh === currCh ? currCh : (baseCh + " → " + currCh);

    const dMargin = r.best.margin - pinnedBaseline.bestMargin;
    const marginCls = Math.abs(dMargin) < 0.05 ? "ab-delta-flat" : (dMargin > 0 ? "ab-delta-good" : "ab-delta-bad");
    const marginDeltaTxt = Math.abs(dMargin) < 0.05 ? t("abUnchanged") : ((dMargin > 0 ? "+" : "") + dMargin.toFixed(1) + "pp");
    const verdictTxt = pinnedBaseline.bestVerdict === r.best.verdict
      ? r.best.verdict
      : (pinnedBaseline.bestVerdict + " → " + r.best.verdict);

    const items = [
      {
        lbl: t("abLanded"),
        val: "$" + pinnedBaseline.landed.toFixed(2) + " → $" + r.landed.toFixed(2),
        delta: fmtSignedMoney(dLanded),
        cls: landedCls
      },
      {
        lbl: t("abChargeKg"),
        val: pinnedBaseline.chargeKg.toFixed(3) + " → " + r.chargeKg.toFixed(3) + " kg",
        delta: kgDeltaTxt,
        cls: kgCls
      },
      {
        lbl: t("abBestNet") + " (" + chNote + ")",
        val: fmtMoney("$", pinnedBaseline.bestNet, 2) + " → " + fmtMoney("$", r.best.net, 2),
        delta: fmtSignedMoney(dNet),
        cls: netCls
      },
      {
        lbl: t("abBestMargin"),
        val: pinnedBaseline.bestMargin.toFixed(1) + "% → " + r.best.margin.toFixed(1) + "%",
        delta: marginDeltaTxt + " · " + verdictTxt,
        cls: marginCls
      }
    ];

    const grid = document.createElement("div");
    grid.className = "ab-metrics";
    items.forEach(item => {
      const box = document.createElement("div");
      box.className = "ab-item";
      const lbl = document.createElement("div");
      lbl.className = "ab-lbl";
      lbl.textContent = item.lbl;
      const val = document.createElement("div");
      val.className = "ab-val mono";
      val.textContent = item.val;
      const delta = document.createElement("div");
      delta.className = "ab-delta mono " + item.cls;
      delta.textContent = item.delta;
      box.appendChild(lbl);
      box.appendChild(val);
      box.appendChild(delta);
      grid.appendChild(box);
    });
    bar.appendChild(grid);
  }

  function renderSingle() {
    const isEn = currentLang === "en";
    const sku = readCurrentSingleSku();
    const cfg = getOverrides();
    syncLogisticsPresetButtons();
    const targetMarginPct = Math.min(95, Math.max(0, numVal("fTargetMargin", 20)));
    document.querySelectorAll("[data-target-margin]").forEach(btn => {
      const presetVal = parseFloat(btn.dataset.targetMargin);
      btn.classList.toggle("tm-active", Number.isFinite(presetVal) && Math.abs(presetVal - targetMarginPct) < 1e-6);
    });
    const r = evaluateSku(sku, cfg, targetMarginPct);
    renderBaselineCompare(r);
    const kpi = document.getElementById("kpiRow");
    kpi.innerHTML = "";
    const dimSub = isEn
      ? (r.isDimTrap
        ? "⚠ Dim-Weight Trap! Vol " + r.volKg.toFixed(3) + "kg"
        : (r.volKg > r.actualKg
          ? "Mild dim weight: billed by vol (actual " + r.actualKg.toFixed(3) + " kg)"
          : "Actual weight (no dim penalty)"))
      : (r.isDimTrap
        ? "⚠ 触发抛重陷阱！体积重 " + r.volKg.toFixed(3) + "kg"
        : (r.volKg > r.actualKg
          ? "轻度抛重：按体积重计费（实重 " + r.actualKg.toFixed(3) + " kg）"
          : "实重计费（无抛重惩罚）"));
    const cards = isEn
      ? [
        ["Unit Landed Cost", "$" + r.landed.toFixed(2), "COGS $" + r.cogs.toFixed(2) + " + Freight $" + r.freight.toFixed(2) + " + Duty $" + r.tariff.toFixed(2) + " + Clearance $" + r.clearance.toFixed(2)],
        ["Chargeable vs Actual", r.chargeKg.toFixed(3) + " kg", dimSub],
        ["Best Channel", localizeChannelName(r.best.name), "Net " + fmtMoney("$", r.best.net, 2) + " / unit"],
        ["Best Net Margin", r.best.margin.toFixed(1) + "%", "Verdict: " + r.best.verdict]
      ]
      : [
        ["单件落地成本", "$" + r.landed.toFixed(2), "货 $" + r.cogs.toFixed(2) + " + 运 $" + r.freight.toFixed(2) + " + 税 $" + r.tariff.toFixed(2) + " + 清关 $" + r.clearance.toFixed(2)],
        ["计费重 vs 实重", r.chargeKg.toFixed(3) + " kg", dimSub],
        ["最优渠道", r.best.name, "净利 " + fmtMoney("$", r.best.net, 2) + " / 件"],
        ["最高净利率", r.best.margin.toFixed(1) + "%", "裁决：" + r.best.verdict]
      ];
    cards.forEach(([lbl, val, sub]) => {
      const div = document.createElement("div");
      div.className = "kpi";
      div.innerHTML = '<div class="sub"></div><div class="kpi-val mono"></div><div class="sub"></div>';
      div.children[0].textContent = lbl;
      div.children[1].textContent = val;
      div.children[2].textContent = sub;
      kpi.appendChild(div);
    });

    renderCostBreakdown(r);

    const tb = document.getElementById("channelBody");
    tb.innerHTML = "";
    r.channels.forEach(c => {
      const tr = document.createElement("tr");
      const chName = localizeChannelName(c.name);
      const roasText = (c.beRoas === "无法保本" && isEn) ? "No Breakeven" : c.beRoas;
      const cells = [
        chName, "$" + c.fee.toFixed(2), "$" + c.ship.toFixed(2), "$" + c.ret.toFixed(2),
        "$" + c.ad.toFixed(2), fmtMoney("$", c.net, 2), c.margin.toFixed(1) + "%", roasText
      ];
      cells.forEach((txt, idx) => {
        const td = document.createElement("td");
        if (idx > 0) td.className = "mono";
        td.textContent = txt;
        tr.appendChild(td);
      });
      const mtd = document.createElement("td");
      mtd.className = "mono";
      if (c.minPriceUsd === null) {
        const na = document.createElement("span");
        na.className = "tm-na";
        na.textContent = isEn ? "Unreachable" : "无法达成";
        mtd.appendChild(na);
      } else {
        const wrap = document.createElement("span");
        wrap.className = "tm-cell";
        const priceTxt = document.createElement("span");
        priceTxt.textContent = "$" + c.minPriceUsd.toFixed(2);
        const applyBtn = document.createElement("button");
        applyBtn.type = "button";
        applyBtn.className = "tm-apply";
        applyBtn.textContent = isEn ? "Apply" : "套用";
        applyBtn.title = isEn
          ? "Apply " + chName + " target min price $" + c.minPriceUsd.toFixed(2) + " to Target Price"
          : "将 " + chName + " 目标最低价 $" + c.minPriceUsd.toFixed(2) + " 套用到目标售价";
        applyBtn.addEventListener("click", () => {
          const priceInput = document.getElementById("fPriceUsd");
          if (priceInput) {
            priceInput.value = c.minPriceUsd.toFixed(2);
          }
          renderSingle();
        });
        wrap.appendChild(priceTxt);
        wrap.appendChild(applyBtn);
        mtd.appendChild(wrap);
      }
      tr.appendChild(mtd);
      const vtd = document.createElement("td");
      const sp = document.createElement("span");
      sp.className = "pill " + pillClass(c.verdict);
      sp.textContent = c.verdict;
      vtd.appendChild(sp);
      tr.appendChild(vtd);
      tb.appendChild(tr);
    });

    renderFbaSizeTier(sku, cfg);
    renderSupplierNegotiation(sku, cfg, r, targetMarginPct);
    renderSensitivityHeatmap(sku, cfg, r);
    renderOrderCashflow(sku, cfg, r);
    renderPromoAndAds(sku, cfg, targetMarginPct);
    renderMultipackBundles(sku, cfg, targetMarginPct);
    renderLogisticsComparison(sku, cfg, r);
    renderTeardownDrawer();
    if (!isHydratingWorkspace) {
      saveWorkspaceDraft();
    }
  }

  function splitRow(line, delim) {
    if (delim === "\t") {
      return line.split("\t").map(s => s.trim());
    }
    const fields = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (i + 1 < line.length && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          cur += ch;
        }
      } else if (ch === '"' && cur.trim() === "") {
        inQuotes = true;
        cur = "";
      } else if (ch === ",") {
        fields.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    fields.push(cur.trim());
    return fields;
  }

  function parseStrictNum(s) {
    const t = s.trim();
    return t === "" ? NaN : Number(t);
  }

  function stripUtf8Bom(text) {
    return typeof text === "string" ? text.replace(/^\uFEFF/, "") : "";
  }

  function setBatchHint(msg) {
    const hint = document.getElementById("batchHint");
    if (hint) {
      hint.textContent = msg || "";
    }
  }

  function getBatchRowChannel(row) {
    if (!row) return null;
    const chSel = document.getElementById("batchChannel");
    const mode = chSel ? chSel.value : "best";
    if (mode !== "best" && Array.isArray(row.channels)) {
      const idx = parseInt(mode, 10);
      if (Number.isInteger(idx) && idx >= 0 && idx < row.channels.length) {
        return row.channels[idx];
      }
    }
    return row.best;
  }

  function getVisibleBatchRows() {
    let filtered;
    if (batchFilter === "ALL") {
      filtered = lastBatchRows.slice();
    } else if (batchFilter === "TRAP") {
      filtered = lastBatchRows.filter(r => Boolean(r.isDimTrap));
    } else {
      filtered = lastBatchRows.filter(r => getBatchRowChannel(r).verdict === batchFilter);
    }
    const sortEl = document.getElementById("batchSort");
    const sortMode = sortEl ? sortEl.value : "input";
    if (sortMode === "margin_desc") {
      filtered.sort((a, b) => (getBatchRowChannel(b).margin - getBatchRowChannel(a).margin) || (a._idx - b._idx));
    } else {
      filtered.sort((a, b) => a._idx - b._idx);
    }
    return filtered;
  }

  function inspectBatchRow(row) {
    if (!row || !row.input) return;
    const inp = row.input;
    document.getElementById("fName").value = inp.sku_name;
    document.getElementById("fCostRmb").value = String(inp.cost_rmb);
    document.getElementById("fPriceUsd").value = String(inp.sell_price_usd);
    document.getElementById("fWeightG").value = String(inp.weight_g);
    document.getElementById("fL").value = String(inp.length_cm);
    document.getElementById("fW").value = String(inp.width_cm);
    document.getElementById("fH").value = String(inp.height_cm);
    renderSingle();
    const shell = document.getElementById("appShell");
    if (shell && shell.getAttribute("data-view") !== "single") {
      switchWorkbenchView("single");
    }
    const singleSec = document.getElementById("singleSkuSection");
    if (singleSec && typeof singleSec.scrollIntoView === "function") {
      singleSec.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function formatFilterLabel(filterCode) {
    if (filterCode === "TRAP") {
      return currentLang === "en" ? "Dim Trap" : "抛重陷阱";
    }
    if (filterCode === "ALL") {
      return currentLang === "en" ? "All" : "全部";
    }
    return String(filterCode || "");
  }

  function syncBatchChannelLabels() {
    const chSel = document.getElementById("batchChannel");
    const isBest = !chSel || chSel.value === "best";
    const chTh = document.querySelector('#batchSection thead th[data-i18n="batchThBestCh"]');
    if (chTh) {
      chTh.textContent = t(isBest ? "batchThBestCh" : "batchThChannel");
    }
    const marginTh = document.querySelector('#batchSection thead th[data-i18n="batchThBestMargin"]');
    if (marginTh) {
      marginTh.textContent = t(isBest ? "batchThBestMargin" : "batchThChannelMargin");
    }
    const verdictTh = document.querySelector('#batchSection thead th[data-i18n="batchThVerdict"]');
    if (verdictTh) {
      verdictTh.textContent = t(isBest ? "batchThVerdict" : "batchThChannelVerdict");
    }
    const sortOpt = document.querySelector('#batchSort option[value="margin_desc"]');
    if (sortOpt) {
      sortOpt.textContent = t(isBest ? "sortMarginDesc" : "sortChannelMarginDesc");
    }
  }

  function renderBatchTable() {
    syncBatchChannelLabels();
    const tb = document.getElementById("batchBody");
    if (!tb) return;
    const isEn = currentLang === "en";
    tb.innerHTML = "";

    let goCount = 0;
    let tuneCount = 0;
    let killCount = 0;
    let trapCount = 0;
    lastBatchRows.forEach(r => {
      const ch = getBatchRowChannel(r);
      if (ch.verdict === "GO") goCount++;
      else if (ch.verdict === "TUNE") tuneCount++;
      else killCount++;
      if (r.isDimTrap) trapCount++;
    });

    const statsEl = document.getElementById("batchSummaryStats");
    if (statsEl) {
      statsEl.textContent = isEn
        ? "Total " + lastBatchRows.length + " SKUs · GO " + goCount + " · TUNE " + tuneCount + " · KILL " + killCount + " · Dim Trap " + trapCount
        : "共 " + lastBatchRows.length + " 款 · GO " + goCount + " · TUNE " + tuneCount + " · KILL " + killCount + " · 抛重陷阱 " + trapCount;
    }

    document.querySelectorAll("[data-batch-filter]").forEach(btn => {
      btn.classList.toggle("bf-active", btn.dataset.batchFilter === batchFilter);
    });

    const visible = getVisibleBatchRows();
    if (!visible.length) {
      const tr = document.createElement("tr");
      tr.className = "batch-empty";
      const td = document.createElement("td");
      td.colSpan = 9;
      const filterLabel = formatFilterLabel(batchFilter);
      if (isEn) {
        td.textContent = lastBatchRows.length === 0
          ? "No batch data yet: paste TSV/CSV, drop a local file, or click Import CSV/TSV or Load 5 Sample SKUs."
          : "No SKUs match the current filter (" + filterLabel + "). Switch filters to view other results.";
      } else {
        td.textContent = lastBatchRows.length === 0
          ? "暂无批量测算数据：可粘贴 TSV/CSV、拖放本地文件，或点击「导入 CSV/TSV」/「载入 5 款测试 SKU」。"
          : "当前筛选（" + filterLabel + "）下暂无匹配 SKU，请切换裁决筛选查看其他结果。";
      }
      tr.appendChild(td);
      tb.appendChild(tr);
      return;
    }

    visible.forEach(r => {
      const tr = document.createElement("tr");
      const ch = getBatchRowChannel(r);
      const dimTxt = isEn ? (r.isDimTrap ? "⚠ Dim Trap" : "OK") : (r.isDimTrap ? "⚠ 抛重" : "正常");
      const vals = [r.sku_name, "$" + r.price.toFixed(2), r.chargeKg.toFixed(3) + "kg", dimTxt, "$" + r.landed.toFixed(2), localizeChannelName(ch.name), ch.margin.toFixed(1) + "%"];
      vals.forEach((v, i) => {
        const td = document.createElement("td");
        if (i > 0) td.className = "mono";
        td.textContent = v;
        tr.appendChild(td);
      });
      const vtd = document.createElement("td");
      const sp = document.createElement("span");
      sp.className = "pill " + pillClass(ch.verdict);
      sp.textContent = ch.verdict;
      vtd.appendChild(sp);
      tr.appendChild(vtd);

      const atd = document.createElement("td");
      const inspectBtn = document.createElement("button");
      inspectBtn.type = "button";
      inspectBtn.className = "batch-inspect";
      inspectBtn.textContent = "分析";
      if (isEn) {
        inspectBtn.textContent = "Inspect";
      }
      inspectBtn.title = isEn
        ? "Load " + r.sku_name + " into single-SKU calculator and refresh"
        : "将 " + r.sku_name + " 参数回填至单 SKU 测算区并联动刷新";
      inspectBtn.addEventListener("click", () => inspectBatchRow(r));
      atd.appendChild(inspectBtn);
      tr.appendChild(atd);

      tb.appendChild(tr);
    });
  }

  function loadBatchFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = stripUtf8Bom(typeof reader.result === "string" ? reader.result : "");
      const inputEl = document.getElementById("batchInput");
      if (inputEl) {
        inputEl.value = text;
      }
      runBatch();
      if (currentLang === "en") {
        setBatchHint("Imported file: " + file.name + " (" + lastBatchRows.length + " valid SKUs parsed)");
      } else {
        setBatchHint("已导入文件：" + file.name + "（共解析 " + lastBatchRows.length + " 款有效 SKU）");
      }
    };
    reader.onerror = () => {
      setBatchHint(currentLang === "en" ? "Failed to read file. Please confirm it is a UTF-8 CSV/TSV text file." : "读取本地文件失败，请确认文件为 UTF-8 编码的 CSV/TSV 文本。");
    };
    reader.readAsText(file, "utf-8");
  }

  function detectBatchDelimiter(lines) {
    for (const ln of lines) {
      const stripped = ln.trim();
      if (!stripped) continue;
      if (stripped.split("\t").length - 1 >= 6) return "\t";
      if (stripped.split(",").length - 1 >= 6) return ",";
    }
    for (const ln of lines) {
      const stripped = ln.trim();
      if (!stripped) continue;
      if (stripped.includes("\t")) return "\t";
      if (stripped.includes(",")) return ",";
    }
    return ",";
  }

  function runBatch() {
    const raw = stripUtf8Bom(document.getElementById("batchInput").value).trim();
    lastBatchRows = [];
    if (!raw) {
      setBatchHint("");
      renderBatchTable();
      return;
    }
    const cfg = getOverrides();
    const lines = raw.split(/\r?\n/).filter(ln => ln.trim() !== "");
    const delim = detectBatchDelimiter(lines);
    let skippedCount = 0;
    let truncated = false;
    for (const ln of lines) {
      const parts = splitRow(ln, delim);
      if (parts.length < 7) {
        skippedCount++;
        continue;
      }
      const cost = parseStrictNum(parts[1]), price = parseStrictNum(parts[2]), wt = parseStrictNum(parts[3]);
      const l = parseStrictNum(parts[4]), w = parseStrictNum(parts[5]), h = parseStrictNum(parts[6]);
      if (![cost, price, wt, l, w, h].every(Number.isFinite) || cost < 0 || price <= 0) {
        skippedCount++;
        continue;
      }
      if (lastBatchRows.length >= 50) {
        truncated = true;
        break;
      }
      const inputSku = {
        sku_name: parts[0],
        cost_rmb: cost,
        sell_price_usd: price,
        weight_g: wt,
        length_cm: l,
        width_cm: w,
        height_cm: h
      };
      const r = evaluateSku(inputSku, cfg);
      r.input = inputSku;
      r._idx = lastBatchRows.length;
      lastBatchRows.push(r);
    }
    if (currentLang === "en") {
      if (lastBatchRows.length === 0) {
        setBatchHint("No valid SKUs parsed (skipped " + skippedCount + " rows; ensure at least 7 columns with valid numbers).");
      } else {
        let hintMsg = "Parsed " + lastBatchRows.length + " valid SKUs";
        if (skippedCount > 0) {
          hintMsg += ", skipped " + skippedCount + " header/invalid rows";
        }
        if (truncated) {
          hintMsg += " (50-row limit reached; extra rows truncated)";
        }
        setBatchHint(hintMsg + ".");
      }
    } else {
      if (lastBatchRows.length === 0) {
        setBatchHint("未解析到有效 SKU（已跳过 " + skippedCount + " 行，请确认至少包含 7 列且数值合法）。");
      } else {
        let hintMsg = "已解析 " + lastBatchRows.length + " 款有效 SKU";
        if (skippedCount > 0) {
          hintMsg += "，跳过 " + skippedCount + " 行表头/无效行";
        }
        if (truncated) {
          hintMsg += "（已达单次 50 行上限，超出部分已截断）";
        }
        setBatchHint(hintMsg + "。");
      }
    }
    renderBatchTable();
  }

  function sanitizeCsvCell(val) {
    const raw = String(val == null ? "" : val);
    const trimmed = raw.trimStart();
    const safe = (/^[\t\r]/.test(raw) || /^[=+\-@]/.test(trimmed)) ? "'" + raw : raw;
    return '"' + safe.replace(/"/g, '""') + '"';
  }

  let addBatchBtnTimer = null;

  function flashAddBatchButton(label) {
    const btn = document.getElementById("btnAddSingleToBatch");
    if (!btn) return;
    if (addBatchBtnTimer !== null) {
      clearTimeout(addBatchBtnTimer);
      addBatchBtnTimer = null;
    }
    btn.textContent = label;
    addBatchBtnTimer = setTimeout(() => {
      addBatchBtnTimer = null;
      const curBtn = document.getElementById("btnAddSingleToBatch");
      if (curBtn) {
        curBtn.textContent = t("btnAddSingleToBatch");
      }
    }, 1600);
  }

  function addSingleToBatch() {
    const batchInput = document.getElementById("batchInput");
    if (!batchInput) return;
    const isEn = currentLang === "en";
    const nameEl = document.getElementById("fName");
    const rawName = (nameEl && nameEl.value ? nameEl.value : "").replace(/[\t\r\n]+/g, " ").trim();
    const skuName = rawName || (isEn ? "Unnamed SKU" : "未命名SKU");
    const cost = Math.max(0, numVal("fCostRmb", 0));
    const price = numVal("fPriceUsd", 0);
    const weight = Math.max(0, numVal("fWeightG", 0));
    const l = Math.max(0, numVal("fL", 0));
    const w = Math.max(0, numVal("fW", 0));
    const h = Math.max(0, numVal("fH", 0));
    if (![cost, price, weight, l, w, h].every(Number.isFinite) || cost < 0 || price <= 0) {
      const invalidMsg = isEn
        ? "Cannot add current SKU: please ensure valid numbers and Target Price > 0."
        : "无法加入批量表：请确认单品参数合法且目标售价大于 0。";
      setBatchHint(invalidMsg);
      setSingleActionHint(invalidMsg);
      flashAddBatchButton(isEn ? "Invalid SKU" : "参数无效");
      return;
    }

    const existingRaw = stripUtf8Bom(batchInput.value);
    const existingLines = existingRaw.split(/\r?\n/).filter(ln => ln.trim() !== "");
    let validCount = 0;
    let delim = "\t";
    if (existingLines.length > 0) {
      delim = detectBatchDelimiter(existingLines);
      for (const ln of existingLines) {
        const parts = splitRow(ln, delim);
        if (parts.length < 7) continue;
        const c = parseStrictNum(parts[1]), p = parseStrictNum(parts[2]), wt = parseStrictNum(parts[3]);
        const pl = parseStrictNum(parts[4]), pw = parseStrictNum(parts[5]), ph = parseStrictNum(parts[6]);
        if ([c, p, wt, pl, pw, ph].every(Number.isFinite) && c >= 0 && p > 0) {
          validCount++;
        }
      }
    }

    if (validCount >= 50) {
      const fullMsg = isEn
        ? "Batch table already has 50 valid SKUs (limit reached). Remove a row before adding \"" + skuName + "\"."
        : "批量表已达 50 条有效 SKU 上限，未追加「" + skuName + "」（避免截断丢失），请先删减部分行后再加入。";
      setBatchHint(fullMsg);
      setSingleActionHint(fullMsg);
      flashAddBatchButton(isEn ? "Batch Full (50/50)" : "已满 (50/50)");
      return;
    }

    const formatCell = (val) => {
      const s = String(val);
      if (delim === "," && /[",\r\n]/.test(s)) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    };
    const newRow = [formatCell(skuName), cost, price, weight, l, w, h].join(delim);

    if (existingLines.length === 0) {
      const header = isEn
        ? "SKU\tCost RMB\tPrice USD\tWeight g\tL cm\tW cm\tH cm"
        : "SKU名称\t拿货RMB\t售价USD\t实重g\t长cm\t宽cm\t高cm";
      batchInput.value = [header, newRow].join("\n");
    } else {
      batchInput.value = existingRaw.replace(/\s+$/, "") + "\n" + newRow;
    }

    runBatch();
    let filterReset = false;
    const addedRow = lastBatchRows[lastBatchRows.length - 1];
    if (batchFilter !== "ALL" && addedRow && !getVisibleBatchRows().includes(addedRow)) {
      batchFilter = "ALL";
      filterReset = true;
      renderBatchTable();
    }
    const addedMsg = isEn
      ? "Added \"" + skuName + "\" to batch table (" + lastBatchRows.length + "/50 SKUs)" + (filterReset ? "; filter reset to All." : ".")
      : "已将「" + skuName + "」加入批量表（当前 " + lastBatchRows.length + "/50 款）" + (filterReset ? "，已自动重置筛选为「全部」。" : "。");
    setBatchHint(addedMsg);
    setSingleActionHint(addedMsg);
    flashAddBatchButton(isEn ? "✓ Added (" + lastBatchRows.length + "/50)" : "✓ 已加入 (" + lastBatchRows.length + "/50)");
  }

  function exportCsv() {
    const isEn = currentLang === "en";
    const rows = getVisibleBatchRows();
    if (!rows.length) {
      if (isEn) {
        setBatchHint(lastBatchRows.length === 0 ? "No batch data to export. Import or run SKUs first." : "No SKUs match the current filter. Switch filters before exporting.");
      } else {
        setBatchHint(lastBatchRows.length === 0 ? "暂无可导出的批量数据，请先导入或计算 SKU。" : "当前筛选条件下无可导出 SKU，请切换筛选后再导出。");
      }
      return;
    }
    const chSel = document.getElementById("batchChannel");
    const isBest = !chSel || chSel.value === "best";
    const header = isEn
      ? ["SKU", "Price USD", "Chargeable kg", "Dim Risk", "Landed USD", isBest ? "Best Channel" : "Channel", isBest ? "Best Margin %" : "Net Margin %", "Verdict"]
      : ["SKU", "售价USD", "计费重kg", "抛重风险", "落地成本USD", isBest ? "最优平台" : "指定平台", isBest ? "最高净利率%" : "平台净利率%", "裁决"];
    const lines = [header.join(",")].concat(rows.map(r => {
      const ch = getBatchRowChannel(r);
      const chCell = isBest ? sanitizeCsvCell(localizeChannelName(r.best.name)) : sanitizeCsvCell(localizeChannelName(ch.name));
      return [
        sanitizeCsvCell(r.sku_name),
        r.price.toFixed(2), r.chargeKg.toFixed(3), r.isDimTrap ? "DIM_TRAP" : "OK",
        r.landed.toFixed(2), chCell, ch.margin.toFixed(1), ch.verdict
      ].join(",");
    }));
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    saveBlobFile(
      blob,
      "landedsku_go_kill_matrix.csv",
      { "text/csv": [".csv"] },
      "UTF-8 CSV"
    ).then(res => {
      if (res && res.status === "saved") {
        setBatchHint(t("exportCsvSaved") + " (" + res.name + ")");
      }
    });
  }

  async function saveBlobFile(blob, suggestedName, acceptMap, description) {
    if (typeof window !== "undefined" && typeof window.showSaveFilePicker === "function") {
      try {
        const opts = { suggestedName: suggestedName };
        if (acceptMap) {
          opts.types = [{ description: description || suggestedName, accept: acceptMap }];
        }
        const handle = await window.showSaveFilePicker(opts);
        const writable = await handle.createWritable();
        try {
          await writable.write(blob);
          await writable.close();
        } catch (writeErr) {
          if (writable && typeof writable.abort === "function") {
            try {
              await writable.abort();
            } catch (_) {
              // Ignore abort error
            }
          }
          throw writeErr;
        }
        return { status: "saved", method: "picker", name: (handle && handle.name) || suggestedName };
      } catch (err) {
        if (err && err.name === "AbortError") {
          return { status: "cancelled", method: "picker", name: suggestedName };
        }
        // Gracefully fall back to Blob anchor download for non-cancel errors
      }
    }
    const a = document.createElement("a");
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { status: "saved", method: "download", name: suggestedName };
  }

  const XLSX_RATE_SPECS = [
    ["fx_rmb_per_usd", "FX Rate (RMB / USD)", "RMB/USD"],
    ["dim_divisor_cm", "Volumetric Divisor (L*W*H / div)", "cm^3/kg (5000 air express / 6000 air cargo)"],
    ["freight_usd_per_kg", "First-Mile Freight Rate", "USD/kg"],
    ["base_duty_pct", "Base MFN Duty", "%"],
    ["section301_tariff_pct", "Section 301 / Post-De-Minimis Tariff", "%"],
    ["customs_clearance_usd", "Customs Clearance / Brokerage", "USD/unit"],
    ["return_rate_pct", "Return / Damage Allowance", "% of price"],
    ["target_ad_acos_pct", "Target Ad ACOS / TACOS", "% of price"],
    ["amazon_referral_pct", "Amazon FBA Referral Fee", "% of price"],
    ["amazon_fba_fulfillment_usd", "Amazon FBA Fulfillment Fee", "USD/unit"],
    ["amazon_placement_and_storage_usd", "Amazon Placement & Storage", "USD/unit"],
    ["tiktok_referral_pct", "TikTok Shop Referral Fee", "% of price"],
    ["tiktok_affiliate_pct", "TikTok Shop Affiliate Commission", "% of price"],
    ["tiktok_local_ship_usd", "TikTok Shop Local Shipping", "USD/unit"],
    ["temu_semi_commission_pct", "Temu Semi-Managed Commission", "% of price"],
    ["temu_local_ship_usd", "Temu Local Shipping", "USD/unit"],
    ["shopify_payment_pct", "Shopify Payment Processing %", "% of price"],
    ["shopify_payment_fixed_usd", "Shopify Payment Fixed Fee", "USD/order"],
    ["shopify_local_ship_usd", "Shopify Local Shipping", "USD/unit"],
    ["etsy_referral_pct", "Etsy Transaction / Referral Fee", "% of price"],
    ["etsy_payment_pct", "Etsy Payment Processing %", "% of price"],
    ["etsy_payment_fixed_usd", "Etsy Payment Fixed Fee", "USD/order"],
    ["etsy_offsite_ad_pct", "Etsy Offsite Ads Fee", "% of price"],
    ["etsy_local_ship_usd", "Etsy Local Shipping", "USD/unit"]
  ];

  const CRC32_TABLE = (function () {
    const tbl = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      tbl[i] = c >>> 0;
    }
    return tbl;
  })();

  function crc32Bytes(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function packZipStore(entries) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    let centralSize = 0;

    entries.forEach(entry => {
      const nameBytes = encoder.encode(entry.name);
      const dataBytes = entry.data instanceof Uint8Array ? entry.data : encoder.encode(String(entry.data));
      const crc = crc32Bytes(dataBytes);
      const size = dataBytes.length;

      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x0021, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x0021, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      centralHeader.set(nameBytes, 46);

      localParts.push(localHeader, dataBytes);
      centralParts.push(centralHeader);
      offset += localHeader.length + dataBytes.length;
      centralSize += centralHeader.length;
    });

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    localParts.forEach(part => {
      out.set(part, pos);
      pos += part.length;
    });
    centralParts.forEach(part => {
      out.set(part, pos);
      pos += part.length;
    });
    out.set(eocd, pos);
    return out;
  }

  function stripXmlIllegalChars(text) {
    return String(text == null ? "" : text).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  }

  function sanitizeXlsxText(value) {
    const text = stripXmlIllegalChars(value);
    if (!text) return "";
    const trimmed = text.trimStart();
    if (/^[=+\-\t\r@]/.test(text) || /^[=+\-@]/.test(trimmed)) {
      return "'" + text;
    }
    return text;
  }

  function escapeXmlText(text) {
    return stripXmlIllegalChars(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function xlsxInlineStrCell(ref, text, style, sanitize) {
    const cleaned = sanitize ? sanitizeXlsxText(text) : stripXmlIllegalChars(text);
    const escaped = escapeXmlText(cleaned);
    const sAttr = style ? ' s="' + style + '"' : "";
    const needsPreserve = Boolean(cleaned) && /^\s|\s$|[\t\n\r]/.test(cleaned);
    const spaceAttr = needsPreserve ? ' xml:space="preserve"' : "";
    return '<c r="' + ref + '"' + sAttr + ' t="inlineStr"><is><t' + spaceAttr + ">" + escaped + "</t></is></c>";
  }

  function xlsxNumCell(ref, value, style) {
    const num = Number(value);
    const safeNum = Number.isFinite(num) ? num : 0;
    const sAttr = style ? ' s="' + style + '"' : "";
    return '<c r="' + ref + '"' + sAttr + "><v>" + String(safeNum) + "</v></c>";
  }

  function xlsxFormulaNumCell(ref, formula, cachedValue, style) {
    const num = Number(cachedValue);
    const safeNum = Number.isFinite(num) ? num : 0;
    const sAttr = style ? ' s="' + style + '"' : "";
    return '<c r="' + ref + '"' + sAttr + "><f>" + escapeXmlText(formula) + "</f><v>" + String(safeNum) + "</v></c>";
  }

  function xlsxFormulaStrCell(ref, formula, cachedValue, style) {
    const sAttr = style ? ' s="' + style + '"' : "";
    return '<c r="' + ref + '"' + sAttr + ' t="str"><f>' + escapeXmlText(formula) + "</f><v>" + escapeXmlText(cachedValue) + "</v></c>";
  }

  function buildXlsxBytes(rows, cfg, targetMarginPct) {
    const ooxmlNs = ["ht", "tp://schemas.openxmlformats.org"].join("");
    const nsMain = ooxmlNs + "/spreadsheetml/2006/main";
    const nsRel = ooxmlNs + "/officeDocument/2006/relationships";
    const nsPkgRel = ooxmlNs + "/package/2006/relationships";
    const nsCt = ooxmlNs + "/package/2006/content-types";
    const targetMargin = Number.isFinite(targetMarginPct) ? Math.min(95, Math.max(0, targetMarginPct)) : 20;
    const rateRefs = {};
    const ratesRowsXml = [];

    const banner = "LandedSKU Companion Workbook — Editable Rates & Assumptions";
    const disclaimer = "Reference defaults as of 2026-11. All rates are user-overridable estimates for business planning only — not tax, customs, or legal advice.";
    ratesRowsXml.push('<row r="1">' + xlsxInlineStrCell("A1", banner, 2, false) + "</row>");
    ratesRowsXml.push('<row r="2">' + xlsxInlineStrCell("A2", disclaimer, 2, false) + "</row>");
    ratesRowsXml.push(
      '<row r="3">' +
      xlsxInlineStrCell("A3", "Key", 1, false) +
      xlsxInlineStrCell("B3", "Parameter", 1, false) +
      xlsxInlineStrCell("C3", "Value", 1, false) +
      xlsxInlineStrCell("D3", "Unit / Notes", 1, false) +
      "</row>"
    );

    XLSX_RATE_SPECS.forEach((spec, i) => {
      const idx = i + 4;
      const key = spec[0];
      const label = spec[1];
      const unitNote = spec[2];
      rateRefs[key] = "Rates!$C$" + idx;
      ratesRowsXml.push(
        '<row r="' + idx + '">' +
        xlsxInlineStrCell("A" + idx, key, 0, false) +
        xlsxInlineStrCell("B" + idx, label, 0, false) +
        xlsxNumCell("C" + idx, cfg[key], 3) +
        xlsxInlineStrCell("D" + idx, unitNote, 0, false) +
        "</row>"
      );
    });

    const targetRow = 4 + XLSX_RATE_SPECS.length;
    rateRefs.target_margin_pct = "Rates!$C$" + targetRow;
    ratesRowsXml.push(
      '<row r="' + targetRow + '">' +
      xlsxInlineStrCell("A" + targetRow, "target_margin_pct", 0, false) +
      xlsxInlineStrCell("B" + targetRow, "Target Net Margin (%)", 0, false) +
      xlsxNumCell("C" + targetRow, targetMargin, 3) +
      xlsxInlineStrCell("D" + targetRow, "% (reverse min-price planning target)", 0, false) +
      "</row>"
    );

    const sheet1Xml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="' + nsMain + '">' +
      "<cols>" +
      '<col min="1" max="1" width="34" customWidth="1"/>' +
      '<col min="2" max="2" width="38" customWidth="1"/>' +
      '<col min="3" max="3" width="14" customWidth="1"/>' +
      '<col min="4" max="4" width="44" customWidth="1"/>' +
      "</cols>" +
      "<sheetData>" +
      ratesRowsXml.join("") +
      "</sheetData>" +
      "</worksheet>";

    const isEn = currentLang === "en";
    const matrixHeaders = isEn
      ? [
        ["A", "SKU"],
        ["B", "Cost RMB"],
        ["C", "Price USD"],
        ["D", "Weight g"],
        ["E", "Length cm"],
        ["F", "Width cm"],
        ["G", "Height cm"],
        ["H", "COGS USD"],
        ["I", "Vol kg"],
        ["J", "Charge kg"],
        ["K", "Dim Risk"],
        ["L", "Freight USD"],
        ["M", "Tariff USD"],
        ["N", "Landed USD"],
        ["O", "Amazon FBA Margin %"],
        ["P", "TikTok Shop Margin %"],
        ["Q", "Temu Local Margin %"],
        ["R", "Shopify DTC Margin %"],
        ["S", "Etsy Margin %"],
        ["T", "Best Margin %"],
        ["U", "Verdict"]
      ]
      : [
        ["A", "SKU"],
        ["B", "拿货RMB"],
        ["C", "售价USD"],
        ["D", "实重g"],
        ["E", "长cm"],
        ["F", "宽cm"],
        ["G", "高cm"],
        ["H", "COGS USD"],
        ["I", "体积重kg"],
        ["J", "计费重kg"],
        ["K", "抛重警告"],
        ["L", "头程运费USD"],
        ["M", "关税USD"],
        ["N", "落地成本USD"],
        ["O", "Amazon FBA净利率(%)"],
        ["P", "TikTok Shop净利率(%)"],
        ["Q", "Temu半托管净利率(%)"],
        ["R", "Shopify DTC净利率(%)"],
        ["S", "Etsy净利率(%)"],
        ["T", "最优净利率(%)"],
        ["U", "综合裁决"]
      ];

    const matrixRowsXml = [
      '<row r="1">' +
      matrixHeaders.map(h => xlsxInlineStrCell(h[0] + "1", h[1], 1, false)).join("") +
      "</row>"
    ];

    const rFx = rateRefs.fx_rmb_per_usd;
    const rDiv = rateRefs.dim_divisor_cm;
    const rFreight = rateRefs.freight_usd_per_kg;
    const rBaseDuty = rateRefs.base_duty_pct;
    const rS301 = rateRefs.section301_tariff_pct;
    const rClear = rateRefs.customs_clearance_usd;
    const rRet = rateRefs.return_rate_pct;
    const rAd = rateRefs.target_ad_acos_pct;
    const rAmzRef = rateRefs.amazon_referral_pct;
    const rAmzFba = rateRefs.amazon_fba_fulfillment_usd;
    const rAmzStore = rateRefs.amazon_placement_and_storage_usd;
    const rTtRef = rateRefs.tiktok_referral_pct;
    const rTtAff = rateRefs.tiktok_affiliate_pct;
    const rTtShip = rateRefs.tiktok_local_ship_usd;
    const rTemuComm = rateRefs.temu_semi_commission_pct;
    const rTemuShip = rateRefs.temu_local_ship_usd;
    const rShopPct = rateRefs.shopify_payment_pct;
    const rShopFix = rateRefs.shopify_payment_fixed_usd;
    const rShopShip = rateRefs.shopify_local_ship_usd;
    const rEtsyRef = rateRefs.etsy_referral_pct;
    const rEtsyPct = rateRefs.etsy_payment_pct;
    const rEtsyFix = rateRefs.etsy_payment_fixed_usd;
    const rEtsyAd = rateRefs.etsy_offsite_ad_pct;
    const rEtsyShip = rateRefs.etsy_local_ship_usd;

    rows.forEach((row, i) => {
      const inp = row.input || {
        sku_name: row.sku_name || "",
        cost_rmb: row.costRmb || 0,
        sell_price_usd: row.price || 0.01,
        weight_g: (row.actualKg || 0) * 1000,
        length_cm: 0,
        width_cm: 0,
        height_cm: 0
      };
      const res = evaluateSku(inp, cfg, targetMargin);
      const rawName = String(inp.sku_name || "").trim() ? String(inp.sku_name) : "Unnamed SKU";
      const r = i + 2;

      const fCogs = "B" + r + "/" + rFx;
      const fVol = "(MAX(0,E" + r + ")*MAX(0,F" + r + ")*MAX(0,G" + r + "))/" + rDiv;
      const fChg = "MAX(MAX(0,D" + r + ")/1000,I" + r + ")";
      const fDim = "IF(I" + r + ">(MAX(0,D" + r + ")/1000)*1.15,\"DIM_TRAP\",\"OK\")";
      const fFreight = "J" + r + "*" + rFreight;
      const fTariff = "H" + r + "*(" + rBaseDuty + "+" + rS301 + ")/100";
      const fLanded = "H" + r + "+L" + r + "+M" + r + "+" + rClear;

      const commonPct = "C" + r + "*(" + rRet + "+" + rAd + ")/100";
      const fAmz = "((C" + r + "-N" + r + "-C" + r + "*" + rAmzRef + "/100-(" + rAmzFba + "+" + rAmzStore + ")-" + commonPct + ")/C" + r + ")*100";
      const fTt = "((C" + r + "-N" + r + "-C" + r + "*(" + rTtRef + "+" + rTtAff + ")/100-" + rTtShip + "-" + commonPct + ")/C" + r + ")*100";
      const fTemu = "((C" + r + "-N" + r + "-C" + r + "*" + rTemuComm + "/100-" + rTemuShip + "-" + commonPct + ")/C" + r + ")*100";
      const fShop = "((C" + r + "-N" + r + "-(C" + r + "*" + rShopPct + "/100+" + rShopFix + ")-" + rShopShip + "-" + commonPct + ")/C" + r + ")*100";
      const fEtsy = "((C" + r + "-N" + r + "-(C" + r + "*(" + rEtsyRef + "+" + rEtsyPct + "+" + rEtsyAd + ")/100+" + rEtsyFix + ")-" + rEtsyShip + "-" + commonPct + ")/C" + r + ")*100";
      const fBest = "MAX(O" + r + ":S" + r + ")";
      const fVerdict = "IF(T" + r + ">=20,\"GO\",IF(T" + r + ">=10,\"TUNE\",\"KILL\"))";

      const dimCached = res.isDimTrap ? "DIM_TRAP" : "OK";
      const ch = res.channels;

      const rowCells = [
        xlsxInlineStrCell("A" + r, rawName, 0, true),
        xlsxNumCell("B" + r, inp.cost_rmb, 4),
        xlsxNumCell("C" + r, inp.sell_price_usd, 4),
        xlsxNumCell("D" + r, inp.weight_g, 0),
        xlsxNumCell("E" + r, inp.length_cm, 0),
        xlsxNumCell("F" + r, inp.width_cm, 0),
        xlsxNumCell("G" + r, inp.height_cm, 0),
        xlsxFormulaNumCell("H" + r, fCogs, Number(res.cogs.toFixed(2)), 4),
        xlsxFormulaNumCell("I" + r, fVol, Number(res.volKg.toFixed(4)), 5),
        xlsxFormulaNumCell("J" + r, fChg, Number(res.chargeKg.toFixed(4)), 5),
        xlsxFormulaStrCell("K" + r, fDim, dimCached, 0),
        xlsxFormulaNumCell("L" + r, fFreight, Number(res.freight.toFixed(2)), 4),
        xlsxFormulaNumCell("M" + r, fTariff, Number(res.tariff.toFixed(2)), 4),
        xlsxFormulaNumCell("N" + r, fLanded, Number(res.landed.toFixed(2)), 4),
        xlsxFormulaNumCell("O" + r, fAmz, Number(ch[0].margin.toFixed(1)), 6),
        xlsxFormulaNumCell("P" + r, fTt, Number(ch[1].margin.toFixed(1)), 6),
        xlsxFormulaNumCell("Q" + r, fTemu, Number(ch[2].margin.toFixed(1)), 6),
        xlsxFormulaNumCell("R" + r, fShop, Number(ch[3].margin.toFixed(1)), 6),
        xlsxFormulaNumCell("S" + r, fEtsy, Number(ch[4].margin.toFixed(1)), 6),
        xlsxFormulaNumCell("T" + r, fBest, Number(res.best.margin.toFixed(1)), 6),
        xlsxFormulaStrCell("U" + r, fVerdict, res.best.verdict, 0)
      ];
      matrixRowsXml.push('<row r="' + r + '">' + rowCells.join("") + "</row>");
    });

    const sheet2Xml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="' + nsMain + '">' +
      "<cols>" +
      '<col min="1" max="1" width="28" customWidth="1"/>' +
      '<col min="2" max="14" width="13" customWidth="1"/>' +
      '<col min="15" max="20" width="18" customWidth="1"/>' +
      '<col min="21" max="21" width="12" customWidth="1"/>' +
      "</cols>" +
      "<sheetData>" +
      matrixRowsXml.join("") +
      "</sheetData>" +
      "</worksheet>";

    const contentTypesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="' + nsCt + '">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      "</Types>";

    const relsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="' + nsPkgRel + '">' +
      '<Relationship Id="rId1" Type="' + nsRel + '/officeDocument" Target="xl/workbook.xml"/>' +
      "</Relationships>";

    const workbookXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="' + nsMain + '" ' +
      'xmlns:r="' + nsRel + '">' +
      "<sheets>" +
      '<sheet name="Rates" sheetId="1" r:id="rId1"/>' +
      '<sheet name="SKU_Matrix" sheetId="2" r:id="rId2"/>' +
      "</sheets>" +
      "</workbook>";

    const workbookRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="' + nsPkgRel + '">' +
      '<Relationship Id="rId1" Type="' + nsRel + '/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="' + nsRel + '/worksheet" Target="worksheets/sheet2.xml"/>' +
      '<Relationship Id="rId3" Type="' + nsRel + '/styles" Target="styles.xml"/>' +
      "</Relationships>";

    const stylesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="' + nsMain + '">' +
      '<numFmts count="2">' +
      '<numFmt numFmtId="164" formatCode="0.0000"/>' +
      '<numFmt numFmtId="165" formatCode="0.0"/>' +
      "</numFmts>" +
      '<fonts count="3">' +
      '<font><sz val="11"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
      "</fonts>" +
      '<fills count="4">' +
      '<fill><patternFill patternType="none"/></fill>' +
      '<fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/><bgColor indexed="64"/></patternFill></fill>' +
      "</fills>" +
      '<borders count="2">' +
      "<border><left/><right/><top/><bottom/><diagonal/></border>" +
      "<border>" +
      '<left style="thin"><color rgb="FFCBD5E1"/></left>' +
      '<right style="thin"><color rgb="FFCBD5E1"/></right>' +
      '<top style="thin"><color rgb="FFCBD5E1"/></top>' +
      '<bottom style="thin"><color rgb="FFCBD5E1"/></bottom>' +
      "<diagonal/>" +
      "</border>" +
      "</borders>" +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="7">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
      '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
      '<xf numFmtId="2" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1"/>' +
      '<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      "</cellXfs>" +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      "</styleSheet>";

    return packZipStore([
      { name: "[Content_Types].xml", data: contentTypesXml },
      { name: "_rels/.rels", data: relsXml },
      { name: "xl/workbook.xml", data: workbookXml },
      { name: "xl/_rels/workbook.xml.rels", data: workbookRelsXml },
      { name: "xl/styles.xml", data: stylesXml },
      { name: "xl/worksheets/sheet1.xml", data: sheet1Xml },
      { name: "xl/worksheets/sheet2.xml", data: sheet2Xml }
    ]);
  }

  function exportXlsx() {
    const isEn = currentLang === "en";
    const rows = getVisibleBatchRows();
    if (!rows.length) {
      if (isEn) {
        setBatchHint(lastBatchRows.length === 0 ? "No batch data to export. Import or run SKUs first." : "No SKUs match the current filter. Switch filters before exporting.");
      } else {
        setBatchHint(lastBatchRows.length === 0 ? "暂无可导出的批量数据，请先导入或计算 SKU。" : "当前筛选条件下无可导出 SKU，请切换筛选后再导出。");
      }
      return;
    }
    const cfg = getOverrides();
    const targetMarginPct = Math.min(95, Math.max(0, numVal("fTargetMargin", 20)));
    const xlsxBytes = buildXlsxBytes(rows, cfg, targetMarginPct);
    const blob = new Blob([xlsxBytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    saveBlobFile(
      blob,
      "landedsku_go_kill_matrix.xlsx",
      { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] },
      "Excel Workbook (.xlsx)"
    ).then(res => {
      if (res && res.status === "saved") {
        setBatchHint(t("exportXlsxSaved") + " (" + res.name + ")");
      }
    });
  }

  function openTeardownDrawer() {
    const drawer = document.getElementById("teardownDrawer");
    if (!drawer) return;
    renderTeardownDrawer();
    drawer.classList.add("td-open");
    drawer.setAttribute("aria-hidden", "false");
  }

  function closeTeardownDrawer() {
    const drawer = document.getElementById("teardownDrawer");
    if (!drawer) return;
    drawer.classList.remove("td-open");
    drawer.setAttribute("aria-hidden", "true");
  }

  function loadTeardownToSingle(item) {
    if (!item) return;
    const disp = getTeardownDisplay(item);
    document.getElementById("fName").value = disp.sku_name;
    document.getElementById("fCostRmb").value = String(item.cost_rmb);
    document.getElementById("fPriceUsd").value = String(item.sell_price_usd);
    document.getElementById("fWeightG").value = String(item.weight_g);
    document.getElementById("fL").value = String(item.length_cm);
    document.getElementById("fW").value = String(item.width_cm);
    document.getElementById("fH").value = String(item.height_cm);
    renderSingle();
    closeTeardownDrawer();
    const shell = document.getElementById("appShell");
    if (shell && shell.getAttribute("data-view") !== "single") {
      switchWorkbenchView("single");
    }
    const singleSec = document.getElementById("singleSkuSection");
    if (singleSec && typeof singleSec.scrollIntoView === "function") {
      singleSec.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function importTeardownsToBatch() {
    const batchInput = document.getElementById("batchInput");
    if (!batchInput) return;
    const isEn = currentLang === "en";
    const header = isEn
      ? "SKU\tCost RMB\tPrice USD\tWeight g\tL cm\tW cm\tH cm"
      : "SKU名称\t拿货RMB\t售价USD\t实重g\t长cm\t宽cm\t高cm";
    const rows = NICHE_TEARDOWNS.map(item => {
      const disp = getTeardownDisplay(item);
      return [
        disp.sku_name,
        item.cost_rmb,
        item.sell_price_usd,
        item.weight_g,
        item.length_cm,
        item.width_cm,
        item.height_cm
      ].join("\t");
    });
    batchInput.value = [header].concat(rows).join("\n");
    runBatch();
    setBatchHint(isEn
      ? "Imported " + lastBatchRows.length + " SKUs from Niche Cost Teardowns."
      : "已从 10 大类目拆解库一键导入 " + lastBatchRows.length + " 款 SKU。");
    closeTeardownDrawer();
    const batchSec = document.getElementById("batchSection");
    if (batchSec && typeof batchSec.scrollIntoView === "function") {
      batchSec.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function renderTeardownDrawer() {
    const listEl = document.getElementById("teardownList");
    if (!listEl) return;
    const isEn = currentLang === "en";
    const cfg = getOverrides();
    let goCount = 0;
    let tuneCount = 0;
    let killCount = 0;
    let trapCount = 0;

    const evaluated = NICHE_TEARDOWNS.map(item => {
      const res = evaluateSku(item, cfg);
      if (res.best.verdict === "GO") goCount++;
      else if (res.best.verdict === "TUNE") tuneCount++;
      else killCount++;
      if (res.isDimTrap) trapCount++;
      return { item, res };
    });

    const statsEl = document.getElementById("teardownStats");
    if (statsEl) {
      statsEl.textContent = isEn
        ? "Total " + evaluated.length + " SKUs · GO " + goCount + " · TUNE " + tuneCount + " · KILL " + killCount + " · Dim Trap " + trapCount
        : "共 " + evaluated.length + " 款 · GO " + goCount + " · TUNE " + tuneCount + " · KILL " + killCount + " · 抛重陷阱 " + trapCount;
    }

    document.querySelectorAll("[data-teardown-filter]").forEach(btn => {
      btn.classList.toggle("td-active", btn.dataset.teardownFilter === teardownFilter);
    });

    const visible = evaluated.filter(({ res }) => {
      if (teardownFilter === "ALL") return true;
      if (teardownFilter === "TRAP") return Boolean(res.isDimTrap);
      return res.best.verdict === teardownFilter;
    });

    listEl.innerHTML = "";
    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "td-empty";
      const filterLabel = formatFilterLabel(teardownFilter);
      empty.textContent = isEn
        ? "No niche teardowns match the current rates and filter (" + filterLabel + "). Switch filters to view other cases."
        : "当前费率与筛选（" + filterLabel + "）下暂无匹配类目 SKU，可切换筛选查看其他拆解案例。";
      listEl.appendChild(empty);
      return;
    }

    visible.forEach(({ item, res }) => {
      const disp = getTeardownDisplay(item);
      const card = document.createElement("article");
      card.className = "td-card";

      const top = document.createElement("div");
      top.className = "td-card-top";
      const titleBox = document.createElement("div");
      const nicheEl = document.createElement("span");
      nicheEl.className = "td-niche";
      nicheEl.textContent = disp.niche;
      const nameEl = document.createElement("div");
      nameEl.className = "td-card-title";
      nameEl.style.marginTop = "4px";
      nameEl.textContent = disp.sku_name;
      titleBox.appendChild(nicheEl);
      titleBox.appendChild(nameEl);

      const badges = document.createElement("div");
      badges.className = "td-badges";
      if (res.isDimTrap) {
        const trapBadge = document.createElement("span");
        trapBadge.className = "td-trap-pill";
        trapBadge.textContent = isEn ? "⚠ Dim Trap" : "⚠ 抛重陷阱";
        badges.appendChild(trapBadge);
      }
      const verdictBadge = document.createElement("span");
      verdictBadge.className = "pill " + pillClass(res.best.verdict);
      verdictBadge.textContent = res.best.verdict;
      badges.appendChild(verdictBadge);

      top.appendChild(titleBox);
      top.appendChild(badges);
      card.appendChild(top);

      const metrics = document.createElement("div");
      metrics.className = "td-metrics";
      const metricDefs = isEn
        ? [
          ["Landed Cost", "$" + res.landed.toFixed(2)],
          ["Best Channel", localizeChannelName(res.best.name)],
          ["Best Margin", res.best.margin.toFixed(1) + "%"]
        ]
        : [
          ["落地成本", "$" + res.landed.toFixed(2)],
          ["最优平台", res.best.name],
          ["最高净利率", res.best.margin.toFixed(1) + "%"]
        ];
      metricDefs.forEach(([lbl, val]) => {
        const box = document.createElement("div");
        const lEl = document.createElement("div");
        lEl.className = "td-metric-lbl";
        lEl.textContent = lbl;
        const vEl = document.createElement("div");
        vEl.className = "td-metric-val mono";
        vEl.textContent = val;
        box.appendChild(lEl);
        box.appendChild(vEl);
        metrics.appendChild(box);
      });
      card.appendChild(metrics);

      const noteEl = document.createElement("div");
      noteEl.className = "td-note";
      noteEl.textContent = (isEn ? "Teardown: " : "避坑拆解：") + disp.note;
      card.appendChild(noteEl);

      const foot = document.createElement("div");
      foot.className = "td-card-foot";
      const specs = document.createElement("span");
      specs.className = "td-specs mono";
      specs.textContent = isEn
        ? "¥" + item.cost_rmb + " → $" + item.sell_price_usd.toFixed(2) + " · Actual " + item.weight_g + "g / Charge " + res.chargeKg.toFixed(2) + "kg"
        : "¥" + item.cost_rmb + " → $" + item.sell_price_usd.toFixed(2) + " · 实重 " + item.weight_g + "g / 计费 " + res.chargeKg.toFixed(2) + "kg";
      const loadBtn = document.createElement("button");
      loadBtn.type = "button";
      loadBtn.className = "btn";
      loadBtn.textContent = isEn ? "Load to Calculator" : "载入单品试算";
      loadBtn.addEventListener("click", () => loadTeardownToSingle(item));
      foot.appendChild(specs);
      foot.appendChild(loadBtn);
      card.appendChild(foot);

      listEl.appendChild(card);
    });
  }

  function setSingleActionHint(msg) {
    const hint = document.getElementById("singleActionHint");
    if (hint) {
      hint.textContent = msg || "";
    }
  }

  function copyTextToClipboard(text) {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => copyTextFallback(text));
    }
    return Promise.resolve(copyTextFallback(text));
  }

  function copyTextFallback(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      ta.style.left = "-9999px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (_) {
      return false;
    }
  }

  function encodeBase64Url(str) {
    let binary = "";
    if (typeof TextEncoder !== "undefined") {
      const bytes = new TextEncoder().encode(str);
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
    } else {
      binary = unescape(encodeURIComponent(str));
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodeBase64Url(token) {
    const normalized = String(token || "").replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + "=".repeat(padLen);
    const binary = atob(padded);
    if (typeof TextDecoder !== "undefined") {
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new TextDecoder("utf-8").decode(bytes);
    }
    return decodeURIComponent(escape(binary));
  }

  function isSafeKey(key) {
    return typeof key === "string" && !RESERVED_PROFILE_NAMES.has(key);
  }

  function collectWorkspaceSnapshot() {
    const sku = {
      sku_name: (document.getElementById("fName") ? document.getElementById("fName").value.trim() : ""),
      cost_rmb: Math.max(0, numVal("fCostRmb", 0)),
      sell_price_usd: Math.max(0.01, numVal("fPriceUsd", 19.99)),
      weight_g: Math.max(0, numVal("fWeightG", 0)),
      length_cm: Math.max(0, numVal("fL", 0)),
      width_cm: Math.max(0, numVal("fW", 0)),
      height_cm: Math.max(0, numVal("fH", 0))
    };
    const cfg = getOverrides();
    const rates = {};
    Object.keys(DEFAULTS).forEach(k => {
      if (isSafeKey(k) && Math.abs(cfg[k] - DEFAULTS[k]) > 1e-9) {
        rates[k] = cfg[k];
      }
    });
    const targetMargin = Math.min(95, Math.max(0, numVal("fTargetMargin", 20)));
    const qtyInput = document.getElementById("fOrderQty");
    const rawQty = qtyInput ? parseFloat(qtyInput.value) : 300;
    const orderQty = Number.isFinite(rawQty) && rawQty >= 1 ? Math.floor(rawQty) : 300;
    const promoInput = document.getElementById("fPromoDiscount");
    const rawPromo = promoInput ? parseFloat(promoInput.value) : 0;
    const promoDiscount = Number.isFinite(rawPromo) ? Math.min(90, Math.max(0, rawPromo)) : 0;
    const cvrInput = document.getElementById("fAdCvr");
    const rawCvr = cvrInput ? parseFloat(cvrInput.value) : 10;
    const adCvr = Number.isFinite(rawCvr) ? Math.min(100, Math.max(0.1, rawCvr)) : 10;
    return {
      v: 1,
      sku: sku,
      rates: rates,
      targetMargin: targetMargin,
      orderQty: orderQty,
      promoDiscount: promoDiscount,
      adCvr: adCvr,
      lang: currentLang === "en" ? "en" : "zh"
    };
  }

  function sanitizeSnapshot(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return null;
    }
    const rawKeys = Object.keys(raw);
    for (let i = 0; i < rawKeys.length; i++) {
      if (!isSafeKey(rawKeys[i])) {
        return null;
      }
    }
    const rawSku = raw.sku;
    if (!rawSku || typeof rawSku !== "object" || Array.isArray(rawSku)) {
      return null;
    }
    const skuKeys = Object.keys(rawSku);
    for (let i = 0; i < skuKeys.length; i++) {
      if (!isSafeKey(skuKeys[i])) {
        return null;
      }
    }
    const numFields = [
      ["cost_rmb", 0],
      ["sell_price_usd", 0.01],
      ["weight_g", 0],
      ["length_cm", 0],
      ["width_cm", 0],
      ["height_cm", 0]
    ];
    const cleanSku = {
      sku_name: typeof rawSku.sku_name === "string" ? rawSku.sku_name.slice(0, 120) : ""
    };
    for (let i = 0; i < numFields.length; i++) {
      const field = numFields[i][0];
      const minVal = numFields[i][1];
      const val = rawSku[field];
      if (typeof val !== "number" || !Number.isFinite(val) || val < minVal) {
        return null;
      }
      cleanSku[field] = val;
    }

    const cleanRates = {};
    if (raw.rates !== undefined) {
      if (!raw.rates || typeof raw.rates !== "object" || Array.isArray(raw.rates)) {
        return null;
      }
      const rKeys = Object.keys(raw.rates);
      for (let i = 0; i < rKeys.length; i++) {
        const k = rKeys[i];
        if (!isSafeKey(k) || !Object.prototype.hasOwnProperty.call(DEFAULTS, k)) {
          continue;
        }
        const v = raw.rates[k];
        if (typeof v !== "number" || !Number.isFinite(v)) {
          return null;
        }
        const minR = k === "fx_rmb_per_usd" ? 0.1 : (k === "dim_divisor_cm" ? 1 : 0);
        if (v < minR) {
          return null;
        }
        cleanRates[k] = v;
      }
    }

    const targetMargin = (typeof raw.targetMargin === "number" && Number.isFinite(raw.targetMargin))
      ? Math.min(95, Math.max(0, raw.targetMargin))
      : 20;
    const orderQty = (typeof raw.orderQty === "number" && Number.isFinite(raw.orderQty) && raw.orderQty >= 1)
      ? Math.min(1000000, Math.floor(raw.orderQty))
      : 300;
    const promoDiscount = (typeof raw.promoDiscount === "number" && Number.isFinite(raw.promoDiscount))
      ? Math.min(90, Math.max(0, raw.promoDiscount))
      : 0;
    const adCvr = (typeof raw.adCvr === "number" && Number.isFinite(raw.adCvr))
      ? Math.min(100, Math.max(0.1, raw.adCvr))
      : 10;
    const lang = raw.lang === "en" ? "en" : (raw.lang === "zh" ? "zh" : null);

    return {
      v: 1,
      sku: cleanSku,
      rates: cleanRates,
      targetMargin: targetMargin,
      orderQty: orderQty,
      promoDiscount: promoDiscount,
      adCvr: adCvr,
      lang: lang
    };
  }

  function encodeShareSnapshot(snapshot) {
    const src = snapshot || collectWorkspaceSnapshot();
    const payload = {
      v: 1,
      sku: src.sku,
      targetMargin: src.targetMargin,
      orderQty: src.orderQty,
      lang: src.lang
    };
    if (src.rates && Object.keys(src.rates).length > 0) {
      payload.rates = src.rates;
    }
    if (typeof src.promoDiscount === "number" && Number.isFinite(src.promoDiscount) && Math.abs(src.promoDiscount) > 1e-9) {
      payload.promoDiscount = src.promoDiscount;
    }
    if (typeof src.adCvr === "number" && Number.isFinite(src.adCvr) && Math.abs(src.adCvr - 10) > 1e-9) {
      payload.adCvr = src.adCvr;
    }
    return encodeBase64Url(JSON.stringify(payload));
  }

  function decodeShareSnapshot(token) {
    try {
      let clean = String(token || "").trim();
      if (clean.startsWith(SHARE_HASH_PREFIX)) {
        clean = clean.slice(SHARE_HASH_PREFIX.length);
      } else if (clean.startsWith("s=")) {
        clean = clean.slice(2);
      }
      if (!clean) {
        return null;
      }
      const jsonStr = decodeBase64Url(clean);
      const parsed = JSON.parse(jsonStr);
      return sanitizeSnapshot(parsed);
    } catch (_) {
      return null;
    }
  }

  function applyWorkspaceSnapshot(snapshot) {
    if (!snapshot || !snapshot.sku) return null;
    const s = snapshot.sku;
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = String(val);
    };
    setVal("fName", s.sku_name);
    setVal("fCostRmb", s.cost_rmb);
    setVal("fPriceUsd", s.sell_price_usd);
    setVal("fWeightG", s.weight_g);
    setVal("fL", s.length_cm);
    setVal("fW", s.width_cm);
    setVal("fH", s.height_cm);

    RATE_INPUT_MAP.forEach(([id, key]) => {
      const val = snapshot.rates && Object.prototype.hasOwnProperty.call(snapshot.rates, key)
        ? snapshot.rates[key]
        : DEFAULTS[key];
      setVal(id, val);
    });
    clearSelectedProfile();
    setVal("fTargetMargin", snapshot.targetMargin);
    if (typeof ensureOrderCashflowSection === "function") {
      ensureOrderCashflowSection();
    }
    if (typeof ensurePromoAdsSection === "function") {
      ensurePromoAdsSection();
    }
    setVal("fOrderQty", snapshot.orderQty);
    setVal("fPromoDiscount", snapshot.promoDiscount !== undefined ? snapshot.promoDiscount : 0);
    setVal("fAdCvr", snapshot.adCvr !== undefined ? snapshot.adCvr : 10);
    return snapshot.lang;
  }

  function saveWorkspaceDraft() {
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        return false;
      }
      const snap = collectWorkspaceSnapshot();
      window.localStorage.setItem(WORKSPACE_DRAFT_STORAGE_KEY, JSON.stringify(snap));
      return true;
    } catch (_) {
      return false;
    }
  }

  function loadWorkspaceDraft() {
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        return null;
      }
      const raw = window.localStorage.getItem(WORKSPACE_DRAFT_STORAGE_KEY);
      if (!raw) {
        return null;
      }
      return sanitizeSnapshot(JSON.parse(raw));
    } catch (_) {
      return null;
    }
  }

  function copyShareLink() {
    const token = encodeShareSnapshot(collectWorkspaceSnapshot());
    const nextHash = SHARE_HASH_PREFIX + token;
    const localBase = window.location.href.split("#")[0];
    const isDesktopShell = typeof window !== "undefined" && Boolean(window.__TAURI__ && window.__TAURI__.core);
    const publicBase = isDesktopShell && typeof window.__LANDEDSKU_PUBLIC_URL__ === "string"
      ? window.__LANDEDSKU_PUBLIC_URL__.trim().split("#")[0]
      : "";
    const baseHref = publicBase || localBase;
    const shareUrl = baseHref + nextHash;
    try {
      if (window.history && typeof window.history.replaceState === "function") {
        window.history.replaceState(null, "", nextHash);
      } else {
        window.location.hash = nextHash;
      }
    } catch (_) {
      try {
        window.location.hash = nextHash;
      } catch (__) {
        // Ignore location hash restrictions
      }
    }
    copyTextToClipboard(shareUrl).then(ok => {
      const msg = ok ? t("shareLinkCopied") : t("shareLinkFailed");
      setSingleActionHint(msg);
      const shell = document.getElementById("appShell");
      if (shell && shell.getAttribute("data-view") === "batch") {
        setBatchHint(msg);
      }
    });
  }

  function buildExecutiveSummary() {
    const isEn = currentLang === "en";
    const sku = {
      sku_name: (document.getElementById("fName") ? document.getElementById("fName").value.trim() : "") || (isEn ? "Untitled SKU" : "未命名 SKU"),
      cost_rmb: Math.max(0, numVal("fCostRmb", 0)),
      sell_price_usd: Math.max(0.01, numVal("fPriceUsd", 19.99)),
      weight_g: Math.max(0, numVal("fWeightG", 0)),
      length_cm: Math.max(0, numVal("fL", 0)),
      width_cm: Math.max(0, numVal("fW", 0)),
      height_cm: Math.max(0, numVal("fH", 0))
    };
    const cfg = getOverrides();
    const targetMarginPct = Math.min(95, Math.max(0, numVal("fTargetMargin", 20)));
    const r = evaluateSku(sku, cfg, targetMarginPct);
    const best = r.best;
    const bestName = localizeChannelName(best.name);

    const beRoasStr = (best.beRoas === "无法保本" && isEn)
      ? "No Breakeven"
      : String(best.beRoas || (isEn ? "N/A" : "无法保本"));
    const minPriceStr = best.minPriceUsd !== null ? "$" + best.minPriceUsd.toFixed(2) : (isEn ? "Unreachable" : "无法达成");
    const maxCostStr = best.maxCostRmb !== null ? "¥" + best.maxCostRmb.toFixed(2) : (isEn ? "Unreachable" : "无法达成");

    if (isEn) {
      const dimNote = r.isDimTrap
        ? "DIM-WEIGHT TRAP (Vol " + r.volKg.toFixed(3) + "kg vs Actual " + r.actualKg.toFixed(3) + "kg)"
        : (r.volKg > r.actualKg
          ? "Mild dim weight (Vol " + r.volKg.toFixed(3) + "kg vs Actual " + r.actualKg.toFixed(3) + "kg)"
          : "Actual weight (No dim penalty)");
      return [
        "[LandedSKU Go/Kill Brief] " + sku.sku_name + " — Verdict: " + best.verdict,
        "1688 Cost -> Sell Price: ¥" + sku.cost_rmb.toFixed(2) + " -> $" + sku.sell_price_usd.toFixed(2) + " (FX " + cfg.fx_rmb_per_usd.toFixed(2) + ")",
        "Unit Landed Cost: $" + r.landed.toFixed(2) + " (COGS $" + r.cogs.toFixed(2) + " + Freight $" + r.freight.toFixed(2) + " + Duty $" + r.tariff.toFixed(2) + " + Clearance $" + r.clearance.toFixed(2) + ")",
        "Chargeable Weight: " + r.chargeKg.toFixed(3) + " kg | " + dimNote,
        "Best Channel: " + bestName + " | Net " + fmtMoney("$", best.net, 2) + "/unit (" + best.margin.toFixed(1) + "%) | Breakeven ROAS " + beRoasStr,
        "Targets (" + targetMarginPct.toFixed(0) + "% Net Margin): Min Price " + minPriceStr + " | Max 1688 Cost " + maxCostStr
      ].join("\n");
    }

    const dimNoteZh = r.isDimTrap
      ? "⚠ 触发抛重陷阱（体积重 " + r.volKg.toFixed(3) + "kg vs 实重 " + r.actualKg.toFixed(3) + "kg）"
      : (r.volKg > r.actualKg
        ? "轻度抛重（体积重 " + r.volKg.toFixed(3) + "kg vs 实重 " + r.actualKg.toFixed(3) + "kg）"
        : "实重计费（无抛重惩罚）");
    return [
      "【LandedSKU 选品简报】" + sku.sku_name + " — 综合裁决：" + best.verdict,
      "拿货价 → 售价：¥" + sku.cost_rmb.toFixed(2) + " → $" + sku.sell_price_usd.toFixed(2) + "（汇率 " + cfg.fx_rmb_per_usd.toFixed(2) + "）",
      "单件落地成本：$" + r.landed.toFixed(2) + "（货 $" + r.cogs.toFixed(2) + " + 运 $" + r.freight.toFixed(2) + " + 税 $" + r.tariff.toFixed(2) + " + 清关 $" + r.clearance.toFixed(2) + "）",
      "计费重：" + r.chargeKg.toFixed(3) + " kg｜" + dimNoteZh,
      "最优平台：" + bestName + "｜单件净利 " + fmtMoney("$", best.net, 2) + "（净利率 " + best.margin.toFixed(1) + "%）｜保本 ROAS " + beRoasStr,
      "目标净利率 " + targetMarginPct.toFixed(0) + "% 反推：目标最低价 " + minPriceStr + "｜1688 最高拿货价 " + maxCostStr
    ].join("\n");
  }

  function copyExecutiveSummary() {
    const summary = buildExecutiveSummary();
    copyTextToClipboard(summary).then(ok => {
      const msg = ok ? t("summaryCopied") : t("summaryCopyFailed");
      setSingleActionHint(msg);
      const shell = document.getElementById("appShell");
      if (shell && shell.getAttribute("data-view") === "batch") {
        setBatchHint(msg);
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    const btnLangToggle = document.getElementById("btnLangToggle");
    if (btnLangToggle) {
      btnLangToggle.addEventListener("click", () => {
        applyLanguage(currentLang === "zh" ? "en" : "zh", true);
      });
    }
    document.querySelectorAll("input").forEach(el => {
      if (el.type === "file" || el.id === "presetProfileName" || el.id === "sbSearchInput") return;
      el.addEventListener("input", () => {
        if (el.id && el.id.startsWith("o")) {
          clearSelectedProfile();
        }
        renderSingle();
        if (lastBatchRows.length > 0 && el.id && el.id.startsWith("o")) {
          runBatch();
        }
      });
    });
    document.getElementById("btnTrapPreset").addEventListener("click", () => {
      document.getElementById("fName").value = currentLang === "en" ? "Plush Cat Laundry Basket (Dim Trap)" : "毛绒猫咪收纳篮（典型抛重坑）";
      document.getElementById("fCostRmb").value = "32";
      document.getElementById("fPriceUsd").value = "22.99";
      document.getElementById("fWeightG").value = "350";
      document.getElementById("fL").value = "35";
      document.getElementById("fW").value = "28";
      document.getElementById("fH").value = "18";
      renderSingle();
    });
    document.getElementById("btnHealthyPreset").addEventListener("click", () => {
      document.getElementById("fName").value = currentLang === "en" ? "Magnetic Silicone Cable Clips 6-Pack" : "磁吸硅胶数据线理线扣6件套";
      document.getElementById("fCostRmb").value = "11";
      document.getElementById("fPriceUsd").value = "19.99";
      document.getElementById("fWeightG").value = "95";
      document.getElementById("fL").value = "12";
      document.getElementById("fW").value = "8";
      document.getElementById("fH").value = "3";
      renderSingle();
    });
    document.getElementById("btnBatchSample").addEventListener("click", () => {
      if (currentLang === "en") {
        document.getElementById("batchInput").value = [
          "SKU\tCost RMB\tPrice USD\tWeight g\tL cm\tW cm\tH cm",
          "Magnetic Cable Clips 6pk\t11\t19.99\t95\t12\t8\t3",
          "Plush Cat Basket (Dim Trap)\t32\t22.99\t350\t35\t28\t18",
          "Stainless Milk Pitcher\t26\t28.99\t310\t13\t10\t11",
          "Pet Hair Remover Roller\t18\t24.99\t210\t20\t12\t6",
          "Travel Bottle Set\t14\t21.99\t160\t16\t11\t5"
        ].join("\n");
        runBatch();
        setBatchHint("Loaded " + lastBatchRows.length + " sample SKUs.");
      } else {
        document.getElementById("batchInput").value = [
          "SKU名称\t拿货RMB\t售价USD\t实重g\t长cm\t宽cm\t高cm",
          "磁吸理线扣6件套\t11\t19.99\t95\t12\t8\t3",
          "毛绒猫咪收纳篮(抛重坑)\t32\t22.99\t350\t35\t28\t18",
          "不锈钢咖啡拉花缸\t26\t28.99\t310\t13\t10\t11",
          "宠物除毛滚轮\t18\t24.99\t210\t20\t12\t6",
          "便携旅行分装瓶套装\t14\t21.99\t160\t16\t11\t5"
        ].join("\n");
        runBatch();
        setBatchHint("已载入 " + lastBatchRows.length + " 款测试 SKU。");
      }
    });
    document.getElementById("btnRunBatch").addEventListener("click", () => {
      setBatchHint("");
      runBatch();
    });
    document.getElementById("btnExportCsv").addEventListener("click", exportCsv);
    const btnExportXlsx = document.getElementById("btnExportXlsx");
    if (btnExportXlsx) {
      btnExportXlsx.addEventListener("click", exportXlsx);
    }
    const btnImportCsv = document.getElementById("btnImportCsv");
    const batchFileInput = document.getElementById("batchFileInput");
    if (btnImportCsv && batchFileInput) {
      btnImportCsv.addEventListener("click", () => batchFileInput.click());
      batchFileInput.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) {
          loadBatchFile(file);
        }
        e.target.value = "";
      });
    }
    const batchInputEl = document.getElementById("batchInput");
    if (batchInputEl) {
      batchInputEl.addEventListener("dragover", (e) => {
        e.preventDefault();
        batchInputEl.classList.add("drag-over");
      });
      batchInputEl.addEventListener("dragleave", () => {
        batchInputEl.classList.remove("drag-over");
      });
      batchInputEl.addEventListener("drop", (e) => {
        e.preventDefault();
        batchInputEl.classList.remove("drag-over");
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) {
          loadBatchFile(file);
        }
      });
    }
    document.querySelectorAll("[data-batch-filter]").forEach(btn => {
      btn.addEventListener("click", () => {
        batchFilter = btn.dataset.batchFilter || "ALL";
        renderBatchTable();
      });
    });
    const batchSortEl = document.getElementById("batchSort");
    if (batchSortEl) {
      batchSortEl.addEventListener("change", renderBatchTable);
    }
    const batchChannelEl = document.getElementById("batchChannel");
    if (batchChannelEl) {
      batchChannelEl.addEventListener("change", renderBatchTable);
    }
    const btnAddSingleToBatch = document.getElementById("btnAddSingleToBatch");
    if (btnAddSingleToBatch) {
      btnAddSingleToBatch.addEventListener("click", addSingleToBatch);
    }
    const btnCopyShareLink = document.getElementById("btnCopyShareLink");
    if (btnCopyShareLink) {
      btnCopyShareLink.addEventListener("click", copyShareLink);
    }
    const btnCopySummary = document.getElementById("btnCopySummary");
    if (btnCopySummary) {
      btnCopySummary.addEventListener("click", copyExecutiveSummary);
    }
    const btnPinBaseline = document.getElementById("btnPinBaseline");
    if (btnPinBaseline) {
      btnPinBaseline.addEventListener("click", pinBaseline);
    }
    const btnResetRates = document.getElementById("btnResetRates");
    if (btnResetRates) {
      btnResetRates.addEventListener("click", resetRates);
    }
    document.querySelectorAll("[data-logistics-preset]").forEach(btn => {
      btn.addEventListener("click", () => {
        applyLogisticsPreset(btn.dataset.logisticsPreset);
      });
    });
    const btnSaveProfile = document.getElementById("btnSaveProfile");
    if (btnSaveProfile) {
      btnSaveProfile.addEventListener("click", saveCurrentProfile);
    }
    const savedProfileSelect = document.getElementById("savedProfileSelect");
    if (savedProfileSelect) {
      savedProfileSelect.addEventListener("change", () => {
        if (savedProfileSelect.value) {
          applySavedProfile(savedProfileSelect.value);
        }
      });
    }
    const btnDeleteProfile = document.getElementById("btnDeleteProfile");
    if (btnDeleteProfile) {
      btnDeleteProfile.addEventListener("click", deleteSavedProfile);
    }
    const sensChannel = document.getElementById("sensitivityChannel");
    if (sensChannel) {
      sensChannel.addEventListener("change", renderSingle);
    }
    const breakdownChannel = document.getElementById("breakdownChannel");
    if (breakdownChannel) {
      breakdownChannel.addEventListener("change", renderSingle);
    }
    document.querySelectorAll("[data-target-margin]").forEach(btn => {
      btn.addEventListener("click", () => {
        const tmInput = document.getElementById("fTargetMargin");
        if (tmInput && btn.dataset.targetMargin !== undefined) {
          tmInput.value = btn.dataset.targetMargin;
        }
        renderSingle();
      });
    });
    const btnTeardownDrawer = document.getElementById("btnTeardownDrawer");
    if (btnTeardownDrawer) {
      btnTeardownDrawer.addEventListener("click", openTeardownDrawer);
    }
    const btnCloseTeardown = document.getElementById("btnCloseTeardown");
    if (btnCloseTeardown) {
      btnCloseTeardown.addEventListener("click", closeTeardownDrawer);
    }
    const teardownBackdrop = document.getElementById("teardownBackdrop");
    if (teardownBackdrop) {
      teardownBackdrop.addEventListener("click", closeTeardownDrawer);
    }
    document.querySelectorAll("[data-teardown-filter]").forEach(btn => {
      btn.addEventListener("click", () => {
        teardownFilter = btn.dataset.teardownFilter || "ALL";
        renderTeardownDrawer();
      });
    });
    const btnTeardownToBatch = document.getElementById("btnTeardownToBatch");
    if (btnTeardownToBatch) {
      btnTeardownToBatch.addEventListener("click", importTeardownsToBatch);
    }
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" || e.key === "Esc") {
        const drawer = document.getElementById("teardownDrawer");
        if (drawer && drawer.classList.contains("td-open")) {
          closeTeardownDrawer();
        }
      }
    });
    isHydratingWorkspace = true;
    const rawHash = typeof window !== "undefined" && window.location ? String(window.location.hash || "") : "";
    const sharedSnap = rawHash.startsWith(SHARE_HASH_PREFIX)
      ? decodeShareSnapshot(rawHash.slice(SHARE_HASH_PREFIX.length))
      : null;
    if (sharedSnap) {
      const snapLang = applyWorkspaceSnapshot(sharedSnap);
      applyLanguage(snapLang || loadSavedLang(), false);
      setSingleActionHint(t("shareRestored"));
    } else {
      const draftSnap = loadWorkspaceDraft();
      if (draftSnap) {
        const draftLang = applyWorkspaceSnapshot(draftSnap);
        applyLanguage(draftLang || loadSavedLang(), false);
      } else {
        applyLanguage(loadSavedLang(), false);
      }
    }
    isHydratingWorkspace = false;
  });
})();

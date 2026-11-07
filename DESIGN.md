# 闲宝自动管家 (XianBao Auto Butler) — Design System (`DESIGN.md`)

> Adapted from **Linear (`linear.app`)** and **Apple Notes (`apple`)** design references.
> Principle: **Simple Goal, Simple Architecture, Simple Design, Simple Implementation.**
> **Zero slogans. Zero helper text. Zero secondary tags.** If a view needs helper text to be understood, fix the layout.

## 1. Visual Direction & Surface Hierarchy

### Linear Dark Mode (Default)
- **Canvas Background**: `#08090a`
- **Sidebar / Panel Surface**: `#0f1011`
- **Elevated Surface / Modal**: `#141516`
- **Interactive Hover Surface**: `rgba(255, 255, 255, 0.04)`
- **Hairline Border**: `rgba(255, 255, 255, 0.07)`
- **Primary Text**: `#f7f8f8`
- **Secondary Text**: `#8a8f98`
- **Muted / Numeric Meta**: `#62666d`
- **Accent Primary**: `#5e6ad2` (Hover: `#6e7ae2`)

### Apple Notes Light Mode
- **Canvas Background**: `#ffffff`
- **Sidebar / Panel Surface**: `#f5f5f7`
- **Elevated Surface / Modal**: `#ffffff`
- **Interactive Hover Surface**: `rgba(0, 0, 0, 0.04)`
- **Hairline Border**: `rgba(0, 0, 0, 0.08)`
- **Primary Text**: `#1d1d1f`
- **Secondary Text**: `#6e6e73`
- **Muted / Numeric Meta**: `#86868b`
- **Accent Primary**: `#0066cc` (Hover: `#0055b3`)

### Semantic Status Tokens
- **Online / Delivered / Active**: `#27a644`
- **Pending / Priority**: `#f59e0b`
- **Blocked / Refund / Danger**: `#e5484d`

## 2. Typography & Numeric Discipline
- **UI Sans**: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, sans-serif`
- **Monospace (Card Keys, Order IDs, MD5, Timings)**: `"JetBrains Mono", "SF Mono", ui-monospace, Menlo, monospace`
- **Tabular Numerals**: `font-variant-numeric: tabular-nums` enforced on all counters, prices, timestamps, and tables.
- **Scale**:
  - Top bar title: `15px`, `font-weight: 600`, `letter-spacing: -0.01em`
  - Table / List row: `13px`, `line-height: 1.4`
  - Metric value: `24px`, `font-weight: 600`, `letter-spacing: -0.03em`
  - Monospace token: `12px`

## 3. Spatial Architecture & Anti-Bloat Rules
1. **Strict 3-Group Navigation**:
   - `销售管理` (`概览`, `店铺`, `商品`, `订单`, `售后`)
   - `卡密仓库` (`卡种`, `库存`, `自动发货`, `组合卡种`, `消息模板`, `发卡记录`, `回收站`)
   - `常用功能` (`自动回复`, `限购规则`, `黑名单`, `自动任务`, `数据同步`)
2. **Forbidden Elements**:
   - No marketing slogans, welcome banners, or upgrade prompts.
   - No explanatory sub-captions, helper tooltips, or instructional paragraphs.
   - No decorative secondary badges. Every element on screen is either a primary datum or an interactive control.
3. **UX + DX + AX Alignment**:
   - Every UI button maps 1:1 to a deterministic `engine.dispatch(action, payload)` call and `window.__XIANBAO_AGENT__` method.

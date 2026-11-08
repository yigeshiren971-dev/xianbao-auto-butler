# 闲宝自动管家 (XianBao Auto Butler)

基于对“闲管家” (`pro.goofish.gj` v1.3.4 / Web `v3.72.2`) 的完整逆向工程复刻与重构的极简闲鱼自动发货系统。

## 核心特性与裁剪原则

- **支持闲鱼 (`xianyu`) 与淘宝 (`taobao`) 双平台真实创建、扫码登录与数据同步**：
  - 对接闲鱼 (`passport.goofish.com` / `h5api.m.goofish.com`) 与淘宝 (`login.taobao.com` / `h5api.m.taobao.com`) 官方二维码生成与轮询接口。
  - 内置纯 JS `ISO/IEC 18004` 标准二维码 SVG 渲染器与 `RFC 1321 MD5` MTOP `_m_h5_tk` 令牌握手签名器，支持手机闲鱼/手机淘宝扫码授权、Cookie/API 密钥接入，一键同步店铺信息、在售商品与已付款订单并触发自动发卡。
- **仅保留三大核心板块**：
  1. **销售管理**：概览指标、闲鱼/淘宝双平台店铺创建与扫码同步、商品管理与同步、订单即时/自动发货、售后同意退款并退卡回库。
  2. **卡密仓库**：卡种管理（固定/循环/API直充）、库存管理（批量导卡 + MD5 自动去重 + 优先发卡）、自动发货规则、组合卡种、消息模板、出库发卡记录、卡密回收站。
  3. **常用功能**：关键词自动回复（含实时匹配校验）、商品限购规则、风控买家黑名单、自动擦亮/售罄补货任务、JSON/CSV 数据同步与 GitHub OTA 升级。
- **彻底剔除冗余模块**：无分销功能、无开放平台、无资金中心、无严选招募、无回收店铺、无第三方应用。
- **Linear + Apple Notes 极简设计**：砍掉一切标语、提示文字与次要标签，布局自解释，支持深色/浅色双主题切换与 `⌘K` 命令面板。
- **UX + DX + AX 三位一体**：内置 `window.__XIANBAO_AGENT__` 与 CLI (`npm run cli`) 确定性接口。

## 四端安装包路径

- **macOS**：`dist/releases/macos/闲宝自动管家.app` 与 `dist/releases/macos/XianBao-Auto-Butler-2.0.0-macOS-arm64.dmg`
- **Windows**：`dist/releases/windows/XianBao-Auto-Butler-2.0.0-Windows-x64-Setup.exe` 与 `XianBao-Auto-Butler-2.0.0-Windows-x64-Portable.zip`
- **Android**：`dist/releases/android/XianBao-Auto-Butler-2.0.0-Android.apk`
- **iOS**：`dist/releases/ios/XianBao-Auto-Butler-2.0.0-iOS.ipa` 与 `platforms/ios/XianBaoAutoButler.xcodeproj`

## 常用命令与同步升级

```bash
# 运行核心引擎与零冗余校验测试
npm test

# 一键构建全平台安装包并生成 SHA-256 更新清单
npm run build:all

# 启动本地服务端 (http://127.0.0.1:18990)
npm start

# 后续修改代码后一键重编四端并同步推送至 GitHub 私有仓库
npm run sync "feat: update auto-delivery rules"
```

## 逆向与开发文档

- 详见 `docs/闲管家逆向分析与闲宝自动管家开发文档.md`
- 477 个反混淆接口与 WCDB 数据库表清单详见 `docs/api-catalog.json`

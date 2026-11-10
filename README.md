# 闲宝自动管家

闲鱼与淘宝店铺工作台，包含店铺授权与同步、商品与订单管理、售后、自动回复、自动发货设置和卡密仓库。销售、常用功能、卡密仓库及系统设置使用统一导航；窄屏通过菜单打开工作区。

`npm test` 运行引擎、界面和平台连接回归。 `npm run build:all` 构建 macOS、Windows、Android 并生成 SHA-256 更新清单；安装 Xcode 和 iPhoneOS SDK 后也会构建 iOS 开发包。iOS 真机安装另需对应的 Apple 签名和描述文件。构建产物位于 `dist/releases`。

页头与原生图标使用 `assets/logo.svg`。修改 SVG 后，在 macOS 运行 `swift scripts/generate-icon.swift` 更新原生图标资源。运行 `npm run build:web` 和 `npm start` 可在本机查看 Web 版。

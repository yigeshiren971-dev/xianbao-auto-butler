# 闲宝自动管家

闲鱼与淘宝店铺工作台，包含店铺授权与同步、商品与订单管理、售后、自动回复、自动发货设置和卡密仓库。销售、常用功能、卡密仓库及系统设置使用统一导航；窄屏通过菜单打开工作区。

`npm test` 运行引擎、界面和平台连接回归。 `npm run build:all` 构建 macOS、Windows、Android 并生成 SHA-256 更新清单；安装 Xcode 和 iPhoneOS SDK 后也会构建 iOS 开发包。iOS 真机安装另需对应的 Apple 签名和描述文件。构建产物位于 `dist/releases`。

页头与原生图标使用 `assets/logo.svg`。修改 SVG 后，在 macOS 运行 `swift scripts/generate-icon.swift` 更新原生图标资源。运行 `npm run build:web` 和 `npm start` 可在本机查看 Web 版。

勾选「先发声明，买家确认后发货」的规则需要独立的确认服务。在服务器上用至少 32 字符的随机密钥设置 `XIANBAO_CONFIRM_SECRET`，运行 `npm run start:confirmation`，并将公开 HTTPS 根域名反向代理至同机的 `127.0.0.1:18991`。可通过 `XIANBAO_CONFIRM_FILE` 指定持久化文件。仅代理确认服务端口，不要把工作台的本地数据接口公开。然后在应用的「偏好设置 → 买家确认服务」填写域名和同一密钥。该服务只保存随机确认凭据的散列和确认状态；打开链接不会发货，买家需点击页面上的确认按钮。

实时自动回复与定时擦亮须在「自动任务」启用，并保持应用运行、对应店铺授权有效。闲鱼消息轮询处理当前会话最新买家文字消息；不处理启动前旧消息、系统通知或卖家自己的消息。无忧卖的报名、退出与资格以闲鱼 App 为准。

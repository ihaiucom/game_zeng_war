# 多玩法大厅

大厅入口是 game/index.html，只读取 src/platform/catalog.js 注册表、封面和本地进度摘要。每种玩法有独立 HTML、样式与模块入口。页面导航建立新的文档边界，返回大厅会释放旧页面的图形设备、音轨、动画循环和连接。浏览器前进后退缓存恢复已经清理的文档时，从存档重新启动。下载缓存可复用。

## 接入玩法

1. 在注册表加入唯一 id、存档前缀、入口、样式及 covers 中的 WebP。构建器遍历注册表，生成各自的静态入口和带内容摘要的代码。模型和声音由进入后的模块请求。
2. 在 modes 下增加同名 mjs 适配器，导出 create(options, previous)、step(world)、command(world, cmd, seat) 和 snapshot(world)。服务器在创建房间时按白名单动态导入。world.phase 等于 battle 时以 20 Hz 步进，10 Hz 广播。roster 钩子用于维护离线英雄，defer 可让连续移动指令等待下一次广播。
3. 使用独立存档与 Team 凭证。单人切后台保存并冻结，前台恢复重置时钟。组队断开套接字，保留本机席位，返回后重连并接收权威快照。在线队友继续游戏。全员离线暂停，席位保留十分钟。主动离队清除凭证，服务进程重启会清空内存房间。
4. 使用 src/platform/lifetime.js 托管帧循环和卸载。客户端从所在页面生成邀请链接，旧版根地址房间邀请转入塔防。Pages 构建标记 data-solo，组队使用 Node 服务。

## 检查

在 game 运行 npm test 和 npm run pages。测试覆盖大厅无战斗依赖、HTTP 入口及资源隔离、休眠与释放、多人房间和存档恢复。

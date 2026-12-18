# 霜环守望

**[在线游玩](https://ihaiucom.github.io/game_zeng_war/)**　·　[游戏说明](game/README.md)　·　[发布记录](https://github.com/ihaiucom/game_zeng_war/actions/workflows/pages.yml)

在翡翠谷布置四类守卫，守住通向晶塔的四条路。共 12 波敌人，每 4 波出现一名领主。支持鼠标、键盘和触屏，优先使用 WebGPU，也支持 WebGL 2。

GitHub Pages 提供单人游戏，进度保存在浏览器。要和朋友一起玩，在电脑安装 Node.js 22.12 或更高版本，在仓库根目录运行以下命令，再让同一局域网的设备打开终端列出的网址。

```sh
cd game
npm ci
npm run lan
```

| 目录 | 内容 |
| --- | --- |
| [game](game/) | 游戏客户端、运行资源、组队服务及测试 |
| [game-design](game-design/) | 战斗核心、地图玩法、渲染管线和性能记录 |
| [game-references](game-references/) | 玩法参考和资源来源 |
| [war3-resource-library](war3-resource-library/) | 本地资源转换工具和资源查看站 |

仓库包含本游戏使用的转换资源。原始素材的权利归各自权利人所有。

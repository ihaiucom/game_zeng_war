# 霜环守望

**[在线游玩](https://ihaiucom.github.io/game_zeng_war/)**　·　[游戏说明](game/README.md)　·　[发布记录](https://github.com/ihaiucom/game_zeng_war/actions/workflows/pages.yml)

三个区域共 9 章、108 波。点战役页上的「霜环山脉」「远海群岛」或「天穹遗迹」，任选一个区域的首章出发。每章 12 波，领主每 4 波来袭。搭配八类守卫与十六种转职，利用高台、熔炉和灵泉布防，争取 27 星和精英战绩。默认自动练兵，可在右上角「设置与玩法」开启「选择战利品」。

手机默认使用经典低模，桌面使用高清资源。加载页显示下载量和启动进度，战役标题旁可查看实际的 3D 渲染方式。浏览器无法启动 WebGPU 时会尝试 WebGL 2，也可直接打开[轻量 3D 版](https://ihaiucom.github.io/game_zeng_war/?renderer=webgl)。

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
